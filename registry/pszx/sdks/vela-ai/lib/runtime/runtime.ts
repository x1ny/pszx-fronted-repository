import {
  INITIAL_RUN_STATE,
  EventType,
} from "../protocol/index";
import type { AgentEvent, RunState, RunPhase } from "../protocol/index";
import type { AgentSubscriber, BaseEvent } from "@ag-ui/client";
import { agentRunReducer } from "./reducer";
import { finalizeRunState } from "./finalizer";
import { DEFAULT_RECONNECT_POLICY } from "./reconnect";
import type { ReconnectPolicy } from "./reconnect";
import { VelaAgent } from "./vela-agent";
import type { VelaFetch } from "../api/client";

export type StateListener = (state: RunState) => void;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** turn 已结束、不应再视为"生成中"的相位。 */
const TERMINAL_PHASES = new Set<RunPhase>([
  "completed",
  "failed",
  "cancelled",
  "waiting_input",
]);

export interface AgentRuntimeOptions {
  /**
   * 返回本次连接使用的流地址。**每次连接以及每次重连都会重新调用**，所以凭据是
   * 一次性的（如身份联邦的流票据）时，在这里现取即可——返回 Promise 会被 await。
   */
  getStreamUrl(sessionId: string, turnId: string): string | Promise<string>;
  /** 同 getStreamUrl，每次连接重新调用；返回 Promise 会被 await。 */
  getAuthToken(): string | null | Promise<string | null>;
  getCapabilitiesUrl?: () => string;
  /** 与 API 层使用同一个 fetch；业务项目可在这里统一处理鉴权和代理。 */
  fetch?: VelaFetch;
  reconnect?: ReconnectPolicy;
}

export class AgentRuntime {
  private abort: AbortController | null = null;
  private _state: RunState = { ...INITIAL_RUN_STATE };
  private _listeners = new Set<StateListener>();
  private readonly agent: VelaAgent;

  constructor(private opts: AgentRuntimeOptions) {
    this.agent = new VelaAgent({
      getStreamUrl: opts.getStreamUrl,
      getAuthToken: opts.getAuthToken,
      getCapabilitiesUrl: opts.getCapabilitiesUrl,
      fetch: opts.fetch,
    });
  }

  get state(): RunState {
    return this._state;
  }

  // ── Public API ──────────────────────────────────────

  onState(listener: StateListener): () => void {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  async connect(sessionId: string, turnId: string): Promise<void> {
    this.disconnect();
    this.agent.setMessages([]);
    this.agent.setState({});
        this._state = {
      ...INITIAL_RUN_STATE,
      runId: turnId,
      phase: "building",
      phaseLabel: "请求已提交，等待流式响应",
      lastEventAt: Date.now(),
    };
    this._notify();
    const abort = new AbortController();
    this.abort = abort;
    await this._streamLoop(sessionId, turnId, abort);
  }

  disconnect(): void {
    this.abort?.abort();
    this.abort = null;
  }

  // ── Internals ───────────────────────────────────────

  private _notify(): void {
    for (const fn of this._listeners) fn(this._state);
  }

  /**
   * SSE 流正常结束（服务端关闭连接）后的收敛。后端只会在发出 RUN_FINISHED /
   * RUN_ERROR 后才关流，但终止事件可能因 seq 竞争、网络截断或代理缓冲而没有被
   * reducer 应用到——此时 phase 仍停在 building/calling/streaming/executing。
   * 若不收敛，useAgentRun 在 connect() resolve 时三个回调分支都不命中，UI 会永远
   * 停在"生成中"，只有刷新走重连快照才恢复。这里兜底：关闭所有仍 open 的内容块 /
   * 工具调用，并把相位收敛到 completed，保证流结束即收尾。
   */
  private _finalizeOnStreamEnd(): void {
    if (TERMINAL_PHASES.has(this._state.phase)) return;

    const contentBlocks = this._state.contentBlocks.some((b) => b.open)
      ? this._state.contentBlocks.map((b) => (b.open ? { ...b, open: false } : b))
      : this._state.contentBlocks;

    let toolCalls = this._state.toolCalls;
    const openIds = Object.values(toolCalls).filter((tc) => tc.open).map((tc) => tc.id);
    if (openIds.length > 0) {
      toolCalls = { ...toolCalls };
      for (const id of openIds) {
        toolCalls[id] = {
          ...toolCalls[id],
          open: false,
          phase: "completed",
          outputSummary: toolCalls[id].outputSummary ?? "",
        };
      }
    }

    this._state = {
      ...this._state,
      contentBlocks,
      toolCalls,
      phase: "completed",
      lastEventAt: Date.now(),
    };
    this._notify();
  }

  private _apply(event: AgentEvent): void {
    if (typeof event.seq === "number" && event.seq >= 0 && event.seq < this._state.lastSeq) return;
    this._state = agentRunReducer(this._state, event);
    this._notify();
  }

  private async _streamLoop(
    sessionId: string,
    turnId: string,
    abort: AbortController,
  ): Promise<void> {
    const policy = this.opts.reconnect ?? DEFAULT_RECONNECT_POLICY;
    let attempt = 0;

    while (!abort.signal.aborted && this.abort === abort) {
      try {
        await this._consume(sessionId, turnId, abort);
        this._finalizeOnStreamEnd();
        return;
      } catch (err) {
        if (abort.signal.aborted || this.abort !== abort) return;

        this._state = finalizeRunState(this._state);
        this._notify();

        if (!policy.shouldRetry(attempt, err)) {
          this._apply({
            type: EventType.RUN_ERROR,
            seq: -1,
            message: String(err),
            code: "connection_lost",
          });
          return;
        }

        await sleep(policy.delayMs(attempt++));
      }
    }
  }

  private async _consume(
    sessionId: string,
    turnId: string,
    abort: AbortController,
  ): Promise<void> {
    // 流地址由 VelaAgent 在每次连接尝试中解析一次。
    // 这样一次性 ticket 不会被 runtime 和 VelaAgent 重复申请。
    const lastSeq = this._state.lastSeq;
    // getStreamUrl 的唯一调用方是 VelaAgent.runVelaTurn，避免一次连接申请两张票。
    await this.agent.runVelaTurn(
      {
        sessionId,
        turnId,
        lastEventId: lastSeq,
        abortController: abort,
      },
      this._createSubscriber(),
    );
  }

  private _createSubscriber(): AgentSubscriber {
    return {
      onEvent: ({ event }: { event: BaseEvent }) => {
        this._apply(toAgentEvent(event, this._state.lastSeq));
      },
    };
  }
}

function toAgentEvent(event: BaseEvent, fallbackSeq: number): AgentEvent {
  const wireEvent = event as unknown as { seq?: unknown };
  const seq = typeof wireEvent.seq === "number"
    ? wireEvent.seq
    : fallbackSeq;
  return { ...(event as Record<string, unknown>), seq } as AgentEvent;
}
