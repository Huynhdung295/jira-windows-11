#!/usr/bin/env node
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const jitiUrl = pathToFileURL(resolve(rootDir, "node_modules/jiti/lib/jiti.mjs")).href;
const { createJiti } = await import(jitiUrl);
const jiti = createJiti(import.meta.url, { interopDefault: true });
const mod = await jiti.import(pathToFileURL(resolve(rootDir, "server/build.ts")).href);
const start = performance.now();
await mod.buildFrontend();
console.log(`[jira-controller] Build step completed in ${Math.round(performance.now() - start)}ms`);
