import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { TicketComment, TicketHistoryAction, TicketHistoryEntry } from "../../shared/types.ts";
import { DB_FILE_PATH } from "../config.ts";
import { openSqliteDatabase, type SqliteDatabase } from "./sqliteCompat.ts";

const cachedDbs = new Map<string, SqliteDatabase>();

function applySchema(db: SqliteDatabase): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS tickets (
      ticket_key TEXT PRIMARY KEY,
      site_host TEXT NOT NULL DEFAULT '',
      jira_url TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      issue_type TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT '',
      assignee TEXT NOT NULL DEFAULT '',
      reporter TEXT NOT NULL DEFAULT '',
      sprint TEXT NOT NULL DEFAULT '',
      parent_key TEXT NOT NULL DEFAULT '',
      fix_versions_json TEXT NOT NULL DEFAULT '[]',
      components_json TEXT NOT NULL DEFAULT '[]',
      labels_json TEXT NOT NULL DEFAULT '[]',
      due_date TEXT NOT NULL DEFAULT '',
      story_points TEXT NOT NULL DEFAULT '',
      jira_created_at TEXT NOT NULL DEFAULT '',
      jira_updated_at TEXT NOT NULL DEFAULT '',
      sync_state TEXT NOT NULL DEFAULT 'stub',
      current_revision INTEGER NOT NULL DEFAULT 0,
      last_ack_revision INTEGER NOT NULL DEFAULT 0,
      unread_changes INTEGER NOT NULL DEFAULT 0,
      first_synced_at TEXT NOT NULL DEFAULT '',
      last_synced_at TEXT NOT NULL DEFAULT '',
      last_checked_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS ticket_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_key TEXT NOT NULL,
      revision INTEGER NOT NULL,
      captured_at TEXT NOT NULL,
      captured_from TEXT NOT NULL DEFAULT 'extension',
      content_hash TEXT NOT NULL,
      change_summary_json TEXT NOT NULL DEFAULT '[]',
      summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT '',
      description_md TEXT NOT NULL DEFAULT '',
      comments_json TEXT NOT NULL DEFAULT '[]',
      relations_json TEXT NOT NULL DEFAULT '[]',
      attachments_meta_json TEXT NOT NULL DEFAULT '[]',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      UNIQUE(ticket_key, revision),
      FOREIGN KEY (ticket_key) REFERENCES tickets(ticket_key) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ticket_relations (
      source_key TEXT NOT NULL,
      target_key TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      relation_label TEXT NOT NULL DEFAULT '',
      origin TEXT NOT NULL DEFAULT 'jira_link',
      created_at TEXT NOT NULL,
      PRIMARY KEY (source_key, target_key, relation_type),
      FOREIGN KEY (source_key) REFERENCES tickets(ticket_key) ON DELETE CASCADE,
      FOREIGN KEY (target_key) REFERENCES tickets(ticket_key) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      ticket_key TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      size_label TEXT NOT NULL DEFAULT '',
      media_id TEXT NOT NULL DEFAULT '',
      sha256 TEXT NOT NULL DEFAULT '',
      local_rel_path TEXT NOT NULL DEFAULT '',
      is_video INTEGER NOT NULL DEFAULT 0,
      skipped_reason TEXT NOT NULL DEFAULT '',
      extracted_text TEXT NOT NULL DEFAULT '',
      is_pinned_for_ai INTEGER NOT NULL DEFAULT 0,
      source_section TEXT NOT NULL DEFAULT 'attachments',
      created_at TEXT NOT NULL,
      FOREIGN KEY (ticket_key) REFERENCES tickets(ticket_key) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS local_notes (
      ticket_key TEXT PRIMARY KEY,
      local_status TEXT NOT NULL DEFAULT 'open',
      dev_notes_md TEXT NOT NULL DEFAULT '',
      rootcause_solution_md TEXT NOT NULL DEFAULT '',
      ai_summary_md TEXT NOT NULL DEFAULT '',
      ai_summary_updated_at TEXT NOT NULL DEFAULT '',
      pinned_comment_ids_json TEXT NOT NULL DEFAULT '[]',
      role_tags_json TEXT NOT NULL DEFAULT '{}',
      custom_tags_json TEXT NOT NULL DEFAULT '[]',
      is_pushed INTEGER NOT NULL DEFAULT 0,
      is_feedback INTEGER NOT NULL DEFAULT 0,
      feedback_note TEXT NOT NULL DEFAULT '',
      branches_json TEXT NOT NULL DEFAULT '[]',
      chat_sessions_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (ticket_key) REFERENCES tickets(ticket_key) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ticket_history (
      id TEXT PRIMARY KEY,
      ticket_key TEXT NOT NULL,
      actor TEXT NOT NULL DEFAULT 'user',
      action TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      before_val TEXT NOT NULL DEFAULT '',
      after_val TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (ticket_key) REFERENCES tickets(ticket_key) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_ticket_history_key_ts ON ticket_history(ticket_key, created_at DESC);

    CREATE TABLE IF NOT EXISTS mcp_audit_logs (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'MCP',
      tool_name TEXT NOT NULL,
      ticket_key TEXT NOT NULL DEFAULT '',
      query_text TEXT NOT NULL DEFAULT '',
      tool_args_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'OK',
      duration_ms INTEGER NOT NULL DEFAULT 0,
      result_count INTEGER,
      response_preview TEXT NOT NULL DEFAULT '',
      response_bytes INTEGER NOT NULL DEFAULT 0,
      error_message TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_snapshots_key_rev ON ticket_snapshots(ticket_key, revision DESC);
    CREATE INDEX IF NOT EXISTS idx_relations_target ON ticket_relations(target_key);
    CREATE INDEX IF NOT EXISTS idx_attachments_key ON attachments(ticket_key, revision DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_ts ON mcp_audit_logs(timestamp DESC);

    CREATE VIRTUAL TABLE IF NOT EXISTS tickets_fts USING fts5(
      ticket_key UNINDEXED,
      summary,
      description_md,
      comments_text,
      dev_notes_md,
      attachments_text,
      labels
    );
  `);

  // Non-destructive column migrations & status normalization for pre-existing vaults
  const noteCols = db.prepare("PRAGMA table_info(local_notes)").all() as { name?: string }[];
  const colNames = new Set(noteCols.map((c) => String(c.name || "")));
  if (!colNames.has("is_pushed")) {
    db.exec("ALTER TABLE local_notes ADD COLUMN is_pushed INTEGER NOT NULL DEFAULT 0");
  }
  if (!colNames.has("branches_json")) {
    db.exec("ALTER TABLE local_notes ADD COLUMN branches_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!colNames.has("rootcause_solution_md")) {
    db.exec("ALTER TABLE local_notes ADD COLUMN rootcause_solution_md TEXT NOT NULL DEFAULT ''");
  }
  if (!colNames.has("is_feedback")) {
    db.exec("ALTER TABLE local_notes ADD COLUMN is_feedback INTEGER NOT NULL DEFAULT 0");
  }
  if (!colNames.has("feedback_note")) {
    db.exec("ALTER TABLE local_notes ADD COLUMN feedback_note TEXT NOT NULL DEFAULT ''");
  }
  if (!colNames.has("chat_sessions_json")) {
    db.exec("ALTER TABLE local_notes ADD COLUMN chat_sessions_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!colNames.has("ai_summary_md")) {
    db.exec("ALTER TABLE local_notes ADD COLUMN ai_summary_md TEXT NOT NULL DEFAULT ''");
  }
  if (!colNames.has("ai_summary_updated_at")) {
    db.exec("ALTER TABLE local_notes ADD COLUMN ai_summary_updated_at TEXT NOT NULL DEFAULT ''");
  }
  db.exec(`
    UPDATE local_notes SET local_status = 'open' WHERE local_status IN ('todo', 'reading', '');
    UPDATE local_notes SET local_status = 'in_progress' WHERE local_status IN ('waiting_qa', 'ready');
  `);
}

export function getJiraDb(dbPath = DB_FILE_PATH): SqliteDatabase {
  const existing = cachedDbs.get(dbPath);
  if (existing) {
    return existing;
  }
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = openSqliteDatabase(dbPath);
  applySchema(db);
  cachedDbs.set(dbPath, db);
  return db;
}

export function closeJiraDb(dbPath?: string): void {
  if (dbPath) {
    const db = cachedDbs.get(dbPath);
    if (!db) return;
    try {
      db.close();
    } finally {
      cachedDbs.delete(dbPath);
    }
    return;
  }
  for (const [key, db] of cachedDbs.entries()) {
    try {
      db.close();
    } finally {
      cachedDbs.delete(key);
    }
  }
}

export function withTransaction<T>(db: SqliteDatabase, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const res = fn();
    db.exec("COMMIT");
    return res;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback if already aborted
    }
    throw err;
  }
}

/**
 * Escapes raw user search terms for safe FTS5 MATCH queries (handles hyphens like SCRUM-3 cleanly).
 */
export function buildSafeFtsMatchQuery(rawQuery: string, operator: "AND" | "OR" = "AND"): string {
  const tokens = rawQuery
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/["*]/g, "").trim())
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return "";
  return tokens.map((t) => `"${t.replace(/"/g, '""')}"*`).join(` ${operator} `);
}

export function refreshTicketFtsRow(
  db: SqliteDatabase,
  ticketKey: string,
): void {
  const ticket = db
    .prepare("SELECT summary, labels_json, current_revision FROM tickets WHERE ticket_key = ?")
    .get(ticketKey) as { summary: string; labels_json: string; current_revision: number } | undefined;
  if (!ticket) return;

  const snap = db
    .prepare(
      "SELECT description_md, comments_json FROM ticket_snapshots WHERE ticket_key = ? AND revision = ?",
    )
    .get(ticketKey, ticket.current_revision) as
    | { description_md: string; comments_json: string }
    | undefined;

  const note = db
    .prepare(
      `SELECT dev_notes_md, rootcause_solution_md, ai_summary_md, feedback_note,
              custom_tags_json, branches_json, chat_sessions_json
       FROM local_notes WHERE ticket_key = ?`,
    )
    .get(ticketKey) as
    | {
        dev_notes_md: string;
        rootcause_solution_md?: string;
        ai_summary_md?: string;
        feedback_note?: string;
        custom_tags_json: string;
        branches_json?: string;
        chat_sessions_json?: string;
      }
    | undefined;

  const attRows = db
    .prepare(
      "SELECT file_name, extracted_text FROM attachments WHERE ticket_key = ? AND revision = ?",
    )
    .all(ticketKey, ticket.current_revision) as { file_name: string; extracted_text: string }[];

  let commentsText = "";
  if (snap?.comments_json) {
    try {
      const comments = JSON.parse(snap.comments_json) as TicketComment[];
      const parts: string[] = [];
      for (const c of comments) {
        parts.push(`${c.author ?? ""}: ${c.bodyMd ?? ""}`);
        if (Array.isArray(c.replies)) {
          for (const r of c.replies) {
            parts.push(`${r.author ?? ""}: ${r.bodyMd ?? ""}`);
          }
        }
      }
      commentsText = parts.join("\n");
    } catch {
      commentsText = "";
    }
  }

  let labelsText = "";
  try {
    const labels = JSON.parse(ticket.labels_json || "[]") as string[];
    const tags = note?.custom_tags_json ? (JSON.parse(note.custom_tags_json) as string[]) : [];
    const branches = note?.branches_json
      ? (JSON.parse(note.branches_json) as { name?: string }[]).map((b) => String(b.name || ""))
      : [];
    const sessions = note?.chat_sessions_json
      ? (JSON.parse(note.chat_sessions_json) as { id?: string; name?: string }[]).flatMap((s) => [
          String(s.id || ""),
          String(s.name || ""),
        ])
      : [];
    labelsText = [...labels, ...tags, ...branches, ...sessions].filter(Boolean).join(" ");
  } catch {
    labelsText = "";
  }

  const attachmentsText = attRows
    .map((a) => `${a.file_name} ${a.extracted_text || ""}`.trim())
    .join("\n");

  const combinedNotes = [
    note?.dev_notes_md || "",
    note?.rootcause_solution_md || "",
    note?.ai_summary_md || "",
    note?.feedback_note || "",
  ]
    .filter(Boolean)
    .join("\n");

  db.prepare("DELETE FROM tickets_fts WHERE ticket_key = ?").run(ticketKey);
  db.prepare(
    `INSERT INTO tickets_fts (ticket_key, summary, description_md, comments_text, dev_notes_md, attachments_text, labels)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    ticketKey,
    `${ticketKey} ${ticket.summary || ""}`,
    snap?.description_md || "",
    commentsText,
    combinedNotes,
    attachmentsText,
    labelsText,
  );
}

export function recordTicketHistory(
  db: SqliteDatabase,
  entry: {
    ticketKey: string;
    actor?: TicketHistoryEntry["actor"];
    action: TicketHistoryAction;
    detail?: string;
    beforeVal?: string;
    afterVal?: string;
    createdAt?: string;
  },
): TicketHistoryEntry {
  const row: TicketHistoryEntry = {
    id: randomUUID(),
    ticketKey: entry.ticketKey,
    actor: entry.actor ?? "user",
    action: entry.action,
    detail: entry.detail ?? "",
    ...(entry.beforeVal !== undefined ? { beforeVal: entry.beforeVal } : {}),
    ...(entry.afterVal !== undefined ? { afterVal: entry.afterVal } : {}),
    createdAt: entry.createdAt ?? new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO ticket_history (id, ticket_key, actor, action, detail, before_val, after_val, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.ticketKey,
    row.actor,
    row.action,
    row.detail,
    row.beforeVal ?? "",
    row.afterVal ?? "",
    row.createdAt,
  );
  // Keep at most the newest 100 history records per ticket
  db.prepare(
    `DELETE FROM ticket_history
     WHERE ticket_key = ?
       AND rowid NOT IN (
         SELECT rowid FROM ticket_history
         WHERE ticket_key = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT 100
       )`,
  ).run(row.ticketKey, row.ticketKey);
  return row;
}

export function listTicketHistory(
  db: SqliteDatabase,
  ticketKey: string,
  limit = 100,
): TicketHistoryEntry[] {
  const safeLimit = Math.min(100, Math.max(1, limit));
  const rows = db
    .prepare(
      "SELECT * FROM ticket_history WHERE ticket_key = ? ORDER BY created_at DESC, rowid DESC LIMIT ?",
    )
    .all(ticketKey, safeLimit) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    ticketKey: String(r.ticket_key),
    actor:
      r.actor === "mcp" || r.actor === "extension" || r.actor === "system"
        ? r.actor
        : "user",
    action: String(r.action) as TicketHistoryAction,
    detail: String(r.detail ?? ""),
    ...(r.before_val ? { beforeVal: String(r.before_val) } : {}),
    ...(r.after_val ? { afterVal: String(r.after_val) } : {}),
    createdAt: String(r.created_at ?? ""),
  }));
}

export interface AppPreferences {
  theme: "light" | "dark";
  lang: "vi" | "en";
}

export function getAppPreferences(db = getJiraDb()): AppPreferences {
  const rows = db
    .prepare("SELECT key, value FROM app_settings WHERE key IN ('theme', 'lang')")
    .all() as { key?: string; value?: string }[];
  let theme: "light" | "dark" = "light";
  let lang: "vi" | "en" = "vi";
  for (const r of rows) {
    if (r.key === "theme" && (r.value === "dark" || r.value === "light")) {
      theme = r.value;
    }
    if (r.key === "lang" && (r.value === "en" || r.value === "vi")) {
      lang = r.value;
    }
  }
  return { theme, lang };
}

export function setAppPreferences(
  patch: Partial<AppPreferences>,
  db = getJiraDb(),
): AppPreferences {
  const now = new Date().toISOString();
  const stmt = db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  );
  if (patch.theme === "light" || patch.theme === "dark") {
    stmt.run("theme", patch.theme, now);
  }
  if (patch.lang === "vi" || patch.lang === "en") {
    stmt.run("lang", patch.lang, now);
  }
  return getAppPreferences(db);
}

export interface SeenBrowserExtensionEntry {
  version: string;
  at: string;
}

export interface ExtensionTrackerState {
  lastSeenExtVersion: string | null;
  lastSeenExtAt: string | null;
  hasExtensionSyncHistory: boolean;
  seenBrowsers: Record<string, SeenBrowserExtensionEntry>;
}

const EXT_VERSION_RE = /^[a-zA-Z0-9._-]{1,32}$/;

/** Persists latest browser extension contact and version per browser without letting legacy pings overwrite a concrete version. */
export function recordExtensionContact(
  opts: { version?: string | null; browserName?: string | null; at?: string },
  db = getJiraDb(),
): void {
  const now = opts.at ?? new Date().toISOString();
  const upsert = db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  );
  upsert.run("ext_last_seen_at", now, now);

  const rawVer = opts.version?.trim() ?? "";
  const validVer = rawVer && EXT_VERSION_RE.test(rawVer) ? rawVer : "";
  if (validVer) {
    upsert.run("ext_last_seen_version", validVer, now);
  } else {
    db.prepare(
      `INSERT OR IGNORE INTO app_settings (key, value, updated_at)
       VALUES ('ext_last_seen_version', 'legacy', ?)`,
    ).run(now);
  }

  const browserKey = opts.browserName?.trim();
  if (browserKey) {
    const existingRow = db
      .prepare("SELECT value FROM app_settings WHERE key = 'ext_seen_browsers_json'")
      .get() as { value?: string } | undefined;
    let map: Record<string, SeenBrowserExtensionEntry> = {};
    if (existingRow?.value) {
      try {
        map = JSON.parse(existingRow.value) as Record<string, SeenBrowserExtensionEntry>;
      } catch {
        map = {};
      }
    }
    const prevVer = map[browserKey]?.version;
    map[browserKey] = {
      version: validVer || (prevVer && prevVer !== "legacy" ? prevVer : "legacy"),
      at: now,
    };
    upsert.run("ext_seen_browsers_json", JSON.stringify(map), now);
  }
}

export function getExtensionTrackerState(db = getJiraDb()): ExtensionTrackerState {
  const rows = db
    .prepare(
      "SELECT key, value FROM app_settings WHERE key IN ('ext_last_seen_version', 'ext_last_seen_at', 'ext_seen_browsers_json')",
    )
    .all() as { key?: string; value?: string }[];
  let lastSeenExtVersion: string | null = null;
  let lastSeenExtAt: string | null = null;
  let seenBrowsers: Record<string, SeenBrowserExtensionEntry> = {};
  for (const r of rows) {
    if (r.key === "ext_last_seen_version" && r.value) {
      lastSeenExtVersion = String(r.value);
    }
    if (r.key === "ext_last_seen_at" && r.value) {
      lastSeenExtAt = String(r.value);
    }
    if (r.key === "ext_seen_browsers_json" && r.value) {
      try {
        seenBrowsers = JSON.parse(String(r.value)) as Record<string, SeenBrowserExtensionEntry>;
      } catch {
        seenBrowsers = {};
      }
    }
  }
  const histRow = db
    .prepare(
      `SELECT
         EXISTS(SELECT 1 FROM ticket_snapshots WHERE captured_from = 'extension' LIMIT 1) AS has_snap,
         EXISTS(SELECT 1 FROM ticket_history WHERE actor = 'extension' LIMIT 1) AS has_hist`,
    )
    .get() as { has_snap?: number; has_hist?: number } | undefined;
  return {
    lastSeenExtVersion,
    lastSeenExtAt,
    hasExtensionSyncHistory: Boolean(histRow?.has_snap || histRow?.has_hist),
    seenBrowsers,
  };
}
