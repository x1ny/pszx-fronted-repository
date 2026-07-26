# Vela AI SDK 接入说明

## 推荐接入顺序

1. 创建 `VelaAiClient`，只配置后端 base URL 和业务 `fetch`。
2. 使用 `client.sessions.list/create` 获取或创建会话。
3. 使用 `useVelaChat` 选择会话并提交消息。
4. `useVelaChat` 会通过 `client.turns.submitMessage` 创建 turn，再让 `AgentRuntime` 申请 stream ticket 并消费 AG-UI SSE。
5. 使用 `VelaMessages` 展示历史消息和流式 assistant 消息，使用 `VelaChatComposer` 提交输入，使用 `VelaSessionList` 切换会话。

## 后端最低接口

控制面 API 的 base URL 由业务项目配置，例如：

```text
http://host/api/v4/agent
```

SDK 会调用：

```text
GET  /config
GET  /sessions
POST /sessions
GET  /sessions/{session_id}
POST /sessions/{session_id}/messages
GET  /sessions/{session_id}/messages
POST /tickets/stream
```

`POST /tickets/stream` 至少接收：

```json
{
  "session_id": "sess_xxx",
  "turn_id": "turn_xxx"
}
```

返回：

```json
{
  "ticket": "one-time-ticket",
  "expires_in": 60
}
```

`GET /config` 应返回 `public_base_url`。SDK 最终会连接：

```text
{public_base_url}/sessions/{session_id}/turns/{turn_id}/stream?ticket={ticket}
```

## SSE 要求

SSE 必须输出 AG-UI 事件。SDK 使用 `@ag-ui/client` 消费事件，并用 `RunState` 对外提供统一状态。

- SDK 使用 `fetch` + `ReadableStream`，不要在页面中自行使用 `EventSource`。
- 重连会重新申请 stream ticket，并保留 `Last-Event-ID`。
- `cancelled` 是正常终止状态，不应直接展示成普通错误。
- 后端在连接正常结束但没有发送结束事件时，runtime 会关闭未完成 block/tool 并收敛到 `completed`。

## API 与 runtime 的职责边界

`lib/api` 只负责 REST 数据和 URL/ticket 生命周期；`lib/runtime` 只负责 AG-UI 流、事件解析和运行状态；`lib/headless` 负责把两者串成 React 查询和 mutation；`lib/react-ui` 只负责组合目标项目中的 UI 源码。

业务 fetch 负责：

- Authorization、Cookie、租户 headers；
- token 刷新和登录跳转；
- BFF/proxy 转发；
- 业务级请求日志。

SDK 负责：

- API URL、JSON 和 multipart 请求；
- 非 2xx 响应转换为 `VelaApiError`；
- 一次性 stream ticket；
- AG-UI SSE、断线重连和 `Last-Event-ID`；
- TanStack Query 的会话和消息缓存刷新。

## 低层使用方式

不使用 React 时可以直接调用 API 和 runtime：

```ts
const client = new VelaAiClient({ baseUrl, fetch: businessFetch });
const session = await client.sessions.create({ title: "测试会话" });
const turn = await client.turns.submitMessage(session.id, { content: "你好" });

const runtime = new AgentRuntime({
  getStreamUrl: (sessionId, turnId) => client.getStreamUrl(sessionId, turnId),
  getAuthToken: () => null,
  fetch: client.fetchWithDefaults,
});

runtime.onState((state) => console.log(state.phase, state.lastSeq));
await runtime.connect(session.id, turn.id);
```

## 组件依赖

Vela registry item 会声明以下 registryDependencies：

- `@ai-elements/message`：消息气泡和 `MessageResponse`，内部使用 Streamdown 渲染 Markdown；
- `@ai-elements/prompt-input`：输入框、附件和提交按钮；
- `message-scroller`：流式消息滚动、anchor、历史加载位置保持和 jump-to-latest；
- `button`：会话列表按钮。

这些组件的源码会安装到目标项目，不属于 Vela SDK 的内核。目标项目可以直接改动它们的视觉和交互实现。
