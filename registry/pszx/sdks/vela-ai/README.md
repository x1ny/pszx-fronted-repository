# Vela AI SDK

Vela AI SDK 是一套以源码分发的 AG-UI 对话 SDK。目标项目通过 shadcn registry 安装它，源码会落到目标项目的 `sdks/vela-ai`，可以继续按业务修改。

## 分层

- `lib/api`：统一 REST API 客户端。包含 sessions、turns、messages、interrupts、artifacts、files、models、mcpServers 和 projects。
- `lib/protocol`：Vela 自定义事件、AG-UI 事件映射和公开运行状态类型。
- `lib/runtime`：基于 `@ag-ui/client` 的 SSE 消费、断线重连、事件 reducer 和 stream ticket 连接。
- `lib/headless`：基于 TanStack Query 的 `useVelaChat` 和可选的 `VelaQueryProvider`。
- `lib/react-ui`：三个业务组件：`VelaSessionList`、`VelaMessages`、`VelaChatComposer`。

标准 UI 源码不复制进 SDK。registry 会通过 `registryDependencies` 安装 AI Elements 的 Message/PromptInput、shadcn MessageScroller 和 Button，目标项目可以继续修改这些源码。

## 最小接入

```tsx
import {
  VelaAiClient,
  VelaQueryProvider,
  useVelaChat,
} from "@/sdks/vela-ai";
import {
  VelaChatComposer,
  VelaMessages,
} from "@/sdks/vela-ai/lib/react-ui";

const client = new VelaAiClient({
  baseUrl: "/api/v4/agent",
  // 可选：业务项目在这里注入鉴权、租户、代理和 token 刷新逻辑。
  fetch: businessFetch,
});

function Chat() {
  const chat = useVelaChat({ client });

  return (
    <div className="flex h-full flex-col">
      <VelaMessages messages={chat.messages} streamingMessage={chat.streamingMessage} className="flex-1" />
      <VelaChatComposer onSubmit={chat.sendMessage} onStop={chat.stop} isStreaming={chat.isStreaming} />
    </div>
  );
}

export function ChatPage() {
  return (
    <VelaQueryProvider>
      <Chat />
    </VelaQueryProvider>
  );
}
```

如果项目已经有 `QueryClientProvider`，不需要重复使用 `VelaQueryProvider`。

## fetch 注入约定

`fetch` 是 `VelaAiClient` 的实例配置，不是全局配置。默认使用原生 `fetch`。业务 fetch 负责认证、刷新 token、租户 headers、代理和错误上报；SDK 负责 URL 拼接、JSON、API 错误、stream ticket、SSE 和状态管理。

```ts
const client = new VelaAiClient({
  baseUrl: import.meta.env.VITE_VELA_AGENT_URL,
  fetch: async (input, init) => {
    const token = await getAccessToken();
    return fetch(input, {
      ...init,
      headers: {
        ...Object.fromEntries(new Headers(init?.headers)),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  },
});
```

SDK 会将同一个业务 fetch 传给 REST 和 AG-UI runtime；`client.fetchWithDefaults` 还会补充 client 级 `headers` 和 `credentials`。

## 分发

```powershell
pnpm dlx shadcn@latest add http://your-registry/r/vela-ai.json
```

安装前请确保目标项目已经完成 shadcn 初始化，并配置了 `@/*` alias。安装时会同时解析 registryDependencies；这些标准组件会进入目标项目的组件目录，Vela 自己的源码进入 `sdks/vela-ai`。

更完整的后端接口约定、流式 ticket 和接入顺序见 [docs/integration.md](docs/integration.md)。

## 本地 Playground

SDK 内置了一个只用于开发验证的页面，位置是 `playground`。它不属于 registry 文件列表，不会被分发到其他项目。

```powershell
cd registry/pszx/sdks/vela-ai/playground
Copy-Item .env.example .env.local
# 编辑 .env.local，填写 VITE_VELA_ACCESS_TOKEN
bun run dev
```

页面中的 shadcn 和 AI Elements 源码位于 `playground/src/components`，可以直接修改；正式分发仍只使用 SDK 自身的 `lib/react-ui` 和 registryDependencies。
