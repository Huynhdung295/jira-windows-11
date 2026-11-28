import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { defaultJiraVault } from "../server/engine/ingestService.ts";
import { defaultAuditLog } from "../server/storage/auditLog.ts";

describe("MCP Local Offline Bridge & Audit Trail", () => {
  it("runs stdio MCP handshake, calls offline ticket tools cleanly, logs audit, and exits fast on stdin EOF", async () => {
    const pngBase64 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64");
    defaultJiraVault.ingestTicket({
      ticketKey: "MCP-77",
      summary: "MCP Integration Ticket",
      descriptionMd: "Check #MCP-78",
      metadata: { status: "To Do", fixVersions: [], components: [], labels: ["mcp"] },
      comments: [{ id: "mc1", author: "PM", createdAt: "2026-11-27", bodyMd: "Note A" }],
      relations: [{ targetKey: "MCP-78", relationType: "blocks", relationLabel: "Blocks", origin: "jira_link" }],
      attachments: [
        { fileName: "shot.png", mimeType: "image/png", base64Content: pngBase64 },
        { fileName: "clip.mp4", mimeType: "video/mp4", isVideo: true },
      ],
    });
    defaultJiraVault.ingestTicket({
      ticketKey: "MCP-77",
      summary: "MCP Integration Ticket Updated",
      descriptionMd: "Check #MCP-78\nAdded AC line",
      metadata: { status: "In Progress", fixVersions: [], components: [], labels: ["mcp"] },
      comments: [{ id: "mc1", author: "PM", createdAt: "2026-11-27", bodyMd: "Note A" }],
      relations: [{ targetKey: "MCP-78", relationType: "blocks", relationLabel: "Blocks", origin: "jira_link" }],
      attachments: [
        { fileName: "shot.png", mimeType: "image/png", base64Content: pngBase64 },
        { fileName: "clip.mp4", mimeType: "video/mp4", isVideo: true },
      ],
    });

    const mcpBin = resolve(process.cwd(), "bin", "mcp.mjs");
    const child = spawn(process.execPath, [mcpBin], {
      cwd: process.cwd(),
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env,
    });

    const responses = new Map<number, unknown>();
    await new Promise<void>((resolveDone, rejectDone) => {
      let buf = "";
      const timer = setTimeout(() => rejectDone(new Error("MCP stdio timeout")), 8000);

      child.stdout.on("data", (chunk: Buffer) => {
        buf += chunk.toString("utf8");
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const msg = JSON.parse(line) as { id?: number; result?: unknown; error?: unknown };
          if (typeof msg.id === "number") {
            responses.set(msg.id, msg.error ?? msg.result);
            if (msg.id === 1) {
              child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
              child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })}\n`);
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 3,
                  method: "tools/call",
                  params: { name: "get_ticket_detail", arguments: { ticketKey: "MCP-77" } },
                })}\n`,
              );
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 4,
                  method: "tools/call",
                  params: { name: "get_ticket_diff", arguments: { ticketKey: "MCP-77" } },
                })}\n`,
              );
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 5,
                  method: "tools/call",
                  params: {
                    name: "save_local_note",
                    arguments: {
                      ticketKey: "MCP-77",
                      localStatus: "done",
                      notedAppend: "Root cause verified",
                      aiSummaryMd: "Implemented offline sync lock guard and session indexer.",
                      addBranch: { name: "feat/MCP-77-offline-sync", pushed: true },
                      addSession: { id: "sess-codex-77", name: "Offline sync refactor", tool: "codex" },
                    },
                  },
                })}\n`,
              );
            }
            if (msg.id === 5) {
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 6,
                  method: "tools/call",
                  params: { name: "search_tickets", arguments: { query: "MCP-77-offline-sync" } },
                })}\n`,
              );
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 7,
                  method: "tools/call",
                  params: {
                    name: "save_local_note",
                    arguments: {
                      ticketKey: "MCP-77",
                      localStatus: "open",
                    },
                  },
                })}\n`,
              );
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 8,
                  method: "tools/call",
                  params: { name: "get_ticket_detail", arguments: { ticketKey: "MCP-77" } },
                })}\n`,
              );
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 9,
                  method: "tools/call",
                  params: { name: "list_tickets", arguments: { statuses: ["done", "pushed"] } },
                })}\n`,
              );
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 10,
                  method: "tools/call",
                  params: { name: "get_ticket_relations", arguments: { ticketKey: "MCP-77", depth: 2 } },
                })}\n`,
              );
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 11,
                  method: "tools/call",
                  params: { name: "get_ticket_attachments", arguments: { ticketKey: "MCP-77" } },
                })}\n`,
              );
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 12,
                  method: "tools/call",
                  params: { name: "search_tickets", arguments: { query: "sess-codex-77" } },
                })}\n`,
              );
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 13,
                  method: "tools/call",
                  params: { name: "search_tickets", arguments: { query: "offline sync lock guard" } },
                })}\n`,
              );
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 14,
                  method: "tools/call",
                  params: {
                    name: "save_local_note",
                    arguments: {
                      ticketKey: "MCP-77",
                      isFeedback: true,
                      feedbackNote: "Merged into #MCP-78",
                    },
                  },
                })}\n`,
              );
            }
            if (msg.id === 14) {
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 15,
                  method: "tools/call",
                  params: {
                    name: "save_local_note",
                    arguments: {
                      ticketKey: "MCP-77",
                      localStatus: "open",
                    },
                  },
                })}\n`,
              );
            }
            if (msg.id === 15) {
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 16,
                  method: "tools/call",
                  params: {
                    name: "save_local_note",
                    arguments: {
                      ticketKey: "MCP-77",
                      isFeedback: false,
                    },
                  },
                })}\n`,
              );
            }
            if (msg.id === 16) {
              const todayIso = new Date().toISOString().slice(0, 10);
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 17,
                  method: "tools/call",
                  params: {
                    name: "search_tickets",
                    arguments: {
                      query: "MCP-77",
                      statuses: ["done"],
                      dateFrom: todayIso,
                      dateTo: todayIso,
                    },
                  },
                })}\n`,
              );
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 18,
                  method: "tools/call",
                  params: {
                    name: "save_local_note",
                    arguments: {
                      ticketKey: "MCP-77",
                      replaceBranch: {
                        oldName: "feat/MCP-77-offline-sync",
                        newName: "hotfix/MCP-77-cherry-pick",
                        pushed: false,
                      },
                    },
                  },
                })}\n`,
              );
            }
            if (msg.id === 18) {
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: "2.0",
                  id: 19,
                  method: "tools/call",
                  params: { name: "get_ticket_detail", arguments: { ticketKey: "MCP-77" } },
                })}\n`,
              );
            }
            if (
              responses.has(2) &&
              responses.has(3) &&
              responses.has(4) &&
              responses.has(5) &&
              responses.has(6) &&
              responses.has(7) &&
              responses.has(8) &&
              responses.has(9) &&
              responses.has(10) &&
              responses.has(11) &&
              responses.has(12) &&
              responses.has(13) &&
              responses.has(14) &&
              responses.has(15) &&
              responses.has(16) &&
              responses.has(17) &&
              responses.has(18) &&
              responses.has(19)
            ) {
              clearTimeout(timer);
              resolveDone();
            }
          }
        }
      });

      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.0.0" } },
        })}\n`,
      );
    });

    const t0 = performance.now();
    child.stdin.end();
    await new Promise<void>((resolveExit) => child.on("exit", () => resolveExit()));
    const shutdownMs = performance.now() - t0;

    assert.ok(shutdownMs < 1500, `Expected fast EOF exit, took ${shutdownMs}ms`);
    const initRes = responses.get(1) as { instructions?: string };
    assert.ok(
      typeof initRes.instructions === "string" &&
        initRes.instructions.includes("save_local_note") &&
        initRes.instructions.includes("dateFrom") &&
        initRes.instructions.includes("NEVER proactively"),
      "Expected MCP initialize response to advertise built-in explicit-only workflow instructions",
    );

    const listRes = responses.get(2) as { tools: { name: string }[] };
    assert.equal(listRes.tools.length, 7);

    const detailTxt = JSON.stringify(responses.get(3));
    assert.ok(detailTxt.includes("MCP Integration Ticket Updated"));
    assert.ok(detailTxt.includes("shot.png"));

    const diffTxt = JSON.stringify(responses.get(4));
    assert.ok(diffTxt.includes("Added AC line"));

    const noteRaw = responses.get(5) as { content: { text: string }[] };
    const noteParsed = JSON.parse(noteRaw.content[0].text) as {
      saved: boolean;
      localNote: {
        localStatus: string;
        isPushed: boolean;
        devNotesMd: string;
        aiSummaryMd: string;
        aiSummaryUpdatedAt: string;
        branches: { name: string; pushed: boolean }[];
        chatSessions: { id: string; name: string }[];
      };
    };
    assert.equal(noteParsed.saved, true);
    assert.equal(noteParsed.localNote.localStatus, "done");
    assert.equal(noteParsed.localNote.isPushed, true);
    assert.ok(noteParsed.localNote.devNotesMd.includes("Root cause verified"));
    assert.ok(noteParsed.localNote.aiSummaryMd.includes("Implemented offline sync lock guard"));
    assert.ok(noteParsed.localNote.aiSummaryUpdatedAt.length > 0);
    assert.equal(noteParsed.localNote.branches[0]?.name, "feat/MCP-77-offline-sync");
    assert.equal(noteParsed.localNote.branches[0]?.pushed, true);
    assert.equal(noteParsed.localNote.chatSessions[0]?.id, "sess-codex-77");

    const searchByBranchTxt = JSON.stringify(responses.get(6));
    assert.ok(searchByBranchTxt.includes("MCP-77"));

    const lockedErr = responses.get(7) as { isError?: boolean; message?: string };
    assert.ok(Boolean(lockedErr?.isError || lockedErr?.message));

    const detailAfterTxt = JSON.stringify(responses.get(8));
    assert.ok(detailAfterTxt.includes("status_changed"));
    assert.ok(detailAfterTxt.includes("branch_added"));
    assert.ok(detailAfterTxt.includes("session_added"));
    assert.ok(detailAfterTxt.includes("ai_summary_updated"));
    const detailAfterParsed = JSON.parse(
      (responses.get(8) as { content: { text: string }[] }).content[0].text,
    ) as { history: { actor: string; action: string }[] };
    assert.ok(
      detailAfterParsed.history.some((h) => h.actor === "mcp" && h.action === "status_changed"),
      "Expected history entries created via MCP to record actor='mcp'",
    );

    const filteredSearchRes = JSON.parse(
      (responses.get(17) as { content: { text: string }[] }).content[0].text,
    ) as {
      count: number;
      tickets: { ticketKey: string; historicalWorkflow?: { localStatus: string }; branches: { name: string }[] }[];
    };
    const filteredMcp77 = filteredSearchRes.tickets.find((t) => t.ticketKey === "MCP-77");
    assert.ok(filteredMcp77, "Expected filtered search_tickets with dateFrom/dateTo/statuses to find MCP-77");
    assert.equal(filteredMcp77?.historicalWorkflow?.localStatus, "done");
    assert.equal(filteredMcp77?.branches[0]?.name, "feat/MCP-77-offline-sync");

    const replacedDetail = JSON.parse(
      (responses.get(19) as { content: { text: string }[] }).content[0].text,
    ) as {
      activeBranches: { name: string; pushed: boolean }[];
      localNote: { branches: { name: string; previousName?: string }[] };
      history: { action: string; actor: string; beforeVal?: string; afterVal?: string }[];
    };
    assert.equal(replacedDetail.activeBranches.length, 1);
    assert.equal(replacedDetail.activeBranches[0]?.name, "hotfix/MCP-77-cherry-pick");
    assert.equal(replacedDetail.localNote.branches[0]?.name, "hotfix/MCP-77-cherry-pick");
    assert.equal(replacedDetail.localNote.branches[0]?.previousName, "feat/MCP-77-offline-sync");
    assert.ok(
      replacedDetail.history.some(
        (h) => h.action === "branch_updated" && h.actor === "mcp" && h.afterVal === "hotfix/MCP-77-cherry-pick",
      ),
    );

    assert.ok(JSON.stringify(responses.get(9)).includes("MCP-77"));
    assert.ok(JSON.stringify(responses.get(10)).includes("MCP-78"));
    assert.ok(JSON.stringify(responses.get(11)).includes("shot.png"));
    assert.ok(JSON.stringify(responses.get(12)).includes("MCP-77"));
    assert.ok(JSON.stringify(responses.get(13)).includes("MCP-77"));

    const fbOnMcp = JSON.parse((responses.get(14) as { content: { text: string }[] }).content[0].text) as {
      localNote: { isFeedback: boolean; feedbackNote: string };
    };
    assert.equal(fbOnMcp.localNote.isFeedback, true);
    assert.equal(fbOnMcp.localNote.feedbackNote, "Merged into #MCP-78");

    const fbBlocked = responses.get(15) as { isError?: boolean; message?: string };
    assert.ok(Boolean(fbBlocked?.isError || fbBlocked?.message));

    const fbOffMcp = JSON.parse((responses.get(16) as { content: { text: string }[] }).content[0].text) as {
      localNote: { isFeedback: boolean; localStatus: string };
    };
    assert.equal(fbOffMcp.localNote.isFeedback, false);
    assert.equal(fbOffMcp.localNote.localStatus, "done");

    const logs = defaultAuditLog.list(20);
    assert.ok(logs.some((l) => l.toolName === "get_ticket_detail" && l.ticketKey === "MCP-77"));
  });
});
