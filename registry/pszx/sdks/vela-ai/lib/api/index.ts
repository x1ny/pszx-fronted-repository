export { VelaAiClient, VelaApiError, createIdempotencyKey } from "./client";
export type {
  VelaAiClientOptions,
  VelaFetch,
  VelaRequestClient,
  VelaRequestOptions,
} from "./client";

export { SessionsApi } from "./sessions";
export { TurnsApi } from "./turns";
export { MessagesApi } from "./messages";
export { InterruptsApi } from "./interrupts";
export { ArtifactsApi } from "./artifacts";
export { FilesApi, ProjectFilesApi } from "./files";
export { ModelsApi } from "./models";
export { McpServersApi } from "./mcp-servers";
export { ProjectsApi } from "./projects";

export type {
  AgentClientConfig,
  AgentClientConfig as VelaAgentClientConfig,
  ApiErrorBody,
  ArtifactContentResponse,
  ArtifactUrlResponse,
  ArtifactVersionItem,
  ArtifactVersionsResponse,
  BranchListResponse,
  ContinueTurnRequest,
  CreateMcpServerRequest,
  CreateProjectRequest,
  CreateSessionRequest,
  EditTurnRequest,
  FileAttachment,
  FileListResponse,
  FileResponse,
  FileUrlResponse,
  McpServerListResponse,
  McpServerResponse,
  McpTool,
  MessageListResponse,
  MessageResponse,
  ModelListResponse,
  ModelResponse,
  PendingInterrupt,
  PendingInterruptListResponse,
  ProjectListResponse,
  ProjectResponse,
  RegenerateTurnRequest,
  ResumeInterruptRequest,
  ResumeTurnRequest,
  SessionListResponse,
  SessionResponse,
  ShareResponse,
  StreamTicketResponse,
  SubmitArtifactEditRequest,
  SubmitArtifactEditResponse,
  SubmitMessageRequest,
  SwitchBranchRequest,
  SyncToolsResponse,
  TurnListResponse,
  TurnResponse,
  UpdateMcpServerRequest,
  UpdateProjectRequest,
  UpdateSessionRequest,
} from "./types";
