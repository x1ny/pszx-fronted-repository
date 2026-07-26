import type {
  AgentClientConfig,
  ApiErrorBody,
  StreamTicketResponse,
} from "./types";
import { ArtifactsApi } from "./artifacts";
import { FilesApi, ProjectFilesApi } from "./files";
import { InterruptsApi } from "./interrupts";
import { McpServersApi } from "./mcp-servers";
import { MessagesApi } from "./messages";
import { ModelsApi } from "./models";
import { ProjectsApi } from "./projects";
import { SessionsApi } from "./sessions";
import { TurnsApi } from "./turns";

export type VelaFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface VelaAiClientOptions {
  /** 例如 https://example.com/api/v4/agent。SDK 不会自行追加 /api/v1。 */
  baseUrl: string;
  /** 可选的流式地址根路径，配置后优先于后端 config 返回的地址。 */
  streamBaseUrl?: string;
  /** 业务项目可在这里注入鉴权、租户、代理和刷新 token 的 fetch。 */
  fetch?: VelaFetch;
  headers?: HeadersInit;
  credentials?: RequestCredentials;
}

export interface VelaRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
}

export class VelaApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(message: string, status: number, body?: ApiErrorBody) {
    super(message);
    this.name = "VelaApiError";
    this.status = status;
    this.code = body?.code;
    this.details = body;
  }
}

export function createIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `vela-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function joinUrl(baseUrl: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${baseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

function withQuery(
  url: string,
  query?: VelaRequestOptions["query"],
): string {
  if (!query) return url;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `${url}${url.includes("?") ? "&" : "?"}${serialized}` : url;
}

async function readResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function toHeaders(value?: HeadersInit): Headers {
  return new Headers(value);
}

export interface VelaRequestClient {
  readonly baseUrl?: string;
  request<T>(path: string, options?: VelaRequestOptions): Promise<T>;
  upload<T>(path: string, file: File, options?: VelaRequestOptions): Promise<T>;
}

export class VelaAiClient implements VelaRequestClient {
  readonly baseUrl: string;
  readonly streamBaseUrl?: string;
  readonly fetch: VelaFetch;
  /** 供 runtime/SSE 使用，保留业务 fetch，同时补上 client 级 headers/credentials。 */
  readonly fetchWithDefaults: VelaFetch;
  readonly credentials?: RequestCredentials;
  readonly defaultHeaders: Headers;
  readonly sessions: SessionsApi;
  readonly turns: TurnsApi;
  readonly messages: MessagesApi;
  readonly interrupts: InterruptsApi;
  readonly artifacts: ArtifactsApi;
  readonly files: FilesApi;
  readonly projectFiles: ProjectFilesApi;
  readonly models: ModelsApi;
  readonly mcpServers: McpServersApi;
  readonly projects: ProjectsApi;

  constructor(options: VelaAiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.streamBaseUrl = options.streamBaseUrl?.replace(/\/+$/, "");
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.credentials = options.credentials;
    this.defaultHeaders = toHeaders(options.headers);
    this.fetchWithDefaults = (input, init = {}) => {
      const headers = new Headers(this.defaultHeaders);
      for (const [key, value] of new Headers(init.headers)) headers.set(key, value);
      return this.fetch(input, {
        ...init,
        credentials: init.credentials ?? this.credentials,
        headers,
      });
    };
    this.sessions = new SessionsApi(this);
    this.turns = new TurnsApi(this);
    this.messages = new MessagesApi(this);
    this.interrupts = new InterruptsApi(this);
    this.artifacts = new ArtifactsApi(this);
    this.files = new FilesApi(this);
    this.projectFiles = new ProjectFilesApi(this);
    this.models = new ModelsApi(this);
    this.mcpServers = new McpServersApi(this);
    this.projects = new ProjectsApi(this);
  }

  async request<T>(path: string, options: VelaRequestOptions = {}): Promise<T> {
    const url = withQuery(joinUrl(this.baseUrl, path), options.query);
    const headers = new Headers(this.defaultHeaders);
    for (const [key, value] of new Headers(options.headers)) headers.set(key, value);

    const bodyIsFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
    if (options.body !== undefined && !bodyIsFormData && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (!headers.has("Accept")) headers.set("Accept", "application/json");

    const response = await this.fetch(url, {
      ...options,
      body: bodyIsFormData
        ? options.body as FormData
        : typeof options.body === "string"
          ? options.body
        : options.body === undefined
          ? undefined
          : JSON.stringify(options.body) as BodyInit,
      credentials: options.credentials ?? this.credentials,
      headers,
    });

    const payload = await readResponseBody(response);
    if (!response.ok) {
      const body = payload && typeof payload === "object" ? payload as ApiErrorBody : undefined;
      const message = body?.message ?? body?.detail ?? (typeof payload === "string" ? payload : response.statusText);
      throw new VelaApiError(message || `Vela API request failed: ${response.status}`, response.status, body);
    }

    return payload as T;
  }

  async upload<T>(path: string, file: File, options: VelaRequestOptions = {}): Promise<T> {
    const form = new FormData();
    form.append("file", file);
    return this.request<T>(path, { ...options, method: options.method ?? "POST", body: form });
  }

  async getConfig(): Promise<AgentClientConfig> {
    return this.request<AgentClientConfig>("config", { method: "GET" });
  }

  async createStreamTicket(sessionId: string, turnId: string): Promise<StreamTicketResponse> {
    return this.request<StreamTicketResponse>("tickets/stream", {
      method: "POST",
      body: { session_id: sessionId, turn_id: turnId },
    });
  }

  async getStreamUrl(sessionId: string, turnId: string): Promise<string> {
    const [config, ticket] = await Promise.all([
      this.getConfig(),
      this.createStreamTicket(sessionId, turnId),
    ]);
    const streamBaseUrl = this.streamBaseUrl
      ?? config.public_base_url
      ?? config.stream_base_url
      ?? this.baseUrl;
    const streamUrl = joinUrl(
      streamBaseUrl,
      `sessions/${encodeURIComponent(sessionId)}/turns/${encodeURIComponent(turnId)}/stream`,
    );
    const url = new URL(streamUrl);
    url.searchParams.set("ticket", ticket.ticket);
    return url.toString();
  }

  getCapabilitiesUrl(): string {
    return joinUrl(this.baseUrl, "config");
  }
}
