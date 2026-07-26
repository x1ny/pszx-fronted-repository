import { HttpAgent } from "@ag-ui/client";
import type {
  AgentCapabilities,
  AgentSubscriber,
  HttpAgentConfig,
  RunAgentInput,
  RunAgentResult,
} from "@ag-ui/client";
import type { VelaFetch } from "../api/client";

export interface VelaAgentConfig extends Omit<HttpAgentConfig, "url" | "headers"> {
  /** 每次 runVelaTurn 都会重新解析；返回 Promise 会被 await（一次性票据在这里现取）。 */
  getStreamUrl(sessionId: string, turnId: string): string | Promise<string>;
  getAuthToken(): string | null | Promise<string | null>;
  getCapabilitiesUrl?: () => string;
  fetch?: VelaFetch;
}

export interface VelaRunConfig {
  sessionId: string;
  turnId: string;
  lastEventId?: number;
  abortController?: AbortController;
}

export class VelaAgent extends HttpAgent {
  private readonly getStreamUrl: VelaAgentConfig["getStreamUrl"];
  private readonly getAuthToken: VelaAgentConfig["getAuthToken"];
  private readonly getCapabilitiesUrl?: VelaAgentConfig["getCapabilitiesUrl"];

  constructor({ getStreamUrl, getAuthToken, getCapabilitiesUrl, ...config }: VelaAgentConfig) {
    super({ ...config, url: "about:blank" });
    this.getStreamUrl = getStreamUrl;
    this.getAuthToken = getAuthToken;
    this.getCapabilitiesUrl = getCapabilitiesUrl;
  }

  async runVelaTurn(parameters: VelaRunConfig, subscriber?: AgentSubscriber): Promise<RunAgentResult> {
    this.threadId = parameters.sessionId;
    const streamUrl = await this.getStreamUrl(parameters.sessionId, parameters.turnId);
    if (!streamUrl) throw new Error("Missing stream URL");
    this.url = streamUrl;
    this.headers = await this.buildHeaders(parameters.lastEventId);
    return this.runAgent(
      {
        runId: parameters.turnId,
        forwardedProps: {
          sessionId: parameters.sessionId,
          turnId: parameters.turnId,
          lastEventId: parameters.lastEventId ?? 0,
        },
        abortController: parameters.abortController,
      },
      subscriber,
    );
  }

  async getCapabilities(): Promise<AgentCapabilities> {
    if (!this.getCapabilitiesUrl) {
      return {} as AgentCapabilities;
    }
    const token = await this.getAuthToken();
    const res = await this.fetch(this.getCapabilitiesUrl(), {
      headers: {
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!res.ok) {
      throw new Error(`Capabilities ${res.status}`);
    }
    return (await res.json()) as AgentCapabilities;
  }

  protected requestInit(_input: RunAgentInput): RequestInit {
    return {
      method: "GET",
      headers: this.headers,
      signal: this.abortController.signal,
    };
  }

  private async buildHeaders(lastEventId: number | undefined): Promise<Record<string, string>> {
    const token = await this.getAuthToken();
    return {
      Accept: "text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(lastEventId && lastEventId > 0 ? { "Last-Event-ID": String(lastEventId) } : {}),
    };
  }
}
