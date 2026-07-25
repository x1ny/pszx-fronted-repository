# Vela AI 对话前端架构

> 代码调研笔记 · 2026-07-25
>
> 调研对象：
> - `D:\workspace\vela\frontend\apps\web` —— Next.js 16 宿主应用
> - `D:\workspace\vela-frontend-components` —— 独立 npm workspace，发布到内网 Nexus 的 SDK 包
>
> 本文回答两个问题：**这套 AI 对话前端是怎么分层设计的**，以及**它如何接入后端**。

---

## 目录

1. [全景](#一全景两个仓库六个包四层职责)
2. [协议层](#二协议层ag-ui-标准--vela-私有扩展)
3. [接入后端](#三接入后端rest--sse-双通道)
4. [事件到状态](#四事件--状态reducer-与-runstate)
5. [流式态到持久化态的交接](#五最有特色的设计流式态--持久化态的投影握手)
6. [渲染层：两套注册表](#六渲染层两套正交的注册表)
7. [对话 UI 的关键决策](#七对话-ui-的关键呈现决策)
8. [人在环](#八人在环elicitation--interrupt)
9. [分支与产物](#九分支与产物)
10. [评价与改进点](#十评价与可改进点)
11. [附：关键文件索引](#附关键文件索引)

---

## 一、全景：两个仓库、六个包、四层职责

```
vela-frontend-components (独立 npm workspace，发布到内网 Nexus)
├── @vela/agent-protocol       契约层：事件名 + 数据结构，零运行时逻辑
├── @vela/agent-runtime        运行时层：SSE 消费 + reducer + 重连
├── @vela/agent-react          React 绑定层：useAgentRun / AgentProvider
├── @vela/agent-react-ui       渲染层：两套注册表 + 内置组件
├── @vela/agent-react-charts   图表插件：声明式 chart spec
└── @vela/shared               业务层：apiClient / hooks / types / store

vela/frontend/apps/web (Next 16 + React 19 宿主应用)
└── 只做「装配 + 页面编排」，不解析任何协议事件
```

依赖方向严格单向：`protocol ← runtime ← react ← react-ui ← 宿主`。
`shared` 横跨其中，提供 REST 客户端与业务 hooks。

关键设计判断：**协议、运行时、渲染引擎从宿主应用里剥离成 npm 包**，通过 Nexus
私服分发（`next.config.ts` 里 `transpilePackages` 全量列出，因为包发的是 ESM 源）。

结果：宿主 `web` 的 `src/` 只有 40 个文件，`src/lib/` 下只有两个小文件
（`agentUiRegistry.ts` 22 行、`agentUiAdapters.tsx` 61 行）—— **这两个文件就是宿主
与 SDK 的全部接线**。

版本对齐（`apps/web/package.json`）：

```json
"@vela/agent-protocol":     "0.7.1",
"@vela/agent-runtime":      "0.7.2",
"@vela/agent-react":        "0.7.2",
"@vela/agent-react-ui":     "0.7.2",
"@vela/agent-react-charts": "0.3.3",
"@vela/shared":             "0.7.3"
```

---

## 二、协议层：AG-UI 标准 + `vela.*` 私有扩展

`agent-protocol/src/events.ts` 第一行就写明立场：

> Vela uses official AG-UI event names and schemas on the wire.

wire 上的事件分两类。

### A. AG-UI 标准事件

直接 re-export `@ag-ui/core` 的类型，只额外附加 `seq` + `traceId`：

| 类别 | 事件 |
|---|---|
| 生命周期 | `RUN_STARTED` / `RUN_FINISHED` / `RUN_ERROR` |
| 文本 | `TEXT_MESSAGE_START` / `CONTENT` / `END` |
| 思考 | `REASONING_START` / `MESSAGE_START` / `CONTENT` / `END` |
| 工具 | `TOOL_CALL_START` / `ARGS` / `END` / `RESULT` |
| 快照 | `MESSAGES_SNAPSHOT` / `STATE_SNAPSHOT`（重连回放） |
| 逃生舱 | `CUSTOM` |

### B. 私有能力全部塞进 `CUSTOM.name`

`agent-protocol/src/vela.ts` 定义 24 个事件名：

```
vela.status              相位 + 中文标签（building/calling/streaming/executing…）
vela.artifact            产物（支持 content / contentDelta 流式追加）
vela.ui_spec             声明式 Generative UI
vela.elicitation         人在环表单
vela.approval            审批
vela.audit               审计
vela.retrieved_context   RAG 来源（[doc_N]）
vela.follow_ups          追问建议
vela.draft               草稿
vela.subrun.*            子代理时间线（started/progress/input_required/completed/failed/cancelled）
vela.research.*          深研究（plan/progress/source/synthesis/citation/completed）
```

配套的错误码与相位常量也在同一文件：

```ts
VelaErrorCode.CANCELLED        = "vela.runtime.cancelled"
VelaErrorCode.STREAM_UNAVAILABLE = "vela.stream.unavailable"
VelaRunPhase = idle | building | calling | streaming | executing
             | waiting_input | completed | failed | cancelled
```

**这个设计的价值**：不用扩展 AG-UI 协议本体就能加能力。加一个新特性 =
加一个 `vela.xxx` 常量 + reducer 里一个 `if` + 注册一个渲染器，wire 格式不变；
老客户端遇到不认识的 CUSTOM 直接 `return base` 忽略（`reducer.ts:386`）。

---

## 三、接入后端：REST + SSE 双通道

### 3.1 网络拓扑（三跳）

```
浏览器  ──────────►  Next.js /api/v1/[...path]/route.ts  ──────────►  BIZ_API (FastAPI)
        相对路径                    全量透传代理
```

`.env` 只有两行：

```
BIZ_API_URL=http://10.2.1.16:32209      # 仅服务端可见
NEXT_PUBLIC_API_URL=/api/v1             # 浏览器侧是相对路径
```

代理实现（`app/api/v1/[...path]/route.ts`）刻意做得很薄：

1. 剥 hop-by-hop 头（`connection` / `transfer-encoding` / `upgrade` …）
2. 透传其余全部 header —— 含 `Authorization` 与 `Last-Event-ID`
3. `return new Response(response.body, ...)` 直接把 ReadableStream 透穿

配合 `export const runtime = 'nodejs'` + `dynamic = 'force-dynamic'`，
**SSE 因此能穿过 Next 而不被缓冲**。

好处：浏览器只跟同源说话 → 没有 CORS、没有 preflight、Cookie/CSP 干净，
且后端地址不会进客户端 bundle。

### 3.2 REST 侧：`apiClient`

`shared/src/lib/api/client.ts` 是唯一出口，做三件事：

1. 从 `localStorage['vela-auth']`（zustand `persist` 写的）读 accessToken，
   注入 `Authorization: Bearer`
2. **401 → 单飞刷新**：模块级 `refreshPromise` 变量保证并发 401 只触发一次
   `POST /auth/refresh`，刷完重放原请求；刷新失败清 token +
   `window.location.href = '/login'`
3. 统一错误壳 `ApiClientError { code, message, status }`

上层是 20 个 `xxxApi` 对象（sessions / turns / messages / interrupts / artifacts /
files / models / mcp_servers / projects …），再上层是 24 个 React Query hooks。
约定统一：query key = `['messages', sessionId]` 这类扁平数组，写操作后
`invalidateQueries`。

主要端点：

```
POST   /sessions/{sid}/messages                    提交消息 → 返回 turn
GET    /sessions/{sid}/turns/{tid}/stream          SSE 流
POST   /sessions/{sid}/turns/{tid}/cancel          取消
POST   /sessions/{sid}/turns/{tid}/edit            编辑用户消息（开新分支）
POST   /sessions/{sid}/turns/{tid}/regenerate      重新生成（开兄弟分支）
POST   /sessions/{sid}/turns/{tid}/continue        停止后续写
GET    /sessions/{sid}/turns/{tid}/branches        分支列表
POST   /sessions/{sid}/active-branch               切分支
GET    /sessions/{sid}/interrupts?status=pending   待决人在环
POST   /sessions/{sid}/interrupts/{iid}/resume     提交表单恢复
GET    /capabilities                               能力协商
```

### 3.3 SSE 侧：不是 EventSource

这是最值得注意的实现选择。`client.ts:198` 有一行注释挑明：

> SSE connections use fetch + ReadableStream, NOT EventSource.

原因是 `EventSource` 无法带 `Authorization` 头。实现路径：

```
useStreamingMessage (shared)
  └─ useAgentRun (agent-react)
       └─ AgentRuntime (agent-runtime)
            └─ VelaAgent extends HttpAgent (@ag-ui/client)
                 └─ fetch(GET, headers) → ReadableStream → AG-UI 解码器
```

`VelaAgent` 覆写了 `requestInit()` 把 AG-UI 默认的 POST 改成 **GET**，
并在 `buildHeaders` 里注入：

```ts
Accept:        "text/event-stream"
Authorization: "Bearer <token>"
Last-Event-ID: "<lastSeq>"        // 仅 > 0 时带，即断线重连
```

**`getStreamUrl` / `getAuthToken` 被设计成每次连接（含每次重连）重新调用，
且支持返回 Promise** —— 注释写明是为了「一次性票据（身份联邦流票据）现取」。
`runtime.ts:176` 还专门留了防御性注释：不 `await` 的话下面那行 `if (!url) throw`
的空地址守卫会因为 Promise 恒真而失效。

重连策略（`agent-runtime/src/reconnect.ts`）：

```ts
DEFAULT_RECONNECT_POLICY = {
  shouldRetry: (attempt) => attempt < 5,
  delayMs: (attempt) => Math.min(1000 * 2 ** attempt, 16_000) + Math.random() * 500,
}
```

指数退避封顶 16s，带 500ms 抖动防惊群。

---

## 四、事件 → 状态：reducer 与 RunState

`agent-runtime/src/reducer.ts`（1000+ 行）是纯函数
`(RunState, AgentEvent) => RunState`。`RunState` 是扁平的规范化结构：

```ts
{
  runId, phase, phaseLabel,
  contentBlocks: ContentBlock[],         // text 与 reasoning 混在一个有序数组，用 open 标记流式中
  toolCalls: Record<id, ToolCallState>,  // 归一化存储
  toolCallOrder: string[],               // + 顺序数组
  artifacts: Record<id, ArtifactState>,
  uiSpecs, retrievedSources, followUps,
  subruns / subrunOrder, research,
  pendingInput, agentState, error,
  lastSeq, lastEventAt                   // 幂等与「存活感知」
}
```

### 几个关键细节

**乱序/重放防护**：`runtime.ts:132`

```ts
if (typeof event.seq === "number" && event.seq >= 0 && event.seq < this._state.lastSeq) return;
```

seq 倒退的事件直接丢弃。配合 `Last-Event-ID`，重连时后端从断点续发。

**`lastEventAt` 是 UI 心跳源**：任何事件（含 heartbeat）都刷新它。
UI 层据此区分「模型在慢慢想」和「连接死了」—— `MessageList.tsx` 里
`InitialWaitingState` / `PostToolWaitingState` / `MidStreamPulse` 三个组件
按 `now - lastEventAt` 分级出中文文案：

| 时长 | 文案 |
|---|---|
| < 3s | 不显示（token 节奏正常） |
| 3–12s | 正在思考… |
| 12–30s | 组织内容中 / 处理较久，可能在调用工具 |
| > 30s | 等待响应较久，连接可能不稳（红点） |

**取消不是错误**：AG-UI 约定用户取消走 `RUN_ERROR` 承载。reducer 特判
`code === 'vela.runtime.cancelled' || 'ABORT_ERROR'` → 收敛到 `phase: 'cancelled'`
且 `error: null`，避免弹错误框（`reducer.ts:405-413`）。

**流结束的三重兜底**（防「永远转圈」，注释很长，是踩过坑的痕迹）：

1. `finalizeRunState()` —— 连接异常断开时，把 open 的内容块/工具调用关掉，
   工具标记「连接中断，工具执行结果未知」
2. `_finalizeOnStreamEnd()` —— 流正常结束但终止事件因 seq 竞争 / 网络截断 /
   代理缓冲没被应用到时，强制收敛 `phase → completed`
3. `useAgentRun.startStream` 的 `.then()` —— 三个分支
   （`waiting_input` / `failed` / `else`）中 `else` 兜底，保证调用方一定收到回调

---

## 五、最有特色的设计：流式态 → 持久化态的「投影握手」

集中在 `chat/[sessionId]/page.tsx`。

**问题**：SSE 流结束的瞬间，后端可能还没把 turn 落库投影成 message。
此时如果前端立刻 `resetStream()`，屏幕会闪一下空白
（流式内容没了、持久化消息还没来）。

**解法**：`waitForTurnProjectionMatch` 退避轮询（`page.tsx:906`）

```ts
const TURN_PROJECTION_RETRY_DELAYS_MS = [0, 120, 240, 500, 1000, 1500, 2500, 4000, 6000];

for (const delayMs of delaysMs) {
  if (delayMs > 0) await delay(delayMs);
  const latest = await queryClient.fetchQuery({
    queryKey: ['messages', sessionId],
    queryFn: () => messagesApi.getSessionMessages(sessionId),
    staleTime: 0,
  });
  if (hasTurnProjection(latest.data, turnId, mode)) return true;  // 投影到了 → 才 resetStream
}
await queryClient.invalidateQueries({ queryKey });
return false;
```

期间 UI 显示 `finalizingTurn.label`（「正在同步结果」），`streamingStatus` 被强制为
`'executing'` —— **流式内容保持在屏幕上不动**，直到真实消息就位才原地切换。

投影判定分两档：

| mode | 判定条件 |
|---|---|
| `content_or_artifact` | 普通完成：有正文 / 产物 / ui_spec / RAG 来源 |
| `any_assistant` | `waiting_input` 场景：只要有 tool_calls 就算（表单本身没有正文） |

同一套流式生命周期在页面里被复制了 **5 次**（`handleSubmit` /
`handleElicitationSubmit` / `handleRetry` / `handleRegenerate` / `handleEdit`），
每次都是：

```
submit → setCurrentTurn → invalidateMessages + invalidatePendingInterrupts
       → startStream(onFinish, onError, onWaitingInput)
```

这是该文件 1002 行的主要原因，也是最明显可抽象的地方。

### 配套：乐观消息去重

`optimisticUserMsg` 带上 `sessionId`（切会话时直接派生为 `null`，不用 effect 清理），
渲染时用 `useMemo` **纯派生** —— 如果 refetch 回来的最后一条 user 消息内容相同
就跳过追加，不写 state（`page.tsx:753`）。

---

## 六、渲染层：两套正交的注册表

宿主的全部接线就是 `lib/agentUiRegistry.ts` 这 4 行：

```ts
export const agentUiRegistry = createRendererRegistry();
registerBuiltinRenderers(agentUiRegistry);          // 按 renderer_hint 路由工具卡

export const agentSpecRegistry = createSpecRegistry();
registerBuiltinSpecComponents(agentSpecRegistry);   // 按 component 路由声明式节点
registerChartSpecComponents(agentSpecRegistry);     // 图表插件，显式注册（包内无 import 副作用）
```

在页面根部用两个 Provider 注入（`page.tsx:803`）：

```tsx
<RendererRegistryProvider registry={agentUiRegistry}>
  <SpecRegistryProvider registry={agentSpecRegistry}>
    ...
```

### 6.1 RendererRegistry —— 工具调用渲染

`Map<renderer_hint, Component>`，13 个内置项：

| hint | 组件 |
|---|---|
| `default` / `code_result` / `web_search_result` / `elicitation_form` | `ToolResultCard`（内部按 `metadata.kind` 再分流，39KB） |
| `mcp` | `ToolCallMCP` |
| `tool_chain` / `skill_chain` | `ToolChainBlock` / `SkillChainBlock` |
| `subrun_timeline` / `remote_handoff` | `SubrunTimeline` / `RemoteHandoffStatus` |
| `research_progress` / `research_sources` / `citation_panel` / `runner_status` | WS7 面板组 |

`ToolRenderer` 的路由逻辑：

1. debug 模式 → `ToolCallDev`（裸 JSON），**但 elicitation 表单除外**
   （它是用户继续 turn 的唯一入口，必须保持可交互）
2. 查注册表 `registry.resolve(hint)`
3. 未命中 → `ToolResultCard` 兜底

外层包 `RenderErrorBoundary` —— 单个工具卡渲染崩溃不会带垮整条对话。

`renderer_hint` 来源有两处：后端下发，或前端按工具名兜底推断
（`reducer.ts:430`）：

```ts
code_execution     → code_result
request_user_input → elicitation_form
web_search         → web_search_result
其他               → default
```

### 6.2 SpecRegistry —— 声明式 Generative UI

数据流：

```
CUSTOM "vela.ui_spec" { id, type: "vela_chart", schema: { version, kind: "bar", ... } }
     │
     ▼
reducer 按 id 去重 append 进 state.uiSpecs
     │
     ▼
<SpecRenderer value={spec} />
     │
     ├─ parseUISpecValue      zod 校验「信封」（id/type 非空、schema 是对象）
     ├─ normalizeToNode       归一化成 UISpecNode
     └─ registry.resolve(component)
     │
     ▼
VelaChartSpecComponent → parseVelaChartSpec（zod 校验「内容」）→ Recharts
```

**信封 + 自由 schema 的两层设计**是为了能接多种 Generative UI 标准，
不锁死自家格式：

```ts
interface UISpecValue {          // wire 信封
  id: string;
  type: string;                  // 路由到渲染器："form" / "a2ui" / "mcp_ui" / "vela_chart"
  schema: Record<string, unknown>;  // 自由形态，可以是内部节点，也可以是外部标准
  toolCallId?: string;
}

interface UISpecNode {           // 内部归一化节点
  component: string;
  props?: Record<string, unknown>;
  children?: UISpecNode[];
}
```

`normalizeToNode` 三级回退：

1. adapter 管线（A2UI / MCP-UI → 内部节点），命中即用
2. `schema` 本身已是 `UISpecNode`（含 string `component`）→ 直接用
3. 默认约定 `{ component: value.type, props: value.schema }` ← **图表走这条**

**每一层都有独立降级路径**：

| 失败层 | 表现 |
|---|---|
| 外层信封校验失败 | 「无效的 UI 描述，已忽略」 |
| `component` 未注册 | 「未识别的 UI 组件：xxx」（带 `data-unknown-spec` 属性便于排查） |
| 内容契约校验失败 | `<InvalidChartState />` |
| 组件运行时抛错 | `RenderErrorBoundary` 捕获 |

所以任意一层的坏数据都进不到真实渲染代码。加新图表类型只改
`agent-react-charts` 的 `kind` 分支（`ChartByKind` 单一 switch），宿主零改动。

内置 spec 组件（`spec/builtins.tsx`）：

| component | 组件 |
|---|---|
| `elicitation_form` / `form` | `FormSpec`（复用 `ElicitationCard` 的 schema → 控件能力） |
| `mcp_ui` | `McpUiHost`（MCP-UI / MCP Apps 沙箱 iframe 接缝） |

`vela_chart` / `vela_dashboard` **不在内置表里**，需宿主显式注册 ——
`VELA_CHART_COMPONENT` 常量是跨仓契约，改它要同步后端 `chart_spec.py`。

### 6.3 宿主的兼容适配层

`lib/agentUiAdapters.tsx` 包了一层薄适配：

- `NormalizedToolRenderer` —— 把老格式的 elicitation tool_call 归一化
  （`parameters.{title,questions}` → `metadata_json.kind='elicitation_request'`）
- `NormalizedSpecRenderer` —— 屏蔽 legacy `type:'elicitation'` spec

**兼容层留在宿主，不污染 SDK** —— 这个边界划得很干净。

---

## 七、对话 UI 的关键呈现决策

### 7.1 AgentSteps —— claude.ai 风格的工具时间线

`components/chat/AgentSteps.tsx` 把一个 turn 的工具序列渲染成竖直时间线：

- **流式中 / 未完成**：展开，每步一个状态节点（pending 脉冲 / success 绿勾 /
  error 红叉）+ 连接线，行可单独点开看详情（复用 `ToolRenderer`）
- **全部完成且无待填表单**：塌缩成一行「运行了 N 步 · 生成 M 个文件」
- **debug 模式**：退回扁平裸 JSON 列表

两个产品化细节：

**`filterRedundantFailures`**（`shared/lib/toolCalls.ts`）

模型长任务里「失败 → 自动 repair → 成功」是常态。把每次失败都摊给用户
既污染对话流又暴露 stderr。规则：

- `is_error` 且后续有同名 + 已完成 + 未失败的调用 → 隐藏
- **还在流的失败保留**（万一它就是最后一次）
- 真正的「全部失败」由后端失败预算 + 降级消息处理，不靠堆失败卡片说服用户

**`stepHeadline` / `codeExecLabel`**

把 `code_execution` 这种一律叫「执行代码」的步骤，按代码内容正则推断出
有区分度的中文动作名：「安装依赖」/「生成 Word 文档」/「生成 Excel 表格」/
「生成 PDF」/「生成图表」/「读取文件」…

注释里记了一个 bug 修复：**安装依赖的判断必须优先**，否则
`pip install reportlab` 会因为提到 reportlab 被误标成「生成 PDF」。

### 7.2 消息分组

`MessageList` 把消息按「用户气泡」和「同一 turn 的连续 assistant 消息」分组：

- 一个 assistant 组共享一个 V/Vela 头像 + action 区
- 工具序列**聚合到组内首条消息**渲染成一条时间线
  （`toolCallsOverride` + `hideToolCalls`）

这样一个 turn 不会出现多个「已完成 N 步」，且 `filterRedundantFailures`
能跨消息生效（持久化阶段工具调用和最终回答分在不同 assistant_message 里）。

### 7.3 滚动

Claude 风格：流式启动时把最后一条用户消息滚到视口 **20%** 处
（下方 80% 留给 AI 回答画布），而不是滚到底。

- `autoScroll` 用 ref 而非 state（避免重渲染）
- 只在「近底部 120px 内」才自动跟随
- 底部留 `30vh` 呼吸空间

### 7.4 内容清洗

`sanitizeStreamingContent` 处理 Claude 4.x 在长任务里偶发的「模式崩溃」——
hallucinate 出 XML 风格伪工具调用。清三类：

1. 已闭合 XML 块整段吞：`<tool_call>...</tool_call>`
2. **未闭合开标签到末尾全吞** —— 流式中用户看到大段 JSON 字符串就是这个 case
3. 旧式 `[tool_use xxx]` 占位文本

### 7.5 引用系统

`MarkdownWithCitations` 用预处理把 `[src_N]`（web 搜索）/ `[doc_N]`（RAG）
替换成带 `title="cite:..."` 标记的 markdown 链接，再在 `components.a` 里
识别标记渲染成 `<sup>` 上标引脚：

- `src_N` 有 url → 可点击的圆角引脚
- `doc_N` 无 url → 不可点击引脚

索引在 turn 级聚合（`citationSourcesByTurn`），因为工具调用和最终回答
分在不同 assistant_message 里。

---

## 八、人在环（Elicitation / Interrupt）

设计最绕的一块，因为有 **三条数据来源**必须收敛到同一个表单，
且绝不能重复渲染：

1. **直播路径**：`TOOL_CALL_START(request_user_input)` → 工具卡里渲染
   `ElicitationCard`
2. **重连快照**：`STATE_SNAPSHOT.interrupts` → `attachInterruptsToToolCalls`
   把 elicitation metadata 挂回对应 toolCall
   （`reducer.ts:285` 注释明说 `pendingInput` 本身没有消费者，
   这么做是为了让 `ElicitationCard` 能像直播路径一样渲染）
3. **持久化路径**：`GET /sessions/{id}/interrupts?status=pending` + 落库的 message

### 交互闭环

```
RUN_FINISHED { outcome: { type: 'interrupt', interrupts: [...] } }
  → phase = 'waiting_input'
  → useAgentRun 走 onWaitingInput 分支
  → refreshTurnProjection(turnId, '正在同步补充信息表单', 'any_assistant')
  → streaming.resetStream()        ← 关键：清空流式态，否则同一张表单渲染两次
  → 用户填表
  → resolvePendingInterrupt()      先查本地缓存，miss 再查服务端
  → POST /interrupts/{iid}/resume { status: 'resolved', payload }
  → 返回新 turn → 重新 startStream
```

### 防重复提交

两道保险：

1. `elicitationSubmitKeysRef` 本地去重集，key = `${sessionId}:${interrupt_id}:${tool_call_id}`
2. 提交后若 `resolvedSubmitKey !== localSubmitKey` 则补登记
   （因为 `interrupt_id` 可能是解析后才拿到的）

### `isAwaitingElicitationInput` 的三态判定

```ts
if (!isElicitation(tc) || tc.is_error || hasSubmittedAnswers(...)) return false;
if (pendingInterruptsByToolCall?.[tc.id]) return true;              // 服务端确认待决
if (pendingInterruptsByToolCall === undefined) return tc.result === null || ...;  // 数据未到，宽松
return isStreaming && (tc.result === null || ...);                  // 数据已到但没这条，严格
```

---

## 九、分支与产物

### 9.1 回答分支

| 操作 | API | 语义 |
|---|---|---|
| 重新生成 | `POST /turns/{tid}/regenerate` | 对某 assistant turn 开兄弟分支 |
| 编辑用户消息 | `POST /turns/{tid}/edit` | 改内容后开新分支重跑 |
| 列分支 | `GET /turns/{tid}/branches` | 返回 `branch_ids` |
| 切分支 | `POST /sessions/{sid}/active-branch` | `branch_id: null` = 回主干 |

`BranchSwitcher` 渲染成 `< n/m >`。`branch_ids[0]` 恒为 `null`
（表示主干/父分支原始延续）。

编辑态 UI 明确提示「编辑并保存会创建一个新分支」，`Cmd/Ctrl+Enter` 保存、
`Esc` 取消。

### 9.2 Artifacts

分 `kind: 'output' | 'document'`：

- **output** → `ArtifactSidePanel`（下载型）
- **document** → `ArtifactCanvas`（全屏画布，可编辑）

document 按 `document_type` 分发到 6 类渲染器：

```
react | html | svg | mermaid | markdown | code | dashboard
```

**版本化设计很克制**：`artifact_group_id` + `version` 存在数据层，
但 UI **不暴露版本切换器** —— 打开时自动跳最新版，编辑保存产生新版本。
注释写明「版本化只保留在数据层」。

**流式产物**：`vela.artifact` 事件带 `contentDelta` 时，reducer 做
`existing.content + contentDelta` 并置 `streaming: true`，`RUN_FINISHED` 时
`closeArtifactStreams` 关掉。页面还有个 effect 自动打开最新产出的 document 画布
（用 `autoOpenedDocumentRef` 去重，避免反复弹出）。

---

## 十、评价与可改进点

### 做得好的

1. **协议 / 运行时 / 渲染三层彻底解耦**，宿主接线只有 22 行。这让
   「换个前端应用复用同一套 agent 对话能力」成为现实
   （`copilotkit-postgres-runner` 就是另一个消费者）。

2. **AG-UI 标准 + CUSTOM 逃生舱**的取舍很成熟 —— 既吃到生态
   （`@ag-ui/client` 的 SSE 解码器直接用），又不被协议演进卡住。

3. **可插拔注册表 + 逐层降级**，生产健壮性到位。四层防御让模型输出的
   任何脏数据都不会白屏。

4. **注释质量极高**。大量注释记录的是「为什么」和「踩过什么坑」，
   而不是「做了什么」。典型如 `runtime.ts:92-99` 那段 8 行注释解释了
   为什么需要 `_finalizeOnStreamEnd`。

5. **对「等待感知」的产品投入**远超一般项目 —— `lastEventAt` 驱动的
   三级文案分层，把 LLM 不可预测的延迟做成了可解释的状态。

### 明显可改进的

1. **`chat/[sessionId]/page.tsx` 1002 行**，5 个 handler 里的流式生命周期
   几乎逐字重复。应抽 `useTurnLifecycle({ submit }) → { start }`，
   能砍掉约 250 行。

2. **超大组件**：`SessionList.tsx` 40KB、`ToolResultCard.tsx` 39KB、
   `FloatingComposer.tsx` 32KB —— 都超过了单文件合理上限。

3. **全量内联 style 对象**，没有用 CSS Module / Tailwind class 承载
   （虽然用了 CSS 变量做主题）。每次渲染都新建对象，且 hover 用
   `onMouseEnter` 直接改 `style.background` —— 这是 JS 在做 CSS 该做的事。

4. `useStreamingMessage` 里 `startedAt: state.lastEventAt` 带了
   `// best-effort — may not be the exact time` 注释，工具「已运行 N 秒」
   其实不准。

5. `apiClient` 的 token 直接读 `localStorage` 裸 JSON 解析（绕过 zustand store），
   两处状态源可能不同步。

---

## 附：关键文件索引

### 协议层

| 文件 | 内容 |
|---|---|
| `agent-protocol/src/events.ts` | AG-UI 事件类型 + `UISpecValue` / `UISpecNode` / `ArtifactValue` |
| `agent-protocol/src/vela.ts` | 24 个 `vela.*` CUSTOM 事件名 + 错误码 + 相位常量 |
| `agent-protocol/src/run-state.ts` | `RunState` 完整定义 + `INITIAL_RUN_STATE` |

### 运行时层

| 文件 | 内容 |
|---|---|
| `agent-runtime/src/runtime.ts` | `AgentRuntime`：连接管理、重连循环、三重收敛兜底 |
| `agent-runtime/src/vela-agent.ts` | `VelaAgent extends HttpAgent`：GET + Bearer + Last-Event-ID |
| `agent-runtime/src/reducer.ts` | 1000+ 行事件 reducer（含 21 个 normalize/project 辅助函数） |
| `agent-runtime/src/reconnect.ts` | 指数退避策略 |
| `agent-runtime/src/finalizer.ts` | 断连时关闭 open 块 |

### React 绑定

| 文件 | 内容 |
|---|---|
| `agent-react/src/useAgentRun.ts` | 主 hook：state 投影 + `startStream/stopStream/resetStream` |
| `agent-react/src/AgentProvider.tsx` | Context 版本（页面未用，供其他消费者） |

### 渲染层

| 文件 | 内容 |
|---|---|
| `agent-react-ui/src/ToolRenderer.tsx` | 工具渲染插槽（debug / 注册表 / 兜底） |
| `agent-react-ui/src/registry/builtins.tsx` | 13 个内置 renderer_hint 注册 |
| `agent-react-ui/src/spec/SpecRenderer.tsx` | 声明式渲染引擎 + `NodeRenderer` 递归 |
| `agent-react-ui/src/spec/normalize.ts` | 三级回退归一化 |
| `agent-react-ui/src/spec/builtins.tsx` | `elicitation_form` / `form` / `mcp_ui` |
| `agent-react-ui/src/adapters/A2UIAdapter.ts` | A2UI 适配骨架 |
| `agent-react-ui/src/components/ToolResultCard.tsx` | 39KB 主力工具卡 |
| `agent-react-ui/src/components/ArtifactCanvas.tsx` | 文档画布（可编辑、版本自动跳最新） |
| `agent-react-ui/src/components/MarkdownWithCitations.tsx` | 引用引脚渲染 |
| `agent-react-charts/src/registry/registerChartSpecComponents.ts` | `vela_chart` / `vela_dashboard` 契约常量 |

### 业务层

| 文件 | 内容 |
|---|---|
| `shared/src/lib/api/client.ts` | apiClient + 401 单飞刷新 + `getStreamUrl` |
| `shared/src/hooks/useStreamingMessage.ts` | 兼容层 hook，委托 `useAgentRun` |
| `shared/src/lib/toolCalls.ts` | `filterRedundantFailures` |
| `shared/src/lib/turnProjection.ts` | 投影轮询（页面里有一份增强版） |
| `shared/src/types/message.ts` | `MessageResponse` / `ToolCallDisplay` / `ArtifactRef` |

### 宿主应用

| 文件 | 行数 | 内容 |
|---|---|---|
| `app/api/v1/[...path]/route.ts` | 73 | SSE 透穿代理 |
| `app/(app)/chat/[sessionId]/page.tsx` | 1002 | 会话主页面 + 5 套流式生命周期 |
| `app/(app)/chat/page.tsx` | 165 | 新会话欢迎页（sessionStorage 传首条消息） |
| `components/chat/MessageList.tsx` | 778 | 消息分组 + 流式区 + 三个等待态组件 |
| `components/chat/MessageBubble.tsx` | 575 | 用户/助手气泡 + 编辑态 + action 区 |
| `components/chat/AgentSteps.tsx` | 392 | 工具时间线 |
| `components/chat/FloatingComposer.tsx` | ~900 | 输入框 + 模型选择 + 深研究选项 |
| `lib/agentUiRegistry.ts` | 22 | **宿主与 SDK 的全部接线** |
| `lib/agentUiAdapters.tsx` | 61 | legacy 格式兼容层 |
