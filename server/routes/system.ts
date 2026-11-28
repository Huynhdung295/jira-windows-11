import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import { join, resolve } from "node:path";
import { detectBrowserExtensionsTarget } from "../../shared/extensionBridge.ts";
import { JIRA_MCP_PLAYBOOK } from "../../shared/mcpPlaybook.ts";
import {
  DIST_DIR,
  EXTENSION_DIR,
  readRepoExtensionBuildMeta,
  ROOT_DIR,
  SERVER_CONFIG,
} from "../config.ts";
import { defaultAuditLog } from "../storage/auditLog.ts";
import { defaultPairingAuth } from "../storage/pairingAuth.ts";
import { isSqliteSupported } from "../storage/sqliteCompat.ts";
import {
  getAppPreferences,
  getExtensionTrackerState,
  recordExtensionContact,
  setAppPreferences,
} from "../storage/sqliteDb.ts";
import { emitVaultEvent } from "./events.ts";
import { EXT_VERSION_HEADER, jsonError, jsonOk, parseJsonBody, requireAuthorizedCaller } from "./http.ts";

async function runMcpSelfTest(): Promise<{
  ok: boolean;
  toolCount: number;
  tools: string[];
  latencyMs: number;
}> {
  const start = performance.now();
  const mcpBin = resolve(ROOT_DIR, "bin", "mcp.mjs");
  return new Promise((resolveTest) => {
    const child = spawn(process.execPath, [mcpBin], {
      cwd: ROOT_DIR,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdoutBuf = "";
    const timeout = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      resolveTest({ ok: false, toolCount: 0, tools: [], latencyMs: Math.round(performance.now() - start) });
    }, 6000);

    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBuf += chunk.toString("utf8");
      const lines = stdoutBuf.split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        try {
          const msg = JSON.parse(line) as { id?: number; result?: { tools?: { name: string }[] } };
          if (msg.id === 1 && msg.result) {
            child.stdin.write(
              `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
            );
            child.stdin.write(
              `${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })}\n`,
            );
          } else if (msg.id === 2 && msg.result?.tools) {
            clearTimeout(timeout);
            const names = msg.result.tools.map((t) => t.name);
            child.stdin.end();
            resolveTest({
              ok: names.length >= 6,
              toolCount: names.length,
              tools: names,
              latencyMs: Math.round(performance.now() - start),
            });
          }
        } catch {
          // Wait for complete JSON line
        }
      }
    });

    child.on("error", () => {
      clearTimeout(timeout);
      resolveTest({ ok: false, toolCount: 0, tools: [], latencyMs: Math.round(performance.now() - start) });
    });

    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "jira-controller-selftest", version: "1.0.0" },
        },
      })}\n`,
    );
  });
}

