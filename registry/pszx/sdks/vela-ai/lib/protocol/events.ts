// Vela uses official AG-UI event names and schemas on the wire.

import { EventType } from "@ag-ui/core";
import type {
  AgentCapabilities,
  AssistantMessage,
  BaseEvent,
  CustomEvent as CoreCustomEvent,
  FunctionCall,
  Message,
  MessagesSnapshotEvent as CoreMessagesSnapshotEvent,
  ReasoningEndEvent as CoreReasoningEndEvent,
  ReasoningMessageContentEvent as CoreReasoningMessageContentEvent,
  ReasoningMessageEndEvent as CoreReasoningMessageEndEvent,
  ReasoningMessageStartEvent as CoreReasoningMessageStartEvent,
  ReasoningStartEvent as CoreReasoningStartEvent,
  RunErrorEvent as CoreRunErrorEvent,
  RunFinishedEvent as CoreRunFinishedEvent,
  RunStartedEvent as CoreRunStartedEvent,
  StateSnapshotEvent as CoreStateSnapshotEvent,
  TextMessageContentEvent as CoreTextMessageContentEvent,
  TextMessageEndEvent as CoreTextMessageEndEvent,
  TextMessageStartEvent as CoreTextMessageStartEvent,
  ToolCall,
  ToolCallArgsEvent as CoreToolCallArgsEvent,
  ToolCallEndEvent as CoreToolCallEndEvent,
  ToolCallResultEvent as CoreToolCallResultEvent,
  ToolCallStartEvent as CoreToolCallStartEvent,
  ToolMessage,
  UserMessage,
} from "@ag-ui/core";

export { EventType };

export const TERMINAL_EVENTS = new Set<string>([
  EventType.RUN_FINISHED,
  EventType.RUN_ERROR,
]);

export type AgentEvent = BaseEvent & {
  seq: number;
  traceId?: string;
  [key: string]: unknown;
};

export type RunStartedEvent = CoreRunStartedEvent & AgentEvent;

export interface InterruptWire {
  id: string;
  reason: string;
  message?: string;
  toolCallId?: string;
  responseSchema?: Record<string, unknown>;
  expiresAt?: string;
  metadata?: Record<string, unknown>;
}

export type RunFinishedOutcome =
  | { type: "success" }
  | { type: "interrupt"; interrupts: InterruptWire[] };

export type RunFinishedEvent = CoreRunFinishedEvent &
  AgentEvent & {
    outcome?: RunFinishedOutcome;
  };

export type RunErrorEvent = CoreRunErrorEvent & AgentEvent;
export type TextMessageStartEvent = CoreTextMessageStartEvent & AgentEvent;
export type TextMessageContentEvent = CoreTextMessageContentEvent & AgentEvent;
export type TextMessageEndEvent = CoreTextMessageEndEvent & AgentEvent;
export type ReasoningStartEvent = CoreReasoningStartEvent & AgentEvent;
export type ReasoningMessageStartEvent = CoreReasoningMessageStartEvent & AgentEvent;
export type ReasoningMessageContentEvent = CoreReasoningMessageContentEvent & AgentEvent;
export type ReasoningMessageEndEvent = CoreReasoningMessageEndEvent & AgentEvent;
export type ReasoningEndEvent = CoreReasoningEndEvent & AgentEvent;
export type ToolCallStartEvent = CoreToolCallStartEvent & AgentEvent;
export type ToolCallArgsEvent = CoreToolCallArgsEvent & AgentEvent;
export type ToolCallEndEvent = CoreToolCallEndEvent & AgentEvent;
export type ToolCallResultEvent = CoreToolCallResultEvent & AgentEvent;
export type MessagesSnapshotEvent = CoreMessagesSnapshotEvent & AgentEvent;
export type StateSnapshotEvent = CoreStateSnapshotEvent & AgentEvent;
export type CustomEvent = CoreCustomEvent & AgentEvent;

export interface StatusValue {
  phase: string;
  label: string;
  iteration?: number;
}

