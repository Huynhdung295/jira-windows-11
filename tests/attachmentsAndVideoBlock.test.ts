import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { strToU8, zipSync } from "fflate";
import { isVideoAttachment, resolveSafeAttachmentPath } from "../server/engine/attachmentVault.ts";
import { JiraVaultService } from "../server/engine/ingestService.ts";
import { closeJiraDb } from "../server/storage/sqliteDb.ts";

describe("Media Policy: Strict Video Skip, SHA-256 Dedup & Office Spec Indexing", () => {
  const sandbox = mkdtempSync(join(tmpdir(), "jc-att-test-"));
  const dbPath = join(sandbox, "att.sqlite");
  const attDir = join(sandbox, "attachments");
  const vault = new JiraVaultService(dbPath, attDir);

  after(() => {
    closeJiraDb(dbPath);
    rmSync(sandbox, { recursive: true, force: true });
  });

  it("skips all video formats without writing binary blobs and deduplicates images by SHA-256", () => {
    assert.equal(isVideoAttachment("screen_recording.mp4"), true);
    assert.equal(isVideoAttachment("bug.MOV"), true);
    assert.equal(isVideoAttachment("clip.webm", "video/webm"), true);
    assert.equal(isVideoAttachment("error.png", "image/png"), false);

    const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]).toString("base64");
    const fakeVideoBytes = Buffer.from("FAKE_VIDEO_DATA").toString("base64");

    vault.ingestTicket({
      ticketKey: "MED-1",
      summary: "Media test",
      descriptionMd: "Check screenshot",
      metadata: { fixVersions: [], components: [], labels: [] },
      comments: [],
      relations: [],
      attachments: [
        { fileName: "capture.mp4", mimeType: "video/mp4", base64Content: fakeVideoBytes, sizeLabel: "15 MB" },
        { fileName: "bug.png", mimeType: "image/png", base64Content: pngBytes },
      ],
    });

    const attsRev1 = vault.getTicketAttachments("MED-1");
    const vid = attsRev1.find((a) => a.fileName === "capture.mp4")!;
    const img = attsRev1.find((a) => a.fileName === "bug.png")!;
    assert.equal(vid.isVideo, true);
    assert.equal(vid.localRelPath, undefined);
    assert.ok(vid.skippedReason?.toLowerCase().includes("skipped"));

    assert.equal(img.isVideo, false);
    assert.ok(img.sha256);
    assert.ok(resolveSafeAttachmentPath(img.localRelPath!, attDir));
    assert.equal(readdirSync(attDir).length, 1);

    // Pin image and update ticket to v2 -> identical PNG uses exact same file on disk and preserves pin
    vault.toggleAttachmentPin(img.id, true);
    vault.ingestTicket({
      ticketKey: "MED-1",
      summary: "Media test v2",
      descriptionMd: "Updated spec",
      metadata: { fixVersions: [], components: [], labels: [] },
      comments: [],
      relations: [],
      attachments: [{ fileName: "bug.png", mimeType: "image/png", base64Content: pngBytes }],
    });

    const attsRev2 = vault.getTicketAttachments("MED-1", 2);
    assert.equal(attsRev2[0].isPinnedForAi, true);
    assert.equal(readdirSync(attDir).length, 1);
    assert.equal(resolveSafeAttachmentPath("../../package.json", attDir), null);
  });

  it("extracts text from attached .docx archives into SQLite FTS5 search", () => {
    const docxZip = zipSync({
      "word/document.xml": strToU8("<w:document><w:body><w:p><w:t>QuyTrinhThanhToanBonus</w:t></w:p></w:body></w:document>"),
    });
    vault.ingestTicket({
      ticketKey: "MED-2",
      summary: "Docx attachment ticket",
      descriptionMd: "See attached spec",
      metadata: { fixVersions: [], components: [], labels: [] },
      comments: [],
      relations: [],
      attachments: [
        {
          fileName: "spec.docx",
          mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          base64Content: Buffer.from(docxZip).toString("base64"),
        },
      ],
    });

    const hits = vault.listTickets({ q: "QuyTrinhThanhToanBonus" });
    assert.equal(hits.length, 1);
    assert.equal(hits[0].ticketKey, "MED-2");
  });
});