export async function handleSystemRoutes(req: Request, url: URL): Promise<Response | null> {
  const path = url.pathname;

  if (path === "/api/system/diagnostics" && req.method === "GET") {
    const tracker = getExtensionTrackerState();
    const extMeta = readRepoExtensionBuildMeta();
    return jsonOk(
      {
        ok: true,
        service: "jira-controller",
        runtime: typeof (globalThis as { Bun?: unknown }).Bun !== "undefined" ? "bun" : "node",
        nodeVersion: process.version,
        platform: process.platform,
        sqliteSupported: isSqliteSupported(),
        distReady: existsSync(join(DIST_DIR, "index.html")),
        extensionReady: existsSync(join(EXTENSION_DIR, "manifest.json")),
        extensionVersion: extMeta.version,
        extensionBuildId: extMeta.buildId,
        extensionPath: EXTENSION_DIR.replace(/\\/g, "/"),
        defaultServerUrl: `http://${SERVER_CONFIG.host}:${SERVER_CONFIG.port}`,
        ...tracker,
      },
      200,
      req,
    );
  }

  if (path === "/api/system/extension-heartbeat" && req.method === "POST") {
    const authErr = requireAuthorizedCaller(req);
    if (authErr) return authErr;
    let body: { version?: string } = {};
    try {
      body = await parseJsonBody<{ version?: string }>(req);
    } catch {
      body = {};
    }
    const hdrVer = req.headers.get(EXT_VERSION_HEADER)?.trim();
    const browserName = detectBrowserExtensionsTarget(req.headers.get("user-agent") || "").browserName;
    recordExtensionContact({ version: body.version || hdrVer || null, browserName });
    const extMeta = readRepoExtensionBuildMeta();
    return jsonOk(
      {
        ok: true,
        extensionVersion: extMeta.version,
        extensionBuildId: extMeta.buildId,
        ...getExtensionTrackerState(),
      },
      200,
      req,
    );
  }

  if (path === "/api/system/pairing-key" && req.method === "GET") {
    const origin = req.headers.get("origin");
    if (
      origin &&
      !defaultPairingAuth.isLocalUiOrigin(req) &&
      !defaultPairingAuth.isAllowedExtensionOrigin(origin)
    ) {
      return jsonError("Pairing key can only be read from local UI or extension origin.", 403, req);
    }
    return jsonOk({ pairingKey: defaultPairingAuth.getPairingKey() }, 200, req);
  }

  if (path === "/api/system/preferences" && req.method === "GET") {
    return jsonOk(getAppPreferences(), 200, req);
  }

  if (path === "/api/system/preferences" && (req.method === "PUT" || req.method === "PATCH")) {
    const authErr = requireAuthorizedCaller(req);
    if (authErr) return authErr;
    try {
      const body = await parseJsonBody<{ theme?: "light" | "dark"; lang?: "vi" | "en" }>(req);
      const next = setAppPreferences(body);
      emitVaultEvent("preferences_changed");
      return jsonOk(next, 200, req);
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : String(err), 400, req);
    }
  }

  if (path === "/api/system/pairing-key/rotate" && req.method === "POST") {
    const origin = req.headers.get("origin");
    if (origin && !defaultPairingAuth.isLocalUiOrigin(req)) {
      return jsonError("Pairing key can only be rotated from local UI origin.", 403, req);
    }
    const rec = defaultPairingAuth.rotatePairingKey();
    return jsonOk({ pairingKey: rec.pairingKey, rotatedAt: rec.rotatedAt }, 200, req);
  }

  if (path === "/api/audit" && req.method === "GET") {
    const limit = Number(url.searchParams.get("limit") ?? "200");
    const mcpEntryPath = resolve(ROOT_DIR, "bin", "mcp.mjs").replace(/\\/g, "/");
    const home = os.homedir().replace(/\\/g, "/");
    const runtimeExe = process.execPath.replace(/\\/g, "/");
    const appDataDir = (process.env.APPDATA || `${home}/AppData/Roaming`).replace(/\\/g, "/");
    const claudeDesktopConfigPath =
      process.platform === "win32"
        ? `${appDataDir}/Claude/claude_desktop_config.json`
        : process.platform === "darwin"
          ? `${home}/Library/Application Support/Claude/claude_desktop_config.json`
          : `${home}/.config/Claude/claude_desktop_config.json`;

    const snippets = {
      mcpEntryPath,
      codexTomlAbsolute: `[mcp_servers.jira_controller]\ncommand = "${runtimeExe}"\nargs = ["${mcpEntryPath}"]`,
      codexTomlPortable: `[mcp_servers.jira_controller]\ncommand = "node"\nargs = ["<YOUR_PATH>/jira-controller/bin/mcp.mjs"]`,
      claudeCodeCommandAbsolute: `claude mcp add --transport stdio jira-controller -- "${runtimeExe}" "${mcpEntryPath}"`,
      claudeCodeCommandPortable: `claude mcp add --transport stdio jira-controller -- node "<YOUR_PATH>/jira-controller/bin/mcp.mjs"`,
      claudeProjectJsonAbsolute: JSON.stringify(
        {
          mcpServers: {
            "jira-controller": {
              type: "stdio",
              command: runtimeExe,
              args: [mcpEntryPath],
            },
          },
        },
        null,
        2,
      ),
      claudeDesktopJsonAbsolute: JSON.stringify(
        {
          mcpServers: {
            "jira-controller": {
              command: runtimeExe,
              args: [mcpEntryPath],
            },
          },
        },
        null,
        2,
      ),
      antigravityJson: JSON.stringify(
        {
          "jira-controller": {
            command: runtimeExe,
            args: [mcpEntryPath],
          },
        },
        null,
        2,
      ),
      agyCommand: `agy mcp add jira-controller --command "${runtimeExe}" --args "${mcpEntryPath}"`,
      mcpPlaybook: JIRA_MCP_PLAYBOOK,
    };

    return jsonOk(
      {
        logs: defaultAuditLog.list(limit),
        environment: {
          mcpEntryPath,
          extensionPath: EXTENSION_DIR.replace(/\\/g, "/"),
          codexConfigPath: `${home}/.codex/config.toml`,
          antigravityConfigPath: `${home}/.gemini/antigravity/mcp_config.json`,
          claudeDesktopConfigPath,
          claudeUserConfigPath: `${home}/.claude.json`,
        },
        snippets,
      },
      200,
      req,
    );
  }

  if (path === "/api/audit" && req.method === "DELETE") {
    defaultAuditLog.clear();
    emitVaultEvent("audit_changed");
    return jsonOk({ ok: true }, 200, req);
  }

  if (path === "/api/mcp/self-test" && req.method === "POST") {
    const res = await runMcpSelfTest();
    emitVaultEvent("audit_changed");
    return jsonOk(res, res.ok ? 200 : 500, req);
  }

  return null;
}
