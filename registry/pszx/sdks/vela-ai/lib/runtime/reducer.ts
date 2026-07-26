import { EventType, INITIAL_RUN_STATE, VelaCustomEventName, VelaErrorCode } from "../protocol/index";
import type {
  AgentEvent,
  ArtifactValue,
  RunState,
  RunPhase,
  RendererHint,
  ToolCallState,
  ArtifactState,
  CustomEvent,
  StatusValue,
  UISpecValue,
  Message,
  RunFinishedEvent,
  InterruptWire,
  RetrievedSource,
  RetrievedSourceGroup,
  SubrunEventValue,
  SubrunState,
  ResearchPlanValue,
  ResearchProgressValue,
  ResearchSourceValue,
  ResearchCitationValue,
  ResearchSynthesisValue,
  ResearchCompletedValue,
  ResearchState,
} from "../protocol/index";

export function agentRunReducer(
  state: RunState,
  event: AgentEvent,
): RunState {
  const now = Date.now();
  const base = { ...state, lastSeq: event.seq, lastEventAt: now };

  switch (event.type) {

    // ── Lifecycle ────────────────────────────────────

    case EventType.RUN_STARTED:
      return {
        ...INITIAL_RUN_STATE,
        runId: String(event.runId ?? ""),
        phase: "building",
        lastSeq: typeof event.seq === "number" ? event.seq : state.lastSeq,
        lastEventAt: now,
      };

    // ── Text message ─────────────────────────────────

    case EventType.TEXT_MESSAGE_START: {
      const messageId = String(event.messageId ?? "");
      return {
        ...base,
        contentBlocks: [
          ...state.contentBlocks,
          { id: messageId, type: "text" as const, text: "", open: true },
        ],
      };
    }

    case EventType.TEXT_MESSAGE_CONTENT: {
      const messageId = String(event.messageId ?? "");
      const delta = String(event.delta ?? "");
      return {
        ...base,
        contentBlocks: state.contentBlocks.map((b) =>
          b.id === messageId ? { ...b, text: b.text + delta } : b,
        ),
      };
    }

    case EventType.TEXT_MESSAGE_END: {
      const messageId = String(event.messageId ?? "");
      return {
        ...base,
        contentBlocks: state.contentBlocks.map((b) =>
          b.id === messageId ? { ...b, open: false } : b,
        ),
      };
    }

    // ── Reasoning ────────────────────────────────────

    case EventType.REASONING_START: {
      const messageId = String(event.messageId ?? "");
      return {
        ...base,
        contentBlocks: [
          ...state.contentBlocks,
          { id: messageId, type: "reasoning" as const, text: "", open: true },
        ],
      };
    }

    case EventType.REASONING_MESSAGE_START: {
      // Reasoning envelope message — just ensure the block exists
      const messageId = String(event.messageId ?? "");
      const exists = state.contentBlocks.some((b) => b.id === messageId);
      if (exists) return base;
      return {
        ...base,
        contentBlocks: [
          ...state.contentBlocks,
          { id: messageId, type: "reasoning" as const, text: "", open: true },
        ],
      };
    }

    case EventType.REASONING_MESSAGE_CONTENT: {
      const messageId = String(event.messageId ?? "");
      const delta = String(event.delta ?? "");
      return {
        ...base,
        contentBlocks: state.contentBlocks.map((b) =>
          b.id === messageId ? { ...b, text: b.text + delta } : b,
        ),
      };
    }

    case EventType.REASONING_MESSAGE_END: {
      const messageId = String(event.messageId ?? "");
      return {
        ...base,
        contentBlocks: state.contentBlocks.map((b) =>
          b.id === messageId ? { ...b, open: false } : b,
        ),
      };
    }

    case EventType.REASONING_END: {
      // Close the reasoning root block
      const messageId = String(event.messageId ?? "");
      return {
        ...base,
        contentBlocks: state.contentBlocks.map((b) =>
          b.id === messageId ? { ...b, open: false } : b,
        ),
      };
    }

    // ── Tool calls ───────────────────────────────────

    case EventType.TOOL_CALL_START: {
      const tcId = String(event.toolCallId ?? "");
      const parameters = {};
      const name = String(event.toolCallName ?? "");
      const hint = defaultRendererHint(name);

      const contentBlocks =
        hint === "elicitation_form"
          ? state.contentBlocks.map((b) => ({ ...b, open: false }))
          : state.contentBlocks;

      const tc: ToolCallState = {
        id: tcId,
        name,
        parameters,
        rendererHint: hint as RendererHint,
        phase: "started",
        open: true,
        outputSummary: null,
        metadata: null,
        artifactIds: [],
        iteration: 0,
      };

      return {
        ...base,
        contentBlocks,
        toolCalls: { ...state.toolCalls, [tcId]: tc },
        toolCallOrder: [...state.toolCallOrder, tcId],
      };
    }

    case EventType.TOOL_CALL_ARGS: {
      // Delta contains JSON-serialized parameter updates
      const tcId = String(event.toolCallId ?? "");
      const existing = state.toolCalls[tcId];
      if (!existing) return base;
      const delta = String(event.delta ?? "");
      let parsed: Record<string, unknown> = {};
      try { parsed = JSON.parse(delta); } catch { /* ignore malformed */ }
      return {
        ...base,
        toolCalls: {
          ...state.toolCalls,
          [tcId]: {
            ...existing,
            parameters: { ...existing.parameters, ...parsed },
          },
        },
      };
    }

    case EventType.TOOL_CALL_END: {
      // End of args block — tool is still running, waiting for result
      const tcId = String(event.toolCallId ?? "");
      const existing = state.toolCalls[tcId];
      if (!existing) return base;
      // Keep open=true until TOOL_CALL_RESULT arrives
      return base;
    }

    case EventType.TOOL_CALL_RESULT: {
      const tcId = String(event.toolCallId ?? "");
      const existing = state.toolCalls[tcId];
      if (!existing) return base;

      const isError = event.isError === true;
      const content = typeof event.content === "string" ? event.content : "";

      let metadata: Record<string, unknown> | null = null;
      if (typeof event.metadata === "object" && event.metadata !== null) {
        metadata = event.metadata as Record<string, unknown>;
      }

      // Process inline artifacts (prefer these, then CUSTOM events augment)
      let artifactIds = existing.artifactIds;
      let artifacts = state.artifacts;
      const rawList = event.artifacts;
      if (Array.isArray(rawList)) {
        for (const item of rawList) {
          if (typeof item === "object" && item !== null) {
            const a = item as Record<string, unknown>;
            const aid = String(a.id ?? a.artifactId ?? "");
            if (!aid) continue;
            const artifact: ArtifactState = {
              id: aid,
              name: String(a.name ?? ""),
              content_type: String(a.contentType ?? a.content_type ?? ""),
              size_bytes: Number(a.sizeBytes ?? a.size_bytes ?? 0),
              url: typeof a.url === "string" ? a.url : "",
              tool_call_id: tcId,
              artifact_group_id: String(a.artifactGroupId ?? a.artifact_group_id ?? aid),
              version: Number(a.version ?? 1),
              kind: a.kind === "document" ? "document" : "output",
              document_type: normalizeDocumentType(a.documentType ?? a.document_type),
              language: typeof a.language === "string" ? a.language : undefined,
              title: typeof a.title === "string" ? a.title : undefined,
              op: normalizeArtifactOp(a.op),
              content: typeof a.content === "string" ? a.content : undefined,
              origin: a.origin === "user" ? "user" : "model",
              identifier: typeof a.identifier === "string" ? a.identifier : undefined,
              streaming: false,
            };
            if (!artifacts[aid]) {
              artifacts = { ...artifacts, [aid]: artifact };
            }
            if (!artifactIds.includes(aid)) {
              artifactIds = [...artifactIds, aid];
            }
          }
        }
      }

      return {
        ...base,
        toolCalls: {
          ...state.toolCalls,
          [tcId]: {
            ...existing,
            phase: isError ? "error" : "completed",
            open: false,
            outputSummary: content,
            metadata: metadata,
            artifactIds,
          },
        },
        artifacts,
      };
    }

    // ── Snapshots / custom events ────────────────────

    case EventType.MESSAGES_SNAPSHOT: {
      const messages = Array.isArray(event.messages) ? (event.messages as Message[]) : [];
      return { ...base, ...projectMessages(messages, state) };
    }

    case EventType.STATE_SNAPSHOT: {
      const snapshot = isRecord(event.snapshot) ? event.snapshot : {};
      const artifacts = projectArtifacts(snapshot["artifacts"], state.artifacts);
      const withArtifacts = attachArtifactsToToolCalls(state.toolCalls, artifacts);
      // reconnect 时把未决 interrupt 的 elicitation metadata 挂回对应 toolCall，
      // 让 ElicitationCard 能像直播路径一样渲染表单（pendingInput 本身没有消费者）。
      const interrupts = Array.isArray(snapshot["interrupts"])
        ? (snapshot["interrupts"] as InterruptWire[])
        : [];
      return {
        ...base,
        agentState: snapshot,
        artifacts,
        uiSpecs: projectUISpecs(snapshot["uiSpecs"], state.uiSpecs),
        retrievedSources: projectRetrievedSources(snapshot["retrievedSources"], state.retrievedSources),
        ...projectWs7Snapshot(snapshot, state),
        toolCalls: attachInterruptsToToolCalls(withArtifacts, interrupts),
        pendingInput: pendingInputFromInterrupts(snapshot["interrupts"]) ?? state.pendingInput,
      };
    }

    case EventType.CUSTOM: {
      const ce = event as unknown as CustomEvent;
      if (ce.name === VelaCustomEventName.STATUS) {
        const v = ce.value as unknown as StatusValue;
        return {
          ...base,
          phase: (v.phase as RunPhase) ?? base.phase,
          phaseLabel: v.label ?? base.phaseLabel,
        };
      }
      if (ce.name === VelaCustomEventName.ARTIFACT) {
        const v = ce.value as unknown as ArtifactValue;
        const aid = v.id;
        if (!aid) return base;
        const existing = state.artifacts[aid];
        const content =
          typeof v.content === "string"
            ? v.content
            : typeof v.contentDelta === "string"
              ? `${existing?.content ?? ""}${v.contentDelta}`
              : existing?.content;
        const artifact: ArtifactState = {
          id: aid,
          name: v.name ?? existing?.name ?? "",
          content_type: v.contentType ?? existing?.content_type ?? "",
          size_bytes: v.sizeBytes ?? existing?.size_bytes ?? 0,
          url: v.url ?? existing?.url ?? "",
          tool_call_id: v.toolCallId ?? existing?.tool_call_id ?? "",
          artifact_group_id: v.artifactGroupId ?? existing?.artifact_group_id ?? aid,
          version: v.version ?? existing?.version ?? 1,
          kind: v.kind === "document" ? "document" : existing?.kind ?? "output",
          document_type: normalizeDocumentType(v.documentType) ?? existing?.document_type,
          language: v.language ?? existing?.language,
          title: v.title ?? existing?.title,
          op: normalizeArtifactOp(v.op) ?? existing?.op,
          content,
          origin: v.origin === "user" ? "user" : existing?.origin ?? "model",
          identifier: v.identifier ?? existing?.identifier,
          streaming: typeof v.contentDelta === "string",
        };
        let artifacts = { ...state.artifacts, [aid]: artifact };
        let toolCalls = state.toolCalls;
        if (v.toolCallId && toolCalls[v.toolCallId]) {
          const tc = toolCalls[v.toolCallId];
          if (!tc.artifactIds.includes(aid)) {
            toolCalls = {
              ...toolCalls,
              [v.toolCallId]: { ...tc, artifactIds: [...tc.artifactIds, aid] },
            };
          }
        }
        return { ...base, artifacts, toolCalls };
      }
      if (ce.name === VelaCustomEventName.UI_SPEC) {
        const v = ce.value as unknown as UISpecValue;
        if (!v?.id) return base;
        // 按 id 去重——重连快照与直播流可能同时带来同一个 spec。
        if (state.uiSpecs.some((s) => s.id === v.id)) return base;
        return { ...base, uiSpecs: [...state.uiSpecs, v] };
      }
      if (ce.name === VelaCustomEventName.RETRIEVED_CONTEXT) {
        const v = isRecord(ce.value) ? ce.value : {};
        const sources = normalizeRetrievedSources(v["sources"]);
        if (sources.length === 0) return base;
        const turnId = base.runId; // 直播时即当前 turn
        if (state.retrievedSources.some((g) => g.turnId === turnId)) return base;
        return { ...base, retrievedSources: [...state.retrievedSources, { turnId, sources }] };
      }
      if (ce.name === VelaCustomEventName.FOLLOW_UPS) {
        const v = isRecord(ce.value) ? ce.value : {};
        const items = Array.isArray(v["items"])
          ? v["items"].filter((x): x is string => typeof x === "string" && x.length > 0)
          : [];
        if (items.length === 0) return base;
        const turnId = base.runId;
        if (state.followUps.some((g) => g.turnId === turnId)) return base;
        return { ...base, followUps: [...state.followUps, { turnId, items }] };
      }
      if (isSubrunEventName(ce.name)) {
        return projectSubrunEvent(base, state, ce.name, ce.value);
      }
      if (isResearchEventName(ce.name)) {
        return projectResearchEvent(base, state, ce.name, ce.value, now);
      }
      return base;
    }

    // ── Terminal ─────────────────────────────────────

    case EventType.RUN_FINISHED: {
      const outcome = (event as RunFinishedEvent).outcome;
      if (outcome?.type === "interrupt" && outcome.interrupts?.length) {
        return applyInterruptOutcome(base, state, outcome.interrupts);
      }
      return {
        ...base,
        phase: "completed",
        pendingInput: null,
        toolCalls: completeOpenToolCalls(state.toolCalls),
        artifacts: closeArtifactStreams(state.artifacts),
      };
    }

    case EventType.RUN_ERROR: {
      const code = typeof event.code === "string" ? event.code : "unknown";
      // 用户主动取消用 RUN_ERROR 承载（AG-UI 约定），但它不是真失败：
      // 收敛到 cancelled 相位、不挂 error，避免前端弹错误。
      // 兼容 AG-UI 客户端 abort 的 ABORT_ERROR code。
      const cancelled = code === VelaErrorCode.CANCELLED || code === "ABORT_ERROR";
      if (cancelled) {
        return { ...base, phase: "cancelled", error: null };
      }
      return {
        ...base,
        phase: "failed",
        error: {
          code,
          message: typeof event.message === "string" ? event.message : "Unknown error",
          recoverable: false,
        },
      };
    }

    default:
      return base;
  }
}

