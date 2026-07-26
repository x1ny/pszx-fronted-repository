import type { VelaRequestClient } from "./client";
import type {
  CreateMcpServerRequest,
  McpServerListResponse,
  McpServerResponse,
  SyncToolsResponse,
  UpdateMcpServerRequest,
} from "./types";

export class McpServersApi {
  constructor(private readonly client: VelaRequestClient) {}

  list(): Promise<McpServerListResponse> {
    return this.client.request("mcp-servers", { method: "GET" });
  }

  create(data: CreateMcpServerRequest): Promise<McpServerResponse> {
    return this.client.request("mcp-servers", { method: "POST", body: data });
  }

  update(id: string, data: UpdateMcpServerRequest): Promise<McpServerResponse> {
    return this.client.request(`mcp-servers/${encodeURIComponent(id)}`, { method: "PATCH", body: data });
  }

  async delete(id: string): Promise<void> {
    await this.client.request(`mcp-servers/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  sync(id: string): Promise<SyncToolsResponse> {
    return this.client.request(`mcp-servers/${encodeURIComponent(id)}/sync`, { method: "POST" });
  }
}
