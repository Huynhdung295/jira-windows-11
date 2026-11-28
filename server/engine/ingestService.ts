import { createHash } from "node:crypto";
import { computeSnapshotDiff } from "../../shared/diffEngine.ts";
import { htmlStringToMarkdown } from "../../shared/htmlToMarkdown.ts";
import { buildNormalizedRelations, normalizeTicketKey } from "../../shared/relationExtractor.ts";
import type {
  AttachmentRecord,
  ChatSessionEntry,
  JiraIngestPayload,
  LocalNoteRecord,
  LocalTaskStatus,
  SimilarTicketMatch,
  SnapshotDiffResult,
  TicketComment,
  TicketBranchEntry,
  TicketFullBundle,
  TicketGraphNode,
  TicketGraphResult,
  TicketMetadata,
  TicketRecord,
  TicketRelationEdge,
  TicketRelationInput,
  TicketSnapshot,
  VaultWorkflowStats,
} from "../../shared/types.ts";
import { ATTACHMENTS_DIR, DB_FILE_PATH } from "../config.ts";
import type { SqliteDatabase } from "../storage/sqliteCompat.ts";
import {
  buildSafeFtsMatchQuery,
  getJiraDb,
  listTicketHistory,
  recordTicketHistory,
  refreshTicketFtsRow,
  withTransaction,
} from "../storage/sqliteDb.ts";
import { storeAttachmentForRevision } from "./attachmentVault.ts";
import { parseJiraXmlExport } from "./jiraExportParser.ts";

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizeLocalStatus(raw: unknown): LocalTaskStatus {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "done") return "done";
  if (s === "in_progress" || s === "waiting_qa" || s === "ready") return "in_progress";
  return "open";
}

function normalizeBranchEntries(raw: unknown, nowIso = new Date().toISOString()): TicketBranchEntry[] {
  if (!Array.isArray(raw)) return [];
  const byName = new Map<string, TicketBranchEntry>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rawName = String((item as { name?: unknown }).name ?? "").trim();
    if (!rawName) continue;
    const pushed = Boolean((item as { pushed?: unknown }).pushed);
    const rawPushedAt = String((item as { pushedAt?: unknown }).pushedAt ?? "").trim();
    const rawNote = String((item as { note?: unknown }).note ?? "").trim();
    const rawPrev = String((item as { previousName?: unknown }).previousName ?? "").trim();
    const previousName = rawPrev && rawPrev !== rawName ? rawPrev : undefined;
    const rawPrevList = (item as { previousNames?: unknown }).previousNames;
    const prevList = Array.isArray(rawPrevList)
      ? rawPrevList.map((v) => String(v ?? "").trim()).filter((v) => v && v !== rawName)
      : [];
    if (previousName && !prevList.includes(previousName)) {
      prevList.push(previousName);
    }
    const rawReplacedAt = String((item as { replacedAt?: unknown }).replacedAt ?? "").trim();

    byName.set(rawName, {
      name: rawName,
      ...(previousName ? { previousName } : {}),
      ...(prevList.length > 0 ? { previousNames: Array.from(new Set(prevList)) } : {}),
      pushed,
      ...(pushed ? { pushedAt: rawPushedAt || nowIso } : {}),
      ...(rawReplacedAt ? { replacedAt: rawReplacedAt } : {}),
      ...(rawNote ? { note: rawNote } : {}),
    });
  }
  return Array.from(byName.values());
}

function normalizeChatSessions(raw: unknown, nowIso = new Date().toISOString()): ChatSessionEntry[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, ChatSessionEntry>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const id = String((item as { id?: unknown }).id ?? "").trim();
    const name = String((item as { name?: unknown }).name ?? "").trim();
    if (!id && !name) continue;
    const key = id || name;
    const tool = String((item as { tool?: unknown }).tool ?? "").trim();
    const addedAt = String((item as { addedAt?: unknown }).addedAt ?? "").trim() || nowIso;
    byId.set(key, {
      id: id || name,
      name: name || id,
      ...(tool ? { tool } : {}),
      addedAt,
    });
  }
  return Array.from(byId.values());
}

function rowToTicketRecord(db: SqliteDatabase, row: Record<string, unknown>): TicketRecord {
  const key = String(row.ticket_key);
  const rev = Number(row.current_revision ?? 0);

  const attCounts = db
    .prepare(
      `SELECT
         SUM(CASE WHEN is_video = 0 THEN 1 ELSE 0 END) AS non_video,
         SUM(CASE WHEN is_video = 1 THEN 1 ELSE 0 END) AS videos
       FROM attachments WHERE ticket_key = ? AND revision = ?`,
    )
    .get(key, rev) as { non_video?: number; videos?: number } | undefined;

  const relCountRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM ticket_relations WHERE source_key = ? OR target_key = ?")
    .get(key, key) as { cnt?: number } | undefined;

  const snapRow =
    rev > 0
      ? (db
          .prepare("SELECT comments_json FROM ticket_snapshots WHERE ticket_key = ? AND revision = ?")
          .get(key, rev) as { comments_json?: string } | undefined)
      : undefined;
  const comments = parseJsonSafe<TicketComment[]>(snapRow?.comments_json, []);

  const noteRow = db
    .prepare(
      "SELECT local_status, is_pushed, is_feedback, feedback_note, branches_json, chat_sessions_json, updated_at FROM local_notes WHERE ticket_key = ?",
    )
    .get(key) as
    | {
        local_status?: string;
        is_pushed?: number;
        is_feedback?: number;
        feedback_note?: string;
        branches_json?: string;
        chat_sessions_json?: string;
        updated_at?: string;
      }
    | undefined;

  return {
    ticketKey: key,
    siteHost: String(row.site_host ?? ""),
    jiraUrl: String(row.jira_url ?? ""),
    summary: String(row.summary ?? ""),
    issueType: String(row.issue_type ?? ""),
    status: String(row.status ?? ""),
    priority: String(row.priority ?? ""),
    assignee: String(row.assignee ?? ""),
    reporter: String(row.reporter ?? ""),
    sprint: String(row.sprint ?? ""),
    parentKey: String(row.parent_key ?? ""),
    fixVersions: parseJsonSafe<string[]>(row.fix_versions_json, []),
    components: parseJsonSafe<string[]>(row.components_json, []),
    labels: parseJsonSafe<string[]>(row.labels_json, []),
    dueDate: String(row.due_date ?? ""),
    storyPoints: String(row.story_points ?? ""),
    jiraCreatedAt: String(row.jira_created_at ?? ""),
    jiraUpdatedAt: String(row.jira_updated_at ?? ""),
    syncState: row.sync_state === "synced" ? "synced" : "stub",
    currentRevision: rev,
    lastAckRevision: Number(row.last_ack_revision ?? 0),
    unreadChanges: Number(row.unread_changes ?? 0) === 1,
    firstSyncedAt: String(row.first_synced_at ?? ""),
    lastSyncedAt: String(row.last_synced_at ?? ""),
    lastCheckedAt: String(row.last_checked_at ?? ""),
    commentCount: comments.length,
    attachmentCount: Number(attCounts?.non_video ?? 0),
    skippedVideoCount: Number(attCounts?.videos ?? 0),
    relationCount: Number(relCountRow?.cnt ?? 0),
    localStatus: normalizeLocalStatus(noteRow?.local_status),
    isPushed: Number(noteRow?.is_pushed ?? 0) === 1,
    isFeedback: Number(noteRow?.is_feedback ?? 0) === 1,
    feedbackNote: String(noteRow?.feedback_note ?? ""),
    branches: normalizeBranchEntries(parseJsonSafe<TicketBranchEntry[]>(noteRow?.branches_json, [])),
    chatSessions: normalizeChatSessions(parseJsonSafe<ChatSessionEntry[]>(noteRow?.chat_sessions_json, [])),
    localUpdatedAt: String(noteRow?.updated_at ?? ""),
  };
}

function rowToSnapshot(row: Record<string, unknown>): TicketSnapshot {
  return {
    id: Number(row.id ?? 0),
    ticketKey: String(row.ticket_key),
    revision: Number(row.revision ?? 1),
    capturedAt: String(row.captured_at ?? ""),
    capturedFrom: String(row.captured_from ?? "extension"),
    contentHash: String(row.content_hash ?? ""),
    changeSummary: parseJsonSafe<string[]>(row.change_summary_json, []),
    summary: String(row.summary ?? ""),
    status: String(row.status ?? ""),
    descriptionMd: String(row.description_md ?? ""),
    comments: parseJsonSafe<TicketComment[]>(row.comments_json, []),
    relations: parseJsonSafe<TicketRelationInput[]>(row.relations_json, []),
    attachmentsMeta: parseJsonSafe(row.attachments_meta_json, []),
    metadata: parseJsonSafe<TicketMetadata>(row.metadata_json, {
      fixVersions: [],
      components: [],
      labels: [],
      customFields: {},
    }),
  };
}

