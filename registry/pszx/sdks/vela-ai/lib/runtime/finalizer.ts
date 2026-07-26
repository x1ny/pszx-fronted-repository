import type { RunState } from "../protocol/index";

/**
 * Stream finalization: when a connection drops unexpectedly, auto-close any
 * open content blocks and tool calls so the UI never hangs in a streaming state.
 */
export function finalizeRunState(state: RunState): RunState {
  let next = state;

  const hasOpenBlocks = state.contentBlocks.some((b) => b.open);
  if (hasOpenBlocks) {
    next = {
      ...next,
      contentBlocks: next.contentBlocks.map((b) =>
        b.open ? { ...b, open: false } : b,
      ),
    };
  }

  const openToolCalls = Object.values(state.toolCalls).filter((tc) => tc.open);
  if (openToolCalls.length > 0) {
    const toolCalls = { ...next.toolCalls };
    for (const tc of openToolCalls) {
      toolCalls[tc.id] = {
        ...tc,
        open: false,
        phase: "error",
        outputSummary: "连接中断，工具执行结果未知",
      };
    }
    next = { ...next, toolCalls };
  }

  return next;
}
