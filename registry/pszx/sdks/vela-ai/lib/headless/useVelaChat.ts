"use client";

import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { INITIAL_RUN_STATE } from "../protocol";
import type { RunState } from "../protocol";
import { AgentRuntime } from "../runtime";
import type { MessageResponse, SessionResponse } from "../api";
import type {
  UseVelaChatOptions,
  UseVelaChatResult,
  VelaChatMessage,
  VelaChatSendOptions,
} from "./types";

const STREAMING_PHASES = new Set<RunState["phase"]>([
  "building",
  "calling",
  "streaming",
  "executing",
]);

function cloneInitialState(): RunState {
  return {
    ...INITIAL_RUN_STATE,
    contentBlocks: [],
    toolCalls: {},
    toolCallOrder: [],
    artifacts: {},
    uiSpecs: [],
    retrievedSources: [],
    followUps: [],
    subruns: {},
    subrunOrder: [],
    research: {
      plan: null,
      progress: [],
      sources: [],
      citations: [],
      synthesis: "",
      status: null,
      message: null,
    },
  };
}

function asMessages(value: { data?: MessageResponse[] } | undefined): VelaChatMessage[] {
  return (value?.data ?? []).map((message) => ({ ...message, id: message.id }));
}

export function useVelaChat(options: UseVelaChatOptions): UseVelaChatResult {
  const { client, projectId, agentAppSlug, enabled = true } = options;
  const queryClient = useQueryClient();
  const [activeSessionId, setActiveSessionId] = useState<string | null>(options.sessionId ?? null);

  useEffect(() => {
    if (options.sessionId !== undefined) setActiveSessionId(options.sessionId);
  }, [options.sessionId]);

  const runtime = useMemo(
    () => new AgentRuntime({
      getStreamUrl: (sessionId, turnId) => client.getStreamUrl(sessionId, turnId),
      getAuthToken: () => null,
      getCapabilitiesUrl: () => client.getCapabilitiesUrl(),
      fetch: client.fetchWithDefaults,
    }),
    [client],
  );
  const [runState, setRunState] = useState<RunState>(() => runtime.state);

  useEffect(() => {
    const unsubscribe = runtime.onState(setRunState);
    return () => {
      unsubscribe();
      runtime.disconnect();
    };
  }, [runtime]);

  const sessionsQuery = useQuery({
    queryKey: ["vela-ai", "sessions", client.baseUrl, projectId],
    queryFn: () => client.sessions.list({ projectId }),
    enabled,
    staleTime: 30_000,
  });

  const messagesQuery = useQuery({
    queryKey: ["vela-ai", "messages", client.baseUrl, activeSessionId],
    queryFn: () => client.messages.list(activeSessionId as string),
    enabled: enabled && Boolean(activeSessionId),
    staleTime: 5_000,
  });

  const sessions = sessionsQuery.data?.data ?? [];
  const session = sessions.find((item) => item.id === activeSessionId);
  const messages = useMemo(() => asMessages(messagesQuery.data), [messagesQuery.data]);
  const isStreaming = STREAMING_PHASES.has(runState.phase);

  const streamingMessage = useMemo<VelaChatMessage | null>(() => {
    const content = runState.contentBlocks
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("");
    if (!runState.runId || !content || !isStreaming) return null;
    return {
      id: `streaming-${runState.runId}`,
      turn_id: runState.runId,
      role: "assistant",
      content,
    };
  }, [isStreaming, runState.contentBlocks, runState.runId]);

  useEffect(() => {
    if (!activeSessionId || !runState.runId) return;
    if (!["completed", "failed", "cancelled", "waiting_input"].includes(runState.phase)) return;
    void queryClient.invalidateQueries({
      queryKey: ["vela-ai", "messages", client.baseUrl, activeSessionId],
    });
  }, [activeSessionId, client.baseUrl, queryClient, runState.phase, runState.runId]);

  const selectSession = useCallback((sessionId: string | null) => {
    runtime.disconnect();
    setRunState(cloneInitialState());
    setActiveSessionId(sessionId);
  }, [runtime]);

  const createSessionMutation = useMutation({
    mutationFn: (input: Partial<import("../api").CreateSessionRequest> = {}) =>
      client.sessions.create({
        title: input.title ?? "新会话",
        ...(projectId ? { project_id: projectId } : {}),
        ...(agentAppSlug ? { agent_app_slug: agentAppSlug } : {}),
        ...input,
      }),
    onSuccess: async (created) => {
      setActiveSessionId(created.id);
      await queryClient.invalidateQueries({ queryKey: ["vela-ai", "sessions", client.baseUrl, projectId] });
    },
  });

  const deleteSessionMutation = useMutation({
    mutationFn: (sessionId: string) => client.sessions.delete(sessionId),
    onSuccess: async (_, sessionId) => {
      if (sessionId === activeSessionId) selectSession(null);
      await queryClient.invalidateQueries({ queryKey: ["vela-ai", "sessions", client.baseUrl, projectId] });
    },
  });

  const sendMutation = useMutation({
    mutationFn: async ({ content, ...input }: { content: string } & VelaChatSendOptions) => {
      // 没有当前会话时，发送消息本身负责创建会话，避免 UI 必须先点击“新建”。
      const sessionId = activeSessionId
        ?? (await createSessionMutation.mutateAsync({})).id;
      const turn = await client.turns.submitMessage(sessionId, { content, ...input });
      await runtime.connect(sessionId, turn.id);
      return turn;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["vela-ai", "messages", client.baseUrl, activeSessionId],
      });
    },
  });

  const sendMessage = useCallback(
    (content: string, input?: VelaChatSendOptions) => sendMutation.mutateAsync({ content, ...input }),
    [sendMutation],
  );

  const stop = useCallback(() => runtime.disconnect(), [runtime]);

  return {
    sessionId: activeSessionId,
    session,
    sessions,
    messages,
    streamingMessage,
    runState,
    isStreaming,
    isLoadingSessions: sessionsQuery.isLoading,
    isLoadingMessages: messagesQuery.isLoading,
    isSending: sendMutation.isPending,
    error: (sessionsQuery.error ?? messagesQuery.error ?? sendMutation.error ?? null) as Error | null,
    selectSession,
    createSession: (input) => createSessionMutation.mutateAsync(input ?? {}),
    deleteSession: (sessionId) => deleteSessionMutation.mutateAsync(sessionId),
    sendMessage,
    stop,
    refetchMessages: () => messagesQuery.refetch(),
  };
}
