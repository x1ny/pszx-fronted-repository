import { describe, expect, it, vi } from "vitest";
import { VelaAiClient } from "./client";

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("VelaAiClient", () => {
  it("通过注入的 fetch 发送 JSON 请求并转换 API 错误", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method).toBe("POST");
      expect(init?.headers).toBeInstanceOf(Headers);
      expect(JSON.parse(String(init?.body))).toEqual({ content: "你好" });
      return jsonResponse({ id: "turn_1" }, 201);
    });
    const client = new VelaAiClient({ baseUrl: "https://vela.test/api/agent", fetch: fetcher });

    await expect(client.request("sessions/s_1/messages", {
      method: "POST",
      body: { content: "你好" },
    })).resolves.toEqual({ id: "turn_1" });

    fetcher.mockResolvedValueOnce(jsonResponse({ code: "bad_request", message: "请求无效" }, 400));
    await expect(client.request("sessions")).rejects.toMatchObject({
      status: 400,
      code: "bad_request",
      message: "请求无效",
    });
  });

  it("每次申请 stream URL 时同时获取配置和一次性 ticket", async () => {
    const calls: string[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/config")) return jsonResponse({ public_base_url: "https://stream.test/federation/v1" });
      return jsonResponse({ ticket: "ticket_1", expires_in: 60 });
    });
    const client = new VelaAiClient({ baseUrl: "https://vela.test/api/agent", fetch: fetcher });

    await expect(client.getStreamUrl("sess_1", "turn_1")).resolves.toBe(
      "https://stream.test/federation/v1/sessions/sess_1/turns/turn_1/stream?ticket=ticket_1",
    );
    expect(calls).toHaveLength(2);
    expect(calls.some((url) => url.endsWith("/config"))).toBe(true);
    expect(calls.some((url) => url.endsWith("/tickets/stream"))).toBe(true);
  });
});
