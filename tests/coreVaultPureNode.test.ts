import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { parseJiraXmlExport } from "../server/engine/jiraExportParser.ts";
import { AuditLogService } from "../server/storage/auditLog.ts";
import { PairingAuthService } from "../server/storage/pairingAuth.ts";
import { buildSafeFtsMatchQuery, closeJiraDb, getJiraDb } from "../server/storage/sqliteDb.ts";
import { APP_HTML_TITLE, renderBrandSvg } from "../shared/brand.ts";

describe("Core Node 24 Storage, Pairing Security, Brand SVG & Official XML Export", () => {
  const sandbox = mkdtempSync(join(tmpdir(), "jc-core-unit-"));
  const dbPath = join(sandbox, "core.sqlite");

  after(() => {
    closeJiraDb(dbPath);
    rmSync(sandbox, { recursive: true, force: true });
  });

  it("initializes WAL + FTS5 database and escapes hyphenated / special FTS5 search terms safely", () => {
    const db = getJiraDb(dbPath);
    const modeRow = db.prepare("PRAGMA journal_mode").get() as { journal_mode?: string };
    assert.equal(String(modeRow.journal_mode).toLowerCase(), "wal");
    assert.equal(buildSafeFtsMatchQuery('SCRUM-3 "PlayAce"* bug'), '"SCRUM-3"* AND "PlayAce"* AND "bug"*');
    assert.equal(buildSafeFtsMatchQuery("   "), "");
  });

  it("rotates pairing keys with timing-safe equality and enforces localhost/extension origin rules", () => {
    const auth = new PairingAuthService(sandbox);
    const k1 = auth.getPairingKey();
    assert.ok(k1.startsWith("jctrl_"));
    assert.equal(
      auth.verifyHeaderKey(
        new Request("http://127.0.0.1:4590/api/ingest", { headers: { "x-jira-controller-key": k1 } }),
      ),
      true,
    );
    assert.equal(
      auth.verifyHeaderKey(
        new Request("http://127.0.0.1:4590/api/ingest", { headers: { "x-jira-controller-key": `${k1}x` } }),
      ),
      false,
    );

    const k2 = auth.rotatePairingKey().pairingKey;
    assert.notEqual(k2, k1);
    assert.equal(
      auth.verifyHeaderKey(
        new Request("http://127.0.0.1:4590/api/ingest", { headers: { "x-jira-controller-key": k1 } }),
      ),
      false,
    );
    assert.equal(
      auth.verifyHeaderKey(
        new Request("http://127.0.0.1:4590/api/ingest", { headers: { "x-jira-controller-key": k2 } }),
      ),
      true,
    );

    assert.equal(auth.isAllowedExtensionOrigin("chrome-extension://abcdefghijklmnop"), true);
    assert.equal(auth.isAllowedExtensionOrigin("https://evil.example"), false);
  });

  it("persists MCP Audit Trail entries and parses multi-issue Jira XML exports with links, subtasks, and attachments", () => {
    const audit = new AuditLogService(dbPath);
    audit.append({
      source: "MCP",
      toolName: "get_ticket_diff",
      ticketKey: "PSD-50230",
      status: "OK",
      durationMs: 4,
      resultCount: 1,
    });
    const logs = audit.list(10);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].ticketKey, "PSD-50230");
    audit.clear();
    assert.equal(audit.list(10).length, 0);

    const xml = `<rss><channel><item>
      <title>[PSD-50230] Fix Bonus Buy</title>
      <link>https://demo.atlassian.net/browse/PSD-50230</link>
      <key>PSD-50230</key>
      <summary>Fix Bonus Buy</summary>
      <description><![CDATA[<p>Fix (Ref: #PBR-4425)</p>]]></description>
      <type>Bug</type>
      <status>In Review</status>
      <priority>High</priority>
      <parent>PSD-50000</parent>
      <fixVersion>v2.4.0</fixVersion>
      <label>bonus</label>
      <comments>
        <comment id="c10" author="QA_Lan" created="2026-11-27T10:00:00Z">&lt;p&gt;Checked &lt;b&gt;OK&lt;/b&gt;&lt;/p&gt;</comment>
      </comments>
      <issuelinks>
        <issuelinktype id="10000">
          <name>Blocks</name>
          <outwardlinks description="blocks"><issuelink><issuekey>PSD-50231</issuekey></issuelink></outwardlinks>
        </issuelinktype>
      </issuelinks>
      <subtasks><subtask>PSD-50235</subtask></subtasks>
      <attachments><attachment name="demo.mp4" size="12000000" /><attachment name="err.png" size="42000" /></attachments>
    </item></channel></rss>`;

    const items = parseJiraXmlExport(xml);
    assert.equal(items.length, 1);
    assert.equal(items[0].ticketKey, "PSD-50230");
    assert.equal(items[0].siteHost, "demo.atlassian.net");
    assert.equal(items[0].metadata.parentKey, "PSD-50000");
    assert.deepEqual(items[0].metadata.fixVersions, ["v2.4.0"]);
    assert.equal(items[0].comments[0].bodyMd, "Checked **OK**");
    assert.ok(items[0].relations.some((r) => r.targetKey === "PSD-50231" && r.relationType === "blocks"));
    assert.ok(items[0].relations.some((r) => r.targetKey === "PSD-50235" && r.origin === "parent_subtask"));
    assert.equal(items[0].attachments.length, 2);

    assert.equal(APP_HTML_TITLE, "Jira Controller");
    assert.ok(renderBrandSvg({ variant: "badge" }).includes("prefers-color-scheme:dark"));
  });
});