export type SubrunStatus =
  | "started"
  | "running"
  | "input_required"
  | "completed"
  | "failed"
  | "cancelled";

export interface SubrunEventValue {
  subrunId: string;
  parentRunId?: string;
  title?: string;
  label?: string;
  kind?: "a2a" | "research" | "runner" | "tool" | "other";
  agentName?: string;
  toolCallId?: string;
  status?: SubrunStatus;
  message?: string;
  progress?: number;
  depth?: number;
  traceId?: string;
  correlationId?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface ResearchSubtaskValue {
  id: string;
  title: string;
  status?: "pending" | "running" | "completed" | "failed" | "cancelled";
  budget?: Record<string, unknown>;
}

export interface ResearchPlanValue {
  id?: string;
  objective: string;
  subtasks: ResearchSubtaskValue[];
  citationRequirements?: string[];
  stopConditions?: string[];
  traceId?: string;
  correlationId?: string;
}

export interface ResearchSourceValue {
  id: string;
  title: string;
  url?: string;
  provider?: string;
  snippet?: string;
  quality?: "high" | "medium" | "low";
  confidence?: number;
  subtaskId?: string;
  traceId?: string;
  correlationId?: string;
}

export interface ResearchCitationValue {
  id: string;
  sourceId: string;
  claim?: string;
  quote?: string;
  confidence?: number;
  traceId?: string;
  correlationId?: string;
}

export interface ResearchProgressValue {
  message?: string;
  progress?: number;
  subtaskId?: string;
  status?: "planning" | "running" | "synthesizing" | "citing" | "completed" | "failed" | "cancelled";
  traceId?: string;
  correlationId?: string;
}

export interface ResearchSynthesisValue {
  content?: string;
  status?: "running" | "completed";
  traceId?: string;
  correlationId?: string;
}

export interface ResearchCompletedValue {
  status: "completed" | "partial" | "failed" | "cancelled";
  message?: string;
  traceId?: string;
  correlationId?: string;
}

export interface DraftValue {
  messageId: string;
  content?: string;
  chunkIndex?: number;
  superseded?: boolean;
  traceId?: string;
}

export interface ArtifactValue {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  toolCallId: string;
  url?: string;
  /** 版本化（#1） */
  artifactGroupId?: string;
  version?: number;
  kind?: "output" | "document";
  documentType?: "react" | "html" | "svg" | "mermaid" | "markdown" | "code" | "dashboard";
  language?: string;
  title?: string;
  op?: "create" | "update" | "rewrite" | "edit";
  content?: string;
  contentDelta?: string;
  origin?: "model" | "user";
  identifier?: string;
}

/**
 * 声明式 Generative UI spec 的 wire 载荷（经 CUSTOM "vela.ui_spec" 事件下发）。
 * `schema` 是渲染所需的声明式描述；既可直接是内部 UISpecNode，也可以是某种外部
 * 标准（A2UI / Open-JSON-UI 等）的原始结构，由前端 adapter 归一化后再渲染。
 */
export interface UISpecValue {
  id: string;
  /** spec 类型，用于路由到渲染器（如 "form" / "a2ui" / "mcp_ui"）。 */
  type: string;
  schema: Record<string, unknown>;
  toolCallId?: string;
}

/**
 * 内部归一化的声明式渲染节点。adapter 把外部 spec 转成该结构后，SpecRenderer
 * 按 `component` 查渲染器注册表递归渲染。
 */
export interface UISpecNode {
  /** 注册表中的渲染器名（如 "elicitation_form"）。 */
  component: string;
  props?: Record<string, unknown>;
  children?: UISpecNode[];
}

export type RunPhase =
  | "idle"
  | "building"
  | "calling"
  | "streaming"
  | "executing"
  | "waiting_input"
  | "completed"
  | "failed"
  | "cancelled";

export type RendererHint =
  | "code_result"
  | "elicitation_form"
  | "web_search_result"
  | "default";

export type {
  AgentCapabilities,
  AssistantMessage,
  FunctionCall,
  Message,
  ToolCall,
  ToolMessage,
  UserMessage,
};