function rowToAttachmentRecord(row: Record<string, unknown>): AttachmentRecord {
  return {
    id: String(row.id),
    ticketKey: String(row.ticket_key),
    revision: Number(row.revision ?? 1),
    fileName: String(row.file_name ?? ""),
    mimeType: String(row.mime_type ?? "application/octet-stream"),
    sizeBytes: Number(row.size_bytes ?? 0),
    sizeLabel: String(row.size_label ?? ""),
    mediaId: String(row.media_id || "") || undefined,
    sha256: String(row.sha256 || "") || undefined,
    localRelPath: String(row.local_rel_path || "") || undefined,
    isVideo: Number(row.is_video ?? 0) === 1,
    skippedReason: String(row.skipped_reason || "") || undefined,
    extractedText: String(row.extracted_text || "") || undefined,
    isPinnedForAi: Number(row.is_pinned_for_ai ?? 0) === 1,
    sourceSection:
      row.source_section === "description" || row.source_section === "comment"
        ? row.source_section
        : "attachments",
    createdAt: String(row.created_at ?? ""),
  };
}

function canonicalizeCommentTree(c: TicketComment): unknown {
  return {
    id: c.id,
    author: c.author.trim(),
    createdAt: c.createdAt.trim(),
    bodyMd: c.bodyMd.trim(),
    replies: Array.isArray(c.replies) ? c.replies.map(canonicalizeCommentTree) : [],
  };
}

