export const VelaCustomEventName = {
  STATUS: "vela.status",
  ARTIFACT: "vela.artifact",
  UI_SPEC: "vela.ui_spec",
  APPROVAL: "vela.approval",
  ELICITATION: "vela.elicitation",
  AUDIT: "vela.audit",
  RETRIEVED_CONTEXT: "vela.retrieved_context",
  FOLLOW_UPS: "vela.follow_ups",
  DRAFT: "vela.draft",
  CANCEL: "vela.cancel",
  ERROR: "vela.error",
  SUBRUN_STARTED: "vela.subrun.started",
  SUBRUN_PROGRESS: "vela.subrun.progress",
  SUBRUN_INPUT_REQUIRED: "vela.subrun.input_required",
  SUBRUN_COMPLETED: "vela.subrun.completed",
  SUBRUN_FAILED: "vela.subrun.failed",
  SUBRUN_CANCELLED: "vela.subrun.cancelled",
  RESEARCH_PLAN: "vela.research.plan",
  RESEARCH_PROGRESS: "vela.research.progress",
  RESEARCH_SOURCE: "vela.research.source",
  RESEARCH_SYNTHESIS: "vela.research.synthesis",
  RESEARCH_CITATION: "vela.research.citation",
  RESEARCH_COMPLETED: "vela.research.completed",
} as const;

export type VelaCustomEventName =
  (typeof VelaCustomEventName)[keyof typeof VelaCustomEventName];

export const VelaErrorCode = {
  CANCELLED: "vela.runtime.cancelled",
  TIMEOUT: "vela.runtime.timeout",
  ENGINE_ERROR: "vela.runtime.engine_error",
  STREAM_UNAVAILABLE: "vela.stream.unavailable",
  INTERRUPT_EXPIRED: "vela.interrupt.expired",
  INTERRUPT_NOT_FOUND: "vela.interrupt.not_found",
  RESUME_CONFLICT: "vela.interrupt.resume_conflict",
} as const;

export type VelaErrorCode = (typeof VelaErrorCode)[keyof typeof VelaErrorCode];

export const VelaRunPhase = {
  IDLE: "idle",
  BUILDING: "building",
  CALLING: "calling",
  STREAMING: "streaming",
  EXECUTING: "executing",
  WAITING_INPUT: "waiting_input",
  COMPLETED: "completed",
  FAILED: "failed",
  CANCELLED: "cancelled",
} as const;

export type VelaRunPhase = (typeof VelaRunPhase)[keyof typeof VelaRunPhase];

export const VelaRendererHint = {
  CODE_RESULT: "code_result",
  ELICITATION_FORM: "elicitation_form",
  WEB_SEARCH_RESULT: "web_search_result",
  DEFAULT: "default",
} as const;

export type VelaRendererHint =
  (typeof VelaRendererHint)[keyof typeof VelaRendererHint];
