export interface ApiErrorBody {
  code?: string;
  message?: string;
  detail?: string;
  [key: string]: unknown;
}

export interface SessionResponse {
  id: string;
  user_id?: string;
  title: string;
  status?: string;
  project_id?: string | null;
  selected_model_id?: string | null;
  share_id?: string | null;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
}

export interface CreateSessionRequest {
  title: string;
  project_id?: string;
  selected_model_id?: string;
  agent_app_slug?: string;
}

export interface UpdateSessionRequest {
  title?: string;
  project_id?: string;
  selected_model_id?: string;
}

export interface SessionListResponse {
  data: SessionResponse[];
  next_cursor?: string | null;
  has_more?: boolean;
}

export interface ShareResponse {
  share_id: string;
  share_url: string;
}

export interface TurnResponse {
  id: string;
  session_id?: string;
  status?: string;
  model_id?: string | null;
  input_tokens?: number;
  output_tokens?: number;
  iteration_count?: number;
  error_message?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  created_at?: string;
  [key: string]: unknown;
}

export interface SubmitMessageRequest {
  content: string;
  idempotency_key?: string;
  file_ids?: string[];
  web_search_enabled?: boolean;
  elicitation_response?: unknown;
  mode?: "chat" | "research";
  effort?: "low" | "medium" | "high";
  research_options?: Record<string, unknown>;
}

export interface EditTurnRequest {
  content: string;
  idempotency_key?: string;
  file_ids?: string[];
  web_search_enabled?: boolean;
}

export interface ResumeEntry {
  interruptId: string;
  status: "resolved" | "cancelled";
  payload?: unknown;
}

export interface ResumeTurnRequest {
  resume: ResumeEntry[];
}

export interface ContinueTurnRequest {
  idempotency_key?: string;
}

export interface RegenerateTurnRequest {
  idempotency_key?: string;
}

export interface SwitchBranchRequest {
  branch_id: string | null;
}

export interface TurnListResponse {
  data: TurnResponse[];
  next_cursor?: string | null;
  has_more?: boolean;
}

export interface BranchListResponse {
  fork_sequence: number;
  branch_ids: (string | null)[];
  active_branch_id: string | null;
  count: number;
}

export interface ArtifactRef {
  id: string;
  name: string;
  content_type: string;
  size_bytes: number;
  url?: string | null;
  artifact_group_id?: string;
  version?: number;
  kind?: "output" | "document";
  document_type?: string;
  language?: string;
  title?: string;
  op?: string;
  content?: string;
  origin?: string;
  identifier?: string;
  streaming?: boolean;
}

export interface FileAttachment {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
}

export interface MessageResponse {
  id: string;
  turn_id?: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  tool_calls?: Record<string, unknown>[];
  artifacts?: ArtifactRef[];
  file_attachments?: FileAttachment[];
  model_id?: string | null;
  created_at?: string;
  [key: string]: unknown;
}

export interface MessageListResponse {
  data: MessageResponse[];
}

export interface ArtifactUrlResponse {
  url: string;
  expires_in: number;
}

export interface ArtifactVersionItem {
  id: string;
  version: number;
  filename: string;
  content_type: string;
  size_bytes: number;
  url?: string | null;
  created_at?: string;
  kind?: "output" | "document";
  document_type?: string | null;
  language?: string | null;
  title?: string | null;
  origin?: string;
  identifier?: string | null;
}

export interface ArtifactVersionsResponse {
  artifact_group_id: string;
  versions: ArtifactVersionItem[];
}

export interface ArtifactContentResponse {
  id: string;
  artifact_group_id: string;
  version: number;
  filename: string;
  kind: "output" | "document";
  document_type?: string | null;
  language?: string | null;
  title?: string | null;
  origin: string;
  identifier?: string | null;
  content: string;
}

export interface SubmitArtifactEditRequest {
  content: string;
  title?: string;
}

export interface SubmitArtifactEditResponse {
  artifact: ArtifactContentResponse;
}

export interface FileResponse {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  status?: string;
  project_id?: string | null;
  created_at?: string;
  [key: string]: unknown;
}

export interface FileListResponse {
  data: FileResponse[];
  next_cursor?: string | null;
  has_more?: boolean;
}

export interface FileUrlResponse {
  url: string;
  expires_in: number;
}

export interface PendingInterrupt {
  id: string;
  session_id?: string;
  turn_id?: string;
  type?: string;
  title?: string;
  description?: string;
  questions?: unknown[];
  created_at?: string;
  expires_at?: string | null;
  [key: string]: unknown;
}

export interface PendingInterruptListResponse {
  data: PendingInterrupt[];
}

export interface ResumeInterruptRequest {
  status: "resolved" | "cancelled";
  payload?: unknown;
}

export interface ProjectResponse {
  id: string;
  name: string;
  description?: string | null;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
}

export interface CreateProjectRequest {
  name: string;
  description?: string;
}

export interface UpdateProjectRequest {
  name?: string;
  description?: string;
}

export interface ProjectListResponse {
  data: ProjectResponse[];
}

export interface ModelResponse {
  id: string;
  name?: string;
  provider?: string;
  description?: string | null;
  enabled?: boolean;
  [key: string]: unknown;
}

export interface ModelListResponse {
  data: ModelResponse[];
}

export interface McpServerResponse {
  id: string;
  name: string;
  description?: string | null;
  transport?: "sse" | "http" | string;
  url?: string;
  enabled?: boolean;
  tools_cache?: Record<string, unknown>;
  last_synced_at?: string | null;
  created_at?: string | null;
  [key: string]: unknown;
}

export interface McpServerListResponse {
  data: McpServerResponse[];
}

export interface CreateMcpServerRequest {
  name: string;
  description?: string | null;
  transport: "sse" | "http";
  url: string;
  headers?: Record<string, string>;
  enabled?: boolean;
}

export interface UpdateMcpServerRequest {
  description?: string | null;
  url?: string;
  headers?: Record<string, string>;
  enabled?: boolean;
}

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface SyncToolsResponse {
  server_id: string;
  tool_count: number;
  tools: McpTool[];
}

export interface AgentClientConfig {
  public_base_url?: string;
  stream_base_url?: string;
  max_upload_size?: number;
  agent_app_slug?: string;
  [key: string]: unknown;
}

export interface StreamTicketResponse {
  ticket: string;
  expires_in: number;
  [key: string]: unknown;
}
