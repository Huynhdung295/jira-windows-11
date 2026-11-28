export type TicketSyncState = "synced" | "stub";
export type RelationOrigin = "jira_link" | "parent_subtask" | "inline_ref";
export type LocalTaskStatus = "open" | "in_progress" | "done";

export interface TicketBranchEntry {
  name: string;
  previousName?: string;
  previousNames?: string[];
  pushed: boolean;
  pushedAt?: string;
  replacedAt?: string;
  note?: string;
}

export interface ChatSessionEntry {
  id: string;
  name: string;
  tool?: string;
  addedAt?: string;
}

export interface TicketComment {
  id: string;
  author: string;
  createdAt: string;
  updatedAt?: string;
  bodyMd: string;
  isEdited?: boolean;
  parentId?: string;
  replies?: TicketComment[];
}

export type TicketHistoryAction =
  | "snapshot_captured"
  | "status_changed"
  | "push_marked"
  | "push_unmarked"
  | "feedback_marked"
  | "feedback_unmarked"
  | "branch_added"
  | "branch_updated"
  | "branch_removed"
  | "branch_push_toggled"
  | "session_added"
  | "session_removed"
  | "ai_summary_updated"
  | "noted_updated"
  | "rootcause_updated";

export interface TicketHistoryEntry {
  id: string;
  ticketKey: string;
  actor: "user" | "mcp" | "extension" | "system";
  action: TicketHistoryAction;
  detail: string;
  beforeVal?: string;
  afterVal?: string;
  createdAt: string;
}

export interface TicketRelationInput {
  targetKey: string;
  targetSummary?: string;
  targetStatus?: string;
  targetType?: string;
  targetUrl?: string;
  relationType: string;
  relationLabel: string;
  origin: RelationOrigin;
}

export interface TicketRelationEdge {
  sourceKey: string;
  targetKey: string;
  relationType: string;
  relationLabel: string;
  origin: RelationOrigin;
  direction: "outgoing" | "incoming";
  peerKey: string;
  peerSummary?: string;
  peerStatus?: string;
  peerSyncState?: TicketSyncState;
  peerUrl?: string;
}

export interface AttachmentIngestInput {
  fileName: string;
  mimeType?: string;
  sizeBytes?: number;
  sizeLabel?: string;
  addedAt?: string;
  mediaId?: string;
  sourceSection?: "attachments" | "description" | "comment";
  sourceUrl?: string;
  base64Content?: string;
  textContent?: string;
  isVideo?: boolean;
}

export interface AttachmentRecord {
  id: string;
  ticketKey: string;
  revision: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sizeLabel: string;
  mediaId?: string;
  sha256?: string;
  localRelPath?: string;
  isVideo: boolean;
  skippedReason?: string;
  extractedText?: string;
  isPinnedForAi: boolean;
  sourceSection: "attachments" | "description" | "comment";
  createdAt: string;
}

export interface TicketMetadata {
  issueType?: string;
  status?: string;
  priority?: string;
  assignee?: string;
  reporter?: string;
  sprint?: string;
  parentKey?: string;
  parentSummary?: string;
  fixVersions: string[];
  components: string[];
  labels: string[];
  dueDate?: string;
  storyPoints?: string;
  jiraCreatedAt?: string;
  jiraUpdatedAt?: string;
  customFields?: Record<string, string>;
}

export interface JiraIngestPayload {
  ticketKey: string;
  siteHost?: string;
  jiraUrl?: string;
  summary: string;
  descriptionMd: string;
  metadata: TicketMetadata;
  comments: TicketComment[];
  relations: TicketRelationInput[];
  attachments: AttachmentIngestInput[];
  capturedFrom?: "extension" | "xml_import" | "html_import" | "json_backup" | "manual";
  activeActivityTab?: string;
  hadCollapsedComments?: boolean;
}

