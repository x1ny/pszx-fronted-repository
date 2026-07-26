import type { RunState } from "../protocol";
import type {
  CreateSessionRequest,
  MessageResponse,
  SessionResponse,
  SubmitMessageRequest,
  TurnResponse,
} from "../api";

export interface VelaChatSendOptions extends Omit<SubmitMessageRequest, "content"> {}

export interface VelaChatMessage extends MessageResponse {
  id: string;
}

export interface UseVelaChatOptions {
  client: import("../api").VelaAiClient;
  /** 受控会话 id；不传时由 hook 内部通过 selectSession 管理。 */
  sessionId?: string | null;
  projectId?: string;
  agentAppSlug?: string;
  enabled?: boolean;
}

export interface UseVelaChatResult {
  sessionId: string | null;
  session: SessionResponse | undefined;
  sessions: SessionResponse[];
  messages: VelaChatMessage[];
  streamingMessage: VelaChatMessage | null;
  runState: RunState;
  isStreaming: boolean;
  isLoadingSessions: boolean;
  isLoadingMessages: boolean;
  isSending: boolean;
  error: Error | null;
  selectSession(sessionId: string | null): void;
  createSession(input?: Partial<CreateSessionRequest>): Promise<SessionResponse>;
  deleteSession(sessionId: string): Promise<void>;
  sendMessage(content: string, options?: VelaChatSendOptions): Promise<TurnResponse>;
  stop(): void;
  refetchMessages(): Promise<unknown>;
}
