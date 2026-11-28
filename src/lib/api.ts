import type {
  AttachmentRecord,
  JiraIngestPayload,
  LocalNoteRecord,
  McpAuditEntry,
  SnapshotDiffResult,
  TicketFullBundle,
  TicketGraphResult,
  TicketRecord,
  VaultWorkflowStats,
} from "../../shared/types.ts";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export interface AppPreferences {
  theme: "light" | "dark";
  lang: "vi" | "en";
}

export interface SystemAuditResponse {
  logs: McpAuditEntry[];
  environment: {
    mcpEntryPath: string;
    extensionPath: string;
    codexConfigPath: string;
    antigravityConfigPath: string;
    claudeDesktopConfigPath: string;
    claudeUserConfigPath: string;
  };
  snippets: {
    mcpEntryPath: string;
    codexTomlAbsolute: string;
    codexTomlPortable: string;
    claudeCodeCommandAbsolute: string;
    claudeCodeCommandPortable: string;
    claudeProjectJsonAbsolute: string;
    claudeDesktopJsonAbsolute: string;
    antigravityJson: string;
    agyCommand: string;
  };
}

export const jiraApi = {
  listTickets(params?: {
    q?: string;
    syncState?: "all" | "synced" | "stub";
    unreadOnly?: boolean;
    localStatus?: string;
    statuses?: string[];
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
    offset?: number;
  }) {
    const sp = new URLSearchParams();
    if (params?.q) sp.set("q", params.q);
    if (params?.syncState && params.syncState !== "all") sp.set("syncState", params.syncState);
    if (params?.unreadOnly) sp.set("unreadOnly", "1");
    if (params?.localStatus && params.localStatus !== "all") sp.set("localStatus", params.localStatus);
    if (params?.statuses && params.statuses.length > 0) sp.set("statuses", params.statuses.join(","));
    if (params?.dateFrom) sp.set("dateFrom", params.dateFrom);
    if (params?.dateTo) sp.set("dateTo", params.dateTo);
    if (params?.limit) sp.set("limit", String(params.limit));
    if (params?.offset) sp.set("offset", String(params.offset));
    const qStr = sp.toString();
    return requestJson<{ tickets: TicketRecord[]; total: number; stats?: VaultWorkflowStats }>(
      `/api/tickets${qStr ? `?${qStr}` : ""}`,
    );
  },

  getTicket(ticketKey: string) {
    return requestJson<TicketFullBundle>(`/api/tickets/${encodeURIComponent(ticketKey)}`);
  },

  getDiff(ticketKey: string, fromRev?: number, toRev?: number) {
    const sp = new URLSearchParams();
    if (fromRev) sp.set("from", String(fromRev));
    if (toRev) sp.set("to", String(toRev));
    const q = sp.toString();
    return requestJson<{ diff: SnapshotDiffResult | null }>(
      `/api/tickets/${encodeURIComponent(ticketKey)}/diff${q ? `?${q}` : ""}`,
    );
  },

  ackChanges(ticketKey: string) {
    return requestJson<{ ticket: TicketRecord }>(`/api/tickets/${encodeURIComponent(ticketKey)}/ack`, {
      method: "POST",
    });
  },

  getGraph(ticketKey: string, depth = 2) {
    return requestJson<TicketGraphResult>(
      `/api/tickets/${encodeURIComponent(ticketKey)}/graph?depth=${depth}`,
    );
  },

  updateLocalNote(
    ticketKey: string,
    patch: Partial<Omit<LocalNoteRecord, "ticketKey" | "updatedAt">>,
  ) {
    return requestJson<{ localNote: LocalNoteRecord }>(
      `/api/tickets/${encodeURIComponent(ticketKey)}/notes`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      },
    );
  },

  pinAttachment(id: string, pinned: boolean) {
    return requestJson<{ attachment: AttachmentRecord }>(`/api/attachments/${encodeURIComponent(id)}/pin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinned }),
    });
  },

  uploadManualAttachment(
    ticketKey: string,
    payload: { fileName: string; mimeType?: string; base64Content?: string; textContent?: string },
  ) {
    return requestJson<{ attachment: AttachmentRecord }>(
      `/api/tickets/${encodeURIComponent(ticketKey)}/attachments`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
  },

  ingestPayload(payload: JiraIngestPayload) {
    return requestJson<{
      ticket: TicketRecord;
      revisionCreated: boolean;
      changed: boolean;
      diff: SnapshotDiffResult | null;
    }>("/api/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  importOfficial(format: "xml" | "html" | "json", content: string) {
    return requestJson<{ importedCount: number; tickets: TicketRecord[] }>("/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ format, content }),
    });
  },

  deleteTicket(ticketKey: string) {
    return requestJson<{ ok: boolean }>(`/api/tickets/${encodeURIComponent(ticketKey)}`, {
      method: "DELETE",
    });
  },

  getPairingKey() {
    return requestJson<{ pairingKey: string }>("/api/system/pairing-key");
  },

  getDiagnostics() {
    return requestJson<{
      ok: boolean;
      extensionReady: boolean;
      extensionVersion: string | null;
      extensionBuildId: string | null;
      extensionPath: string;
      defaultServerUrl: string;
      lastSeenExtVersion: string | null;
      lastSeenExtAt: string | null;
      hasExtensionSyncHistory: boolean;
      seenBrowsers: Record<string, { version: string; at: string }>;
    }>("/api/system/diagnostics");
  },

  rotatePairingKey() {
    return requestJson<{ pairingKey: string; rotatedAt: string }>("/api/system/pairing-key/rotate", {
      method: "POST",
    });
  },

  getPreferences() {
    return requestJson<AppPreferences>("/api/system/preferences");
  },

  updatePreferences(patch: Partial<AppPreferences>) {
    return requestJson<AppPreferences>("/api/system/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
  },

  getAudit() {
    return requestJson<SystemAuditResponse>("/api/audit");
  },

  clearAudit() {
    return requestJson<{ ok: boolean }>("/api/audit", { method: "DELETE" });
  },

  runMcpSelfTest() {
    return requestJson<{ ok: boolean; toolCount: number; tools: string[]; latencyMs: number }>(
      "/api/mcp/self-test",
      { method: "POST" },
    );
  },
};