function defaultRendererHint(toolName: string): RendererHint {
  if (toolName === "code_execution") return "code_result";
  if (toolName === "request_user_input") return "elicitation_form";
  if (toolName === "web_search") return "web_search_result";
  return "default";
}

function projectMessages(
  messages: Message[],
  state: RunState,
): Pick<RunState, "contentBlocks" | "toolCalls" | "toolCallOrder" | "artifacts"> {
  const toolResults = new Map<string, { content: string; isError: boolean }>();
  for (const message of messages) {
    if (message.role !== "tool") continue;
    const toolMessage = message as Message & { toolCallId?: string; tool_call_id?: string; error?: string };
    const toolCallId = String(toolMessage.toolCallId ?? toolMessage.tool_call_id ?? "");
    if (toolCallId) {
      toolResults.set(toolCallId, {
        content: typeof message.content === "string" ? message.content : "",
        isError: typeof toolMessage.error === "string" && toolMessage.error.length > 0,
      });
    }
  }

  const contentBlocks: RunState["contentBlocks"] = [];
  const toolCalls: Record<string, ToolCallState> = {};
  const toolCallOrder: string[] = [];

  for (const message of messages) {
    if (message.role === "assistant") {
      const content = typeof message.content === "string" ? message.content : "";
      if (content) {
        contentBlocks.push({ id: message.id, type: "text", text: content, open: false });
      }
      const calls = Array.isArray(message.toolCalls) ? message.toolCalls : [];
      for (const call of calls) {
        const name = call.function.name;
        const result = toolResults.get(call.id);
        toolCalls[call.id] = {
          id: call.id,
          name,
          parameters: parseToolArguments(call.function.arguments),
          rendererHint: defaultRendererHint(name),
          phase: result?.isError ? "error" : result ? "completed" : "started",
          open: !result,
          outputSummary: result?.content ?? null,
          metadata: null,
          artifactIds: state.toolCalls[call.id]?.artifactIds ?? [],
          iteration: 0,
        };
        toolCallOrder.push(call.id);
      }
    }

    if (message.role === "reasoning" && typeof message.content === "string") {
      contentBlocks.push({ id: message.id, type: "reasoning", text: message.content, open: false });
    }
  }

  return {
    contentBlocks,
    toolCalls: attachArtifactsToToolCalls(toolCalls, state.artifacts),
    toolCallOrder,
    artifacts: state.artifacts,
  };
}

