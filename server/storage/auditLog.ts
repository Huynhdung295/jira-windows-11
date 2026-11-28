import { randomUUID } from "node:crypto";
import type { McpAuditEntry } from "../../shared/types.ts";
import { AUDIT_CONFIG, DB_FILE_PATH } from "../config.ts";
import { getJiraDb } from "./sqliteDb.ts";

export function formatAuditPreview(data: unknown): {
  responsePreview: string;
  responseBytes: number;
} {
  const json = JSON.stringify(data, null, 2) ?? "";
  const responseBytes = Buffer.byteLength(json, "utf8");
  const limit = AUDIT_CONFIG.responsePreviewLimit;
  const responsePreview =
    json.length > limit
      ? `${json.slice(0, limit)}\n... [truncated, total ${responseBytes} bytes]`
      : json;
  return { responsePreview, responseBytes };
}

export class AuditLogService {
  private readonly dbPath: string;

  constructor(dbPath = DB_FILE_PATH) {
    this.dbPath = dbPath;
  }

  public append(input: Omit<McpAuditEntry, "id" | "timestamp">): McpAuditEntry {
    const db = getJiraDb(this.dbPath);
    const entry: McpAuditEntry = {
      ...input,
      id: randomUUID(),
      timestamp: new Date().toISOString(),
    };

    db.prepare(
      `INSERT INTO mcp_audit_logs
       (id, timestamp, source, tool_name, ticket_key, query_text, tool_args_json, status, duration_ms, result_count, response_preview, response_bytes, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      entry.id,
      entry.timestamp,
      entry.source,
      entry.toolName,
      entry.ticketKey ?? "",
      entry.queryText ?? "",
      entry.toolArgsJson ?? "{}",
      entry.status,
      entry.durationMs,
      entry.resultCount ?? null,
      entry.responsePreview ?? "",
      entry.responseBytes ?? 0,
      entry.errorMessage ?? "",
    );

    db.prepare(
      `DELETE FROM mcp_audit_logs
       WHERE id NOT IN (SELECT id FROM mcp_audit_logs ORDER BY timestamp DESC LIMIT ?)`,
    ).run(AUDIT_CONFIG.maxEntries);

    return entry;
  }

  public list(limit = 100): McpAuditEntry[] {
    const db = getJiraDb(this.dbPath);
    const rows = db
      .prepare("SELECT * FROM mcp_audit_logs ORDER BY timestamp DESC LIMIT ?")
      .all(Math.min(500, Math.max(1, limit)));

    return rows.map((r) => ({
      id: String(r.id),
      timestamp: String(r.timestamp),
      source: r.source === "UI" ? "UI" : "MCP",
      toolName: String(r.tool_name),
      ticketKey: String(r.ticket_key || "") || undefined,
      queryText: String(r.query_text || "") || undefined,
      toolArgsJson: String(r.tool_args_json || ""),
      status: r.status === "ERROR" ? "ERROR" : "OK",
      durationMs: Number(r.duration_ms ?? 0),
      resultCount: r.result_count == null ? undefined : Number(r.result_count),
      responsePreview: String(r.response_preview || "") || undefined,
      responseBytes: Number(r.response_bytes ?? 0),
      errorMessage: String(r.error_message || "") || undefined,
    }));
  }

  public clear(): void {
    const db = getJiraDb(this.dbPath);
    db.prepare("DELETE FROM mcp_audit_logs").run();
  }
}

export const defaultAuditLog = new AuditLogService();
