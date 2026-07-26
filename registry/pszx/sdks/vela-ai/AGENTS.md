# Vela AI SDK 开发约束

## 核心约束

- 保持 AG-UI 事件名称和字段结构兼容。
- 保持 `RunState` 和 reducer 的事件到状态映射兼容。
- SSE 必须使用 `fetch` + `ReadableStream`，不能改成 `EventSource`，因为请求需要支持业务 fetch、鉴权和 `Last-Event-ID`。
- 每次重连都必须重新获取 stream URL/ticket，并保留 `Last-Event-ID`。
- `cancelled` 是正常的终止状态，不应当作为普通错误展示。

## 分层约束

- `api` 只处理 REST、JSON、multipart、错误和 stream ticket。
- `runtime` 只处理 AG-UI SSE、reducer、重连和最终状态收敛。
- `headless` 负责 TanStack Query 与 runtime 的组合，不承载具体视觉。
- `react-ui` 只组合目标项目通过 registryDependencies 安装的 shadcn/AI Elements 组件，不在 SDK 内复制标准 UI 源码。

## fetch 约束

- `VelaAiClient` 的 `fetch` 是实例级配置，默认使用原生 fetch。
- 不要添加全局 `setFetch` 或模块级业务 token 状态。
- API 和 runtime 必须复用同一个业务 fetch；业务 fetch 负责认证、token 刷新、租户和代理。

## 修改前检查

先阅读 `docs/integration.md`。除非明确修复协议或 runtime bug，不要重写已经验证过的 `protocol` 和 `runtime` 内核。
