import type { VelaRequestClient } from "./client";
import type {
  CreateSessionRequest,
  SessionListResponse,
  SessionResponse,
  ShareResponse,
  UpdateSessionRequest,
} from "./types";

export class SessionsApi {
  constructor(private readonly client: VelaRequestClient) {}

  create(data: CreateSessionRequest): Promise<SessionResponse> {
    return this.client.request("sessions", { method: "POST", body: data });
  }

  list(params?: { cursor?: string; limit?: number; projectId?: string }): Promise<SessionListResponse> {
    return this.client.request("sessions", {
      method: "GET",
      query: { cursor: params?.cursor, limit: params?.limit, project_id: params?.projectId },
    });
  }

  get(sessionId: string): Promise<SessionResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}`, { method: "GET" });
  }

  update(sessionId: string, data: UpdateSessionRequest): Promise<SessionResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}`, { method: "PATCH", body: data });
  }

  async delete(sessionId: string): Promise<void> {
    await this.client.request(`sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
  }

  createShare(sessionId: string): Promise<ShareResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}/share`, { method: "POST" });
  }

  async revokeShare(sessionId: string): Promise<void> {
    await this.client.request(`sessions/${encodeURIComponent(sessionId)}/share`, { method: "DELETE" });
  }
}
