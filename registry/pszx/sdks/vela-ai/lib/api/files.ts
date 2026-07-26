import type { VelaRequestClient } from "./client";
import type { FileListResponse, FileResponse, FileUrlResponse } from "./types";

export class FilesApi {
  constructor(protected readonly client: VelaRequestClient) {}

  upload(file: File): Promise<FileResponse> {
    return this.client.upload("files", file);
  }

  list(params?: { cursor?: string; limit?: number }): Promise<FileListResponse> {
    return this.client.request("files", { method: "GET", query: params });
  }

  get(fileId: string): Promise<FileResponse> {
    return this.client.request(`files/${encodeURIComponent(fileId)}`, { method: "GET" });
  }

  getDownloadUrl(fileId: string): string {
    return `${this.client.baseUrl ?? ""}/files/${encodeURIComponent(fileId)}/download`;
  }

  getUrl(fileId: string): Promise<FileUrlResponse> {
    return this.client.request(`files/${encodeURIComponent(fileId)}/url`, { method: "GET" });
  }

  async delete(fileId: string): Promise<void> {
    await this.client.request(`files/${encodeURIComponent(fileId)}`, { method: "DELETE" });
  }
}

export class ProjectFilesApi {
  constructor(private readonly client: VelaRequestClient) {}

  uploadToProject(projectId: string, file: File): Promise<FileResponse> {
    return this.client.upload(`projects/${encodeURIComponent(projectId)}/files`, file);
  }

  listProject(projectId: string): Promise<FileListResponse> {
    return this.client.request(`projects/${encodeURIComponent(projectId)}/files`, { method: "GET" });
  }

  async removeFromProject(projectId: string, fileId: string): Promise<void> {
    await this.client.request(
      `projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}`,
      { method: "DELETE" },
    );
  }

  // 与旧 @vela/shared API 保持一致的别名。
  upload(projectId: string, file: File): Promise<FileResponse> {
    return this.uploadToProject(projectId, file);
  }

  list(projectId: string): Promise<FileListResponse> {
    return this.listProject(projectId);
  }

  remove(projectId: string, fileId: string): Promise<void> {
    return this.removeFromProject(projectId, fileId);
  }
}
