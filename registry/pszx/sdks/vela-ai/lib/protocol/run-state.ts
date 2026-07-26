import type {
  ResearchCitationValue,
  ResearchPlanValue,
  ResearchSourceValue,
  RunPhase,
  RendererHint,
  SubrunStatus,
  UISpecValue,
} from "./events";

export interface InputQuestion {
  id: string;
  label: string;
  type: "text" | "select" | "multi_select" | "textarea";
  options: string[] | null;
  required: boolean;
}

export interface ContentBlock {
  id: string;
  type: "text" | "reasoning";
  text: string;
  open: boolean;
}

export type ToolCallPhase = "started" | "completed" | "error";

export interface ToolCallState {
  id: string;
  name: string;
  parameters: Record<string, unknown>;
  rendererHint: RendererHint;
  phase: ToolCallPhase;
  open: boolean;
  outputSummary: string | null;
  metadata: Record<string, unknown> | null;
  artifactIds: string[];
  iteration: number;
}

export interface ArtifactState {
  id: string;
  name: string;
  content_type: string;
  size_bytes: number;
  url: string;
  tool_call_id: string;
  /** 版本化（#1） */
  artifact_group_id: string;
  version: number;
  kind: "output" | "document";
  document_type?: "react" | "html" | "svg" | "mermaid" | "markdown" | "code" | "dashboard";
  language?: string;
  title?: string;
  op?: "create" | "update" | "rewrite" | "edit";
  content?: string;
  origin?: "model" | "user";
  identifier?: string;
  streaming?: boolean;
}

export interface ArtifactDoc extends ArtifactState {
  kind: "document";
  content: string;
}

export interface InputRequest {
  tool_call_id: string;
  title: string;
  description: string;
  questions: InputQuestion[];
}

export interface RunError {
  code: string;
  message: string;
  recoverable: boolean;
}

/** RAG 来源（项目知识片段）。doc_n 对应模型回答内联引用的 [doc_N]。 */
export interface RetrievedSource {
  doc_n: number;
  file_id: string;
  filename: string;
  chunk_index: number;
  snippet: string;
}

/**
 * 一轮回答后的追问建议（来自 CUSTOM "vela.follow_ups"）。
 *
 * 与 App 首页的 starterPrompts 是两回事：那个是空屏冷启动引导（静态配置），
 * 这个由模型按刚聊过的内容生成。
 */
export interface FollowUpGroup {
  turnId: string;
  items: string[];
}

/** 一个 turn 的 RAG 来源组（来自 CUSTOM "vela.retrieved_context" 或重连快照）。 */
export interface RetrievedSourceGroup {
  turnId: string;
  sources: RetrievedSource[];
}

export interface SubrunState {
  id: string;
  title: string;
  kind: "a2a" | "research" | "runner" | "tool" | "other";
  status: SubrunStatus;
  message: string | null;
  progress: number | null;
  agentName: string | null;
  toolCallId: string | null;
  depth: number;
  traceId: string | null;
  correlationId: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface ResearchProgressEntry {
  id: string;
  message: string;
  progress: number | null;
  subtaskId: string | null;
  status: string | null;
  traceId: string | null;
  correlationId: string | null;
  createdAt: number;
}

export interface ResearchState {
  plan: ResearchPlanValue | null;
  progress: ResearchProgressEntry[];
  sources: ResearchSourceValue[];
  citations: ResearchCitationValue[];
  synthesis: string;
  status: string | null;
  message: string | null;
}

export interface RunState {
  runId: string;
  phase: RunPhase;
  phaseLabel: string;
  contentBlocks: ContentBlock[];
  toolCalls: Record<string, ToolCallState>;
  toolCallOrder: string[];
  artifacts: Record<string, ArtifactState>;
  /** 声明式 UI spec（按到达顺序）。来自 CUSTOM "vela.ui_spec" 事件或重连快照。 */
  uiSpecs: UISpecValue[];
  /** RAG 来源卡（按 turn）。来自 CUSTOM "vela.retrieved_context" 事件或重连快照。 */
  retrievedSources: RetrievedSourceGroup[];
  /** 追问建议（按 turn）。来自 CUSTOM "vela.follow_ups" 事件。 */
  followUps: FollowUpGroup[];
  subruns: Record<string, SubrunState>;
  subrunOrder: string[];
  research: ResearchState;
  pendingInput: InputRequest | null;
  agentState: Record<string, unknown>;
  error: RunError | null;
  lastSeq: number;
  lastEventAt: number;
}

export const INITIAL_RUN_STATE: RunState = {
  runId: "",
  phase: "idle",
  phaseLabel: "",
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
  pendingInput: null,
  agentState: {},
  error: null,
  lastSeq: 0,
  lastEventAt: 0,
};

// ── Public-facing tool-call shape (what hooks/components consume) ──

export interface ArtifactRef {
  id: string;
  name: string;
  content_type: string;
  size_bytes: number;
  url?: string | null;
  /** 版本化（#1） */
  artifact_group_id?: string;
  version?: number;
  kind?: "output" | "document";
  document_type?: "react" | "html" | "svg" | "mermaid" | "markdown" | "code" | "dashboard";
  language?: string;
  title?: string;
  op?: "create" | "update" | "rewrite" | "edit";
  content?: string;
  origin?: "model" | "user";
  identifier?: string;
  streaming?: boolean;
}

/** Flattened tool-call view exposed to UI components. */
export interface VelaToolCallState {
  id: string;
  name: string;
  parameters: Record<string, unknown>;
  rendererHint: string;
  phase: ToolCallPhase;
  result: string | null;
  isError: boolean;
  metadata: Record<string, unknown> | null;
  artifacts: ArtifactRef[];
  startedAt: number;
}
