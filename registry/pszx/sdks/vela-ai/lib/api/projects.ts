import type { VelaRequestClient } from "./client";
import type {
  CreateProjectRequest,
  ProjectListResponse,
  ProjectResponse,
  UpdateProjectRequest,
} from "./types";

export class ProjectsApi {
  constructor(private readonly client: VelaRequestClient) {}

  create(data: CreateProjectRequest): Promise<ProjectResponse> {
    return this.client.request("projects", { method: "POST", body: data });
  }

  list(): Promise<ProjectListResponse> {
    return this.client.request("projects", { method: "GET" });
  }

  get(projectId: string): Promise<ProjectResponse> {
    return this.client.request(`projects/${encodeURIComponent(projectId)}`, { method: "GET" });
  }

  update(projectId: string, data: UpdateProjectRequest): Promise<ProjectResponse> {
    return this.client.request(`projects/${encodeURIComponent(projectId)}`, { method: "PATCH", body: data });
  }

  async delete(projectId: string): Promise<void> {
    await this.client.request(`projects/${encodeURIComponent(projectId)}`, { method: "DELETE" });
  }
}
