import {
  AgentRuntime,
  NO_RECONNECT_POLICY,
  VelaAiClient,
} from "../index";
import type { RunState } from "../index";

const API_BASE_URL = (
  process.env.VELA_API_BASE_URL ?? "http://10.2.13.223:5212/api/v4/agent"
).replace(/\/+$/, "");
const ACCESS_TOKEN = process.env.VELA_ACCESS_TOKEN;
const MODEL_ID = process.env.VELA_MODEL_ID;
const AGENT_APP_SLUG = process.env.VELA_AGENT_APP_SLUG;

if (!ACCESS_TOKEN) {
  throw new Error("缺少 VELA_ACCESS_TOKEN，请先设置后再运行冒烟测试。");
}

function debug(message: string): void {
  console.log(`[Vela AI 调试] ${new Date().toISOString()} ${message}`);
}

function hideTicket(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.searchParams.has("ticket")) parsed.searchParams.set("ticket", "***");
    return parsed.toString();
  } catch {
    return url.replace(/([?&]ticket=)[^&]+/i, "$1***");
  }
}

async function businessFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = init?.method ?? "GET";
  debug(`发起请求：${method} ${hideTicket(String(input))}`);
  const headers = new Headers(init?.headers);
  headers.set("Accept", headers.get("Accept") ?? "application/json");
  headers.set("Authorization", `Bearer ${ACCESS_TOKEN}`);
  if (init?.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(input, { ...init, headers });
  debug(`收到响应：${method} ${hideTicket(String(input))} -> HTTP ${response.status}`);
  return response;
}

function getText(state: RunState): string {
  return state.contentBlocks
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("");
}

const client = new VelaAiClient({
  baseUrl: API_BASE_URL,
  fetch: businessFetch,
});

debug(`开始 SDK 冒烟测试，API base URL：${API_BASE_URL}`);
const agentConfig = await client.getConfig();
if (!agentConfig.public_base_url) {
  throw new Error(`Agent 配置缺少 public_base_url：${JSON.stringify(agentConfig)}`);
}
debug(`Agent 配置读取成功：SSE 地址=${agentConfig.public_base_url}`);

const session = await client.sessions.create({
  title: "Vela AI SDK smoke test",
  ...(MODEL_ID ? { selected_model_id: MODEL_ID } : {}),
  ...(AGENT_APP_SLUG ? { agent_app_slug: AGENT_APP_SLUG } : {}),
});
debug(`会话创建成功：sessionId=${session.id}`);

const turn = await client.turns.submitMessage(session.id, {
  content: process.env.VELA_TEST_PROMPT ?? "Please introduce yourself in one sentence.",
  mode: "chat",
});
if (!turn.id) {
  throw new Error(`消息接口响应缺少 turn id：${JSON.stringify(turn)}`);
}
debug(`消息提交成功：turnId=${turn.id}`);

console.log(`sessionId: ${session.id}`);
console.log(`turnId: ${turn.id}`);
console.log(`stream: ${agentConfig.public_base_url}/sessions/${session.id}/turns/${turn.id}/stream`);

const runtime = new AgentRuntime({
  getStreamUrl: async (sessionId, turnId) => {
    debug(`准备通过 VelaAiClient 申请流式 ticket：sessionId=${sessionId}, turnId=${turnId}`);
    const url = await client.getStreamUrl(sessionId, turnId);
    debug(`流式连接地址已生成：${hideTicket(url)}`);
    return url;
  },
  // token 由 businessFetch 统一注入，runtime 不再维护另一套 token 来源。
  getAuthToken: () => null,
  getCapabilitiesUrl: () => client.getCapabilitiesUrl(),
  fetch: client.fetchWithDefaults,
  reconnect: NO_RECONNECT_POLICY,
});

let previousPhase = runtime.state.phase;
debug(`SDK Runtime 已创建，初始状态：${previousPhase}`);
runtime.onState((state) => {
  if (state.phase !== previousPhase) {
    debug(`运行状态变化：${previousPhase} -> ${state.phase}，seq=${state.lastSeq}`);
    previousPhase = state.phase;
  }
});

debug("开始通过 AgentRuntime 连接 AG-UI SSE 流");
await runtime.connect(session.id, turn.id);
debug("AgentRuntime.connect 已返回，开始检查最终状态");

const finalState = runtime.state;
const text = getText(finalState);
console.log(`最终状态：${finalState.phase}`);
console.log(`最后事件序号：${finalState.lastSeq}`);
console.log(`最终文本：${text || "<无文本内容>"}`);
console.log(`工具调用数量：${Object.keys(finalState.toolCalls).length}`);
console.log(`产物数量：${Object.keys(finalState.artifacts).length}`);

if (finalState.phase === "failed") {
  debug(`SDK 运行失败：${finalState.error?.message ?? "<无错误详情>"}`);
  throw new Error(finalState.error?.message ?? "Vela AI stream failed");
}

if (!["completed", "waiting_input", "cancelled"].includes(finalState.phase)) {
  debug(`检测到非预期终态：${finalState.phase}`);
  throw new Error(`Unexpected final phase: ${finalState.phase}`);
}

debug("Vela AI SDK 后端连接冒烟测试完成");
