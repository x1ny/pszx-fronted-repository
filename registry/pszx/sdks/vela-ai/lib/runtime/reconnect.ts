export interface ReconnectPolicy {
  shouldRetry(attempt: number, error: unknown): boolean;
  delayMs(attempt: number): number;
}

export const NO_RECONNECT_POLICY: ReconnectPolicy = {
  shouldRetry: () => false,
  delayMs: () => 0,
};

// 默认不自动重连。网络抖动场景需要重连时，由业务方显式传入策略。
export const DEFAULT_RECONNECT_POLICY: ReconnectPolicy = NO_RECONNECT_POLICY;
