import type { VelaRequestClient } from "./client";
import type { ModelListResponse } from "./types";

export class ModelsApi {
  constructor(private readonly client: VelaRequestClient) {}

  list(): Promise<ModelListResponse> {
    return this.client.request("models", { method: "GET" });
  }
}
