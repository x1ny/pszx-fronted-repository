# AI Chat SDK 接入指南

从 Vela（`D:\workspace\vela-frontend-components`）提取的最小可用 AI 对话前端
链路，去掉了全部 Vela 私有业务耦合，作为本仓库的 shadcn registry item 分发。
面向场景：新项目要接一个「SSE 流式对话 + 工具调用时间线 + 人在环表单」的
聊天界面，不想装一整套私有 npm 包，也不需要 Vela 的产物画布/图表/深度研究
这些重量级功能。

如果你是被拉来读这份文档接线的 AI agent：直接跳到「安装」和「接线示例」，
把示例代码改成符合你项目实际情况的版本；「后端契约」是唯一你没法从代码里
推导出来的部分，必须先确认清楚。

## 目录

1. [后端契约](#1-后端契约)
2. [安装](#2-安装)
3. [接线示例](#3-接线示例)
4. [扩展指南](#4-扩展指南)
5. [裁剪清单](#5-裁剪清单)
6. [不要动的地方](#6-不要动的地方)

---

## 1. 后端契约

这个 SDK 是一个 **AG-UI 协议的前端消费者**。它不管你的后端用什么语言/框架
实现，但后端必须：

### 1.1 REST：提交消息 → 拿到 turn

至少需要一个端点，接收用户消息，返回一个 `turn` 标识（本 SDK 用
`sessionId` + `turnId` 两个字符串定位一次流式连接，具体怎么来自选，
只要能拼出下一步的 SSE 地址）：

```
POST /sessions/{sessionId}/messages
→ { "id": "turn_xxx", ... }   // 至少要有一个可用作 turnId 的字段
```

### 1.2 SSE：流式返回事件

```
GET /sessions/{sessionId}/turns/{turnId}/stream
Accept: text/event-stream
Authorization: Bearer <token>
Last-Event-ID: <lastSeq>        // 断线重连时才带，值是上次收到的最大 seq
```

**为什么是 GET + fetch/ReadableStream 而不是浏览器原生 EventSource**：
`EventSource` 无法携带 `Authorization` 头。`ChatAgent`（`ai-chat-runtime` item）
已经处理好了这一层，你的后端只需要正常返回 `text/event-stream`。

每个事件是标准 SSE 帧，`data:` 字段是一段 JSON，形如：

```
data: {"type":"RUN_STARTED","seq":1,"runId":"turn_xxx"}

data: {"type":"TEXT_MESSAGE_START","seq":2,"messageId":"m1"}

data: {"type":"TEXT_MESSAGE_CONTENT","seq":3,"messageId":"m1","delta":"你好"}

data: {"type":"TEXT_MESSAGE_END","seq":4,"messageId":"m1"}

data: {"type":"RUN_FINISHED","seq":5,"runId":"turn_xxx"}
```

**必须字段**：`type`（AG-UI 事件类型字符串）、`seq`（单调递增整数，reducer
用它丢弃乱序/重复事件——断线重连后 `seq` 必须能接上，不能从 0 重来）。

最小可用事件集合（覆盖纯文本对话）：

| type | 何时发 | 关键字段 |
|---|---|---|
| `RUN_STARTED` | 连接建立后立即 | `runId` |
| `TEXT_MESSAGE_START` | 助手开始输出一段文本 | `messageId` |
| `TEXT_MESSAGE_CONTENT` | 每个 token/chunk | `messageId`, `delta` |
| `TEXT_MESSAGE_END` | 这段文本结束 | `messageId` |
| `RUN_FINISHED` | 整个 turn 结束 | 可选 `outcome`（见下） |
| `RUN_ERROR` | 出错或用户取消 | `code`, `message` |

工具调用再加：

| type | 关键字段 |
|---|---|
| `TOOL_CALL_START` | `toolCallId`, `toolCallName` |
| `TOOL_CALL_ARGS` | `toolCallId`, `delta`（JSON 字符串，增量参数） |
| `TOOL_CALL_END` | `toolCallId` |
| `TOOL_CALL_RESULT` | `toolCallId`, `content`, `isError`, 可选 `artifacts` |

思考过程（可选）：`REASONING_START` / `REASONING_MESSAGE_START` /
`REASONING_MESSAGE_CONTENT`（`delta`）/ `REASONING_MESSAGE_END` /
`REASONING_END`，字段形状和 TEXT_MESSAGE 系列一致。

### 1.3 私有 CUSTOM 事件（`chat.*`）

标准 AG-UI 事件之外的能力，全部通过 `CUSTOM` 事件的 `name` 字段承载：

```
data: {"type":"CUSTOM","seq":6,"name":"chat.status","value":{"phase":"executing","label":"正在执行代码"}}

data: {"type":"CUSTOM","seq":7,"name":"chat.ui_spec","value":{"id":"spec_1","type":"elicitation_form","schema":{...}}}

data: {"type":"CUSTOM","seq":8,"name":"chat.artifact","value":{"id":"a1","name":"report.pdf","contentType":"application/pdf","sizeBytes":1024,"toolCallId":"tc1","url":"https://..."}}
```

`chat.*` 只是默认前缀，字符串本身在 `registry/pszx/lib/ai-chat/protocol/event-names.ts`
（安装后落地为 `@/lib/ai-chat/protocol/event-names.ts`）里定义，**前后端必须
逐字节一致**——想改名直接改这个文件 + 后端同步改，reducer 不关心前缀本身。

### 1.4 人在环（elicitation）

不走 CUSTOM 事件，走 `RUN_FINISHED.outcome`：

```
data: {"type":"RUN_FINISHED","seq":9,"runId":"turn_xxx","outcome":{"type":"interrupt","interrupts":[{
  "id":"int_1",
  "reason":"need_input",
  "toolCallId":"tc1",
  "message":"请补充信息",
  "metadata":{
    "title":"确认收件地址",
    "questions":[{"id":"q1","label":"城市","type":"text","required":true}]
  }
}]}}
```

前端收到后相位变成 `waiting_input`，`useAgentChat().state.pendingInput` 会
填充表单描述。用户提交后，你的后端需要一个"恢复"端点（形状自定，SDK 不关心）：

```
POST /sessions/{sessionId}/interrupts/{interruptId}/resume
Body: { "status": "resolved", "payload": { "tool_call_id": "tc1", "answers": [...] } }
→ 返回新的 turn，前端重新对新 turn 建流
```

### 1.5 断线重连

`Last-Event-ID` 请求头带上次收到的最大 `seq`，后端从这个点之后续发。
重连成功后一般先发一个 `STATE_SNAPSHOT` 把当前 turn 的完整状态（未完成的
内容块、工具调用、产物、待决表单）补全，前端据此恢复渲染，不需要重放全部
历史事件。

---

## 2. 安装

```bash
pnpm dlx shadcn@latest add @pszx/use-agent-chat @pszx/tool-call-renderer @pszx/elicitation-card
```

`registryDependencies` 会自动把 `ai-chat-protocol` / `ai-chat-runtime` /
`chat-renderer-registry` / `utils` 一起拉下来。装完后你的项目里会多出：

```
lib/ai-chat/protocol/     事件类型、RunState、elicitation 契约
lib/ai-chat/runtime/      reducer、AgentRuntime、ChatAgent（SSE 客户端）
lib/ai-chat/render/       两个渲染器注册表 + SpecRenderer + 错误边界
hooks/use-agent-chat.ts   React hook
components/
  tool-result-card.tsx    默认工具调用卡片
  elicitation-card.tsx    人在环表单
```

（具体落地路径取决于你项目 `components.json` 里 `lib`/`hooks`/`components`
别名的实际配置。）

不带 UI，只要核心流式链路：

```bash
pnpm dlx shadcn@latest add @pszx/use-agent-chat
```

---

## 3. 接线示例

假设你的项目已有 `sessionId` 和一个"提交消息拿 turnId"的函数。下面是一个
可以直接改的最小聊天面板：

```tsx
"use client"

import { useState } from "react"
import { useAgentChat } from "@/hooks/use-agent-chat"
import {
  RendererRegistryProvider,
  SpecRegistryProvider,
  ToolRenderer,
  createRendererRegistry,
  createSpecRegistry,
} from "@/lib/ai-chat/render"
import { ToolResultCard } from "@/components/tool-result-card"
import { ElicitationCard } from "@/components/elicitation-card"
import type { ElicitationRequest, ElicitationResponsePayload } from "@/lib/ai-chat/protocol"

// ── 注册表：应用启动时建一次，模块级单例 ──
const rendererRegistry = createRendererRegistry()
rendererRegistry.register("default", ToolResultCard)
rendererRegistry.register("code_result", ToolResultCard)
// elicitation_form 需要把 ToolCall 的 parameters 适配成 ElicitationRequest，
// 具体字段名（title/questions...）取决于你后端 request_user_input 工具怎么定义参数。
rendererRegistry.register("elicitation_form", ({ toolCall, onElicitationSubmit, submittedAnswers, isStreaming }) => {
  const request = toolCall.parameters as unknown as ElicitationRequest
  if (!request?.questions) return null
  return (
    <ElicitationCard
      toolCallId={toolCall.id}
      request={request}
      submittedAnswers={submittedAnswers}
      disabled={!isStreaming}
      onSubmit={(payload) => onElicitationSubmit?.(payload)}
    />
  )
})

const specRegistry = createSpecRegistry()
// 声明式 UI 路径（CUSTOM "chat.ui_spec"）也想复用同一张表单时再注册这个：
// specRegistry.register("elicitation_form", ({ node, onAction }) => {
//   const request = node.props?.request as ElicitationRequest | undefined
//   const toolCallId = (node.props?.toolCallId as string) ?? ""
//   if (!request) return null
//   return (
//     <ElicitationCard
//       toolCallId={toolCallId}
//       request={request}
//       onSubmit={(payload) =>
//         onAction?.({ type: "form.submit", component: node.component, payload, toolCallId })
//       }
//     />
//   )
// })

function getStreamUrl(sessionId: string, turnId: string) {
  return `/api/sessions/${sessionId}/turns/${turnId}/stream`
}

function getAuthToken() {
  return localStorage.getItem("access_token")
}

export function ChatPanel({ sessionId }: { sessionId: string }) {
  const chat = useAgentChat({ getStreamUrl, getAuthToken })
  const [input, setInput] = useState("")

  const handleSubmit = async () => {
    const res = await fetch(`/api/sessions/${sessionId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: input }),
    })
    const turn = await res.json()
    setInput("")
    chat.startStream(
      sessionId,
      turn.id,
      () => {
        /* 正常完成：这里通常去 refetch 持久化的消息历史 */
      },
      () => {
        /* 失败：chat.error 已经有可展示的错误信息 */
      },
      () => {
        /* waiting_input：chat.state.pendingInput 已经有表单描述 */
      }
    )
  }

  const handleElicitationSubmit = async (payload: ElicitationResponsePayload) => {
    const res = await fetch(
      `/api/sessions/${sessionId}/interrupts/${payload.interrupt_id}/resume`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "resolved", payload }),
      }
    )
    const turn = await res.json()
    chat.startStream(sessionId, turn.id, () => {}, () => {}, () => {})
  }

  return (
    <RendererRegistryProvider registry={rendererRegistry}>
      <SpecRegistryProvider registry={specRegistry}>
        <div className="space-y-3">
          {chat.thinking && <div className="text-sm text-muted-foreground">{chat.thinking}</div>}

          <div className="space-y-2">
            {chat.toolCalls.map((toolCall) => (
              <ToolRenderer
                key={toolCall.id}
                toolCall={toolCall}
                isStreaming={chat.isStreaming}
                onElicitationSubmit={handleElicitationSubmit}
              />
            ))}
          </div>

          {chat.content && <div className="whitespace-pre-wrap text-sm">{chat.content}</div>}

          {chat.error && <div className="text-sm text-destructive">{chat.error}</div>}

          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={chat.isStreaming}
              className="flex-1 rounded-md border px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={chat.isStreaming ? chat.stopStream : handleSubmit}
              className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
            >
              {chat.isStreaming ? "停止" : "发送"}
            </button>
          </div>
        </div>
      </SpecRegistryProvider>
    </RendererRegistryProvider>
  )
}
```

要点：

- `rendererRegistry` / `specRegistry` 是模块级单例，不要在组件内 `useMemo`
  重建（否则每次渲染都告警"hint 已存在，将被覆盖"）。
- `chat.toolCalls` / `chat.content` / `chat.thinking` 都是**当前 turn**的
  实时投影，turn 结束后如果你有消息历史 API，通常做法是：`onFinish` 回调里
  `refetch` 持久化消息、`chat.resetStream()` 清空流式态，避免同一条消息在
  "流式区"和"历史区"重复出现一次。
- `waiting_input` 分支：`chat.state.pendingInput` 有表单描述，但上面示例
  走的是"表单直接渲染在 toolCalls 里"（因为 `elicitation_form` renderer_hint
  的 tool call 本身还在 `chat.toolCalls` 数组里，`attachInterruptsToToolCalls`
  已经把 metadata 挂回去了），一般不需要额外读 `pendingInput`，除非你想在
  工具卡之外单独弹一个全局表单。

---

## 4. 扩展指南

### 加一个新的工具渲染器

```tsx
rendererRegistry.register("web_search_result", WebSearchCard)
```

`WebSearchCard` 实现 `ToolRendererProps`（`{ toolCall, onElicitationSubmit,
submittedAnswers, isStreaming }`）签名即可，`toolCall.rendererHint` 由后端
在 `TOOL_CALL_START` 事件里通过 `toolCallName` 决定（reducer 的
`defaultRendererHint` 只认识 `code_execution`/`request_user_input`，其余一律
`"default"`——想要更细的路由，在你的后端下发 `chat.status`/自定义字段，或者
直接扩展 `reducer.ts` 里的 `defaultRendererHint` 函数）。

### 加一个新的声明式 spec 组件

```tsx
specRegistry.register("my_widget", MyWidget)
```

后端下发：

```json
{"type":"CUSTOM","name":"chat.ui_spec","value":{"id":"s1","type":"my_widget","schema":{"foo":"bar"}}}
```

`MyWidget` 收到 `{ node: { component: "my_widget", props: { foo: "bar" } }, onAction }`。
想要更复杂的嵌套结构，`schema` 直接写成 `{ component: "...", props: {...},
children: [...] }` 形状，`SpecRenderer` 会识别成"已经是内部节点"直接用
（见 `spec-renderer.tsx` 的 `normalizeToNode`）。

### 想接 A2UI / MCP-UI 这类外部 Generative UI 标准

本 SDK 的 `SpecRenderer` 只做了"默认约定"这一层归一化，没有搬 Vela 的
adapter 管线。参考
`D:\workspace\vela-frontend-components\packages\agent-react-ui\src\adapters\`
（`UISpecAdapter.ts` / `A2UIAdapter.ts` / `McpUiHost.tsx`）加一层
`normalizeToNode` 之前的 adapter 归一化。

---

## 5. 裁剪清单

相比 Vela 全量实现，以下能力**没有**搬进这个最小 SDK，需要时去
`D:\workspace\vela-frontend-components` 对应源码参考：

| 能力 | Vela 源码位置 | 备注 |
|---|---|---|
| 产物画布（可编辑文档、6 种渲染器、版本历史） | `agent-react-ui/src/components/ArtifactCanvas.tsx`、`artifact-renderers/*` | 本 SDK 只保留了产物的数据追踪（`artifacts` 字段 + 简单链接展示），没有画布 UI |
| 声明式图表 | `agent-react-charts/*` | `vela_chart`/`vela_dashboard` spec 组件，按第 4 节"加一个新的声明式 spec 组件"的模式接 |
| MCP-UI 沙箱 iframe | `agent-react-ui/src/adapters/McpUiHost.tsx` | |
| 深度研究 / 子代理时间线（`vela.research.*` / `vela.subrun.*`） | `agent-runtime/src/reducer.ts` 里的 `projectResearchEvent`/`projectSubrunEvent` 及配套类型 | reducer 里这部分逻辑连同类型定义整体没有移植，不是"关了开关"，是真的删了代码 |
| RAG 来源卡（`[doc_N]` 引用）、追问建议 chips | `reducer.ts` 里的 `RETRIEVED_CONTEXT`/`FOLLOW_UPS` 分支、`MarkdownWithCitations.tsx` | |
| 回答分支 / 编辑重发 / regenerate | `vela/frontend/apps/web/src/app/(app)/chat/[sessionId]/page.tsx` 里的 `handleRegenerate`/`handleEdit` + `turnsApi.branches` | 这是业务 REST 层的事，不是 SDK 的事 |
| 持久化消息历史渲染（REST turn/message 契约） | `shared/src/types/message.ts`、`MessageBubble.tsx`、`MessageList.tsx` | 本 SDK 只处理"当前 turn 的实时流"，不假设任何消息历史 API 形状——历史怎么存、怎么分页、怎么渲染完全是你项目的事 |
| debug 模式（裸 JSON 视图） | `ToolRenderer.tsx` 里的 `useDebugStore` 分支 | 本 SDK 的 `ToolRenderer` 没有 debug 分支 |

---

## 6. 不要动的地方

`reducer.ts` 里以下几处是生产环境踩过坑才加的，改之前先理解为什么存在：

1. **seq 幂等丢弃**（`agent-runtime.ts` 的 `_apply`）：
   `event.seq < state.lastSeq` 直接丢弃。断线重连时后端可能重发部分事件，
   没有这行会导致内容重复。

2. **取消不算错误**（`reducer.ts` 的 `RUN_ERROR` 分支）：
   `code === ChatErrorCode.CANCELLED || code === "ABORT_ERROR"` 时收敛到
   `cancelled` 相位、`error: null`。去掉这个特判会导致用户主动点"停止"时
   弹出一个刺眼的错误提示。

3. **流结束三重收敛**（`_finalizeOnStreamEnd` / `finalizeRunState` /
   `useAgentChat.startStream` 的 `.then()` 兜底分支）：
   后端理论上总会发 `RUN_FINISHED`/`RUN_ERROR` 再关流，但网络截断、代理
   缓冲、seq 竞争都可能导致这个事件"没到"。三层兜底保证无论如何 UI 不会
   永远停在"生成中"。删掉任何一层都可能在小概率场景下让界面转圈转不停。

4. **`RUN_STARTED` 是唯一会整体重置 `RunState` 的事件**：其余事件都是
   `{ ...state, ...变化 }` 增量更新。如果你要加新的事件类型，遵循这个约定，
   不要在别的事件分支里做全量重置。
