# Vela AI SDK Playground

这是 SDK 的本地预览应用，只用于开发验证，不会进入 `vela-ai.json`。

```powershell
Copy-Item .env.example .env.local
# 编辑 .env.local，填写 VITE_VELA_ACCESS_TOKEN
bun run dev
```

playground 默认通过 Vite 代理访问后端：

```text
浏览器 -> /vela-api -> http://10.2.13.223:5212/api/v4/agent
```

如果后端地址不同，修改 `.env.local` 中的 `VELA_PROXY_TARGET`。浏览器端只请求同源的 `/vela-api`，普通 REST 请求和 SSE 流都会经过代理，因此不需要后端额外开放 CORS。

页面可以测试：

- 会话列表和会话切换
- MessageScroller 滚动行为
- AI Elements Message 的 Markdown/代码渲染
- PromptInput 提交消息和附件上传
- AG-UI 流式输出和 runtime 状态

Token 会被注入浏览器请求，仅建议使用本地测试 Token，不要提交 `.env.local`。
