/**
 * 凭据解析行为：getStreamUrl / getAuthToken 每次连接都重新调用，且支持异步。
 *
 * 背景：身份联邦的流票据是一次性的（服务端 getdel 消费），重连必须现领新票。
 * 早期这两个回调是同步签名，导致重连只能复用已消费的票 → 全部 401 → 重试耗尽。
 */

import { describe, expect, it, vi } from 'vitest';

import { AgentRuntime } from './runtime';
import { NO_RECONNECT_POLICY } from './reconnect';
import { VelaAgent } from './vela-agent';

/** 只接管底层 HTTP 调用，保留 VelaAgent 的凭据解析逻辑。 */
function stubHttpRun(runtime: AgentRuntime, impl: () => Promise<unknown>) {
  const agent = (runtime as unknown as { agent: VelaAgent }).agent;
  return vi.spyOn(agent, 'runAgent').mockImplementation(impl as never);
}

describe('AgentRuntime 凭据解析', () => {
  it('await 异步 getStreamUrl，不把 Promise 当成地址', async () => {
    const getStreamUrl = vi.fn(async () => 'https://vela.test/stream?ticket=t1');
    const runtime = new AgentRuntime({ getStreamUrl, getAuthToken: () => null });
    const runAgent = stubHttpRun(runtime, async () => undefined);

    await runtime.connect('sess_1', 'turn_1');

    expect(getStreamUrl).toHaveBeenCalledWith('sess_1', 'turn_1');
    expect(getStreamUrl).toHaveBeenCalledOnce();
    expect(runAgent).toHaveBeenCalledOnce();
  });

  it('异步 getStreamUrl 解析出空串时按缺地址处理', async () => {
    // 同步实现下 Promise 恒真，空地址守卫会失效——这条用例钉住 await 没被去掉。
    const runtime = new AgentRuntime({
      getStreamUrl: async () => '',
      getAuthToken: () => null,
      reconnect: NO_RECONNECT_POLICY,
    });
    const runAgent = stubHttpRun(runtime, async () => undefined);

    await runtime.connect('sess_1', 'turn_1');

    expect(runAgent).not.toHaveBeenCalled();
    expect(runtime.state.phase).toBe('failed');
    expect(runtime.state.error?.message).toContain('Missing stream URL');
  });

  it('每次重连都重新取凭据——一次性票据不会被复用', async () => {
    let issued = 0;
    const getStreamUrl = vi.fn(async () => `https://vela.test/stream?ticket=t${++issued}`);
    const runtime = new AgentRuntime({
      getStreamUrl,
      getAuthToken: () => null,
      // 前两次失败后放弃，共产生 3 次连接尝试
      reconnect: { shouldRetry: (attempt) => attempt < 2, delayMs: () => 0 },
    });
    stubHttpRun(runtime, async () => {
      throw new Error('stream dropped');
    });

    await runtime.connect('sess_1', 'turn_1');

    expect(getStreamUrl).toHaveBeenCalledTimes(3);
    const tickets = getStreamUrl.mock.results.map((r) => r.value);
    const resolved = await Promise.all(tickets as Promise<string>[]);
    expect(new Set(resolved).size).toBe(3); // 三次拿到三张不同的票
  });

  it('同步回调仍然可用（向后兼容）', async () => {
    const getStreamUrl = vi.fn(() => 'https://vela.test/stream');
    const getAuthToken = vi.fn(() => 'jwt-token');
    const runtime = new AgentRuntime({ getStreamUrl, getAuthToken });
    stubHttpRun(runtime, async () => undefined);

    await runtime.connect('sess_1', 'turn_1');

    expect(getStreamUrl).toHaveBeenCalledOnce();
  });
});

describe('VelaAgent 请求构造', () => {
  function makeAgent(overrides: Partial<ConstructorParameters<typeof VelaAgent>[0]> = {}) {
    const agent = new VelaAgent({
      getStreamUrl: async () => 'https://vela.test/stream?ticket=t1',
      getAuthToken: async () => 'async-token',
      ...overrides,
    });
    vi.spyOn(agent, 'runAgent').mockResolvedValue(undefined as never);
    return agent;
  }

  it('把 await 后的地址与 token 落到请求上，而不是 Promise', async () => {
    const agent = makeAgent();

    await agent.runVelaTurn({ sessionId: 'sess_1', turnId: 'turn_1', lastEventId: 12 });

    expect(agent.url).toBe('https://vela.test/stream?ticket=t1');
    expect(agent.headers.Authorization).toBe('Bearer async-token');
    expect(agent.headers['Last-Event-ID']).toBe('12');
  });

  it('token 为 null 时不带 Authorization（票据走 URL 的场景）', async () => {
    const agent = makeAgent({ getAuthToken: async () => null });

    await agent.runVelaTurn({ sessionId: 'sess_1', turnId: 'turn_1' });

    expect(agent.headers.Authorization).toBeUndefined();
    expect(agent.headers['Last-Event-ID']).toBeUndefined();
  });
});