function parseToolArguments(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function projectArtifacts(
  raw: unknown,
  existing: Record<string, ArtifactState>,
): Record<string, ArtifactState> {
  if (!Array.isArray(raw)) return existing;
  let artifacts = existing;
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const id = String(item["id"] ?? "");
    if (!id) continue;
    artifacts = {
      ...artifacts,
      [id]: {
        id,
        name: String(item["name"] ?? ""),
        content_type: String(item["contentType"] ?? item["content_type"] ?? ""),
        size_bytes: Number(item["sizeBytes"] ?? item["size_bytes"] ?? 0),
        url: typeof item["url"] === "string" ? item["url"] : "",
        tool_call_id: String(item["toolCallId"] ?? item["tool_call_id"] ?? ""),
        artifact_group_id: String(item["artifactGroupId"] ?? item["artifact_group_id"] ?? id),
        version: Number(item["version"] ?? 1),
        kind: item["kind"] === "document" ? "document" : "output",
        document_type: normalizeDocumentType(item["documentType"] ?? item["document_type"]),
        language: typeof item["language"] === "string" ? item["language"] : undefined,
        title: typeof item["title"] === "string" ? item["title"] : undefined,
        op: normalizeArtifactOp(item["op"]),
        content: typeof item["content"] === "string" ? item["content"] : undefined,
        origin: item["origin"] === "user" ? "user" : "model",
        identifier: typeof item["identifier"] === "string" ? item["identifier"] : undefined,
        streaming: typeof item["contentDelta"] === "string",
      },
    };
  }
  return artifacts;
}

