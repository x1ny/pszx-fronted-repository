import type { VelaRequestClient } from "./client";
import type {
  ArtifactContentResponse,
  ArtifactUrlResponse,
  ArtifactVersionsResponse,
  SubmitArtifactEditRequest,
  SubmitArtifactEditResponse,
} from "./types";

export class ArtifactsApi {
  constructor(private readonly client: VelaRequestClient) {}

  getUrl(artifactId: string, expiresIn?: number): Promise<ArtifactUrlResponse> {
    return this.client.request(`artifacts/${encodeURIComponent(artifactId)}/url`, {
      method: "GET",
      query: { expires_in: expiresIn },
    });
  }

  listVersions(artifactGroupId: string): Promise<ArtifactVersionsResponse> {
    return this.client.request(`artifacts/${encodeURIComponent(artifactGroupId)}/versions`, { method: "GET" });
  }

  getContent(artifactId: string): Promise<ArtifactContentResponse> {
    return this.client.request(`artifacts/${encodeURIComponent(artifactId)}`, { method: "GET" });
  }

  submitEdit(artifactId: string, body: SubmitArtifactEditRequest): Promise<SubmitArtifactEditResponse> {
    return this.client.request(`artifacts/${encodeURIComponent(artifactId)}/edit`, { method: "POST", body });
  }
}
