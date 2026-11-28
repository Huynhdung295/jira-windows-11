import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handleRequest } from "../server.ts";
import { defaultPairingAuth } from "../server/storage/pairingAuth.ts";
import { getJiraDb, recordTicketHistory } from "../server/storage/sqliteDb.ts";

describe("HTTP API Security Guards, Pairing Key, Import/Backup & Static Routes", () => {
  it("blocks cross-origin mutations without pairing key and rejects external CORS origins", async () => {
    const evilIngest = await handleRequest(
      new Request("http://127.0.0.1:4590/api/ingest", {
        method: "POST",
        headers: {
          "Origin": "https://evil-site.example",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ticketKey: "SEC-1", summary: "bad" }),
      }),
    );
    assert.equal(evilIngest.status, 401);
    assert.equal(evilIngest.headers.get("access-control-allow-origin"), null);

    const evilKeyRead = await handleRequest(
      new Request("http://127.0.0.1:4590/api/system/pairing-key", {
        headers: { Origin: "https://evil-site.example" },
      }),
    );
    assert.equal(evilKeyRead.status, 403);
    assert.equal(evilKeyRead.headers.get("access-control-allow-origin"), null);

    // Chrome/Edge extensions are explicitly allowed to auto-pair seamlessly without manual paste
    const extKeyRead = await handleRequest(
      new Request("http://127.0.0.1:4590/api/system/pairing-key", {
        headers: { Origin: "chrome-extension://abcdefghijklmnop" },
      }),
    );
    assert.equal(extKeyRead.status, 200);
    assert.equal(extKeyRead.headers.get("access-control-allow-origin"), "chrome-extension://abcdefghijklmnop");
    const extKeyBody = (await extKeyRead.json()) as { pairingKey: string };
    assert.equal(extKeyBody.pairingKey, defaultPairingAuth.getPairingKey());

    const evilPrefsWrite = await handleRequest(
      new Request("http://127.0.0.1:4590/api/system/preferences", {
        method: "PUT",
        headers: { "Origin": "https://evil-site.example", "Content-Type": "application/json" },
        body: JSON.stringify({ theme: "dark" }),
      }),
    );
    assert.equal(evilPrefsWrite.status, 401);
  });

  it("syncs theme/lang preferences in SQLite and emits SSE events on /api/events", async () => {
    const sseRes = await handleRequest(new Request("http://127.0.0.1:4590/api/events"));
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get("content-type") || "", /text\/event-stream/);
    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    const firstChunk = await reader.read();
    assert.match(decoder.decode(firstChunk.value), /event: connected/);

    const putRes = await handleRequest(
      new Request("http://127.0.0.1:4590/api/system/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: "dark", lang: "en" }),
      }),
    );
    assert.equal(putRes.status, 200);
    const prefsChunk = await reader.read();
    assert.match(decoder.decode(prefsChunk.value), /preferences_changed/);
    await reader.cancel();

    const getPrefs = await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/system/preferences"))
    ).json();
    assert.deepEqual(getPrefs, { theme: "dark", lang: "en" });

    // Restore defaults cleanly
    await handleRequest(
      new Request("http://127.0.0.1:4590/api/system/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: "light", lang: "vi" }),
      }),
    );
  });

  it("allows authorized extension ingest + note updates and supports XML import & JSON backup", async () => {
    const key = defaultPairingAuth.getPairingKey();
    const extOrigin = "chrome-extension://abcdefghijklmnop";

    const ingestRes = await handleRequest(
      new Request("http://127.0.0.1:4590/api/ingest", {
        method: "POST",
        headers: {
          "Origin": extOrigin,
          "Content-Type": "application/json",
          "x-jira-controller-key": key,
        },
        body: JSON.stringify({
          ticketKey: "API-10",
          summary: "Verify extension auth",
          descriptionMd: "Body text",
          metadata: { status: "Open", fixVersions: [], components: [], labels: [] },
          comments: [],
          relations: [],
          attachments: [],
        }),
      }),
    );
    assert.equal(ingestRes.status, 200);
    assert.equal(ingestRes.headers.get("access-control-allow-origin"), extOrigin);

    const xmlPayload = `<rss><channel><item>
      <key>XML-42</key>
      <summary>Imported from Official Jira XML</summary>
      <description>&lt;p&gt;Official export spec&lt;/p&gt;</description>
      <status>In Progress</status>
      <comments><comment id="xc1" author="BA" created="2026-11-27">Confirmed</comment></comments>
    </item></channel></rss>`;

    const impRes = await handleRequest(
      new Request("http://127.0.0.1:4590/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format: "xml", content: xmlPayload }),
      }),
    );
    assert.equal(impRes.status, 200);
    const impJson = (await impRes.json()) as { importedCount: number; tickets: { ticketKey: string }[] };
    assert.equal(impJson.importedCount, 1);
    assert.equal(impJson.tickets[0].ticketKey, "XML-42");

    // Reject marking pushed before DONE
    const invalidPushBeforeDone = await handleRequest(
      new Request("http://127.0.0.1:4590/api/tickets/API-10/notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPushed: true }),
      }),
    );
    assert.equal(invalidPushBeforeDone.status, 400);

    const noteRes = await handleRequest(
      new Request("http://127.0.0.1:4590/api/tickets/API-10/notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          localStatus: "done",
          isPushed: true,
          branches: [
            { name: "feat/API-10-auth", pushed: true },
            { name: "hotfix/API-10-stg", pushed: false },
          ],
        }),
      }),
    );
    assert.equal(noteRes.status, 200);
    const noteBody = (await noteRes.json()) as {
      localNote: { localStatus: string; isPushed: boolean; branches: { name: string; pushed: boolean }[] };
    };
    assert.equal(noteBody.localNote.localStatus, "done");
    assert.equal(noteBody.localNote.isPushed, true);
    assert.equal(noteBody.localNote.branches.length, 2);

    // Reject changing local status while already marked pushed
    const lockedStatusChange = await handleRequest(
      new Request("http://127.0.0.1:4590/api/tickets/API-10/notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ localStatus: "in_progress" }),
      }),
    );
    assert.equal(lockedStatusChange.status, 400);

    // Searchable by linked Git branch name
    const branchSearch = await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/tickets?q=hotfix%2FAPI-10-stg"))
    ).json() as { tickets: { ticketKey: string }[] };
    assert.equal(branchSearch.tickets[0]?.ticketKey, "API-10");

    // Reversible undo on misclicked push toggle unlocks status & preserves manual notes across re-crawl
    const undoRes = await (
      await handleRequest(
        new Request("http://127.0.0.1:4590/api/tickets/API-10/notes", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            isPushed: false,
            localStatus: "in_progress",
            devNotesMd: "Keep noted",
            rootcauseSolutionMd: "Fixed token race condition",
          }),
        }),
      )
    ).json() as {
      localNote: { isPushed: boolean; localStatus: string; devNotesMd: string; rootcauseSolutionMd: string };
    };
    assert.equal(undoRes.localNote.isPushed, false);
    assert.equal(undoRes.localNote.localStatus, "in_progress");
    assert.equal(undoRes.localNote.rootcauseSolutionMd, "Fixed token race condition");

    const recrawlRes = await handleRequest(
      new Request("http://127.0.0.1:4590/api/ingest", {
        method: "POST",
        headers: {
          "Origin": extOrigin,
          "Content-Type": "application/json",
          "x-jira-controller-key": key,
        },
        body: JSON.stringify({
          ticketKey: "API-10",
          summary: "Verify extension auth v2",
          descriptionMd: "Body text updated",
          metadata: { status: "", fixVersions: [], components: [], labels: [] },
          comments: [
            {
              id: "c1",
              author: "QA",
              createdAt: "2026-11-28",
              bodyMd: "Parent comment",
              replies: [{ id: "c1-r1", author: "Dev", createdAt: "2026-11-28", bodyMd: "Sub reply", parentId: "c1" }],
            },
          ],
          relations: [],
          attachments: [],
        }),
      }),
    );
    assert.equal(recrawlRes.status, 200);

    const bundleAfter = await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/tickets/API-10"))
    ).json() as {
      localNote: { localStatus: string; devNotesMd: string; rootcauseSolutionMd: string };
      history: { action: string }[];
      latestSnapshot: { comments: { replies?: { id: string }[] }[] } | null;
    };
    assert.equal(bundleAfter.localNote.localStatus, "in_progress");
    assert.equal(bundleAfter.localNote.devNotesMd, "Keep noted");
    assert.equal(bundleAfter.localNote.rootcauseSolutionMd, "Fixed token race condition");
    assert.equal(bundleAfter.latestSnapshot?.comments[0]?.replies?.[0]?.id, "c1-r1");
    assert.ok(bundleAfter.history.some((h) => h.action === "status_changed"));
    assert.ok(bundleAfter.history.some((h) => h.action === "push_marked"));
    assert.ok(bundleAfter.history.some((h) => h.action === "push_unmarked"));
    assert.ok(bundleAfter.history.some((h) => h.action === "rootcause_updated"));
    assert.ok(bundleAfter.history.some((h) => h.action === "snapshot_captured"));

    // Feedback workflow: marking Feedback locks Dev Status/Push and restores prior status on undo
    const fbOn = await handleRequest(
      new Request("http://127.0.0.1:4590/api/tickets/API-10/notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isFeedback: true, feedbackNote: "Fix chung trong XML-42" }),
      }),
    );
    assert.equal(fbOn.status, 200);
    const fbStatusBlocked = await handleRequest(
      new Request("http://127.0.0.1:4590/api/tickets/API-10/notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ localStatus: "done" }),
      }),
    );
    assert.equal(fbStatusBlocked.status, 400);

    const fbFilter = await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/tickets?statuses=feedback"))
    ).json() as { tickets: { ticketKey: string; isFeedback: boolean }[]; total: number };
    assert.ok(fbFilter.tickets.some((t) => t.ticketKey === "API-10" && t.isFeedback));

    const fbOff = await (
      await handleRequest(
        new Request("http://127.0.0.1:4590/api/tickets/API-10/notes", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isFeedback: false }),
        }),
      )
    ).json() as { localNote: { isFeedback: boolean; localStatus: string } };
    assert.equal(fbOff.localNote.isFeedback, false);
    assert.equal(fbOff.localNote.localStatus, "in_progress");

    // Chat Sessions + AI Summary searchable via FTS5 & multi-status + date filter
    const sessSave = await (
      await handleRequest(
        new Request("http://127.0.0.1:4590/api/tickets/API-10/notes", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chatSessions: [{ id: "codex-019a-token", name: "Fix token race thread", tool: "codex" }],
            aiSummaryMd: "Resolved async token race condition inside auth middleware.",
          }),
        }),
      )
    ).json() as { localNote: { aiSummaryUpdatedAt: string; chatSessions: { id: string }[] } };
    assert.ok(sessSave.localNote.aiSummaryUpdatedAt.length > 0);
    assert.equal(sessSave.localNote.chatSessions[0]?.id, "codex-019a-token");

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const dashSearch = await (
      await handleRequest(
        new Request(
          `http://127.0.0.1:4590/api/tickets?q=codex-019a-token&statuses=in_progress,done&dateFrom=${todayStr}&dateTo=${todayStr}&limit=5&offset=0`,
        ),
      )
    ).json() as { tickets: { ticketKey: string }[]; total: number };
    assert.equal(dashSearch.tickets[0]?.ticketKey, "API-10");
    assert.ok(dashSearch.total >= 1);

    // Same-filename attachment byte replacement triggers new snapshot + attachmentsModified diff
    const pngA = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]).toString("base64");
    const pngB = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 9, 8, 7]).toString("base64");
    await handleRequest(
      new Request("http://127.0.0.1:4590/api/ingest", {
        method: "POST",
        headers: { "Origin": extOrigin, "Content-Type": "application/json", "x-jira-controller-key": key },
        body: JSON.stringify({
          ticketKey: "API-10",
          summary: "Verify extension auth v2",
          descriptionMd: "Body text updated",
          metadata: { status: "", fixVersions: [], components: [], labels: [] },
          comments: [],
          relations: [],
          attachments: [{ fileName: "shot.png", mimeType: "image/png", base64Content: pngA }],
        }),
      }),
    );
    const swapRes = await (
      await handleRequest(
        new Request("http://127.0.0.1:4590/api/ingest", {
          method: "POST",
          headers: { "Origin": extOrigin, "Content-Type": "application/json", "x-jira-controller-key": key },
          body: JSON.stringify({
            ticketKey: "API-10",
            summary: "Verify extension auth v2",
            descriptionMd: "Body text updated",
            metadata: { status: "", fixVersions: [], components: [], labels: [] },
            comments: [],
            relations: [],
            attachments: [{ fileName: "shot.png", mimeType: "image/png", base64Content: pngB }],
          }),
        }),
      )
    ).json() as {
      revisionCreated: boolean;
      diff: { attachmentsModified: { fileName: string }[] } | null;
    };
    assert.equal(swapRes.revisionCreated, true);
    assert.equal(swapRes.diff?.attachmentsModified[0]?.fileName, "shot.png");

    // 100-record per-ticket history cap
    for (let k = 0; k < 105; k++) {
      await handleRequest(
        new Request("http://127.0.0.1:4590/api/tickets/API-10/notes", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ devNotesMd: `Note iteration ${k}` }),
        }),
      );
    }
    const cappedBundle = await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/tickets/API-10"))
    ).json() as { history: unknown[] };
    assert.equal(cappedBundle.history.length, 100);

    // Time-travel historical status filtering + independent From/To date filters
    await handleRequest(
      new Request("http://127.0.0.1:4590/api/ingest", {
        method: "POST",
        headers: { "Origin": extOrigin, "Content-Type": "application/json", "x-jira-controller-key": key },
        body: JSON.stringify({
          ticketKey: "HIST-1",
          summary: "Time travel dashboard trace ticket",
          descriptionMd: "Test",
          metadata: { status: "", fixVersions: [], components: [], labels: [] },
          comments: [],
          relations: [],
          attachments: [],
        }),
      }),
    );
    await handleRequest(
      new Request("http://127.0.0.1:4590/api/tickets/HIST-1/notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ localStatus: "done" }),
      }),
    );
    const testDb = getJiraDb();
    testDb.prepare("DELETE FROM ticket_history WHERE ticket_key = 'HIST-1'").run();
    testDb
      .prepare("UPDATE tickets SET first_synced_at = '2026-11-26T08:00:00', last_synced_at = '2026-11-27T09:00:00' WHERE ticket_key = 'HIST-1'")
      .run();
    recordTicketHistory(testDb, {
      ticketKey: "HIST-1",
      action: "status_changed",
      beforeVal: "open",
      afterVal: "in_progress",
      createdAt: "2026-11-26T10:00:00",
    });
    recordTicketHistory(testDb, {
      ticketKey: "HIST-1",
      action: "status_changed",
      beforeVal: "in_progress",
      afterVal: "done",
      createdAt: "2026-11-27T11:00:00",
    });

    const day1InProg = await (
      await handleRequest(
        new Request("http://127.0.0.1:4590/api/tickets?dateFrom=2026-11-26&dateTo=2026-11-26&statuses=in_progress"),
      )
    ).json() as {
      tickets: { ticketKey: string; localStatus: string; historicalWorkflow?: { localStatus: string } }[];
    };
    const h1Day1 = day1InProg.tickets.find((t) => t.ticketKey === "HIST-1");
    assert.ok(h1Day1, "Expected HIST-1 on Day 1 under IN PROGRESS");
    assert.equal(h1Day1?.historicalWorkflow?.localStatus, "in_progress");
    assert.equal(h1Day1?.localStatus, "done");

    const fromOnly = await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/tickets?dateFrom=2026-11-26"))
    ).json() as { tickets: { ticketKey: string }[] };
    assert.ok(fromOnly.tickets.some((t) => t.ticketKey === "HIST-1"));

    const toOnlyDay1 = await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/tickets?dateTo=2026-11-26&statuses=in_progress"))
    ).json() as {
      tickets: { ticketKey: string; historicalWorkflow?: { localStatus: string } }[];
    };
    assert.equal(toOnlyDay1.tickets.find((t) => t.ticketKey === "HIST-1")?.historicalWorkflow?.localStatus, "in_progress");

    const badReq = await handleRequest(
      new Request("http://127.0.0.1:4590/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad json",
      }),
    );
    assert.equal(badReq.status, 400);

    const missingTicket = await handleRequest(new Request("http://127.0.0.1:4590/api/tickets/NONE-999"));
    assert.equal(missingTicket.status, 404);

    // Paging + stats accuracy + lossless Backup JSON round-trip (tickets + localNotes)
    await handleRequest(
      new Request("http://127.0.0.1:4590/api/ingest", {
        method: "POST",
        headers: { "Origin": extOrigin, "Content-Type": "application/json", "x-jira-controller-key": key },
        body: JSON.stringify({
          ticketKey: "BK-10",
          summary: "Backup lossless restore ticket",
          descriptionMd: "Spec for backup test",
          metadata: { status: "Open", fixVersions: [], components: [], labels: ["backup"] },
          comments: [],
          relations: [],
          attachments: [],
        }),
      }),
    );
    await handleRequest(
      new Request("http://127.0.0.1:4590/api/tickets/BK-10/notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          localStatus: "done",
          isPushed: true,
          branches: [{ name: "feat/BK-10-backup", pushed: true }],
          chatSessions: [{ id: "sess-bk-10", name: "Backup check", tool: "codex" }],
          aiSummaryMd: "Verified JSON export/import persistence.",
          devNotesMd: "Backup noted text",
          rootcauseSolutionMd: "Manual report solution",
        }),
      }),
    );

    const paged1 = await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/tickets?limit=1&offset=0"))
    ).json() as { tickets: { ticketKey: string }[]; total: number; stats?: { total: number } };
    const paged2 = await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/tickets?limit=1&offset=1"))
    ).json() as { tickets: { ticketKey: string }[]; total: number };
    assert.equal(paged1.tickets.length, 1);
    assert.equal(paged2.tickets.length, 1);
    assert.notEqual(paged1.tickets[0].ticketKey, paged2.tickets[0].ticketKey);
    assert.ok((paged1.stats?.total ?? 0) >= paged1.total);

    const exportedJson = await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/backup/export"))
    ).text();
    const delBk = await handleRequest(
      new Request("http://127.0.0.1:4590/api/tickets/BK-10", { method: "DELETE" }),
    );
    assert.equal(delBk.status, 200);
    const afterDel = await handleRequest(new Request("http://127.0.0.1:4590/api/tickets/BK-10"));
    assert.equal(afterDel.status, 404);

    const reimportRes = await handleRequest(
      new Request("http://127.0.0.1:4590/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format: "json", content: exportedJson }),
      }),
    );
    assert.equal(reimportRes.status, 200);
    const restoredBk = await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/tickets/BK-10"))
    ).json() as {
      localNote: {
        localStatus: string;
        isPushed: boolean;
        branches: { name: string }[];
        chatSessions: { id: string }[];
        aiSummaryMd: string;
        devNotesMd: string;
        rootcauseSolutionMd: string;
      };
    };
    assert.equal(restoredBk.localNote.localStatus, "done");
    assert.equal(restoredBk.localNote.isPushed, true);
    assert.equal(restoredBk.localNote.branches[0]?.name, "feat/BK-10-backup");
    assert.equal(restoredBk.localNote.chatSessions[0]?.id, "sess-bk-10");
    assert.equal(restoredBk.localNote.aiSummaryMd, "Verified JSON export/import persistence.");
    assert.equal(restoredBk.localNote.devNotesMd, "Backup noted text");
    assert.equal(restoredBk.localNote.rootcauseSolutionMd, "Manual report solution");

    const auditPayload = await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/audit"))
    ).json() as { snippets?: { mcpPlaybook?: string } };
    assert.ok(auditPayload.snippets?.mcpPlaybook?.includes("save_local_note"));
  });

  it("tracks extension telemetry versions, exposes diagnostics build metadata, and avoids legacy downgrade", async () => {
    const extOrigin = "chrome-extension://abcdefghijklmnop";
    const key = defaultPairingAuth.getPairingKey();

    // Test #1 already hit /api/system/pairing-key & /api/ingest from chrome-extension:// without version header
    const diagBefore = (await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/system/diagnostics"))
    ).json()) as {
      extensionVersion: string | null;
      extensionBuildId: string | null;
      lastSeenExtVersion: string | null;
      hasExtensionSyncHistory: boolean;
    };
    assert.equal(diagBefore.extensionVersion, "1.1.0");
    assert.ok(typeof diagBefore.extensionBuildId === "string" && diagBefore.extensionBuildId.length >= 6);
    assert.equal(diagBefore.lastSeenExtVersion, "legacy");
    assert.equal(diagBefore.hasExtensionSyncHistory, true);

    const optRes = await handleRequest(
      new Request("http://127.0.0.1:4590/api/system/extension-heartbeat", {
        method: "OPTIONS",
        headers: { Origin: extOrigin },
      }),
    );
    assert.equal(optRes.status, 204);
    assert.match(optRes.headers.get("access-control-allow-headers") || "", /x-jira-controller-ext-version/i);

    const hbRes = await handleRequest(
      new Request("http://127.0.0.1:4590/api/system/extension-heartbeat", {
        method: "POST",
        headers: {
          "Origin": extOrigin,
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36",
          "x-jira-controller-key": key,
          "x-jira-controller-ext-version": "1.1.0",
        },
        body: JSON.stringify({ version: "1.1.0" }),
      }),
    );
    assert.equal(hbRes.status, 200);
    const hbJson = (await hbRes.json()) as {
      lastSeenExtVersion: string | null;
      extensionVersion: string | null;
      seenBrowsers: Record<string, { version: string }>;
    };
    assert.equal(hbJson.lastSeenExtVersion, "1.1.0");
    assert.equal(hbJson.extensionVersion, "1.1.0");
    assert.equal(hbJson.seenBrowsers["Google Chrome"]?.version, "1.1.0");
    assert.equal(hbJson.seenBrowsers["Microsoft Edge"], undefined);

    // Subsequent un-versioned /api/health ping from extension origin must NOT overwrite 1.1.0 back to legacy
    const healthRes = await handleRequest(
      new Request("http://127.0.0.1:4590/api/health", {
        headers: {
          Origin: extOrigin,
          "User-Agent": "Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36",
        },
      }),
    );
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as {
      extensionVersion: string | null;
      extensionBuildId: string | null;
    };
    assert.equal(healthJson.extensionVersion, "1.1.0");
    assert.equal(healthJson.extensionBuildId, diagBefore.extensionBuildId);

    const diagAfter = (await (
      await handleRequest(new Request("http://127.0.0.1:4590/api/system/diagnostics"))
    ).json()) as {
      lastSeenExtVersion: string | null;
      seenBrowsers: Record<string, { version: string }>;
    };
    assert.equal(diagAfter.lastSeenExtVersion, "1.1.0");
    assert.equal(diagAfter.seenBrowsers["Google Chrome"]?.version, "1.1.0");
    assert.equal(diagAfter.seenBrowsers["Microsoft Edge"], undefined);
  });
});
