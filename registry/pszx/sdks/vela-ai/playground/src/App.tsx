import { useMemo } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { VelaAiClient, VelaQueryProvider, useVelaChat } from "../../index";
import {
  VelaChatComposer,
  VelaMessages,
  VelaSessionList,
} from "../../lib/react-ui";
import type { VelaChatAttachment } from "../../lib/react-ui";

// playground 始终请求同源代理入口，避免环境变量把请求切回跨域后端地址。
const API_BASE_URL = "/vela-api";

function createBusinessFetch(): typeof fetch {
  const token = import.meta.env.VITE_VELA_ACCESS_TOKEN;
  return (input, init) => {
    const headers = new Headers(init?.headers);
    headers.set("Accept", headers.get("Accept") ?? "application/json");
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  };
}

function ChatPlayground() {
  const client = useMemo(
    () => new VelaAiClient({
      baseUrl: API_BASE_URL,
      fetch: createBusinessFetch(),
    }),
    [],
  );
  const chat = useVelaChat({ client });

  async function uploadFiles(files: VelaChatAttachment[]): Promise<string[]> {
    const nativeFiles = await Promise.all(files.map(async (file) => {
      const response = await fetch(file.url);
      const blob = await response.blob();
      return new File([blob], file.filename ?? "attachment", { type: file.mediaType });
    }));
    const uploaded = await Promise.all(nativeFiles.map((file) => client.files.upload(file)));
    return uploaded.map((file) => file.id);
  }

  return (
    <main className="flex h-screen min-h-0 overflow-hidden bg-background text-foreground">
      <VelaSessionList
        sessions={chat.sessions}
        activeSessionId={chat.sessionId}
        onSelect={chat.selectSession}
        onCreate={() => chat.createSession({ title: "Vela AI Playground" })}
        onDelete={chat.deleteSession}
        isLoading={chat.isLoadingSessions}
        className="w-72 shrink-0 border-r py-4"
      />

      <section className="flex min-w-0 min-h-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b px-5">
          <div>
            <h1 className="text-sm font-semibold">Vela AI Playground</h1>
            <p className="text-xs text-muted-foreground">
              {chat.session?.title ?? "正在准备会话…"}
            </p>
          </div>
          <span className="text-xs text-muted-foreground">
            {chat.isStreaming ? "正在生成" : chat.runState.phase}
          </span>
        </header>

        <div className="min-h-0 flex-1 p-4">
          <VelaMessages
            messages={chat.messages}
            streamingMessage={chat.streamingMessage}
            className="rounded-lg border bg-card"
          />
        </div>

        <div className="shrink-0 border-t p-4">
          {chat.error && (
            <p className="mb-2 text-sm text-destructive">{chat.error.message}</p>
          )}
          <VelaChatComposer
            onSubmit={chat.sendMessage}
            onUploadFiles={uploadFiles}
            onStop={chat.stop}
            isStreaming={chat.isStreaming}
            disabled={chat.isSending}
          />
        </div>
      </section>
    </main>
  );
}

export default function App() {
  return (
    <TooltipProvider>
      <VelaQueryProvider>
        <ChatPlayground />
      </VelaQueryProvider>
    </TooltipProvider>
  );
}
