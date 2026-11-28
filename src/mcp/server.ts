import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { JIRA_MCP_PLAYBOOK } from "../../shared/mcpPlaybook.ts";
import { ATTACHMENTS_DIR } from "../../server/config.ts";
import { resolveSafeAttachmentPath } from "../../server/engine/attachmentVault.ts";
import { defaultJiraVault } from "../../server/engine/ingestService.ts";
import { defaultAuditLog, formatAuditPreview } from "../../server/storage/auditLog.ts";
import { closeJiraDb } from "../../server/storage/sqliteDb.ts";

function textJson(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: "text" as const, text: msg }],
  };
}

function inferResultCount(data: unknown): number | undefined {
  if (!data || typeof data !== "object") return undefined;
  const obj = data as Record<string, unknown>;
  for (const key of ["tickets", "attachments", "nodes", "edges", "comments", "similarTickets"]) {
    if (Array.isArray(obj[key])) return obj[key].length;
  }
  return undefined;
}

async function withAudit<T>(
  toolName: string,
  meta: { ticketKey?: string; queryText?: string; args: unknown },
  fn: () => Promise<T> | T,
) {
  const start = performance.now();
  try {
    const data = await fn();
    const { responsePreview, responseBytes } = formatAuditPreview(data);
    defaultAuditLog.append({
      source: "MCP",
      toolName,
      ticketKey: meta.ticketKey,
      queryText: meta.queryText,
      toolArgsJson: JSON.stringify(meta.args ?? {}),
      status: "OK",
      durationMs: Math.round(performance.now() - start),
      resultCount: inferResultCount(data),
      responsePreview,
      responseBytes,
    });
    return textJson(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    defaultAuditLog.append({
      source: "MCP",
      toolName,
      ticketKey: meta.ticketKey,
      queryText: meta.queryText,
      toolArgsJson: JSON.stringify(meta.args ?? {}),
      status: "ERROR",
      durationMs: Math.round(performance.now() - start),
      errorMessage: msg,
    });
    return errorResult(err);
  }
}

export function createJiraControllerMcpServer(): McpServer {
  const server = new McpServer(
    {
      name: "jira-controller",
      version: "1.0.0",
    },
    {
      instructions: JIRA_MCP_PLAYBOOK,
    },
  );

  server.registerTool(
    "list_tickets",
    {
      title: "List Offline Jira Tickets",
      description:
        "List offline Jira tickets in the local vault with status/feedback filters, date range, comment/attachment counts, linked branches, and chat sessions. Zero network requests.",
      inputSchema: {
        q: z.string().optional(),
        syncState: z.enum(["all", "synced", "stub"]).default("all"),
        localStatus: z
          .enum(["all", "open", "in_progress", "done"])
          .default("all"),
        statuses: z.array(z.enum(["open", "in_progress", "done", "pushed", "feedback"])).optional(),
        dateFrom: z.string().optional(),
        dateTo: z.string().optional(),
        limit: z.number().int().min(1).max(200).default(50),
        offset: z.number().int().min(0).default(0),
      },
    },
    async (args) =>
      withAudit(
        "list_tickets",
        { queryText: args.q || `syncState=${args.syncState} statuses=${args.statuses?.join(",") ?? args.localStatus}`, args },
        () => {
          const res = defaultJiraVault.listTicketsPaged({
            q: args.q,
            syncState: args.syncState,
            localStatus: args.localStatus,
            statuses: args.statuses,
            dateFrom: args.dateFrom,
            dateTo: args.dateTo,
            limit: args.limit,
            offset: args.offset,
          });
          return { count: res.tickets.length, total: res.total, tickets: res.tickets };
        },
      ),
  );

  server.registerTool(
    "get_ticket_detail",
    {
      title: "Get Offline Jira Ticket Detail",
      description:
        "Read clean Markdown description, metadata, prioritized/all comments, local dev notes, similar past tickets, and non-video attachment paths for a synced Jira ticket.",
      inputSchema: {
        ticketKey: z.string().min(2),
        commentMode: z.enum(["pinned_or_recent", "all"]).default("all"),
        recentLimit: z.number().int().min(1).max(100).default(15),
      },
    },
    async ({ ticketKey, commentMode, recentLimit }) =>
      withAudit(
        "get_ticket_detail",
        { ticketKey, queryText: `mode=${commentMode}`, args: { ticketKey, commentMode, recentLimit } },
        () => {
          const bundle = defaultJiraVault.getTicketBundle(ticketKey);
          if (!bundle) {
            throw new Error(`Ticket ${ticketKey} not found in offline vault.`);
          }
          if (bundle.ticket.syncState === "stub") {
            return {
              ticket: bundle.ticket,
              notice:
                "Ticket is currently a stub (referenced by another ticket, not yet clipped from Jira). Open its Jira URL in Chrome and click Save in Jira Controller Extension.",
              relations: bundle.relations,
              localNote: bundle.localNote,
            };
          }

          const allComments = bundle.latestSnapshot?.comments ?? [];
          const pinnedSet = new Set(bundle.localNote.pinnedCommentIds);
          const comments =
            commentMode === "pinned_or_recent" && allComments.length > recentLimit
              ? allComments.filter(
                  (c, idx) => pinnedSet.has(c.id) || idx >= allComments.length - recentLimit,
                )
              : allComments;

          return {
            ticket: bundle.ticket,
            revision: bundle.latestSnapshot?.revision ?? 1,
            capturedAt: bundle.latestSnapshot?.capturedAt,
            unreadChanges: bundle.ticket.unreadChanges,
            diffSummaryBadges: bundle.diffFromLastAck?.summaryBadges ?? [],
            descriptionMd: bundle.latestSnapshot?.descriptionMd ?? "",
            totalComments: allComments.length,
            returnedCommentsCount: comments.length,
            comments,
            relations: bundle.relations,
            attachments: bundle.attachments.map((a) => ({
              id: a.id,
              fileName: a.fileName,
              mimeType: a.mimeType,
              sizeLabel: a.sizeLabel,
              isVideo: a.isVideo,
              skippedReason: a.skippedReason,
              isPinnedForAi: a.isPinnedForAi,
              absolutePath: a.localRelPath
                ? resolveSafeAttachmentPath(a.localRelPath, ATTACHMENTS_DIR) ?? undefined
                : undefined,
              hasExtractedText: Boolean(a.extractedText),
            })),
            activeBranches: bundle.localNote.branches.map((b) => ({
              name: b.name,
              pushed: b.pushed,
              ...(b.pushedAt ? { pushedAt: b.pushedAt } : {}),
              ...(b.note ? { note: b.note } : {}),
            })),
            localNote: bundle.localNote,
            history: bundle.history.slice(0, 20),
            similarTickets: bundle.similarTickets,
          };
        },
      ),
  );

  server.registerTool(
    "get_ticket_relations",
    {
      title: "Get Normalized Jira Ticket Relations & Graph",
      description:
        "Inspect normalized 1-hop or 2-hop parent/subtask, Jira link (blocks/relates/duplicates), and inline Ref edges showing synced vs unclipped stub nodes without data duplication.",
      inputSchema: {
        ticketKey: z.string().min(2),
        depth: z.number().int().min(1).max(3).default(2),
      },
    },
    async ({ ticketKey, depth }) =>
      withAudit(
        "get_ticket_relations",
        { ticketKey, queryText: `depth=${depth}`, args: { ticketKey, depth } },
        () => defaultJiraVault.getTicketGraph(ticketKey, depth),
      ),
  );

  server.registerTool(
    "get_ticket_diff",
    {
      title: "Get Ticket Snapshot Diff Between Revisions",
      description:
        "Compare ticket state between revisions (defaults to latest vs last acknowledged/previous revision): highlights description edits, added/silently-edited/deleted comments, status/meta changes, and new attachments.",
      inputSchema: {
        ticketKey: z.string().min(2),
        fromRevision: z.number().int().min(1).optional(),
        toRevision: z.number().int().min(1).optional(),
      },
    },
    async ({ ticketKey, fromRevision, toRevision }) =>
      withAudit(
        "get_ticket_diff",
        { ticketKey, queryText: `from=${fromRevision ?? "auto"} to=${toRevision ?? "latest"}`, args: { ticketKey, fromRevision, toRevision } },
        () => {
          const diff = defaultJiraVault.getTicketDiffBetween(ticketKey, fromRevision, toRevision);
          if (!diff) {
            return {
              ticketKey,
              hasChanges: false,
              message: "Only 1 snapshot exists or revisions not found for comparison.",
            };
          }
          return diff;
        },
      ),
  );

  server.registerTool(
    "search_tickets",
    {
      title: "Full-Text & Filter Search Offline Jira Vault",
      description:
        "Fast offline SQLite FTS5 + metadata search across ticket keys, summaries, descriptions, comments, Git branch names, chat session IDs/names, AI summaries, private dev notes, labels, and extracted attachment contents (.json/.txt/.xlsx/.docx/.pdf). Also supports statuses and dateFrom/dateTo date-range filters.",
      inputSchema: {
        query: z.string().optional(),
        statuses: z.array(z.enum(["open", "in_progress", "done", "pushed", "feedback"])).optional(),
        dateFrom: z.string().optional(),
        dateTo: z.string().optional(),
        limit: z.number().int().min(1).max(100).default(25),
        offset: z.number().int().min(0).default(0),
      },
    },
    async ({ query, statuses, dateFrom, dateTo, limit, offset }) =>
      withAudit(
        "search_tickets",
        {
          queryText:
            query ||
            [statuses?.join(","), dateFrom, dateTo].filter(Boolean).join(" ") ||
            "all",
          args: { query, statuses, dateFrom, dateTo, limit, offset },
        },
        () => {
          const res = defaultJiraVault.listTicketsPaged({
            q: query?.trim() || undefined,
            statuses,
            dateFrom,
            dateTo,
            limit,
            offset,
          });
          return {
            query: query ?? "",
            count: res.tickets.length,
            total: res.total,
            tickets: res.tickets,
          };
        },
      ),
  );

  server.registerTool(
    "get_ticket_attachments",
    {
      title: "Get Local Cached Attachment Paths & Extracted Spec Text",
      description:
        "Returns local disk absolute paths for cached screenshots/spec documents (excluding skipped video files) plus extracted text from JSON/TXT/CSV/HAR/DOCX/XLSX/PDF files.",
      inputSchema: {
        ticketKey: z.string().min(2),
        includeExtractedText: z.boolean().default(true),
      },
    },
    async ({ ticketKey, includeExtractedText }) =>
      withAudit(
        "get_ticket_attachments",
        { ticketKey, queryText: `includeText=${includeExtractedText}`, args: { ticketKey, includeExtractedText } },
        () => {
          const list = defaultJiraVault.getTicketAttachments(ticketKey);
          return {
            ticketKey,
            count: list.length,
            attachments: list.map((a) => ({
              id: a.id,
              fileName: a.fileName,
              mimeType: a.mimeType,
              sizeLabel: a.sizeLabel,
              isVideo: a.isVideo,
              skippedReason: a.skippedReason,
              isPinnedForAi: a.isPinnedForAi,
              sha256: a.sha256,
              absolutePath: a.localRelPath
                ? resolveSafeAttachmentPath(a.localRelPath, ATTACHMENTS_DIR) ?? undefined
                : undefined,
              extractedText: includeExtractedText && a.extractedText
                ? a.extractedText.slice(0, 12_000)
                : undefined,
            })),
          };
        },
      ),
  );

  server.registerTool(
    "save_local_note",
    {
      title: "Update Local Workflow Status, Feedback, Branches, Sessions, Noted & AI Summary",
      description:
        "Explicit user request only (never call unprompted): check/update local task status (open | in_progress | done), toggle Feedback (isFeedback / feedbackNote), record or replace Git branch names (addBranch / replaceBranch / removeBranch / branches - replaceBranch supersedes the old branch while keeping only newName as the active branch), toggle push confirmation (isPushed - only allowed when status is DONE; locking status until unmarked), attach AI chat sessions (addSession / removeSessionId), write AI Summary (aiSummaryMd), or update/append to Noted. Never overwrites Jira or Rootcause & Solution.",
      inputSchema: {
        ticketKey: z.string().min(2),
        devNotesMd: z.string().optional(),
        notedAppend: z.string().optional(),
        aiSummaryMd: z.string().optional(),
        localStatus: z.enum(["open", "in_progress", "done"]).optional(),
        isPushed: z.boolean().optional(),
        isFeedback: z.boolean().optional(),
        feedbackNote: z.string().optional(),
        branches: z
          .array(
            z.object({
              name: z.string().trim().min(1),
              previousName: z.string().trim().optional(),
              previousNames: z.array(z.string().trim().min(1)).optional(),
              pushed: z.boolean().default(false),
              pushedAt: z.string().optional(),
              replacedAt: z.string().optional(),
              note: z.string().optional(),
            }),
          )
          .optional(),
        addBranch: z
          .object({
            name: z.string().trim().min(1),
            pushed: z.boolean().default(false),
            note: z.string().optional(),
          })
          .optional(),
        replaceBranch: z
          .object({
            oldName: z.string().trim().min(1),
            newName: z.string().trim().min(1),
            pushed: z.boolean().default(false),
            note: z.string().optional(),
          })
          .optional(),
        removeBranch: z.string().trim().min(1).optional(),
        chatSessions: z
          .array(
            z.object({
              id: z.string().trim().min(1),
              name: z.string().trim().min(1),
              tool: z.string().optional(),
              addedAt: z.string().optional(),
            }),
          )
          .optional(),
        addSession: z
          .object({
            id: z.string().trim().min(1),
            name: z.string().trim().min(1),
            tool: z.string().optional(),
          })
          .optional(),
        removeSessionId: z.string().trim().min(1).optional(),
        pinnedCommentIds: z.array(z.string()).optional(),
        customTags: z.array(z.string()).optional(),
      },
    },
    async (args) =>
      withAudit(
        "save_local_note",
        {
          ticketKey: args.ticketKey,
          queryText: `status=${args.localStatus ?? "keep"} feedback=${args.isFeedback ?? "keep"} branch=${args.addBranch?.name ?? "-"}`,
          args,
        },
        () => {
          const current = defaultJiraVault.getLocalNote(args.ticketKey);
          let nextBranches = args.branches;
          let inferredPushed = args.isPushed;
          if (args.addBranch || args.replaceBranch || args.removeBranch) {
            const map = new Map((nextBranches ?? current.branches).map((b) => [b.name, { ...b }]));
            if (args.removeBranch) {
              map.delete(args.removeBranch);
            }
            if (args.replaceBranch) {
              const oldB = map.get(args.replaceBranch.oldName);
              map.delete(args.replaceBranch.oldName);
              const nowIso = new Date().toISOString();
              const prevChain = Array.from(
                new Set([...(oldB?.previousNames ?? []), args.replaceBranch.oldName]),
              ).filter((n) => n !== args.replaceBranch!.newName);
              const pushedFlag = Boolean(args.replaceBranch.pushed);
              map.set(args.replaceBranch.newName, {
                name: args.replaceBranch.newName,
                previousName: args.replaceBranch.oldName,
                ...(prevChain.length > 0 ? { previousNames: prevChain } : {}),
                pushed: pushedFlag,
                ...(pushedFlag ? { pushedAt: nowIso } : {}),
                replacedAt: nowIso,
                ...(args.replaceBranch.note ? { note: args.replaceBranch.note } : {}),
              });
              if (pushedFlag && inferredPushed === undefined) {
                inferredPushed = true;
              }
            }
            if (args.addBranch) {
              const pushedFlag = Boolean(args.addBranch.pushed);
              map.set(args.addBranch.name, {
                name: args.addBranch.name,
                pushed: pushedFlag,
                ...(pushedFlag ? { pushedAt: new Date().toISOString() } : {}),
                ...(args.addBranch.note ? { note: args.addBranch.note } : {}),
              });
              if (pushedFlag && inferredPushed === undefined) {
                inferredPushed = true;
              }
            }
            nextBranches = Array.from(map.values());
          }
          let nextSessions = args.chatSessions;
          if (args.addSession || args.removeSessionId) {
            const smap = new Map((nextSessions ?? current.chatSessions).map((s) => [s.id, { ...s }]));
            if (args.removeSessionId) {
              smap.delete(args.removeSessionId);
            }
            if (args.addSession) {
              smap.set(args.addSession.id, {
                id: args.addSession.id,
                name: args.addSession.name,
                ...(args.addSession.tool ? { tool: args.addSession.tool } : {}),
                addedAt: new Date().toISOString(),
              });
            }
            nextSessions = Array.from(smap.values());
          }
          let mergedNoted = args.devNotesMd;
          if (args.notedAppend && args.notedAppend.trim()) {
            const base = (mergedNoted ?? current.devNotesMd).trim();
            mergedNoted = base ? `${base}\n\n${args.notedAppend.trim()}` : args.notedAppend.trim();
          }
          const note = defaultJiraVault.updateLocalNote(
            args.ticketKey,
            {
              devNotesMd: mergedNoted,
              aiSummaryMd: args.aiSummaryMd,
              localStatus: args.localStatus,
              isPushed: inferredPushed,
              isFeedback: args.isFeedback,
              feedbackNote: args.feedbackNote,
              branches: nextBranches,
              chatSessions: nextSessions,
              pinnedCommentIds: args.pinnedCommentIds,
              customTags: args.customTags,
            },
            "mcp",
          );
          return { saved: true, localNote: note };
        },
      ),
  );

  return server;
}

export async function startMcpStdio(): Promise<void> {
  const server = createJiraControllerMcpServer();
  const transport = new StdioServerTransport();
  let shuttingDown = false;

  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    closeJiraDb();
    await Promise.race([server.close(), new Promise((r) => setTimeout(r, 150))]);
    process.exit(0);
  };

  transport.onclose = () => {
    void shutdown();
  };
  process.stdin.once("end", () => {
    void shutdown();
  });
  process.stdin.once("close", () => {
    void shutdown();
  });
  process.once("SIGINT", () => {
    void shutdown();
  });
  process.once("SIGTERM", () => {
    void shutdown();
  });

  await server.connect(transport);
}

const isEntry =
  (import.meta as { main?: boolean }).main === true ||
  (Boolean(process.argv[1]) && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]));

if (isEntry) {
  await startMcpStdio();
}
