#!/usr/bin/env node
import { dirname, resolve } from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { ensureBestRuntimeOrReexec } from "../scripts/runtime-resolver.mjs";

const thisFile = fileURLToPath(import.meta.url);
const rootDir = resolve(dirname(thisFile), "..");

const shouldContinue = ensureBestRuntimeOrReexec({
  targetScript: thisFile,
  bunTargetScript: resolve(rootDir, "src/mcp/server.ts"),
  minTier: "full",
  silent: true,
});

if (shouldContinue) {
  const jitiUrl = pathToFileURL(resolve(rootDir, "node_modules/jiti/lib/jiti.mjs")).href;
  const { createJiti } = await import(jitiUrl);
  const jiti = createJiti(import.meta.url, { interopDefault: true, fsCache: false });
  const mod = await jiti.import(pathToFileURL(resolve(rootDir, "src/mcp/server.ts")).href);
  await mod.startMcpStdio();
}
