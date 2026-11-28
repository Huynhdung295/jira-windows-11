import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { JiraVaultService } from "../server/engine/ingestService.ts";
import { closeJiraDb } from "../server/storage/sqliteDb.ts";

describe("SQLite Normalized Graph, Revisions & Vietnamese FTS5 Search", () => {
  const sandbox = mkdtempSync(join(tmpdir(), "jc-vault-test-"));
  const dbPath = join(sandbox, "vault.sqlite");
  const attDir = join(sandbox, "att");
  const vault = new JiraVaultService(dbPath, attDir);

  after(() => {
    closeJiraDb(dbPath);
    rmSync(sandbox, { recursive: true, force: true });
  });

  it("deduplicates referenced target nodes (stub -> synced) across PSD-123 & PSD-456 -> PSD-789", () => {
    vault.ingestTicket({
      ticketKey: "PSD-123",
      siteHost: "demo.atlassian.net",
      summary: "Bonus Buy display bug",
      descriptionMd: "Triggered from #PSD-789",
      metadata: { status: "In Progress", fixVersions: [], components: [], labels: ["ui"] },
      comments: [],
      relations: [{ targetKey: "PSD-789", relationType: "relates_to", relationLabel: "Relates to", origin: "jira_link" }],
      attachments: [],
    });

    vault.ingestTicket({
      ticketKey: "PSD-456",
      siteHost: "demo.atlassian.net",
      summary: "Free Spins popup overlap",
      descriptionMd: "Also blocked by PSD-789",
      metadata: { status: "To Do", fixVersions: [], components: [], labels: [] },
      comments: [],
      relations: [{ targetKey: "PSD-789", relationType: "is_blocked_by", relationLabel: "Is blocked by", origin: "jira_link" }],
      attachments: [],
    });

    // Only 1 row should exist for PSD-789 as stub (even though PSD-123 & PSD-456 also mention #PSD-789)
    const stubRows = vault.listTickets({ q: "PSD-789" }).filter((t) => t.ticketKey === "PSD-789");
    assert.equal(stubRows.length, 1);
    assert.equal(stubRows[0].ticketKey, "PSD-789");
    assert.equal(stubRows[0].syncState, "stub");

    // Clipping PSD-789 upgrades that exact single node to synced without duplicating anything
    const promoted = vault.ingestTicket({
      ticketKey: "PSD-789",
      siteHost: "demo.atlassian.net",
      summary: "Shared PlayAce Engine Upgrade",
      descriptionMd: "Root spec tiếng Việt có dấu: sửa lỗi hiển thị popup PlayAce.",
      metadata: { status: "Done", fixVersions: ["2026.12"], components: ["web"], labels: ["engine"] },
      comments: [{ id: "c-789", author: "PM", createdAt: "2026-11-27", bodyMd: "Chốt AC mới" }],
      relations: [],
      attachments: [],
    });

    assert.equal(promoted.ticket.syncState, "synced");
    const all789 = vault.listTickets({ q: "PSD-789" }).filter((t) => t.ticketKey === "PSD-789");
    assert.equal(all789.length, 1);

    // Graph from PSD-123 sees PSD-789 as synced and also discovers incoming PSD-456 at hop 2
    const graph = vault.getTicketGraph("PSD-123", 2);
    assert.ok(graph.nodes.some((n) => n.ticketKey === "PSD-789" && n.syncState === "synced"));
    assert.ok(graph.nodes.some((n) => n.ticketKey === "PSD-456" && n.hop === 2));
  });

  it("creates new revision only on actual content changes & supports FTS5 + similar tickets", () => {
    const first = vault.ingestTicket({
      ticketKey: "PSD-900",
      summary: "Banner PlayAce bị tràn khung modal",
      descriptionMd: "Lỗi CSS modal banner trên mobile",
      metadata: { status: "To Do", fixVersions: [], components: [], labels: ["css"] },
      comments: [{ id: "c1", author: "QA", createdAt: "2026-11-27", bodyMd: "Reproduce ở iOS" }],
      relations: [],
      attachments: [],
    });
    assert.equal(first.revisionCreated, true);
    assert.equal(first.ticket.currentRevision, 1);
    assert.equal(first.ticket.unreadChanges, false);

    // Identical re-clip must NOT increment revision
    const identical = vault.ingestTicket({
      ticketKey: "PSD-900",
      summary: "Banner PlayAce bị tràn khung modal",
      descriptionMd: "Lỗi CSS modal banner trên mobile",
      metadata: { status: "To Do", fixVersions: [], components: [], labels: ["css"] },
      comments: [{ id: "c1", author: "QA", createdAt: "2026-11-27", bodyMd: "Reproduce ở iOS" }],
      relations: [],
      attachments: [],
    });
    assert.equal(identical.revisionCreated, false);
    assert.equal(identical.ticket.currentRevision, 1);

    // Edited description + new comment -> creates v2 with unreadChanges = true
    const updated = vault.ingestTicket({
      ticketKey: "PSD-900",
      summary: "Banner PlayAce bị tràn khung modal",
      descriptionMd: "Lỗi CSS modal banner trên mobile\nBổ sung: test thêm trên Android",
      metadata: { status: "In Review", fixVersions: [], components: [], labels: ["css"] },
      comments: [
        { id: "c1", author: "QA", createdAt: "2026-11-27", bodyMd: "Reproduce ở iOS & Safari" },
        { id: "c2", author: "PM", createdAt: "2026-11-27", bodyMd: "Urgent fix hôm nay" },
      ],
      relations: [],
      attachments: [],
    });
    assert.equal(updated.revisionCreated, true);
    assert.equal(updated.ticket.currentRevision, 2);
    assert.equal(updated.ticket.unreadChanges, true);

    const acked = vault.acknowledgeTicketChanges("PSD-900");
    assert.equal(acked?.unreadChanges, false);
    assert.equal(acked?.lastAckRevision, 2);

    // Search hyphenated keys and Vietnamese FTS5 safely
    assert.equal(vault.listTickets({ q: "PSD-900" })[0]?.ticketKey, "PSD-900");
    assert.ok(vault.listTickets({ q: "tràn khung" }).some((t) => t.ticketKey === "PSD-900"));
    assert.ok(vault.findSimilarTickets("PSD-900").some((s) => s.ticketKey === "PSD-789"));
  });

  it("prunes removed Jira links, parentKey, and deleted inline comment/reply refs on re-crawl and isolates updated branch names", () => {
    vault.ingestTicket({
      ticketKey: "REL-1",
      siteHost: "demo.atlassian.net",
      summary: "Main issue",
      descriptionMd: "Initial body",
      metadata: { status: "Open", parentKey: "EPIC-1", fixVersions: [], components: [], labels: [] },
      comments: [
        {
          id: "c-rel",
          author: "PM",
          createdAt: "2026-11-28",
          bodyMd: "See main item",
          replies: [{ id: "c-rel-r1", author: "Dev", createdAt: "2026-11-28", bodyMd: "Related to #REF-99", parentId: "c-rel" }],
        },
      ],
      relations: [{ targetKey: "LINK-2", relationType: "blocks", relationLabel: "Blocks", origin: "jira_link" }],
      attachments: [],
      capturedFrom: "extension",
    });

    // Simulate LINK-2 also having an incoming edge toward REL-1
    vault.ingestTicket({
      ticketKey: "LINK-2",
      siteHost: "demo.atlassian.net",
      summary: "Linked target",
      descriptionMd: "",
      metadata: { status: "Open", fixVersions: [], components: [], labels: [] },
      comments: [],
      relations: [{ targetKey: "REL-1", relationType: "is_blocked_by", relationLabel: "Is blocked by", origin: "jira_link" }],
      attachments: [],
      capturedFrom: "extension",
    });

    const initialRels = vault.getTicketRelations("REL-1");
    assert.ok(initialRels.some((r) => r.peerKey === "EPIC-1" && r.origin === "parent_subtask"));
    assert.ok(initialRels.some((r) => r.peerKey === "LINK-2" && r.origin === "jira_link"));
    assert.ok(initialRels.some((r) => r.peerKey === "REF-99" && r.origin === "inline_ref"));

    // Jira real removes parent EPIC-1, unlinks LINK-2, and deletes reply mentioning #REF-99 -> Extension Refresh
    vault.ingestTicket({
      ticketKey: "REL-1",
      siteHost: "demo.atlassian.net",
      summary: "Main issue",
      descriptionMd: "Updated body",
      metadata: { status: "Open", parentKey: "", fixVersions: [], components: [], labels: [] },
      comments: [{ id: "c-rel", author: "PM", createdAt: "2026-11-28", bodyMd: "See main item", replies: [] }],
      relations: [],
      attachments: [],
      capturedFrom: "extension",
    });

    const afterRels = vault.getTicketRelations("REL-1");
    assert.equal(afterRels.length, 0, "Expected removed parent, unlinked jira_link (including incoming), and removed reply ref to disappear after re-crawl");

    // Replacing a branch keeps previousName struck-through metadata while only indexing/matching active new name
    vault.updateLocalNote("REL-1", {
      branches: [{ name: "fix/REL-1-initial", pushed: false }],
    });
    const replaced = vault.updateLocalNote("REL-1", {
      branches: [
        {
          name: "hotfix/REL-1-cherry-pick",
          previousName: "fix/REL-1-initial",
          previousNames: ["fix/REL-1-initial"],
          pushed: false,
        },
      ],
    });
    assert.equal(replaced.branches[0]?.name, "hotfix/REL-1-cherry-pick");
    assert.equal(replaced.branches[0]?.previousName, "fix/REL-1-initial");
    assert.ok(vault.listTickets({ q: "hotfix/REL-1-cherry-pick" }).some((t) => t.ticketKey === "REL-1"));
    assert.ok(
      !vault.listTickets({ q: "REL-1-initial" }).some((t) => t.ticketKey === "REL-1"),
      "Old superseded branch name must not match active FTS branch search",
    );
    const bundle = vault.getTicketBundle("REL-1");
    assert.ok(bundle?.history.some((h) => h.action === "branch_updated" && h.beforeVal === "fix/REL-1-initial" && h.afterVal === "hotfix/REL-1-cherry-pick"));
  });
});
