import { readFileSync } from "node:fs";
import { z } from "zod";
import type { TicketComment } from "../../shared/types.ts";
import { resolveSafeAttachmentPath } from "../engine/attachmentVault.ts";
import { defaultJiraVault } from "../engine/ingestService.ts";
import { emitVaultEvent } from "./events.ts";
import { jsonError, jsonOk, parseJsonBody, requireAuthorizedCaller } from "./http.ts";

const AttachmentInputSchema = z.object({
  fileName: z.string().min(1),
  mimeType: z.string().optional(),
  sizeBytes: z.number().optional(),
  sizeLabel: z.string().optional(),
  addedAt: z.string().optional(),
  mediaId: z.string().optional(),
  sourceSection: z.enum(["attachments", "description", "comment"]).optional(),
  sourceUrl: z.string().optional(),
  base64Content: z.string().optional(),
  textContent: z.string().optional(),
  isVideo: z.boolean().optional(),
});

const RelationInputSchema = z.object({
  targetKey: z.string().min(2),
  targetSummary: z.string().optional(),
  targetStatus: z.string().optional(),
  targetType: z.string().optional(),
  targetUrl: z.string().optional(),
  relationType: z.string().optional().default("relates_to"),
  relationLabel: z.string().optional().default("Relates to"),
  origin: z.enum(["jira_link", "parent_subtask", "inline_ref"]).optional().default("jira_link"),
});

const BaseCommentSchema = z.object({
  id: z.string().min(1),
  author: z.string().default("Unknown"),
  createdAt: z.string().default(""),
  updatedAt: z.string().optional(),
  bodyMd: z.string().default(""),
  isEdited: z.boolean().optional(),
  parentId: z.string().optional(),
});

const CommentSchema: z.ZodType<TicketComment> = BaseCommentSchema.extend({
  replies: z.array(z.lazy(() => CommentSchema)).optional(),
});

const IngestPayloadSchema = z.object({
  ticketKey: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,14}-\d{1,7}$/),
  siteHost: z.string().optional(),
  jiraUrl: z.string().optional(),
  summary: z.string().default(""),
  descriptionMd: z.string().default(""),
  metadata: z
    .object({
      issueType: z.string().optional(),
      status: z.string().optional(),
      priority: z.string().optional(),
      assignee: z.string().optional(),
      reporter: z.string().optional(),
      sprint: z.string().optional(),
      parentKey: z.string().optional(),
      parentSummary: z.string().optional(),
      fixVersions: z.array(z.string()).default([]),
      components: z.array(z.string()).default([]),
      labels: z.array(z.string()).default([]),
      dueDate: z.string().optional(),
      storyPoints: z.string().optional(),
      jiraCreatedAt: z.string().optional(),
      jiraUpdatedAt: z.string().optional(),
      customFields: z.record(z.string(), z.string()).default({}),
    })
    .default({ fixVersions: [], components: [], labels: [], customFields: {} }),
  comments: z.array(CommentSchema).default([]),
  relations: z.array(RelationInputSchema).default([]),
  attachments: z.array(AttachmentInputSchema).default([]),
  capturedFrom: z.enum(["extension", "xml_import", "html_import", "json_backup", "manual"]).optional(),
  activeActivityTab: z.string().optional(),
  hadCollapsedComments: z.boolean().optional(),
});

const BranchEntrySchema = z.object({
  name: z.string().trim().min(1),
  previousName: z.string().trim().optional(),
  previousNames: z.array(z.string().trim().min(1)).optional(),
  pushed: z.boolean().default(false),
  pushedAt: z.string().optional(),
  replacedAt: z.string().optional(),
  note: z.string().optional(),
});

const ChatSessionSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  tool: z.string().optional(),
  addedAt: z.string().optional(),
});

const LocalNotePatchSchema = z.object({
  localStatus: z.enum(["open", "in_progress", "done"]).optional(),
  devNotesMd: z.string().optional(),
  rootcauseSolutionMd: z.string().optional(),
  aiSummaryMd: z.string().optional(),
  pinnedCommentIds: z.array(z.string()).optional(),
  roleTags: z.record(z.string(), z.string()).optional(),
  customTags: z.array(z.string()).optional(),
  isPushed: z.boolean().optional(),
  isFeedback: z.boolean().optional(),
  feedbackNote: z.string().optional(),
  branches: z.array(BranchEntrySchema).optional(),
  chatSessions: z.array(ChatSessionSchema).optional(),
});

