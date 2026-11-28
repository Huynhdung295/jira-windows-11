import { execFileSync, spawn } from "child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import os from "os";
import { basename, dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

const hereDir = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT_DIR = resolve(hereDir, "..");

export function parseSemver(raw) {
  if (!raw || typeof raw !== "string") return null;
  const match = /v?(\d+)\.(\d+)\.(\d+)/i.exec(raw.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareSemver(a, b) {
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

export function isFullNodeVersion(ver) {
  return Boolean(ver && (ver[0] > 22 || (ver[0] === 22 && ver[1] >= 5)));
}

export function classifyRuntime(kind, versionTuple) {
  if (kind === "bun") return versionTuple && versionTuple[0] >= 1 ? "bun" : "unsupported";
  if (isFullNodeVersion(versionTuple)) return "full";
  return "unsupported";
}

function tierRank(tier) {
  return tier === "full" ? 3 : tier === "bun" ? 2 : 0;
}

function safeReaddirNames(dirPath) {
  try {
    return dirPath && existsSync(dirPath) ? readdirSync(dirPath) : [];
  } catch {
    return [];
  }
}

function probeBinaryVersion(exePath, timeoutMs = 1500) {
  try {
    const out = execFileSync(exePath, ["-v"], {
      encoding: "utf8",
      timeout: timeoutMs,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    return parseSemver(out);
  } catch {
    return null;
  }
}

function inferVersionFromPath(exePath) {
  const segMatch = /(?:\/|-|_)v?(\d+\.\d+\.\d+)(?:-|\/|$)/i.exec(exePath.replace(/\\/g, "/"));
  return segMatch ? parseSemver(segMatch[1]) : null;
}

function addCandidate(map, kind, rawPath, source, isPortable = false) {
  if (!rawPath) return;
  const resolved = resolve(rawPath);
  const key = resolved.toLowerCase();
  if (map.has(key) || !existsSync(resolved)) return;
  map.set(key, {
    kind,
    exePath: resolved,
    binDir: dirname(resolved),
    source,
    isPortable,
    hintVersion: inferVersionFromPath(resolved),
  });
}

export function discoverRuntimeCandidates(options = {}) {
  const rootDir = options.rootDir || REPO_ROOT_DIR;
  const env = options.env || process.env;
  const platform = options.platform || process.platform;
  const home = options.homeDir || os.homedir();
  const isWin = platform === "win32";
  const nodeBin = isWin ? "node.exe" : "node";
  const bunBin = isWin ? "bun.exe" : "bun";
  const map = new Map();

  const runtimeDir = join(rootDir, ".runtime");
  addCandidate(map, "node", join(runtimeDir, "node", nodeBin), "project-portable", true);
  addCandidate(map, "bun", join(runtimeDir, "bun", bunBin), "project-portable", true);
  for (const entry of safeReaddirNames(runtimeDir)) {
    if (/^node[-v]/i.test(entry)) {
      addCandidate(map, "node", join(runtimeDir, entry, nodeBin), "project-portable", true);
    }
  }

  if (typeof process !== "undefined" && process.execPath) {
    const execName = basename(process.execPath).toLowerCase();
    addCandidate(map, execName.startsWith("bun") ? "bun" : "node", process.execPath, "current-process");
  }

  if (isWin) {
    const localApp = env.LOCALAPPDATA || (home ? join(home, "AppData", "Local") : "");
    if (localApp) {
      addCandidate(map, "node", join(localApp, "Programs", "nodejs", nodeBin), "user-local");
      for (const ver of safeReaddirNames(join(localApp, "fnm", "node-versions"))) {
        addCandidate(map, "node", join(localApp, "fnm", "node-versions", ver, "installation", nodeBin), "fnm");
      }
      for (const ver of safeReaddirNames(join(localApp, "Volta", "tools", "image", "node"))) {
        addCandidate(map, "node", join(localApp, "Volta", "tools", "image", "node", ver, nodeBin), "volta");
      }
    }
    if (home) {
      addCandidate(map, "bun", join(home, ".bun", "bin", bunBin), "bun-home");
      for (const entry of safeReaddirNames(join(home, "AppData", "Roaming", "nvm"))) {
        addCandidate(map, "node", join(home, "AppData", "Roaming", "nvm", entry, nodeBin), "nvm-windows");
      }
      const scoopApps = join(home, "scoop", "apps");
      for (const appName of safeReaddirNames(scoopApps)) {
        if (appName.startsWith("nodejs")) {
          addCandidate(map, "node", join(scoopApps, appName, "current", nodeBin), "scoop");
        }
        if (appName === "bun") {
          addCandidate(map, "bun", join(scoopApps, "bun", "current", bunBin), "scoop");
        }
      }
    }
    addCandidate(map, "node", "C:\\Program Files\\nodejs\\node.exe", "program-files");
  } else {
    addCandidate(map, "bun", join(home, ".bun", "bin", bunBin), "bun-home");
    addCandidate(map, "node", "/opt/homebrew/bin/node", "homebrew");
    addCandidate(map, "node", "/usr/local/bin/node", "system");
  }

  for (const entry of String(env.PATH || "").split(isWin ? ";" : ":")) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    addCandidate(map, "node", join(trimmed, nodeBin), "path");
    addCandidate(map, "bun", join(trimmed, bunBin), "path");
  }
  return Array.from(map.values());
}

export function findBestRuntime(options = {}) {
  const candidates = discoverRuntimeCandidates(options);
  const evaluated = [];
  for (const cand of candidates) {
    const ver = cand.hintVersion || probeBinaryVersion(cand.exePath);
    if (!ver) continue;
    const tier = classifyRuntime(cand.kind, ver);
    if (tier === "unsupported") continue;
    evaluated.push({
      ...cand,
      versionTuple: ver,
      version: `v${ver.join(".")}`,
      tier,
      rank: tierRank(tier),
    });
  }
  if (evaluated.length === 0) return null;
  evaluated.sort((a, b) => {
    if (a.rank !== b.rank) return b.rank - a.rank;
    if (a.isPortable !== b.isPortable) return a.isPortable ? -1 : 1;
    return compareSemver(b.versionTuple, a.versionTuple);
  });
  return evaluated[0];
}

export function ensureBestRuntimeOrReexec({
  targetScript,
  args = process.argv.slice(2),
  silent = false,
  bunTargetScript,
} = {}) {
  const isBun = typeof process !== "undefined" && Boolean(process.versions && process.versions.bun);
  const currentTuple = parseSemver(isBun ? process.versions.bun : process.versions.node);
  const currentTier = classifyRuntime(isBun ? "bun" : "node", currentTuple);
  if (currentTier === "full" || currentTier === "bun") return true;

  if (process.env.JIRA_CONTROLLER_REEXECED !== "1") {
    const best = findBestRuntime();
    if (best && resolve(best.exePath).toLowerCase() !== resolve(process.execPath).toLowerCase()) {
      const nextScript = best.kind === "bun" && bunTargetScript ? bunTargetScript : targetScript;
      const spawnArgs = best.kind === "bun" ? ["run", nextScript, ...args] : [nextScript, ...args];
      if (!silent) {
        console.log(`[jira-controller] Switching to ${best.kind} ${best.version} (${best.source})...`);
      }
      const child = spawn(best.exePath, spawnArgs, {
        stdio: "inherit",
        env: {
          ...process.env,
          JIRA_CONTROLLER_REEXECED: "1",
          PATH: `${best.binDir}${process.platform === "win32" ? ";" : ":"}${process.env.PATH || ""}`,
        },
        windowsHide: false,
      });
      child.on("exit", (code) => process.exit(code == null ? 0 : code));
      return false;
    }
  }

  console.error(`[jira-controller] Node.js >= 22.5.0 (built-in SQLite) or Bun required. Found: ${process.version}`);
  process.exit(1);
}

const isDirectEntry =
  Boolean(process.argv[1]) && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isDirectEntry) {
  const best = findBestRuntime();
  if (process.argv.includes("--print-best") && best) {
    console.log(`${best.kind}|${best.exePath}|${best.version}|${best.binDir}|${best.tier}|${best.source}`);
  }
}