function projectUISpecs(
  raw: unknown,
  existing: UISpecValue[],
): UISpecValue[] {
  if (!Array.isArray(raw)) return existing;
  const byId = new Map(existing.map((s) => [s.id, s]));
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const id = String(item["id"] ?? "");
    if (!id) continue;
    byId.set(id, {
      id,
      type: String(item["type"] ?? "default"),
      schema: isRecord(item["schema"]) ? item["schema"] : {},
      toolCallId:
        typeof item["toolCallId"] === "string"
          ? item["toolCallId"]
          : typeof item["tool_call_id"] === "string"
            ? (item["tool_call_id"] as string)
            : undefined,
    });
  }
  return [...byId.values()];
}

function normalizeRetrievedSources(raw: unknown): RetrievedSource[] {
  if (!Array.isArray(raw)) return [];
  const out: RetrievedSource[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    out.push({
      doc_n: Number(item["doc_n"] ?? out.length + 1),
      file_id: String(item["file_id"] ?? ""),
      filename: String(item["filename"] ?? ""),
      chunk_index: Number(item["chunk_index"] ?? 0),
      snippet: String(item["snippet"] ?? ""),
    });
  }
  return out;
}

function projectRetrievedSources(
  raw: unknown,
  existing: RetrievedSourceGroup[],
): RetrievedSourceGroup[] {
  if (!Array.isArray(raw)) return existing;
  const byTurn = new Map(existing.map((g) => [g.turnId, g]));
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const turnId = String(item["turnId"] ?? "");
    if (!turnId) continue;
    const sources = normalizeRetrievedSources(item["sources"]);
    if (sources.length === 0) continue;
    byTurn.set(turnId, { turnId, sources });
  }
  return [...byTurn.values()];
}