export async function handleTicketRoutes(req: Request, url: URL): Promise<Response | null> {
  const path = url.pathname;

  if (path === "/api/ingest" && req.method === "POST") {
    const authErr = requireAuthorizedCaller(req);
    if (authErr) return authErr;
    try {
      const raw = await parseJsonBody<unknown>(req);
      const parsed = IngestPayloadSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonError(
          `Invalid ingest payload: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
          400,
          req,
        );
      }
      const result = defaultJiraVault.ingestTicket(parsed.data as Parameters<typeof defaultJiraVault.ingestTicket>[0]);
      emitVaultEvent("tickets_changed", result.ticket.ticketKey);
      return jsonOk(result, 200, req);
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : String(err), 400, req);
    }
  }

  if (path === "/api/tickets" && req.method === "GET") {
    const q = url.searchParams.get("q") ?? undefined;
    const syncState = (url.searchParams.get("syncState") as "all" | "synced" | "stub" | null) ?? "all";
    const unreadOnly = url.searchParams.get("unreadOnly") === "1" || url.searchParams.get("unreadOnly") === "true";
    const localStatus = url.searchParams.get("localStatus") ?? undefined;
    const statusesRaw = url.searchParams.get("statuses") ?? "";
    const statuses = statusesRaw
      ? statusesRaw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    const dateFrom = url.searchParams.get("dateFrom") ?? undefined;
    const dateTo = url.searchParams.get("dateTo") ?? undefined;
    const limit = Number(url.searchParams.get("limit") ?? "100");
    const offset = Number(url.searchParams.get("offset") ?? "0");
    const paged = defaultJiraVault.listTicketsPaged({
      q,
      syncState,
      unreadOnly,
      localStatus,
      statuses,
      dateFrom,
      dateTo,
      limit,
      offset,
    });
    return jsonOk({ tickets: paged.tickets, total: paged.total, stats: paged.stats }, 200, req);
  }

  if (path === "/api/import" && req.method === "POST") {
    const authErr = requireAuthorizedCaller(req);
    if (authErr) return authErr;
    try {
      const body = await parseJsonBody<{ format: "xml" | "html" | "json"; content: string }>(req);
      if (!body.format || !body.content) {
        return jsonError("Both format (xml|html|json) and content are required.", 400, req);
      }
      const res = defaultJiraVault.importOfficialContent(body.format, body.content);
      emitVaultEvent("tickets_changed");
      return jsonOk(res, 200, req);
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : String(err), 400, req);
    }
  }

  if (path === "/api/backup/export" && req.method === "GET") {
    return jsonOk(defaultJiraVault.exportBackupJson(), 200, req);
  }

  const attFileMatch = /^\/api\/attachments\/([^/]+)\/file$/.exec(path);
  if (attFileMatch && req.method === "GET") {
    const att = defaultJiraVault.getAttachmentById(attFileMatch[1]);
    if (!att || !att.localRelPath) {
      return jsonError("Attachment binary not found.", 404, req);
    }
    const safePath = resolveSafeAttachmentPath(att.localRelPath);
    if (!safePath) {
      return jsonError("Attachment file missing on disk.", 404, req);
    }
    const buf = readFileSync(safePath);
    return new Response(buf, {
      status: 200,
      headers: {
        "Content-Type": att.mimeType || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `inline; filename="${encodeURIComponent(att.fileName)}"`,
      },
    });
  }

  const attPinMatch = /^\/api\/attachments\/([^/]+)\/pin$/.exec(path);
  if (attPinMatch && req.method === "POST") {
    const authErr = requireAuthorizedCaller(req);
    if (authErr) return authErr;
    const body = await parseJsonBody<{ pinned: boolean }>(req);
    const updated = defaultJiraVault.toggleAttachmentPin(attPinMatch[1], Boolean(body.pinned));
    if (updated) emitVaultEvent("tickets_changed", updated.ticketKey);
    return updated
      ? jsonOk({ attachment: updated }, 200, req)
      : jsonError("Attachment not found.", 404, req);
  }

  const statusMatch = /^\/api\/tickets\/([^/]+)\/status$/.exec(path);
  if (statusMatch && req.method === "GET") {
    const authErr = requireAuthorizedCaller(req);
    if (authErr) return authErr;
    return jsonOk(defaultJiraVault.getTicketStatusLite(decodeURIComponent(statusMatch[1])), 200, req);
  }

  const ackMatch = /^\/api\/tickets\/([^/]+)\/ack$/.exec(path);
  if (ackMatch && req.method === "POST") {
    const authErr = requireAuthorizedCaller(req);
    if (authErr) return authErr;
    const updated = defaultJiraVault.acknowledgeTicketChanges(decodeURIComponent(ackMatch[1]));
    if (updated) emitVaultEvent("tickets_changed", updated.ticketKey);
    return updated
      ? jsonOk({ ticket: updated }, 200, req)
      : jsonError("Ticket not found.", 404, req);
  }

  const diffMatch = /^\/api\/tickets\/([^/]+)\/diff$/.exec(path);
  if (diffMatch && req.method === "GET") {
    const fromRev = url.searchParams.get("from");
    const toRev = url.searchParams.get("to");
    const diff = defaultJiraVault.getTicketDiffBetween(
      decodeURIComponent(diffMatch[1]),
      fromRev ? Number(fromRev) : undefined,
      toRev ? Number(toRev) : undefined,
    );
    return jsonOk({ diff }, 200, req);
  }

  const graphMatch = /^\/api\/tickets\/([^/]+)\/graph$/.exec(path);
  if (graphMatch && req.method === "GET") {
    const depth = Number(url.searchParams.get("depth") ?? "2");
    return jsonOk(defaultJiraVault.getTicketGraph(decodeURIComponent(graphMatch[1]), depth), 200, req);
  }

  const noteMatch = /^\/api\/tickets\/([^/]+)\/notes$/.exec(path);
  if (noteMatch && (req.method === "PUT" || req.method === "PATCH")) {
    const authErr = requireAuthorizedCaller(req);
    if (authErr) return authErr;
    try {
      const raw = await parseJsonBody<unknown>(req);
      const parsed = LocalNotePatchSchema.safeParse(raw);
      if (!parsed.success) {
        return jsonError("Invalid local note payload.", 400, req);
      }
      const note = defaultJiraVault.updateLocalNote(decodeURIComponent(noteMatch[1]), parsed.data, "user");
      emitVaultEvent("tickets_changed", note.ticketKey);
      return jsonOk({ localNote: note }, 200, req);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const code = msg.startsWith("Ticket not found") ? 404 : 400;
      return jsonError(msg, code, req);
    }
  }

  const manualAttMatch = /^\/api\/tickets\/([^/]+)\/attachments$/.exec(path);
  if (manualAttMatch && req.method === "POST") {
    const authErr = requireAuthorizedCaller(req);
    if (authErr) return authErr;
    try {
      const body = await parseJsonBody<{
        fileName: string;
        mimeType?: string;
        base64Content?: string;
        textContent?: string;
      }>(req);
      if (!body.fileName) return jsonError("fileName is required.", 400, req);
      const att = defaultJiraVault.addManualAttachment(decodeURIComponent(manualAttMatch[1]), body);
      emitVaultEvent("tickets_changed", att.ticketKey);
      return jsonOk({ attachment: att }, 201, req);
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : String(err), 400, req);
    }
  }

  const detailMatch = /^\/api\/tickets\/([^/]+)$/.exec(path);
  if (detailMatch && req.method === "GET") {
    const bundle = defaultJiraVault.getTicketBundle(decodeURIComponent(detailMatch[1]));
    return bundle ? jsonOk(bundle, 200, req) : jsonError("Ticket not found.", 404, req);
  }

  if (detailMatch && req.method === "DELETE") {
    const authErr = requireAuthorizedCaller(req);
    if (authErr) return authErr;
    const keyToDel = decodeURIComponent(detailMatch[1]);
    const deleted = defaultJiraVault.deleteTicket(keyToDel);
    if (deleted) emitVaultEvent("tickets_changed", keyToDel);
    return deleted ? jsonOk({ ok: true }, 200, req) : jsonError("Ticket not found.", 404, req);
  }

  return null;
}
