import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeSnapshotDiff } from "../shared/diffEngine.ts";
import { htmlStringToMarkdown } from "../shared/htmlToMarkdown.ts";
import { buildNormalizedRelations, extractReferencedKeysFromText } from "../shared/relationExtractor.ts";
import type { TicketSnapshot } from "../shared/types.ts";

describe("Snapshot Diff Engine, Relation Extractor & HTML-to-Markdown", () => {
  it("detects Description edits, Status updates, added/silently-edited/deleted comments", () => {
    const base: TicketSnapshot = {
      id: 1,
      ticketKey: "PSD-50230",
      revision: 1,
      capturedAt: "2026-11-27T10:00:00Z",
      capturedFrom: "extension",
      contentHash: "h1",
      changeSummary: [],
      summary: "Fix PlayAce display",
      status: "To Do",
      descriptionMd: "Line 1\nLine 2\nOld requirement",
      comments: [
        { id: "cm-1", author: "PM", createdAt: "10:00", bodyMd: "Initial scope" },
        { id: "cm-2", author: "QA", createdAt: "10:05", bodyMd: "Old screenshot invalid" },
      ],
      relations: [{ targetKey: "PBR-4425", relationType: "relates_to", relationLabel: "Relates", origin: "jira_link" }],
      attachmentsMeta: [{ fileName: "bug1.png", mimeType: "image/png", sizeLabel: "100 KB", isVideo: false }],
      metadata: { status: "To Do", priority: "Medium", fixVersions: [], components: [], labels: [], customFields: {} },
    };

    const next: TicketSnapshot = {
      ...base,
      id: 2,
      revision: 2,
      capturedAt: "2026-11-27T11:00:00Z",
      contentHash: "h2",
      status: "In Review",
      descriptionMd: "Line 1\nLine 2\nUpdated requirement + edge case",
      comments: [
        { id: "cm-1", author: "PM", createdAt: "10:00", bodyMd: "Initial scope + mobile rule" },
        { id: "cm-3", author: "QA", createdAt: "10:50", bodyMd: "Re-tested still broken" },
      ],
      attachmentsMeta: [
        { fileName: "bug1.png", mimeType: "image/png", sizeLabel: "100 KB", isVideo: false },
        { fileName: "bug2.png", mimeType: "image/png", sizeLabel: "210 KB", isVideo: false },
      ],
      metadata: { ...base.metadata, status: "In Review", priority: "High" },
    };

    const diff = computeSnapshotDiff("PSD-50230", base, next);
    assert.equal(diff.hasChanges, true);
    assert.ok(diff.metaChanges.some((m) => m.field === "Status" && m.after === "In Review"));
    assert.ok(diff.metaChanges.some((m) => m.field === "Priority" && m.after === "High"));
    assert.ok(diff.descriptionDiff.some((d) => d.type === "del" && d.text === "Old requirement"));
    assert.ok(diff.descriptionDiff.some((d) => d.type === "add" && d.text === "Updated requirement + edge case"));
    assert.equal(diff.commentDiff.added.length, 1);
    assert.equal(diff.commentDiff.added[0].id, "cm-3");
    assert.equal(diff.commentDiff.edited.length, 1);
    assert.equal(diff.commentDiff.edited[0].after.id, "cm-1");
    assert.equal(diff.commentDiff.deleted.length, 1);
    assert.equal(diff.commentDiff.deleted[0].id, "cm-2");
    assert.deepEqual(diff.attachmentsAdded, ["bug2.png"]);
  });

  it("extracts Ref ticket keys while filtering false-positive non-ticket codes", () => {
    const keys = extractReferencedKeysFromText(
      "Fix bug (Ref: #PBR-4425) check UTF-8 SHA-256 and https://x.atlassian.net/browse/PSD-999",
      "PSD-50230",
    );
    assert.deepEqual(keys.sort(), ["PBR-4425", "PSD-999"]);

    const rels = buildNormalizedRelations({
      ticketKey: "PSD-50230",
      parentKey: "PSD-100",
      explicitRelations: [{ targetKey: "PBR-4425", relationType: "blocks", relationLabel: "Blocks", origin: "jira_link" }],
      summary: "Fix (Ref: #PBR-4425)",
      descriptionMd: "See also PSD-888",
      comments: [],
    });
    // PBR-4425 must not duplicate into inline_ref since explicit link already covers it
    assert.equal(rels.filter((r) => r.targetKey === "PBR-4425").length, 1);
    assert.ok(rels.some((r) => r.sourceKey === "PSD-100" && r.targetKey === "PSD-50230" && r.origin === "parent_subtask"));
    assert.ok(rels.some((r) => r.targetKey === "PSD-888" && r.origin === "inline_ref"));
  });

  it("converts rich AkRenderer HTML, pasted inline images, and Jira .code-block cleanly to Markdown", () => {
    const md = htmlStringToMarkdown(
      `<h2>Acceptance Criteria</h2><p>Check <strong>bold</strong> and <code>API_V2</code></p><p><img alt="spec-screen.png" src="https://media.atlassian.net/spec-screen.png" /></p><ul><li>Item 1</li><li>Item 2</li></ul><pre><code class="language-ts">const x = 1;</code></pre><div class="code-block"><code class="language-bash"><span data-ds--code--row=""><span class="ds-line-number" data-ds--line-number="1"></span><span>yarn verify</span></span></code></div>`,
    );
    assert.ok(md.includes("## Acceptance Criteria"));
    assert.ok(md.includes("**bold**"));
    assert.ok(md.includes("`API_V2`"));
    assert.ok(md.includes("![spec-screen.png](https://media.atlassian.net/spec-screen.png)"));
    assert.ok(md.includes("- Item 1"));
    assert.ok(md.includes("```ts\nconst x = 1;\n```"));
    assert.ok(md.includes("```bash\nyarn verify\n```"));
  });
});