export interface TicketRecord {
  ticketKey: string;
  siteHost: string;
  jiraUrl: string;
  summary: string;
  issueType: string;
  status: string;
  priority: string;
  assignee: string;
  reporter: string;
  sprint: string;
  parentKey: string;
  fixVersions: string[];
  components: string[];
  labels: string[];
  dueDate: string;
  storyPoints: string;
  jiraCreatedAt: string;
  jiraUpdatedAt: string;
  syncState: TicketSyncState;
  currentRevision: number;
  lastAckRevision: number;
  unreadChanges: boolean;
  firstSyncedAt: string;
  lastSyncedAt: string;
  lastCheckedAt: string;
  commentCount: number;
  attachmentCount: number;
  skippedVideoCount: number;
  relationCount: number;
  localStatus: LocalTaskStatus;
  isPushed: boolean;
  isFeedback: boolean;
  feedbackNote: string;
  branches: TicketBranchEntry[];
  chatSessions: ChatSessionEntry[];
  localUpdatedAt: string;
  historicalWorkflow?: {
    localStatus: LocalTaskStatus;
    isPushed: boolean;
    isFeedback: boolean;
    feedbackNote?: string;
  };
}

export interface TicketSnapshot {
  id: number;
  ticketKey: string;
  revision: number;
  capturedAt: string;
  capturedFrom: string;
  contentHash: string;
  changeSummary: string[];
  summary: string;
  status: string;
  descriptionMd: string;
  comments: TicketComment[];
  relations: TicketRelationInput[];
  attachmentsMeta: {
    fileName: string;
    mimeType: string;
    sizeLabel: string;
    sha256?: string;
    isVideo: boolean;
    skippedReason?: string;
  }[];
  metadata: TicketMetadata;
}

export interface LocalNoteRecord {
  ticketKey: string;
  localStatus: LocalTaskStatus;
  devNotesMd: string;
  rootcauseSolutionMd: string;
  aiSummaryMd: string;
  aiSummaryUpdatedAt: string;
  pinnedCommentIds: string[];
  roleTags: Record<string, string>;
  customTags: string[];
  branches: TicketBranchEntry[];
  chatSessions: ChatSessionEntry[];
  isPushed: boolean;
  isFeedback: boolean;
  feedbackNote: string;
  updatedAt: string;
}

export interface SimilarTicketMatch {
  ticketKey: string;
  summary: string;
  status: string;
  syncState: TicketSyncState;
  score: number;
}

export interface FieldChangeItem {
  field: string;
  before: string;
  after: string;
}

export interface TextDiffLine {
  type: "same" | "add" | "del";
  text: string;
}

export interface CommentDiffResult {
  added: TicketComment[];
  edited: { before: TicketComment; after: TicketComment }[];
  deleted: TicketComment[];
  unchangedCount: number;
}

export interface SnapshotDiffResult {
  ticketKey: string;
  fromRevision: number;
  toRevision: number;
  hasChanges: boolean;
  summaryBadges: string[];
  summaryChanged: boolean;
  beforeSummary: string;
  afterSummary: string;
  metaChanges: FieldChangeItem[];
  descriptionDiff: TextDiffLine[];
  commentDiff: CommentDiffResult;
  relationsAdded: TicketRelationInput[];
  relationsRemoved: TicketRelationInput[];
  attachmentsAdded: string[];
  attachmentsModified: { fileName: string; beforeSha?: string; afterSha?: string }[];
  attachmentsRemoved: string[];
}

export interface TicketFullBundle {
  ticket: TicketRecord;
  latestSnapshot: TicketSnapshot | null;
  revisions: Pick<TicketSnapshot, "revision" | "capturedAt" | "capturedFrom" | "changeSummary" | "summary" | "status">[];
  diffFromLastAck: SnapshotDiffResult | null;
  relations: TicketRelationEdge[];
  attachments: AttachmentRecord[];
  localNote: LocalNoteRecord;
  history: TicketHistoryEntry[];
  similarTickets: SimilarTicketMatch[];
}

export interface TicketGraphNode {
  ticketKey: string;
  summary: string;
  status: string;
  issueType: string;
  syncState: TicketSyncState;
  hop: number;
  jiraUrl: string;
}

export interface TicketGraphResult {
  centerKey: string;
  nodes: TicketGraphNode[];
  edges: {
    source: string;
    target: string;
    relationType: string;
    relationLabel: string;
    origin: RelationOrigin;
  }[];
}

export interface VaultWorkflowStats {
  total: number;
  open: number;
  inProgress: number;
  done: number;
  pushed: number;
  feedback: number;
}

export interface McpAuditEntry {
  id: string;
  timestamp: string;
  source: "MCP" | "UI";
  toolName: string;
  ticketKey?: string;
  queryText?: string;
  toolArgsJson?: string;
  status: "OK" | "ERROR";
  durationMs: number;
  resultCount?: number;
  responsePreview?: string;
  responseBytes?: number;
  errorMessage?: string;
}
