import { createIdempotencyKey } from "./client";
import type { VelaRequestClient } from "./client";
import type {
  BranchListResponse,
  ContinueTurnRequest,
  EditTurnRequest,
  RegenerateTurnRequest,
  ResumeTurnRequest,
  SubmitMessageRequest,
  SwitchBranchRequest,
  TurnListResponse,
  TurnResponse,
} from "./types";

export class TurnsApi {
  constructor(private readonly client: VelaRequestClient) {}

  submitMessage(sessionId: string, data: SubmitMessageRequest): Promise<TurnResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}/messages`, {
      method: "POST",
      body: { ...data, idempotency_key: data.idempotency_key ?? createIdempotencyKey() },
    });
  }

  list(sessionId: string, params?: { cursor?: string; limit?: number }): Promise<TurnListResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}/turns`, {
      method: "GET",
      query: params,
    });
  }

  cancel(sessionId: string, turnId: string): Promise<TurnResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}/turns/${encodeURIComponent(turnId)}/cancel`, {
      method: "POST",
    });
  }

  edit(sessionId: string, turnId: string, data: EditTurnRequest): Promise<TurnResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}/turns/${encodeURIComponent(turnId)}`, {
      method: "PATCH",
      body: { ...data, idempotency_key: data.idempotency_key ?? createIdempotencyKey() },
    });
  }

  resume(sessionId: string, turnId: string, data: ResumeTurnRequest): Promise<TurnResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}/turns/${encodeURIComponent(turnId)}/resume`, {
      method: "POST",
      body: data,
    });
  }

  continueTurn(sessionId: string, turnId: string, data: ContinueTurnRequest = {}): Promise<TurnResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}/turns/${encodeURIComponent(turnId)}/continue`, {
      method: "POST",
      body: { ...data, idempotency_key: data.idempotency_key ?? createIdempotencyKey() },
    });
  }

  regenerate(sessionId: string, turnId: string, data: RegenerateTurnRequest = {}): Promise<TurnResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}/turns/${encodeURIComponent(turnId)}/regenerate`, {
      method: "POST",
      body: { ...data, idempotency_key: data.idempotency_key ?? createIdempotencyKey() },
    });
  }

  listBranches(sessionId: string, turnId: string): Promise<BranchListResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}/turns/${encodeURIComponent(turnId)}/branches`, {
      method: "GET",
    });
  }

  async switchBranch(sessionId: string, data: SwitchBranchRequest): Promise<void> {
    await this.client.request(`sessions/${encodeURIComponent(sessionId)}/branch`, { method: "POST", body: data });
  }
}
