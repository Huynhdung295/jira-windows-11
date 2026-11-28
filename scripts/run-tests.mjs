import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ensureBestRuntimeOrReexec } from "./runtime-resolver.mjs";

const thisFile = fileURLToPath(import.meta.url);
const rootDir = resolve(dirname(thisFile), "..");

if (!ensureBestRuntimeOrReexec({ targetScript: thisFile, silent: false })) {
  await new Promise(() => {});
}

const sandboxRoot = mkdtempSync(join(tmpdir(), "jiractrl-tests-"));
const vaultDir = join(sandboxRoot, "vault");
const dataDir = join(sandboxRoot, "data");
mkdirSync(vaultDir, { recursive: true });
mkdirSync(dataDir, { recursive: true });

process.env.JIRA_CONTROLLER_VAULT_DIR = vaultDir;
process.env.JIRA_CONTROLLER_DATA_DIR = dataDir;

const jitiEntry = resolve(rootDir, "node_modules/jiti/lib/jiti.mjs");
if (!existsSync(jitiEntry)) {
  console.error("[jira-controller] Missing node_modules/jiti. Run `bun install` / `yarn install` first.");
  process.exit(1);
}

const testsDir = join(rootDir, "tests");
const testFiles = readdirSync(testsDir)
  .filter((f) => f.endsWith(".test.ts"))
  .sort();

console.log(`[jira-controller test] Running ${testFiles.length} test files on Node ${process.version} (isolated sandbox)...`);

const { createJiti } = await import(pathToFileURL(jitiEntry).href);
const jiti = createJiti(import.meta.url, { interopDefault: true, fsCache: false });
const { closeJiraDb } = await jiti.import(pathToFileURL(resolve(rootDir, "server/storage/sqliteDb.ts")).href);

let cleaned = false;
const cleanup = () => {
  if (cleaned) return;
  cleaned = true;
  try {
    closeJiraDb();
  } catch {
    // ignore close error on exit
  }
  try {
    rmSync(sandboxRoot, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 });
  } catch {
    // ignore locked temp folder cleanup race on Windows
  }
};
process.on("exit", cleanup);

for (const file of testFiles) {
  await jiti.import(pathToFileURL(join(testsDir, file)).href);
}
