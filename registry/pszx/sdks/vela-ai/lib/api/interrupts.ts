import type { VelaRequestClient } from "./client";
import type {
  PendingInterruptListResponse,
  ResumeInterruptRequest,
  TurnResponse,
} from "./types";

export class InterruptsApi {
  constructor(private readonly client: VelaRequestClient) {}

  listPending(sessionId: string): Promise<PendingInterruptListResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}/interrupts`, { method: "GET" });
  }

  resume(sessionId: string, interruptId: string, body: ResumeInterruptRequest): Promise<TurnResponse> {
    return this.client.request(
      `sessions/${encodeURIComponent(sessionId)}/interrupts/${encodeURIComponent(interruptId)}/resume`,
      { method: "POST", body },
    );
  }
}