function computeCanonicalContentHash(input: {
  summary: string;
  descriptionMd: string;
  metadata: TicketMetadata;
  comments: TicketComment[];
  relations: { sourceKey: string; targetKey: string; relationType: string; relationLabel: string }[];
  attachments: {
    fileName: string;
    isVideo?: boolean;
    mediaId?: string;
    sizeLabel?: string;
    base64Content?: string;
    textContent?: string;
  }[];
}): string {
  const canonical = {
    summary: input.summary.trim(),
    descriptionMd: input.descriptionMd.trim(),
    metadata: {
      issueType: input.metadata.issueType || "",
      status: input.metadata.status || "",
      priority: input.metadata.priority || "",
      assignee: input.metadata.assignee || "",
      reporter: input.metadata.reporter || "",
      sprint: input.metadata.sprint || "",
      parentKey: input.metadata.parentKey || "",
      fixVersions: [...(input.metadata.fixVersions || [])].sort(),
      components: [...(input.metadata.components || [])].sort(),
      labels: [...(input.metadata.labels || [])].sort(),
      dueDate: input.metadata.dueDate || "",
      storyPoints: input.metadata.storyPoints || "",
    },
    comments: input.comments.map(canonicalizeCommentTree),
    relations: input.relations
      .map((r) => `${r.sourceKey}->${r.targetKey}:${r.relationType}:${r.relationLabel}`)
      .sort(),
    attachments: input.attachments
      .map((a) => {
        const contentSig = a.base64Content
          ? createHash("sha256").update(Buffer.from(a.base64Content, "base64")).digest("hex").slice(0, 16)
          : a.textContent
            ? createHash("sha256").update(a.textContent, "utf8").digest("hex").slice(0, 16)
            : "";
        return `${a.fileName}:${a.isVideo ? "V" : "F"}:${a.mediaId || ""}:${a.sizeLabel || ""}:${contentSig}`;
      })
      .sort(),
  };

  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export class JiraVaultService {
  private readonly dbPath: string;
  private readonly attachmentsDir: string;

  constructor(dbPath = DB_FILE_PATH, attachmentsDir = ATTACHMENTS_DIR) {
    this.dbPath = dbPath;
    this.attachmentsDir = attachmentsDir;
  }

  private get db(): SqliteDatabase {
    return getJiraDb(this.dbPath);
  }

  public ingestTicket(payload: JiraIngestPayload): {
    ticket: TicketRecord;
    revisionCreated: boolean;
    changed: boolean;
    diff: SnapshotDiffResult | null;
  } {
    const db = this.db;
    const nowIso = new Date().toISOString();
    const ticketKey = normalizeTicketKey(payload.ticketKey);
    const meta: TicketMetadata = {
      issueType: payload.metadata?.issueType || "",
      status: payload.metadata?.status || "",
      priority: payload.metadata?.priority || "",
      assignee: payload.metadata?.assignee || "",
      reporter: payload.metadata?.reporter || "",
      sprint: payload.metadata?.sprint || "",
      parentKey: payload.metadata?.parentKey ? normalizeTicketKey(payload.metadata.parentKey) : "",
      parentSummary: payload.metadata?.parentSummary || "",
      fixVersions: payload.metadata?.fixVersions || [],
      components: payload.metadata?.components || [],
      labels: payload.metadata?.labels || [],
      dueDate: payload.metadata?.dueDate || "",
      storyPoints: payload.metadata?.storyPoints || "",
      jiraCreatedAt: payload.metadata?.jiraCreatedAt || "",
      jiraUpdatedAt: payload.metadata?.jiraUpdatedAt || "",
      customFields: payload.metadata?.customFields || {},
    };

    const siteHost =
      payload.siteHost ||
      (payload.jiraUrl ? (() => {
        try {
          return new URL(payload.jiraUrl).host;
        } catch {
          return "";
        }
      })() : "");
    const jiraUrl =
      payload.jiraUrl || (siteHost ? `https://${siteHost}/browse/${ticketKey}` : "");

    const normalizedRels = buildNormalizedRelations({
      ticketKey,
      parentKey: meta.parentKey,
      parentSummary: meta.parentSummary,
      explicitRelations: payload.relations || [],
      summary: payload.summary || "",
      descriptionMd: payload.descriptionMd || "",
      comments: payload.comments || [],
      siteHost,
    });

    const outgoingRelInputs: TicketRelationInput[] = normalizedRels
      .filter((r) => r.sourceKey === ticketKey)
      .map((r) => ({
        targetKey: r.targetKey,
        targetSummary: r.targetSummary,
        targetStatus: r.targetStatus,
        targetType: r.targetType,
        targetUrl: r.targetUrl,
        relationType: r.relationType,
        relationLabel: r.relationLabel,
        origin: r.origin,
      }));

    const contentHash = computeCanonicalContentHash({
      summary: payload.summary || "",
      descriptionMd: payload.descriptionMd || "",
      metadata: meta,
      comments: payload.comments || [],
      relations: normalizedRels,
      attachments: payload.attachments || [],
    });

    return withTransaction(db, () => {
      const existingTicket = db
        .prepare("SELECT * FROM tickets WHERE ticket_key = ?")
        .get(ticketKey) as Record<string, unknown> | undefined;

      const prevRevision = Number(existingTicket?.current_revision ?? 0);
      const prevSnapshotRow =
        prevRevision > 0
          ? (db
              .prepare(
                "SELECT * FROM ticket_snapshots WHERE ticket_key = ? AND revision = ?",
              )
              .get(ticketKey, prevRevision) as Record<string, unknown> | undefined)
          : undefined;
      const prevSnap = prevSnapshotRow ? rowToSnapshot(prevSnapshotRow) : null;

      const isIdentical = Boolean(prevSnap && prevSnap.contentHash === contentHash);
      const nextRevision = prevRevision === 0 ? 1 : isIdentical ? prevRevision : prevRevision + 1;
      const revisionCreated = prevRevision === 0 || !isIdentical;

      // Ensure referenced peer tickets exist cleanly as stub rows without overwriting already synced nodes
      for (const rel of normalizedRels) {
        const peerKey = rel.sourceKey === ticketKey ? rel.targetKey : rel.sourceKey;
        const peerUrl =
          rel.targetUrl || (siteHost ? `https://${siteHost}/browse/${peerKey}` : "");
        db.prepare(
          `INSERT INTO tickets (ticket_key, site_host, jira_url, summary, status, issue_type, sync_state, first_synced_at, last_synced_at, last_checked_at)
           VALUES (?, ?, ?, ?, ?, ?, 'stub', '', '', ?)
           ON CONFLICT(ticket_key) DO UPDATE SET
             summary = CASE WHEN tickets.sync_state = 'stub' AND tickets.summary = '' AND excluded.summary != '' THEN excluded.summary ELSE tickets.summary END,
             status = CASE WHEN tickets.sync_state = 'stub' AND tickets.status = '' AND excluded.status != '' THEN excluded.status ELSE tickets.status END,
             issue_type = CASE WHEN tickets.sync_state = 'stub' AND tickets.issue_type = '' AND excluded.issue_type != '' THEN excluded.issue_type ELSE tickets.issue_type END,
             jira_url = CASE WHEN tickets.jira_url = '' AND excluded.jira_url != '' THEN excluded.jira_url ELSE tickets.jira_url END`,
        ).run(
          peerKey,
          siteHost,
          peerUrl,
          rel.targetSummary || "",
          rel.targetStatus || "",
          rel.targetType || "",
          nowIso,
        );
        refreshTicketFtsRow(db, peerKey);
      }

      const firstSyncedAt =
        String(existingTicket?.first_synced_at || "") || nowIso;
      const lastAckRevision =
        prevRevision === 0 ? 1 : Number(existingTicket?.last_ack_revision ?? 1);
      const unreadChanges = nextRevision > lastAckRevision ? 1 : 0;

      db.prepare(
        `INSERT INTO tickets (
           ticket_key, site_host, jira_url, summary, issue_type, status, priority, assignee, reporter,
           sprint, parent_key, fix_versions_json, components_json, labels_json, due_date, story_points,
           jira_created_at, jira_updated_at, sync_state, current_revision, last_ack_revision,
           unread_changes, first_synced_at, last_synced_at, last_checked_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?, ?, ?, ?, ?)
         ON CONFLICT(ticket_key) DO UPDATE SET
           site_host = CASE WHEN excluded.site_host != '' THEN excluded.site_host ELSE tickets.site_host END,
           jira_url = CASE WHEN excluded.jira_url != '' THEN excluded.jira_url ELSE tickets.jira_url END,
           summary = excluded.summary,
           issue_type = excluded.issue_type,
           status = excluded.status,
           priority = excluded.priority,
           assignee = excluded.assignee,
           reporter = excluded.reporter,
           sprint = excluded.sprint,
           parent_key = excluded.parent_key,
           fix_versions_json = excluded.fix_versions_json,
           components_json = excluded.components_json,
           labels_json = excluded.labels_json,
           due_date = excluded.due_date,
           story_points = excluded.story_points,
           jira_created_at = CASE WHEN excluded.jira_created_at != '' THEN excluded.jira_created_at ELSE tickets.jira_created_at END,
           jira_updated_at = excluded.jira_updated_at,
           sync_state = 'synced',
           current_revision = excluded.current_revision,
           last_ack_revision = excluded.last_ack_revision,
           unread_changes = excluded.unread_changes,
           first_synced_at = CASE WHEN tickets.first_synced_at = '' THEN excluded.first_synced_at ELSE tickets.first_synced_at END,
           last_synced_at = CASE WHEN ? = 1 THEN excluded.last_synced_at ELSE tickets.last_synced_at END,
           last_checked_at = excluded.last_checked_at`,
      ).run(
        ticketKey,
        siteHost,
        jiraUrl,
        payload.summary || "",
        meta.issueType || "",
        meta.status || "",
        meta.priority || "",
        meta.assignee || "",
        meta.reporter || "",
        meta.sprint || "",
        meta.parentKey || "",
        JSON.stringify(meta.fixVersions),
        JSON.stringify(meta.components),
        JSON.stringify(meta.labels),
        meta.dueDate || "",
        meta.storyPoints || "",
        meta.jiraCreatedAt || "",
        meta.jiraUpdatedAt || "",
        nextRevision,
        lastAckRevision,
        unreadChanges,
        firstSyncedAt,
        nowIso,
        nowIso,
        revisionCreated ? 1 : 0,
      );

      // Sync normalized graph edges cleanly with real ticket state:
      // 1) Replace all edges authored by this ticketKey
      db.prepare("DELETE FROM ticket_relations WHERE source_key = ?").run(ticketKey);

      // 2) If previous snapshot had a parent that changed or was removed on Jira real, prune the old parent edge
      const prevParent = prevSnap?.metadata?.parentKey ? normalizeTicketKey(prevSnap.metadata.parentKey) : "";
      if (prevParent && prevParent !== meta.parentKey) {
        db.prepare(
          "DELETE FROM ticket_relations WHERE source_key = ? AND target_key = ? AND origin = 'parent_subtask'",
        ).run(prevParent, ticketKey);
      }

      const liveLinkPeers = new Set(
        normalizedRels
          .filter((r) => r.origin === "jira_link")
          .map((r) => (r.sourceKey === ticketKey ? r.targetKey : r.sourceKey)),
      );

      // 3) If a peer was present in this ticket's previous snapshot links and was dropped now, remove stale symmetric jira_link
      if (prevSnap) {
        const prevLinkPeers = new Set(
          (prevSnap.relations || [])
            .filter((r) => r.origin === "jira_link")
            .map((r) => normalizeTicketKey(r.targetKey)),
        );
        for (const oldPeer of prevLinkPeers) {
          if (!liveLinkPeers.has(oldPeer)) {
            db.prepare(
              "DELETE FROM ticket_relations WHERE source_key = ? AND target_key = ? AND origin = 'jira_link'",
            ).run(oldPeer, ticketKey);
          }
        }
      }

      // 4) Authoritative live Extension captures prune any incoming jira_link or old parent_subtask no longer on the real page
      if (payload.capturedFrom === "extension") {
        const existingIncoming = db
          .prepare(
            "SELECT source_key, origin FROM ticket_relations WHERE target_key = ? AND origin IN ('jira_link', 'parent_subtask')",
          )
          .all(ticketKey) as { source_key: string; origin: string }[];

        for (const row of existingIncoming) {
          const src = normalizeTicketKey(String(row.source_key));
          if (row.origin === "jira_link" && !liveLinkPeers.has(src)) {
            db.prepare(
              "DELETE FROM ticket_relations WHERE source_key = ? AND target_key = ? AND origin = 'jira_link'",
            ).run(src, ticketKey);
          } else if (row.origin === "parent_subtask" && src !== meta.parentKey) {
            db.prepare(
              "DELETE FROM ticket_relations WHERE source_key = ? AND target_key = ? AND origin = 'parent_subtask'",
            ).run(src, ticketKey);
          }
        }
      }

      if (meta.parentKey) {
        db.prepare("DELETE FROM ticket_relations WHERE source_key = ? AND target_key = ? AND origin = 'parent_subtask'").run(
          meta.parentKey,
          ticketKey,
        );
      }
      for (const rel of normalizedRels) {
        db.prepare(
          `INSERT INTO ticket_relations (source_key, target_key, relation_type, relation_label, origin, created_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(source_key, target_key, relation_type) DO UPDATE SET
             relation_label = excluded.relation_label,
             origin = excluded.origin`,
        ).run(rel.sourceKey, rel.targetKey, rel.relationType, rel.relationLabel, rel.origin, nowIso);
      }

      let diffResult: SnapshotDiffResult | null = null;
      if (revisionCreated) {
        const storedAtts = (payload.attachments || []).map((att) =>
          storeAttachmentForRevision(db, {
            ticketKey,
            revision: nextRevision,
            input: att,
            attachmentsDir: this.attachmentsDir,
            nowIso,
          }),
        );

        const attsMeta = storedAtts.map((a) => ({
          fileName: a.fileName,
          mimeType: a.mimeType,
          sizeLabel: a.sizeLabel,
          sha256: a.sha256,
          isVideo: a.isVideo,
          skippedReason: a.skippedReason,
        }));

        const draftNextSnap: TicketSnapshot = {
          id: 0,
          ticketKey,
          revision: nextRevision,
          capturedAt: nowIso,
          capturedFrom: payload.capturedFrom ?? "extension",
          contentHash,
          changeSummary: [],
          summary: payload.summary || "",
          status: meta.status || "",
          descriptionMd: payload.descriptionMd || "",
          comments: payload.comments || [],
          relations: outgoingRelInputs,
          attachmentsMeta: attsMeta,
          metadata: meta,
        };

        let changeSummary: string[] = [];
        if (prevSnap) {
          diffResult = computeSnapshotDiff(ticketKey, prevSnap, draftNextSnap);
          changeSummary = diffResult.summaryBadges;
        } else {
          changeSummary = ["Initial snapshot captured"];
        }

        db.prepare(
          `INSERT INTO ticket_snapshots (
             ticket_key, revision, captured_at, captured_from, content_hash, change_summary_json,
             summary, status, description_md, comments_json, relations_json, attachments_meta_json, metadata_json
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          ticketKey,
          nextRevision,
          nowIso,
          payload.capturedFrom ?? "extension",
          contentHash,
          JSON.stringify(changeSummary),
          payload.summary || "",
          meta.status || "",
          payload.descriptionMd || "",
          JSON.stringify(payload.comments || []),
          JSON.stringify(outgoingRelInputs),
          JSON.stringify(attsMeta),
          JSON.stringify(meta),
        );
      } else {
        // Check if previous revision has uncached binary attachment payloads newly supplied on re-sync
        const incomingWithData = (payload.attachments || []).filter(
          (a) => !a.isVideo && (a.base64Content || a.textContent),
        );
        if (incomingWithData.length > 0) {
          const existingAtts = db
            .prepare("SELECT id, file_name, sha256 FROM attachments WHERE ticket_key = ? AND revision = ?")
            .all(ticketKey, nextRevision) as { id: string; file_name: string; sha256: string }[];
          for (const inc of incomingWithData) {
            const matched = existingAtts.find((e) => e.file_name === inc.fileName && !e.sha256);
            if (matched) {
              db.prepare("DELETE FROM attachments WHERE id = ?").run(matched.id);
              storeAttachmentForRevision(db, {
                ticketKey,
                revision: nextRevision,
                input: inc,
                attachmentsDir: this.attachmentsDir,
                nowIso,
              });
            }
          }
        }
      }

      db.prepare(
        `INSERT INTO local_notes (ticket_key, local_status, dev_notes_md, rootcause_solution_md, pinned_comment_ids_json, role_tags_json, custom_tags_json, is_pushed, branches_json, updated_at)
         VALUES (?, 'open', '', '', '[]', '{}', '[]', 0, '[]', ?)
         ON CONFLICT(ticket_key) DO NOTHING`,
      ).run(ticketKey, nowIso);

      if (revisionCreated) {
        recordTicketHistory(db, {
          ticketKey,
          actor: payload.capturedFrom === "extension" ? "extension" : "system",
          action: "snapshot_captured",
          detail:
            prevRevision === 0
              ? "Initial snapshot captured"
              : `Captured snapshot: ${diffResult?.summaryBadges.join(" | ") || "Updated"}`,
          beforeVal: prevRevision > 0 ? `#${prevRevision}` : "",
          afterVal: `#${nextRevision}`,
          createdAt: nowIso,
        });
      }

      refreshTicketFtsRow(db, ticketKey);

      const finalRow = db
        .prepare("SELECT * FROM tickets WHERE ticket_key = ?")
        .get(ticketKey) as Record<string, unknown>;

      return {
        ticket: rowToTicketRecord(db, finalRow),
        revisionCreated,
        changed: !isIdentical && prevRevision > 0,
        diff: diffResult,
      };
    });
  }

  public listTickets(filter?: {
    q?: string;
    syncState?: "all" | "synced" | "stub";
    unreadOnly?: boolean;
    localStatus?: string;
    statuses?: string[];
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
    offset?: number;
  }): TicketRecord[] {
    return this.listTicketsPaged(filter).tickets;
  }

  public listTicketsPaged(filter?: {
    q?: string;
    syncState?: "all" | "synced" | "stub";
    unreadOnly?: boolean;
    localStatus?: string;
    statuses?: string[];
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
    offset?: number;
  }): { tickets: TicketRecord[]; total: number; stats: VaultWorkflowStats } {
    const db = this.db;
    const q = filter?.q?.trim() || "";
    const fetchCap = 2000;

    const statsRow = db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN COALESCE(ln.is_feedback, 0) = 1 THEN 1 ELSE 0 END) AS feedback_cnt,
           SUM(CASE WHEN COALESCE(ln.is_feedback, 0) = 0 AND COALESCE(ln.local_status, 'open') = 'open' THEN 1 ELSE 0 END) AS open_cnt,
           SUM(CASE WHEN COALESCE(ln.is_feedback, 0) = 0 AND ln.local_status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_cnt,
           SUM(CASE WHEN COALESCE(ln.is_feedback, 0) = 0 AND ln.local_status = 'done' THEN 1 ELSE 0 END) AS done_cnt,
           SUM(CASE WHEN COALESCE(ln.is_feedback, 0) = 0 AND COALESCE(ln.is_pushed, 0) = 1 THEN 1 ELSE 0 END) AS pushed_cnt
         FROM tickets t
         LEFT JOIN local_notes ln ON ln.ticket_key = t.ticket_key`,
      )
      .get() as Record<string, unknown> | undefined;

    const stats: VaultWorkflowStats = {
      total: Number(statsRow?.total ?? 0),
      open: Number(statsRow?.open_cnt ?? 0),
      inProgress: Number(statsRow?.in_progress_cnt ?? 0),
      done: Number(statsRow?.done_cnt ?? 0),
      pushed: Number(statsRow?.pushed_cnt ?? 0),
      feedback: Number(statsRow?.feedback_cnt ?? 0),
    };

    let rows: Record<string, unknown>[];
    if (q) {
      const ftsQuery = buildSafeFtsMatchQuery(q, "AND");
      const likePattern = `%${q}%`;
      if (ftsQuery) {
        rows = db
          .prepare(
            `SELECT t.* FROM tickets t
             WHERE (
               t.ticket_key LIKE ? COLLATE NOCASE
               OR t.summary LIKE ? COLLATE NOCASE
               OR t.ticket_key IN (SELECT ticket_key FROM tickets_fts WHERE tickets_fts MATCH ?)
             )
             ORDER BY CASE WHEN t.sync_state = 'synced' THEN 0 ELSE 1 END, t.last_synced_at DESC, t.ticket_key ASC
             LIMIT ?`,
          )
          .all(likePattern, likePattern, ftsQuery, fetchCap);
      } else {
        rows = db
          .prepare(
            `SELECT * FROM tickets WHERE ticket_key LIKE ? COLLATE NOCASE OR summary LIKE ? COLLATE NOCASE LIMIT ?`,
          )
          .all(likePattern, likePattern, fetchCap);
      }
    } else {
      rows = db
        .prepare(
          `SELECT * FROM tickets
           ORDER BY CASE WHEN sync_state = 'synced' THEN 0 ELSE 1 END, last_synced_at DESC, ticket_key ASC
           LIMIT ?`,
        )
        .all(fetchCap);
    }

    let mapped = rows.map((r) => rowToTicketRecord(db, r));
    if (filter?.syncState && filter.syncState !== "all") {
      mapped = mapped.filter((t) => t.syncState === filter.syncState);
    }
    if (filter?.unreadOnly) {
      mapped = mapped.filter((t) => t.unreadChanges);
    }
    if (filter?.localStatus && filter.localStatus !== "all") {
      const targetStatus = normalizeLocalStatus(filter.localStatus);
      mapped = mapped.filter((t) => !t.isFeedback && t.localStatus === targetStatus);
    }

    const multiStatuses = (filter?.statuses ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean);

    const parseBound = (raw: string | undefined, endOfDay: boolean): number | null => {
      const s = raw?.trim();
      if (!s) return null;
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(s)
        ? `${s}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`
        : s;
      const ms = Date.parse(iso);
      return Number.isNaN(ms) ? null : ms;
    };
    const fromMs = parseBound(filter?.dateFrom, false);
    const toMs = parseBound(filter?.dateTo, true);

    type WorkflowSnapshot = {
      localStatus: LocalTaskStatus;
      isPushed: boolean;
      isFeedback: boolean;
      feedbackNote?: string;
    };

    const matchesStatusFilter = (wf: WorkflowSnapshot, selected: string[]) =>
      selected.some((st) => {
        if (st === "feedback") return wf.isFeedback;
        if (st === "pushed") return !wf.isFeedback && wf.isPushed;
        if (st === "open" || st === "in_progress" || st === "done") {
          return !wf.isFeedback && wf.localStatus === st;
        }
        return false;
      });

    if (fromMs !== null || toMs !== null) {
      const histStmt = db.prepare(
        "SELECT action, before_val, after_val, detail, created_at FROM ticket_history WHERE ticket_key = ? ORDER BY created_at ASC, rowid ASC",
      );
      const nextMapped: TicketRecord[] = [];
      for (const t of mapped) {
        const histRows = histStmt.all(t.ticketKey) as {
          action: string;
          before_val?: string;
          after_val?: string;
          detail?: string;
          created_at?: string;
        }[];

        // Determine earliest known creation time of this ticket
        const allTimestamps = [
          t.firstSyncedAt,
          t.lastSyncedAt,
          t.localUpdatedAt,
          ...histRows.map((h) => h.created_at || ""),
        ]
          .map((ts) => (ts ? Date.parse(ts) : Number.NaN))
          .filter((ms) => !Number.isNaN(ms));

        const bornMs = allTimestamps.length > 0 ? Math.min(...allTimestamps) : null;
        if (toMs !== null && bornMs !== null && bornMs > toMs) {
          continue;
        }

        const hasActivityInRange = allTimestamps.some((ms) => {
          if (fromMs !== null && ms < fromMs) return false;
          if (toMs !== null && ms > toMs) return false;
          return true;
        });
        if (!hasActivityInRange) {
          continue;
        }

        // Reconstruct initial workflow state before first recorded history event
        const firstStatusEv = histRows.find((h) => h.action === "status_changed");
        const firstPushEv = histRows.find(
          (h) => h.action === "push_marked" || h.action === "push_unmarked",
        );
        const firstFbEv = histRows.find(
          (h) =>
            (h.action === "feedback_marked" || h.action === "feedback_unmarked") &&
            (h.before_val === "true" || h.before_val === "false"),
        );

        const cur: WorkflowSnapshot = {
          localStatus: firstStatusEv
            ? normalizeLocalStatus(firstStatusEv.before_val)
            : t.localStatus,
          isPushed: firstPushEv
            ? firstPushEv.action === "push_unmarked"
            : t.isPushed,
          isFeedback: firstFbEv
            ? firstFbEv.before_val === "true"
            : t.isFeedback,
          feedbackNote: t.feedbackNote,
        };

        const visitedInRange: WorkflowSnapshot[] = [];
        for (const h of histRows) {
          const evMs = h.created_at ? Date.parse(h.created_at) : Number.NaN;
          if (Number.isNaN(evMs)) continue;
          if (toMs !== null && evMs > toMs) break;

          if (h.action === "status_changed" && h.after_val) {
            cur.localStatus = normalizeLocalStatus(h.after_val);
          } else if (h.action === "push_marked") {
            cur.isPushed = true;
          } else if (h.action === "push_unmarked") {
            cur.isPushed = false;
          } else if (h.action === "feedback_marked") {
            cur.isFeedback = true;
          } else if (h.action === "feedback_unmarked") {
            cur.isFeedback = false;
          }

          if (fromMs === null || evMs >= fromMs) {
            visitedInRange.push({ ...cur });
          }
        }

        const endOfRangeState: WorkflowSnapshot = { ...cur };
        if (visitedInRange.length === 0) {
          visitedInRange.push(endOfRangeState);
        }

        if (multiStatuses.length > 0) {
          const matchedState =
            (matchesStatusFilter(endOfRangeState, multiStatuses) ? endOfRangeState : undefined) ??
            visitedInRange.find((st) => matchesStatusFilter(st, multiStatuses));
          if (!matchedState) continue;
          nextMapped.push({ ...t, historicalWorkflow: matchedState });
        } else {
          nextMapped.push({ ...t, historicalWorkflow: endOfRangeState });
        }
      }
      mapped = nextMapped;
    } else if (multiStatuses.length > 0) {
      mapped = mapped.filter((t) =>
        matchesStatusFilter(
          { localStatus: t.localStatus, isPushed: t.isPushed, isFeedback: t.isFeedback },
          multiStatuses,
        ),
      );
    }

    const total = mapped.length;
    const offset = Math.max(0, filter?.offset ?? 0);
    const limit = Math.min(200, Math.max(1, filter?.limit ?? 100));
    return {
      tickets: mapped.slice(offset, offset + limit),
      total,
      stats,
    };
  }

  public getTicketStatusLite(rawKey: string): {
    exists: boolean;
    ticketKey: string;
    syncState?: "synced" | "stub";
    currentRevision?: number;
    unreadChanges?: boolean;
    lastSyncedAt?: string;
    lastCheckedAt?: string;
  } {
    const key = normalizeTicketKey(rawKey);
    const row = this.db
      .prepare(
        "SELECT ticket_key, sync_state, current_revision, unread_changes, last_synced_at, last_checked_at FROM tickets WHERE ticket_key = ?",
      )
      .get(key) as Record<string, unknown> | undefined;
    if (!row) return { exists: false, ticketKey: key };
    return {
      exists: true,
      ticketKey: key,
      syncState: row.sync_state === "synced" ? "synced" : "stub",
      currentRevision: Number(row.current_revision ?? 0),
      unreadChanges: Number(row.unread_changes ?? 0) === 1,
      lastSyncedAt: String(row.last_synced_at ?? ""),
      lastCheckedAt: String(row.last_checked_at ?? ""),
    };
  }

  public getTicketRelations(rawKey: string): TicketRelationEdge[] {
    const db = this.db;
    const key = normalizeTicketKey(rawKey);
    const rows = db
      .prepare(
        `SELECT r.*,
                src.summary AS src_summary, src.status AS src_status, src.sync_state AS src_sync, src.jira_url AS src_url,
                dst.summary AS dst_summary, dst.status AS dst_status, dst.sync_state AS dst_sync, dst.jira_url AS dst_url
         FROM ticket_relations r
         LEFT JOIN tickets src ON src.ticket_key = r.source_key
         LEFT JOIN tickets dst ON dst.ticket_key = r.target_key
         WHERE r.source_key = ? OR r.target_key = ?
         ORDER BY r.origin ASC, r.relation_type ASC, r.target_key ASC`,
      )
      .all(key, key);

    return rows.map((r) => {
      const sourceKey = String(r.source_key);
      const targetKey = String(r.target_key);
      const isOut = sourceKey === key;
      return {
        sourceKey,
        targetKey,
        relationType: String(r.relation_type),
        relationLabel: String(r.relation_label || r.relation_type),
        origin: (r.origin === "parent_subtask" || r.origin === "inline_ref" ? r.origin : "jira_link"),
        direction: isOut ? "outgoing" : "incoming",
        peerKey: isOut ? targetKey : sourceKey,
        peerSummary: String(isOut ? r.dst_summary ?? "" : r.src_summary ?? ""),
        peerStatus: String(isOut ? r.dst_status ?? "" : r.src_status ?? ""),
        peerSyncState:
          (isOut ? r.dst_sync : r.src_sync) === "synced" ? "synced" : "stub",
        peerUrl: String(isOut ? r.dst_url ?? "" : r.src_url ?? ""),
      };
    });
  }

  public getTicketAttachments(rawKey: string, revision?: number): AttachmentRecord[] {
    const db = this.db;
    const key = normalizeTicketKey(rawKey);
    const rev =
      revision ??
      Number(
        (
          db.prepare("SELECT current_revision FROM tickets WHERE ticket_key = ?").get(key) as
            | { current_revision?: number }
            | undefined
        )?.current_revision ?? 0,
      );
    if (rev <= 0) return [];
    const rows = db
      .prepare(
        "SELECT * FROM attachments WHERE ticket_key = ? AND revision = ? ORDER BY is_pinned_for_ai DESC, is_video ASC, file_name ASC",
      )
      .all(key, rev);
    return rows.map(rowToAttachmentRecord);
  }

  public getLocalNote(rawKey: string): LocalNoteRecord {
    const key = normalizeTicketKey(rawKey);
    const row = this.db
      .prepare("SELECT * FROM local_notes WHERE ticket_key = ?")
      .get(key) as Record<string, unknown> | undefined;
    if (!row) {
      return {
        ticketKey: key,
        localStatus: "open",
        devNotesMd: "",
        rootcauseSolutionMd: "",
        aiSummaryMd: "",
        aiSummaryUpdatedAt: "",
        pinnedCommentIds: [],
        roleTags: {},
        customTags: [],
        branches: [],
        chatSessions: [],
        isPushed: false,
        isFeedback: false,
        feedbackNote: "",
        updatedAt: "",
      };
    }
    return {
      ticketKey: key,
      localStatus: normalizeLocalStatus(row.local_status),
      devNotesMd: String(row.dev_notes_md ?? ""),
      rootcauseSolutionMd: String(row.rootcause_solution_md ?? ""),
      aiSummaryMd: String(row.ai_summary_md ?? ""),
      aiSummaryUpdatedAt: String(row.ai_summary_updated_at ?? ""),
      pinnedCommentIds: parseJsonSafe<string[]>(row.pinned_comment_ids_json, []),
      roleTags: parseJsonSafe<Record<string, string>>(row.role_tags_json, {}),
      customTags: parseJsonSafe<string[]>(row.custom_tags_json, []),
      branches: normalizeBranchEntries(parseJsonSafe<TicketBranchEntry[]>(row.branches_json, [])),
      chatSessions: normalizeChatSessions(parseJsonSafe<ChatSessionEntry[]>(row.chat_sessions_json, [])),
      isPushed: Number(row.is_pushed ?? 0) === 1,
      isFeedback: Number(row.is_feedback ?? 0) === 1,
      feedbackNote: String(row.feedback_note ?? ""),
      updatedAt: String(row.updated_at ?? ""),
    };
  }

  public updateLocalNote(
    rawKey: string,
    patch: Partial<Omit<LocalNoteRecord, "ticketKey" | "updatedAt">>,
    actor: "user" | "mcp" | "system" = "user",
  ): LocalNoteRecord {
    const db = this.db;
    const key = normalizeTicketKey(rawKey);
    const exists = db.prepare("SELECT 1 FROM tickets WHERE ticket_key = ?").get(key);
    if (!exists) {
      throw new Error(`Ticket not found: ${key}`);
    }
    const nowIso = new Date().toISOString();
    const current = this.getLocalNote(key);

    const nextIsFeedback = patch.isFeedback !== undefined ? Boolean(patch.isFeedback) : current.isFeedback;
    const nextFeedbackNote =
      patch.feedbackNote !== undefined ? patch.feedbackNote.trim() : current.feedbackNote;

    if (
      current.isFeedback &&
      nextIsFeedback &&
      ((patch.localStatus !== undefined && patch.localStatus !== current.localStatus) ||
        patch.isPushed === true)
    ) {
      throw new Error("Ticket is marked as Feedback. Unmark Feedback first before changing Dev Status or Push.");
    }

    const nextStatus = patch.localStatus ? normalizeLocalStatus(patch.localStatus) : current.localStatus;
    const nextIsPushed = patch.isPushed !== undefined ? Boolean(patch.isPushed) : current.isPushed;
    const nextBranches =
      patch.branches !== undefined
        ? normalizeBranchEntries(patch.branches, nowIso)
        : current.branches;
    const nextChatSessions =
      patch.chatSessions !== undefined
        ? normalizeChatSessions(patch.chatSessions, nowIso)
        : current.chatSessions;

    // Strict workflow guard:
    // 1. While marked as Pushed, status is locked to DONE unless unmarking push simultaneously or moving into Feedback.
    if (
      !nextIsFeedback &&
      current.isPushed &&
      patch.localStatus !== undefined &&
      nextStatus !== "done" &&
      patch.isPushed !== false
    ) {
      throw new Error("Status is locked to DONE while marked as Pushed. Unmark push first.");
    }
    // 2. Push confirmation (or marking a newly pushed branch) requires status === DONE.
    const prevPushedSet = new Set(current.branches.filter((b) => b.pushed).map((b) => b.name));
    const newlyPushedBranch = nextBranches.some((b) => b.pushed && !prevPushedSet.has(b.name));
    if (!nextIsFeedback && ((nextIsPushed && nextStatus !== "done") || (newlyPushedBranch && nextStatus !== "done"))) {
      throw new Error("Cannot mark as Pushed until local status is DONE.");
    }

    const nextAiSummary = patch.aiSummaryMd !== undefined ? patch.aiSummaryMd : current.aiSummaryMd;
    const aiSummaryChanged =
      patch.aiSummaryMd !== undefined && patch.aiSummaryMd.trim() !== current.aiSummaryMd.trim();
    const nextAiSummaryUpdatedAt =
      aiSummaryChanged && nextAiSummary.trim()
        ? nowIso
        : aiSummaryChanged && !nextAiSummary.trim()
          ? ""
          : current.aiSummaryUpdatedAt;

    const next: LocalNoteRecord = {
      ticketKey: key,
      localStatus: nextStatus,
      devNotesMd: patch.devNotesMd ?? current.devNotesMd,
      rootcauseSolutionMd: patch.rootcauseSolutionMd ?? current.rootcauseSolutionMd,
      aiSummaryMd: nextAiSummary,
      aiSummaryUpdatedAt: nextAiSummaryUpdatedAt,
      pinnedCommentIds: patch.pinnedCommentIds ?? current.pinnedCommentIds,
      roleTags: patch.roleTags ?? current.roleTags,
      customTags: patch.customTags ?? current.customTags,
      branches: nextBranches,
      chatSessions: nextChatSessions,
      isPushed: nextIsPushed,
      isFeedback: nextIsFeedback,
      feedbackNote: nextFeedbackNote,
      updatedAt: nowIso,
    };

    withTransaction(db, () => {
      db.prepare(
        `INSERT INTO local_notes (
           ticket_key, local_status, dev_notes_md, rootcause_solution_md,
           ai_summary_md, ai_summary_updated_at, pinned_comment_ids_json, role_tags_json,
           custom_tags_json, is_pushed, is_feedback, feedback_note,
           branches_json, chat_sessions_json, updated_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(ticket_key) DO UPDATE SET
           local_status = excluded.local_status,
           dev_notes_md = excluded.dev_notes_md,
           rootcause_solution_md = excluded.rootcause_solution_md,
           ai_summary_md = excluded.ai_summary_md,
           ai_summary_updated_at = excluded.ai_summary_updated_at,
           pinned_comment_ids_json = excluded.pinned_comment_ids_json,
           role_tags_json = excluded.role_tags_json,
           custom_tags_json = excluded.custom_tags_json,
           is_pushed = excluded.is_pushed,
           is_feedback = excluded.is_feedback,
           feedback_note = excluded.feedback_note,
           branches_json = excluded.branches_json,
           chat_sessions_json = excluded.chat_sessions_json,
           updated_at = excluded.updated_at`,
      ).run(
        key,
        next.localStatus,
        next.devNotesMd,
        next.rootcauseSolutionMd,
        next.aiSummaryMd,
        next.aiSummaryUpdatedAt,
        JSON.stringify(next.pinnedCommentIds),
        JSON.stringify(next.roleTags),
        JSON.stringify(next.customTags),
        next.isPushed ? 1 : 0,
        next.isFeedback ? 1 : 0,
        next.feedbackNote,
        JSON.stringify(next.branches),
        JSON.stringify(next.chatSessions),
        next.updatedAt,
      );

      if (current.isFeedback !== next.isFeedback) {
        recordTicketHistory(db, {
          ticketKey: key,
          actor,
          action: next.isFeedback ? "feedback_marked" : "feedback_unmarked",
          detail: next.isFeedback
            ? `Marked as Feedback${next.feedbackNote ? ` (${next.feedbackNote})` : ""}`
            : "Unmarked Feedback (restored previous status workflow)",
          beforeVal: String(current.isFeedback),
          afterVal: String(next.isFeedback),
          createdAt: nowIso,
        });
      } else if (next.isFeedback && patch.feedbackNote !== undefined && current.feedbackNote !== next.feedbackNote) {
        recordTicketHistory(db, {
          ticketKey: key,
          actor,
          action: "feedback_marked",
          detail: `Updated Feedback trace note: ${next.feedbackNote || "(empty)"}`,
          createdAt: nowIso,
        });
      }

      if (!next.isFeedback && current.localStatus !== next.localStatus) {
        recordTicketHistory(db, {
          ticketKey: key,
          actor,
          action: "status_changed",
          detail: `Status ${current.localStatus.toUpperCase()} -> ${next.localStatus.toUpperCase()}`,
          beforeVal: current.localStatus,
          afterVal: next.localStatus,
          createdAt: nowIso,
        });
      }

      if (!next.isFeedback && current.isPushed !== next.isPushed) {
        recordTicketHistory(db, {
          ticketKey: key,
          actor,
          action: next.isPushed ? "push_marked" : "push_unmarked",
          detail: next.isPushed ? "Marked ticket code as Pushed" : "Unmarked push confirmation (reverted to Not Pushed)",
          beforeVal: String(current.isPushed),
          afterVal: String(next.isPushed),
          createdAt: nowIso,
        });
      }

      if (patch.branches !== undefined) {
        const oldMap = new Map(current.branches.map((b) => [b.name, b]));
        const newMap = new Map(next.branches.map((b) => [b.name, b]));
        const replacedOldNames = new Set<string>();
        for (const [name, b] of newMap.entries()) {
          const prevB = oldMap.get(name);
          if (!prevB) {
            if (b.previousName && oldMap.has(b.previousName) && !newMap.has(b.previousName)) {
              replacedOldNames.add(b.previousName);
              recordTicketHistory(db, {
                ticketKey: key,
                actor,
                action: "branch_updated",
                detail: `Updated branch ${b.previousName} -> ${name}${b.pushed ? " (pushed)" : ""}`,
                beforeVal: b.previousName,
                afterVal: name,
                createdAt: nowIso,
              });
            } else {
              recordTicketHistory(db, {
                ticketKey: key,
                actor,
                action: "branch_added",
                detail: `Linked Git branch ${name}${b.pushed ? " (pushed)" : ""}`,
                afterVal: name,
                createdAt: nowIso,
              });
            }
          } else {
            if (prevB.previousName !== b.previousName && b.previousName) {
              recordTicketHistory(db, {
                ticketKey: key,
                actor,
                action: "branch_updated",
                detail: `Updated branch ${b.previousName} -> ${name}`,
                beforeVal: b.previousName,
                afterVal: name,
                createdAt: nowIso,
              });
            }
            if (prevB.pushed !== b.pushed) {
              recordTicketHistory(db, {
                ticketKey: key,
                actor,
                action: "branch_push_toggled",
                detail: `Branch ${name}: ${b.pushed ? "Marked Pushed" : "Unmarked Push"}`,
                beforeVal: String(prevB.pushed),
                afterVal: String(b.pushed),
                createdAt: nowIso,
              });
            }
          }
        }
        for (const name of oldMap.keys()) {
          if (!newMap.has(name) && !replacedOldNames.has(name)) {
            recordTicketHistory(db, {
              ticketKey: key,
              actor,
              action: "branch_removed",
              detail: `Removed branch ${name}`,
              beforeVal: name,
              createdAt: nowIso,
            });
          }
        }
      }

      if (patch.chatSessions !== undefined) {
        const oldSess = new Map(current.chatSessions.map((s) => [s.id, s]));
        const newSess = new Map(next.chatSessions.map((s) => [s.id, s]));
        for (const [id, s] of newSess.entries()) {
          if (!oldSess.has(id)) {
            recordTicketHistory(db, {
              ticketKey: key,
              actor,
              action: "session_added",
              detail: `Linked chat session "${s.name}" (${s.id})`,
              afterVal: s.id,
              createdAt: nowIso,
            });
          }
        }
        for (const [id, s] of oldSess.entries()) {
          if (!newSess.has(id)) {
            recordTicketHistory(db, {
              ticketKey: key,
              actor,
              action: "session_removed",
              detail: `Removed chat session "${s.name}" (${s.id})`,
              beforeVal: s.id,
              createdAt: nowIso,
            });
          }
        }
      }

      if (aiSummaryChanged) {
        recordTicketHistory(db, {
          ticketKey: key,
          actor,
          action: "ai_summary_updated",
          detail: "Updated AI Ticket Summary",
          createdAt: nowIso,
        });
      }

      if (patch.devNotesMd !== undefined && current.devNotesMd !== next.devNotesMd) {
        recordTicketHistory(db, {
          ticketKey: key,
          actor,
          action: "noted_updated",
          detail: "Updated Noted box",
          createdAt: nowIso,
        });
      }

      if (patch.rootcauseSolutionMd !== undefined && current.rootcauseSolutionMd !== next.rootcauseSolutionMd) {
        recordTicketHistory(db, {
          ticketKey: key,
          actor,
          action: "rootcause_updated",
          detail: "Updated Rootcause & Solution report box",
          createdAt: nowIso,
        });
      }

      refreshTicketFtsRow(db, key);
    });

    return next;
  }

  public getTicketDiffBetween(
    rawKey: string,
    fromRev?: number,
    toRev?: number,
  ): SnapshotDiffResult | null {
    const db = this.db;
    const key = normalizeTicketKey(rawKey);
    const tRow = db
      .prepare("SELECT current_revision, last_ack_revision FROM tickets WHERE ticket_key = ?")
      .get(key) as { current_revision?: number; last_ack_revision?: number } | undefined;
    if (!tRow) return null;

    const latest = Number(tRow.current_revision ?? 0);
    if (latest <= 1 && !fromRev) return null;

    const targetRev = toRev ?? latest;
    const baseRev =
      fromRev ??
      (Number(tRow.last_ack_revision ?? 0) < targetRev && Number(tRow.last_ack_revision ?? 0) > 0
        ? Number(tRow.last_ack_revision)
        : Math.max(1, targetRev - 1));

    const bRow = db
      .prepare("SELECT * FROM ticket_snapshots WHERE ticket_key = ? AND revision = ?")
      .get(key, baseRev) as Record<string, unknown> | undefined;
    const aRow = db
      .prepare("SELECT * FROM ticket_snapshots WHERE ticket_key = ? AND revision = ?")
      .get(key, targetRev) as Record<string, unknown> | undefined;
    if (!bRow || !aRow) return null;

    return computeSnapshotDiff(key, rowToSnapshot(bRow), rowToSnapshot(aRow));
  }

  public acknowledgeTicketChanges(rawKey: string): TicketRecord | null {
    const db = this.db;
    const key = normalizeTicketKey(rawKey);
    const row = db
      .prepare("SELECT current_revision FROM tickets WHERE ticket_key = ?")
      .get(key) as { current_revision?: number } | undefined;
    if (!row) return null;
    const rev = Number(row.current_revision ?? 0);
    db.prepare(
      "UPDATE tickets SET last_ack_revision = ?, unread_changes = 0 WHERE ticket_key = ?",
    ).run(rev, key);
    const updated = db.prepare("SELECT * FROM tickets WHERE ticket_key = ?").get(key);
    return updated ? rowToTicketRecord(db, updated) : null;
  }

  public findSimilarTickets(rawKey: string, limit = 5): SimilarTicketMatch[] {
    const db = this.db;
    const key = normalizeTicketKey(rawKey);
    const tRow = db
      .prepare("SELECT summary FROM tickets WHERE ticket_key = ?")
      .get(key) as { summary?: string } | undefined;
    if (!tRow?.summary) return [];

    const words = tRow.summary
      .replace(/[^a-zA-Z0-9\u00C0-\u024F\u1E00-\u1EFF\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3)
      .slice(0, 8);
    if (words.length === 0) return [];
    const ftsQuery = buildSafeFtsMatchQuery(words.join(" "), "OR");
    if (!ftsQuery) return [];

    try {
      const rows = db
        .prepare(
          `SELECT t.ticket_key, t.summary, t.status, t.sync_state, bm25(tickets_fts) AS rank
           FROM tickets_fts
           JOIN tickets t ON t.ticket_key = tickets_fts.ticket_key
           WHERE tickets_fts MATCH ? AND t.ticket_key != ? AND t.sync_state = 'synced'
           ORDER BY rank ASC
           LIMIT ?`,
        )
        .all(ftsQuery, key, limit);

      return rows.map((r) => ({
        ticketKey: String(r.ticket_key),
        summary: String(r.summary ?? ""),
        status: String(r.status ?? ""),
        syncState: r.sync_state === "synced" ? "synced" : "stub",
        score: Math.abs(Number(r.rank ?? 0)),
      }));
    } catch {
      return [];
    }
  }

  public getTicketBundle(rawKey: string): TicketFullBundle | null {
    const db = this.db;
    const key = normalizeTicketKey(rawKey);
    const tRow = db.prepare("SELECT * FROM tickets WHERE ticket_key = ?").get(key);
    if (!tRow) return null;

    const ticket = rowToTicketRecord(db, tRow);
    const snapRows = db
      .prepare(
        "SELECT * FROM ticket_snapshots WHERE ticket_key = ? ORDER BY revision DESC",
      )
      .all(key);
    const snaps = snapRows.map(rowToSnapshot);
    const latestSnapshot = snaps[0] ?? null;

    return {
      ticket,
      latestSnapshot,
      revisions: snaps.map((s) => ({
        revision: s.revision,
        capturedAt: s.capturedAt,
        capturedFrom: s.capturedFrom,
        changeSummary: s.changeSummary,
        summary: s.summary,
        status: s.status,
      })),
      diffFromLastAck: this.getTicketDiffBetween(key),
      relations: this.getTicketRelations(key),
      attachments: this.getTicketAttachments(key, ticket.currentRevision),
      localNote: this.getLocalNote(key),
      history: listTicketHistory(db, key),
      similarTickets: this.findSimilarTickets(key),
    };
  }

  public getTicketGraph(rawKey: string, maxDepth = 2): TicketGraphResult {
    const db = this.db;
    const centerKey = normalizeTicketKey(rawKey);
    const depth = Math.min(3, Math.max(1, maxDepth));

    const visited = new Map<string, number>([[centerKey, 0]]);
    const frontier = [centerKey];
    const edgeSet = new Map<string, TicketGraphResult["edges"][number]>();

    for (let h = 1; h <= depth && frontier.length > 0; h++) {
      const nextFrontier: string[] = [];
      for (const nodeKey of frontier) {
        const rels = db
          .prepare("SELECT * FROM ticket_relations WHERE source_key = ? OR target_key = ?")
          .all(nodeKey, nodeKey);
        for (const r of rels) {
          const s = String(r.source_key);
          const t = String(r.target_key);
          const edgeKey = `${s}->${t}::${String(r.relation_type)}`;
          if (!edgeSet.has(edgeKey)) {
            edgeSet.set(edgeKey, {
              source: s,
              target: t,
              relationType: String(r.relation_type),
              relationLabel: String(r.relation_label || r.relation_type),
              origin: (r.origin === "parent_subtask" || r.origin === "inline_ref" ? r.origin : "jira_link"),
            });
          }
          const peer = s === nodeKey ? t : s;
          if (!visited.has(peer)) {
            visited.set(peer, h);
            nextFrontier.push(peer);
          }
        }
      }
      frontier.splice(0, frontier.length, ...nextFrontier);
    }

    const nodes: TicketGraphNode[] = [];
    for (const [k, hop] of visited.entries()) {
      const row = db.prepare("SELECT * FROM tickets WHERE ticket_key = ?").get(k) as
        | Record<string, unknown>
        | undefined;
      nodes.push({
        ticketKey: k,
        summary: String(row?.summary ?? ""),
        status: String(row?.status ?? ""),
        issueType: String(row?.issue_type ?? ""),
        syncState: row?.sync_state === "synced" ? "synced" : "stub",
        hop,
        jiraUrl: String(row?.jira_url ?? ""),
      });
    }

    return {
      centerKey,
      nodes: nodes.sort((a, b) => a.hop - b.hop || a.ticketKey.localeCompare(b.ticketKey)),
      edges: Array.from(edgeSet.values()),
    };
  }

  public getAttachmentById(id: string): AttachmentRecord | null {
    const row = this.db.prepare("SELECT * FROM attachments WHERE id = ?").get(id);
    return row ? rowToAttachmentRecord(row) : null;
  }

  public toggleAttachmentPin(id: string, pinned: boolean): AttachmentRecord | null {
    this.db
      .prepare("UPDATE attachments SET is_pinned_for_ai = ? WHERE id = ?")
      .run(pinned ? 1 : 0, id);
    return this.getAttachmentById(id);
  }

  public addManualAttachment(
    rawKey: string,
    input: { fileName: string; mimeType?: string; base64Content?: string; textContent?: string },
  ): AttachmentRecord {
    const db = this.db;
    const key = normalizeTicketKey(rawKey);
    const tRow = db
      .prepare("SELECT current_revision FROM tickets WHERE ticket_key = ?")
      .get(key) as { current_revision?: number } | undefined;
    if (!tRow) {
      throw new Error(`Ticket not found: ${key}`);
    }
    const rev = Math.max(1, Number(tRow.current_revision ?? 1));
    const rec = storeAttachmentForRevision(db, {
      ticketKey: key,
      revision: rev,
      input: {
        fileName: input.fileName,
        mimeType: input.mimeType,
        base64Content: input.base64Content,
        textContent: input.textContent,
        sourceSection: "attachments",
      },
      attachmentsDir: this.attachmentsDir,
      nowIso: new Date().toISOString(),
    });
    refreshTicketFtsRow(db, key);
    return rec;
  }

  public deleteTicket(rawKey: string): boolean {
    const db = this.db;
    const key = normalizeTicketKey(rawKey);
    const res = db.prepare("DELETE FROM tickets WHERE ticket_key = ?").run(key);
    db.prepare("DELETE FROM tickets_fts WHERE ticket_key = ?").run(key);
    return Number(res.changes ?? 0) > 0;
  }

  public importOfficialContent(
    format: "xml" | "html" | "json",
    rawContent: string,
  ): { importedCount: number; tickets: TicketRecord[] } {
    if (format === "xml") {
      const payloads = parseJiraXmlExport(rawContent);
      const out = payloads.map((p) => this.ingestTicket(p).ticket);
      return { importedCount: out.length, tickets: out };
    }

    if (format === "html") {
      const keyMatch = /([A-Z][A-Z0-9_]{1,14}-\d{1,7})/.exec(rawContent);
      const summaryMatch = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(rawContent);
      if (!keyMatch) {
        throw new Error("Could not find Jira issue key inside HTML export.");
      }
      const res = this.ingestTicket({
        ticketKey: keyMatch[1],
        summary: summaryMatch ? summaryMatch[1].replace(/<[^>]+>/g, "").trim() : keyMatch[1],
        descriptionMd: htmlStringToMarkdown(rawContent),
        metadata: { fixVersions: [], components: [], labels: [], customFields: {} },
        comments: [],
        relations: [],
        attachments: [],
        capturedFrom: "html_import",
      });
      return { importedCount: 1, tickets: [res.ticket] };
    }

    const parsed = JSON.parse(rawContent) as
      | JiraIngestPayload
      | JiraIngestPayload[]
      | { tickets?: JiraIngestPayload[]; localNotes?: LocalNoteRecord[] };
    const list = Array.isArray(parsed)
      ? parsed
      : "tickets" in parsed && Array.isArray(parsed.tickets)
        ? parsed.tickets
        : [parsed as JiraIngestPayload];
    const out = list.map((p) => this.ingestTicket({ ...p, capturedFrom: "json_backup" }).ticket);

    if (!Array.isArray(parsed) && "localNotes" in parsed && Array.isArray(parsed.localNotes)) {
      for (const note of parsed.localNotes) {
        if (!note?.ticketKey) continue;
        const normStatus = normalizeLocalStatus(note.localStatus);
        const canPush = normStatus === "done" && Boolean(note.isPushed);
        try {
          this.updateLocalNote(
            note.ticketKey,
            {
              isFeedback: false,
              feedbackNote: note.feedbackNote ?? "",
              localStatus: normStatus,
              isPushed: canPush,
              devNotesMd: note.devNotesMd ?? "",
              rootcauseSolutionMd: note.rootcauseSolutionMd ?? "",
              aiSummaryMd: note.aiSummaryMd ?? "",
              pinnedCommentIds: Array.isArray(note.pinnedCommentIds) ? note.pinnedCommentIds : [],
              roleTags: note.roleTags ?? {},
              customTags: Array.isArray(note.customTags) ? note.customTags : [],
              branches: Array.isArray(note.branches) ? note.branches : [],
              chatSessions: Array.isArray(note.chatSessions) ? note.chatSessions : [],
            },
            "system",
          );
          if (note.isFeedback) {
            this.updateLocalNote(
              note.ticketKey,
              { isFeedback: true, feedbackNote: note.feedbackNote ?? "" },
              "system",
            );
          }
        } catch {
          // Skip orphan notes targeting tickets not present in vault
        }
      }
    }

    return { importedCount: out.length, tickets: out };
  }

  public exportBackupJson(): {
    exportedAt: string;
    service: "jira-controller";
    version: string;
    tickets: JiraIngestPayload[];
    localNotes: LocalNoteRecord[];
  } {
    const synced = this.listTickets({ syncState: "synced", limit: 5000 });
    const payloads: JiraIngestPayload[] = [];
    const notes: LocalNoteRecord[] = [];

    for (const t of synced) {
      const bundle = this.getTicketBundle(t.ticketKey);
      if (!bundle?.latestSnapshot) continue;
      const snap = bundle.latestSnapshot;
      payloads.push({
        ticketKey: t.ticketKey,
        siteHost: t.siteHost,
        jiraUrl: t.jiraUrl,
        summary: snap.summary,
        descriptionMd: snap.descriptionMd,
        metadata: snap.metadata,
        comments: snap.comments,
        relations: snap.relations,
        attachments: bundle.attachments.map((a) => ({
          fileName: a.fileName,
          mimeType: a.mimeType,
          sizeBytes: a.sizeBytes,
          sizeLabel: a.sizeLabel,
          mediaId: a.mediaId,
          isVideo: a.isVideo,
          sourceSection: a.sourceSection,
          textContent: a.extractedText,
        })),
        capturedFrom: "json_backup",
      });
      notes.push(bundle.localNote);
    }

    return {
      exportedAt: new Date().toISOString(),
      service: "jira-controller",
      version: "1.0.0",
      tickets: payloads,
      localNotes: notes,
    };
  }
}

export const defaultJiraVault = new JiraVaultService();