function projectWs7Snapshot(
  snapshot: Record<string, unknown>,
  state: RunState,
): Pick<RunState, "subruns" | "subrunOrder" | "research"> {
  const subrunValues = Array.isArray(snapshot["subruns"]) ? snapshot["subruns"] : [];
  let subruns = state.subruns;
  let subrunOrder = state.subrunOrder;
  for (const item of subrunValues) {
    if (!isRecord(item)) continue;
    const next = normalizeSubrunValue(item, "running", subruns[String(item["subrunId"] ?? item["id"] ?? "")]);
    if (!next) continue;
    subruns = { ...subruns, [next.id]: next };
    if (!subrunOrder.includes(next.id)) subrunOrder = [...subrunOrder, next.id];
  }
  return {
    subruns,
    subrunOrder,
    research: normalizeResearchSnapshot(snapshot["research"], state.research),
  };
}

function isSubrunEventName(name: string): boolean {
  return name.startsWith("vela.subrun.");
}

function isResearchEventName(name: string): boolean {
  return name.startsWith("vela.research.");
}

function projectSubrunEvent(
  base: RunState,
  state: RunState,
  name: string,
  raw: unknown,
): RunState {
  const fallbackStatus = subrunStatusFromEventName(name);
  const next = normalizeSubrunValue(raw, fallbackStatus, state.subruns[subrunIdFromValue(raw)]);
  if (!next) return base;
  const subrunOrder = state.subrunOrder.includes(next.id)
    ? state.subrunOrder
    : [...state.subrunOrder, next.id];
  return {
    ...base,
    subruns: { ...state.subruns, [next.id]: next },
    subrunOrder,
  };
}

function normalizeSubrunValue(
  raw: unknown,
  fallbackStatus: SubrunState["status"],
  existing?: SubrunState,
): SubrunState | null {
  if (!isRecord(raw)) return null;
  const id = String(raw["subrunId"] ?? raw["subrun_id"] ?? raw["id"] ?? existing?.id ?? "");
  if (!id) return null;
  const status = normalizeSubrunStatus(raw["status"]) ?? fallbackStatus;
  return {
    id,
    title: String(raw["title"] ?? raw["label"] ?? existing?.title ?? id),
    kind: normalizeSubrunKind(raw["kind"]) ?? existing?.kind ?? "other",
    status,
    message: stringOrNull(raw["message"]) ?? existing?.message ?? null,
    progress: numberOrNull(raw["progress"]) ?? existing?.progress ?? null,
    agentName: stringOrNull(raw["agentName"] ?? raw["agent_name"]) ?? existing?.agentName ?? null,
    toolCallId: stringOrNull(raw["toolCallId"] ?? raw["tool_call_id"]) ?? existing?.toolCallId ?? null,
    depth: Number(raw["depth"] ?? existing?.depth ?? 0),
    traceId: stringOrNull(raw["traceId"] ?? raw["trace_id"]) ?? existing?.traceId ?? null,
    correlationId: stringOrNull(raw["correlationId"] ?? raw["correlation_id"]) ?? existing?.correlationId ?? null,
    startedAt: stringOrNull(raw["startedAt"] ?? raw["started_at"]) ?? existing?.startedAt ?? null,
    completedAt: stringOrNull(raw["completedAt"] ?? raw["completed_at"]) ?? existing?.completedAt ?? null,
  };
}

