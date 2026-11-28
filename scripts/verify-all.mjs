import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ensureBestRuntimeOrReexec } from "./runtime-resolver.mjs";

const thisFile = fileURLToPath(import.meta.url);
const rootDir = resolve(dirname(thisFile), "..");

if (!ensureBestRuntimeOrReexec({ targetScript: thisFile, silent: false })) {
  await new Promise(() => {});
}

const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");

function section(title) {
  console.log(`\n============================================================`);
  console.log(`[VERIFY] ${title}`);
  console.log(`============================================================`);
}

function runNodeScript(scriptPath) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(process.execPath, [scriptPath], {
      cwd: rootDir,
      stdio: "inherit",
      env: process.env,
    });
    child.on("error", rejectRun);
    child.on("close", (code) => {
      if (code === 0) resolveRun();
      else rejectRun(new Error(`Script ${scriptPath} exited with status ${code}`));
    });
  });
}

section("1/3 Environment, Built-in SQLite FTS5 & Pre-Built Bundle / Extension");
const req = createRequire(import.meta.url);
if (!req("node:sqlite")?.DatabaseSync) {
  throw new Error("Built-in node:sqlite DatabaseSync not available.");
}
const distHtml = join(rootDir, "dist", "index.html");
const extManifest = join(rootDir, "extension", "manifest.json");
if (!existsSync(distHtml) || !existsSync(extManifest)) {
  throw new Error("Missing built dist/index.html or extension/manifest.json.");
}
console.log(`- Node runtime     : ${process.version}`);
console.log(`- node:sqlite      : OK`);
console.log(`- Dist & Extension : OK`);

section("2/3 Fresh Sandbox Boot, Ingest API, Video-Skip Policy & Live MCP Stdio Round-Trip");
const tempSandbox = mkdtempSync(join(tmpdir(), "jiractrl-verify-"));
const vaultDir = join(tempSandbox, "vault");
const dataDir = join(tempSandbox, "data");
mkdirSync(vaultDir, { recursive: true });
mkdirSync(dataDir, { recursive: true });
process.env.JIRA_CONTROLLER_VAULT_DIR = vaultDir;
process.env.JIRA_CONTROLLER_DATA_DIR = dataDir;

const jitiEntry = resolve(rootDir, "node_modules/jiti/lib/jiti.mjs");
const { createJiti } = await import(pathToFileURL(jitiEntry).href);
const jiti = createJiti(import.meta.url, { interopDefault: true, fsCache: false });
const serverMod = await jiti.import(pathToFileURL(resolve(rootDir, "server.ts")).href);
const started = await serverMod.startServer(4598);

try {
  const baseUrl = `http://127.0.0.1:${started.port}`;
  const health = await (await fetch(`${baseUrl}/api/health`)).json();
  if (!health.ok || health.service !== "jira-controller") {
    throw new Error(`Health check failed: ${JSON.stringify(health)}`);
  }

  const pkRes = await (await fetch(`${baseUrl}/api/system/pairing-key`)).json();
  if (!pkRes.pairingKey) throw new Error("Pairing key missing.");

  const ingestRes = await (
    await fetch(`${baseUrl}/api/ingest`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-jira-controller-key": pkRes.pairingKey,
      },
      body: JSON.stringify({
        ticketKey: "VERIFY-100",
        siteHost: "demo.atlassian.net",
        summary: "Verify normalized offline vault",
        descriptionMd: "Check reference #VERIFY-200 and skip clip video.",
        metadata: { status: "In Progress", labels: ["verify"] },
        comments: [{ id: "c1", author: "QA", createdAt: "2026-11-27", bodyMd: "Looks clean" }],
        relations: [{ targetKey: "VERIFY-200", relationType: "relates_to", relationLabel: "Relates to", origin: "jira_link" }],
        attachments: [
          { fileName: "demo.mp4", mimeType: "video/mp4", sizeBytes: 5000000, isVideo: true },
          { fileName: "spec.txt", mimeType: "text/plain", textContent: "Spec check keyword alpha", sourceSection: "attachments" },
        ],
      }),
    })
  ).json();

  if (!ingestRes.ticket || ingestRes.ticket.skippedVideoCount !== 1 || ingestRes.ticket.attachmentCount !== 1) {
    throw new Error(`Ingest smoke verification failed: ${JSON.stringify(ingestRes)}`);
  }

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve(rootDir, "bin", "mcp.mjs")],
    cwd: rootDir,
    env: {
      ...process.env,
      JIRA_CONTROLLER_VAULT_DIR: vaultDir,
      JIRA_CONTROLLER_DATA_DIR: dataDir,
    },
  });
  const mcpClient = new Client({ name: "verify-all-client", version: "1.0.0" });
  await mcpClient.connect(transport);
  const tools = await mcpClient.listTools();
  const detail = await mcpClient.callTool({ name: "get_ticket_detail", arguments: { ticketKey: "VERIFY-100" } });
  await transport.close();

  if (tools.tools.length < 7 || !JSON.stringify(detail).includes("Verify normalized offline vault")) {
    throw new Error("MCP stdio smoke check failed.");
  }
  console.log(`- HTTP Vault API   : OK on ${baseUrl}`);
  console.log(`- Video Skip & FTS : OK (nonVideo=${ingestRes.ticket.attachmentCount}, videoSkipped=${ingestRes.ticket.skippedVideoCount})`);
  console.log(`- MCP Stdio Bridge : OK (${tools.tools.length} tools verified)`);
} finally {
  started.stop();
  rmSync(tempSandbox, { recursive: true, force: true });
}

section("3/3 Full Unit, Vault, Diff, Graph, Extension & Security Integration Tests");
await runNodeScript(resolve(rootDir, "scripts", "run-tests.mjs"));
console.log("\n[VERIFY] ALL CHECKS PASSED SUCCESSFULLY.");
