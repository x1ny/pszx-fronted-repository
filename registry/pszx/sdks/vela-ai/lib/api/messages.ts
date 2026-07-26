import type { VelaRequestClient } from "./client";
import type { MessageListResponse } from "./types";

export class MessagesApi {
  constructor(private readonly client: VelaRequestClient) {}

  list(sessionId: string): Promise<MessageListResponse> {
    return this.client.request(`sessions/${encodeURIComponent(sessionId)}/messages`, { method: "GET" });
  }

  getSessionMessages(sessionId: string): Promise<MessageListResponse> {
    return this.list(sessionId);
  }
}