function projectResearchEvent(
  base: RunState,
  state: RunState,
  name: string,
  raw: unknown,
  now: number,
): RunState {
  const current = state.research;
  if (name === VelaCustomEventName.RESEARCH_PLAN) {
    const plan = normalizeResearchPlan(raw);
    if (!plan) return base;
    return { ...base, research: { ...current, plan, status: "planning", message: plan.objective } };
  }
  if (name === VelaCustomEventName.RESEARCH_PROGRESS) {
    const progress = normalizeResearchProgress(raw, now);
    if (!progress) return base;
    return {
      ...base,
      research: {
        ...current,
        progress: [...current.progress, progress],
        status: progress.status ?? current.status,
        message: progress.message || current.message,
      },
    };
  }
  if (name === VelaCustomEventName.RESEARCH_SOURCE) {
    const source = normalizeResearchSource(raw);
    if (!source) return base;
    const sources = mergeById(current.sources, source);
    return { ...base, research: { ...current, sources, status: current.status ?? "running" } };
  }
  if (name === VelaCustomEventName.RESEARCH_SYNTHESIS) {
    const synthesis = normalizeResearchSynthesis(raw);
    if (!synthesis) return base;
    return {
      ...base,
      research: {
        ...current,
        synthesis: synthesis.content ?? current.synthesis,
        status: synthesis.status ?? "synthesizing",
      },
    };
  }
  if (name === VelaCustomEventName.RESEARCH_CITATION) {
    const citation = normalizeResearchCitation(raw);
    if (!citation) return base;
    return { ...base, research: { ...current, citations: mergeById(current.citations, citation), status: "citing" } };
  }
  if (name === VelaCustomEventName.RESEARCH_COMPLETED) {
    const completed = normalizeResearchCompleted(raw);
    return { ...base, research: { ...current, status: completed.status, message: completed.message ?? null } };
  }
  return base;
}

function normalizeResearchSnapshot(raw: unknown, existing: ResearchState): ResearchState {
  if (!isRecord(raw)) return existing;
  const plan = normalizeResearchPlan(raw["plan"]) ?? existing.plan;
  const sources = Array.isArray(raw["sources"])
    ? raw["sources"].map(normalizeResearchSource).filter((v): v is ResearchSourceValue => !!v)
    : existing.sources;
  const citations = Array.isArray(raw["citations"])
    ? raw["citations"].map(normalizeResearchCitation).filter((v): v is ResearchCitationValue => !!v)
    : existing.citations;
  return {
    plan,
    progress: existing.progress,
    sources,
    citations,
    synthesis: String(raw["synthesis"] ?? existing.synthesis),
    status: stringOrNull(raw["status"]) ?? existing.status,
    message: stringOrNull(raw["message"]) ?? existing.message,
  };
}

function normalizeResearchPlan(raw: unknown): ResearchPlanValue | null {
  if (!isRecord(raw)) return null;
  const objective = String(raw["objective"] ?? "");
  if (!objective) return null;
  const subtasks = Array.isArray(raw["subtasks"])
    ? raw["subtasks"].filter(isRecord).map((item, index) => ({
        id: String(item["id"] ?? `subtask_${index + 1}`),
        title: String(item["title"] ?? item["objective"] ?? `Subtask ${index + 1}`),
        status: normalizeResearchSubtaskStatus(item["status"]),
        budget: isRecord(item["budget"]) ? item["budget"] : undefined,
      }))
    : [];
  return {
    id: stringOrNull(raw["id"]) ?? undefined,
    objective,
    subtasks,
    citationRequirements: arrayOfStrings(raw["citationRequirements"] ?? raw["citation_requirements"]),
    stopConditions: arrayOfStrings(raw["stopConditions"] ?? raw["stop_conditions"]),
    traceId: stringOrNull(raw["traceId"] ?? raw["trace_id"]) ?? undefined,
    correlationId: stringOrNull(raw["correlationId"] ?? raw["correlation_id"]) ?? undefined,
  };
}

function normalizeResearchProgress(raw: unknown, now: number): ResearchState["progress"][number] | null {
  if (!isRecord(raw)) return null;
  const message = String(raw["message"] ?? raw["label"] ?? "");
  if (!message && raw["progress"] === undefined && !raw["status"]) return null;
  return {
    id: String(raw["id"] ?? `${now}_${Math.random().toString(36).slice(2)}`),
    message,
    progress: numberOrNull(raw["progress"]),
    subtaskId: stringOrNull(raw["subtaskId"] ?? raw["subtask_id"]),
    status: stringOrNull(raw["status"]),
    traceId: stringOrNull(raw["traceId"] ?? raw["trace_id"]),
    correlationId: stringOrNull(raw["correlationId"] ?? raw["correlation_id"]),
    createdAt: now,
  };
}

function normalizeResearchSource(raw: unknown): ResearchSourceValue | null {
  if (!isRecord(raw)) return null;
  const id = String(raw["id"] ?? raw["sourceId"] ?? raw["source_id"] ?? raw["url"] ?? "");
  const title = String(raw["title"] ?? raw["url"] ?? "");
  if (!id || !title) return null;
  return {
    id,
    title,
    url: stringOrNull(raw["url"]) ?? undefined,
    provider: stringOrNull(raw["provider"]) ?? undefined,
    snippet: stringOrNull(raw["snippet"]) ?? undefined,
    quality: normalizeSourceQuality(raw["quality"]),
    confidence: numberOrNull(raw["confidence"]) ?? undefined,
    subtaskId: stringOrNull(raw["subtaskId"] ?? raw["subtask_id"]) ?? undefined,
    traceId: stringOrNull(raw["traceId"] ?? raw["trace_id"]) ?? undefined,
    correlationId: stringOrNull(raw["correlationId"] ?? raw["correlation_id"]) ?? undefined,
  };
}

function normalizeResearchCitation(raw: unknown): ResearchCitationValue | null {
  if (!isRecord(raw)) return null;
  const id = String(raw["id"] ?? raw["citationId"] ?? raw["citation_id"] ?? "");
  const sourceId = String(raw["sourceId"] ?? raw["source_id"] ?? "");
  if (!id || !sourceId) return null;
  return {
    id,
    sourceId,
    claim: stringOrNull(raw["claim"]) ?? undefined,
    quote: stringOrNull(raw["quote"]) ?? undefined,
    confidence: numberOrNull(raw["confidence"]) ?? undefined,
    traceId: stringOrNull(raw["traceId"] ?? raw["trace_id"]) ?? undefined,
    correlationId: stringOrNull(raw["correlationId"] ?? raw["correlation_id"]) ?? undefined,
  };
}

function normalizeResearchSynthesis(raw: unknown): ResearchSynthesisValue | null {
  if (!isRecord(raw)) return null;
  return {
    content: stringOrNull(raw["content"]) ?? undefined,
    status: raw["status"] === "completed" ? "completed" : "running",
  };
}

function normalizeResearchCompleted(raw: unknown): ResearchCompletedValue {
  const value = isRecord(raw) ? raw : {};
  const status = value["status"];
  return {
    status:
      status === "partial" || status === "failed" || status === "cancelled"
        ? status
        : "completed",
    message: stringOrNull(value["message"]) ?? undefined,
  };
}

function mergeById<T extends { id: string }>(items: T[], next: T): T[] {
  const index = items.findIndex((item) => item.id === next.id);
  if (index === -1) return [...items, next];
  return items.map((item, i) => (i === index ? next : item));
}

function attachArtifactsToToolCalls(
  toolCalls: Record<string, ToolCallState>,
  artifacts: Record<string, ArtifactState>,
): Record<string, ToolCallState> {
  let next = toolCalls;
  for (const artifact of Object.values(artifacts)) {
    const toolCallId = artifact.tool_call_id;
    const toolCall = next[toolCallId];
    if (!toolCall || toolCall.artifactIds.includes(artifact.id)) continue;
    next = {
      ...next,
      [toolCallId]: {
        ...toolCall,
        artifactIds: [...toolCall.artifactIds, artifact.id],
      },
    };
  }
  return next;
}

function applyInterruptOutcome(
  base: RunState,
  previous: RunState,
  interrupts: InterruptWire[],
): RunState {
  return {
    ...base,
    phase: "waiting_input",
    phaseLabel: interrupts[0]?.message ?? base.phaseLabel,
    pendingInput: pendingInputFromInterrupts(interrupts),
    toolCalls: attachInterruptsToToolCalls(previous.toolCalls, interrupts),
  };
}

function closeArtifactStreams(
  artifacts: Record<string, ArtifactState>,
): Record<string, ArtifactState> {
  let changed = false;
  const next: Record<string, ArtifactState> = {};
  for (const [id, artifact] of Object.entries(artifacts)) {
    if (artifact.streaming) {
      changed = true;
      next[id] = { ...artifact, streaming: false };
    } else {
      next[id] = artifact;
    }
  }
  return changed ? next : artifacts;
}

function completeOpenToolCalls(
  toolCalls: RunState["toolCalls"],
): RunState["toolCalls"] {
  const openToolCalls = Object.values(toolCalls).filter((tc) => tc.open || tc.outputSummary === null);
  if (openToolCalls.length === 0) return toolCalls;

  const next = { ...toolCalls };
  for (const tc of openToolCalls) {
    next[tc.id] = {
      ...tc,
      phase: "completed",
      open: false,
      outputSummary: tc.outputSummary ?? "",
    };
  }
  return next;
}

/**
 * Attach an interrupt's elicitation metadata onto its originating tool call so
 * the renderer (ElicitationCard) can show the form. Shared by the live
 * RUN_FINISHED(interrupt) path and the reconnect STATE_SNAPSHOT path.
 */
function attachInterruptsToToolCalls(
  toolCalls: RunState["toolCalls"],
  interrupts: InterruptWire[],
): RunState["toolCalls"] {
  let next = toolCalls;
  for (const interrupt of interrupts) {
    const toolCallId = interrupt.toolCallId;
    if (!toolCallId || !next[toolCallId]) continue;
    const toolCall = next[toolCallId];
    next = {
      ...next,
      [toolCallId]: {
        ...toolCall,
        rendererHint: "elicitation_form",
        phase: "completed",
        open: false,
        metadata: isRecord(interrupt.metadata) ? interrupt.metadata : toolCall.metadata,
      },
    };
  }
  return next;
}

function pendingInputFromInterrupts(raw: unknown): RunState["pendingInput"] {
  const interrupts = Array.isArray(raw) ? (raw as InterruptWire[]) : [];
  const interrupt = interrupts[0];
  if (!interrupt) return null;
  const metadata = isRecord(interrupt.metadata) ? interrupt.metadata : {};
  const questions = Array.isArray(metadata["questions"]) ? metadata["questions"] : [];
  return {
    tool_call_id: String(interrupt.toolCallId ?? ""),
    title: String(metadata["title"] ?? interrupt.message ?? "请补充信息"),
    description: typeof metadata["intent"] === "string" ? metadata["intent"] : "",
    questions: questions
      .filter(isRecord)
      .map((question) => ({
        id: String(question["id"] ?? ""),
        label: String(question["label"] ?? ""),
        type: normalizeQuestionType(question["type"]),
        options: Array.isArray(question["options"])
          ? question["options"].map(String)
          : null,
        required: question["required"] !== false,
      })),
  };
}

function normalizeQuestionType(value: unknown): "text" | "select" | "multi_select" | "textarea" {
  if (value === "multi_select") return "multi_select";
  if (value === "single_select" || value === "select") return "select";
  if (value === "textarea") return "textarea";
  return "text";
}

function normalizeDocumentType(value: unknown): ArtifactState["document_type"] {
  if (
    value === "react" ||
    value === "html" ||
    value === "svg" ||
    value === "mermaid" ||
    value === "markdown" ||
    value === "code" ||
    value === "dashboard"
  ) {
    return value;
  }
  return undefined;
}

function normalizeArtifactOp(value: unknown): ArtifactState["op"] {
  if (value === "create" || value === "update" || value === "rewrite" || value === "edit") {
    return value;
  }
  return undefined;
}

function subrunIdFromValue(raw: unknown): string {
  if (!isRecord(raw)) return "";
  return String(raw["subrunId"] ?? raw["subrun_id"] ?? raw["id"] ?? "");
}

function subrunStatusFromEventName(name: string): SubrunState["status"] {
  if (name === VelaCustomEventName.SUBRUN_STARTED) return "started";
  if (name === VelaCustomEventName.SUBRUN_INPUT_REQUIRED) return "input_required";
  if (name === VelaCustomEventName.SUBRUN_COMPLETED) return "completed";
  if (name === VelaCustomEventName.SUBRUN_FAILED) return "failed";
  if (name === VelaCustomEventName.SUBRUN_CANCELLED) return "cancelled";
  return "running";
}

function normalizeSubrunStatus(value: unknown): SubrunState["status"] | null {
  if (
    value === "started" ||
    value === "running" ||
    value === "input_required" ||
    value === "completed" ||
    value === "failed" ||
    value === "cancelled"
  ) {
    return value;
  }
  return null;
}

function normalizeSubrunKind(value: unknown): SubrunState["kind"] | null {
  if (value === "a2a" || value === "research" || value === "runner" || value === "tool" || value === "other") {
    return value;
  }
  return null;
}

function normalizeResearchSubtaskStatus(value: unknown): ResearchPlanValue["subtasks"][number]["status"] {
  if (
    value === "pending" ||
    value === "running" ||
    value === "completed" ||
    value === "failed" ||
    value === "cancelled"
  ) {
    return value;
  }
  return undefined;
}

function normalizeSourceQuality(value: unknown): ResearchSourceValue["quality"] {
  if (value === "high" || value === "medium" || value === "low") return value;
  return undefined;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function arrayOfStrings(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.map(String).filter((item) => item.length > 0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
