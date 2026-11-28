import { spawn } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SERVICE_ID } from "./shared/brand.ts";
import { buildFrontend } from "./server/build.ts";
import { DIST_DIR, readRepoExtensionBuildMeta, SERVER_CONFIG } from "./server/config.ts";
import { createVaultEventStreamResponse } from "./server/routes/events.ts";
import {
  buildCorsHeaders,
  jsonError,
  jsonOk,
  trackExtensionRequestTelemetry,
} from "./server/routes/http.ts";
import { handleSystemRoutes } from "./server/routes/system.ts";
import { handleTicketRoutes } from "./server/routes/tickets.ts";
import { closeJiraDb, getJiraDb } from "./server/storage/sqliteDb.ts";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".json": "application/json",
};

function openInAppBrowser(url: string): void {
  if (process.platform !== "win32") return;
  const localChrome = process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe")
    : "";
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    ...(localChrome ? [localChrome] : []),
  ];
  const exe = candidates.find((p) => existsSync(p));
  const child = exe
    ? spawn(exe, [`--app=${url}`], { detached: true, stdio: "ignore" })
    : spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" });
  child.unref();
}

export async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(req),
    });
  }

  if (path.startsWith("/api/")) {
    trackExtensionRequestTelemetry(req);
  }

  if (path === "/api/health" && req.method === "GET") {
    const extMeta = readRepoExtensionBuildMeta();
    return jsonOk(
      {
        ok: true,
        service: SERVICE_ID,
        version: "1.0.0",
        extensionVersion: extMeta.version,
        extensionBuildId: extMeta.buildId,
        pid: process.pid,
        runtime: typeof (globalThis as { Bun?: unknown }).Bun !== "undefined" ? "bun" : "node",
      },
      200,
      req,
    );
  }

  if (path === "/api/events" && req.method === "GET") {
    return createVaultEventStreamResponse(req);
  }

  if (path.startsWith("/api/")) {
    const r1 = await handleTicketRoutes(req, url);
    if (r1) return r1;
    const r2 = await handleSystemRoutes(req, url);
    if (r2) return r2;
    return jsonError(`Unknown API endpoint: ${req.method} ${path}`, 404, req);
  }

  const cleanRel = path === "/" ? "index.html" : path.replace(/^\/+/, "");
  const targetPath = join(DIST_DIR, cleanRel);
  if (existsSync(targetPath) && statSync(targetPath).isFile()) {
    const ext = extname(targetPath);
    return new Response(readFileSync(targetPath), {
      headers: {
        "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
        ...(ext === ".html" ? { "Cache-Control": "no-cache, no-store, must-revalidate" } : {}),
      },
    });
  }

  if (path === "/favicon.ico") {
    return new Response(null, { status: 204 });
  }

  const indexPath = join(DIST_DIR, "index.html");
  if (existsSync(indexPath)) {
    return new Response(readFileSync(indexPath), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-cache, no-store, must-revalidate",
      },
    });
  }

  return new Response("Frontend dist/ not built yet. Run `yarn build` first.", { status: 500 });
}

async function readIncomingBody(req: IncomingMessage): Promise<Buffer | undefined> {
  const method = (req.method ?? "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

async function dispatchNodeHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const host = req.headers.host || `${SERVER_CONFIG.host}:${SERVER_CONFIG.port}`;
    const fullUrl = `http://${host}${req.url || "/"}`;
    const body = await readIncomingBody(req);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) v.forEach((item) => headers.append(k, item));
      else headers.set(k, v);
    }

    const webReq = new Request(fullUrl, {
      method: req.method ?? "GET",
      headers,
      body: body as BodyInit | undefined,
    });
    const webRes = await handleRequest(webReq);
    res.statusCode = webRes.status;
    webRes.headers.forEach((val, key) => {
      res.setHeader(key, val);
    });
    const isStream = webRes.headers.get("content-type")?.includes("text/event-stream");
    if (isStream && webRes.body) {
      res.flushHeaders();
      const reader = webRes.body.getReader();
      let closed = false;
      res.on("close", () => {
        closed = true;
        void reader.cancel().catch(() => {});
      });
      try {
        while (!closed) {
          const { done, value } = await reader.read();
          if (done || closed) break;
          if (value && value.byteLength > 0) {
            res.write(Buffer.from(value));
          }
        }
      } finally {
        if (!res.writableEnded) res.end();
      }
      return;
    }
    const outBuf = Buffer.from(await webRes.arrayBuffer());
    res.end(outBuf);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
  }
}

function listenOnPort(server: Server, host: string, port: number): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      server.off("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.off("error", onError);
      const addr = server.address();
      resolvePort(typeof addr === "object" && addr ? addr.port : port);
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });
}

export async function startServer(preferredPort = SERVER_CONFIG.port): Promise<{
  port: number;
  stop: () => void;
}> {
  getJiraDb();
  if (!existsSync(join(DIST_DIR, "index.html"))) {
    await buildFrontend();
  }

  const server = createServer((req, res) => {
    void dispatchNodeHttp(req, res);
  });

  let boundPort = preferredPort;
  for (let i = 0; i <= SERVER_CONFIG.portScanCount; i++) {
    try {
      boundPort = await listenOnPort(server, SERVER_CONFIG.host, preferredPort + i);
      break;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "EADDRINUSE" || i === SERVER_CONFIG.portScanCount) throw err;
    }
  }

  return {
    port: boundPort,
    stop: () => {
      server.close();
      closeJiraDb();
    },
  };
}

export async function startCliServer(): Promise<void> {
  const portArg = process.argv.find((a) => a.startsWith("--port="));
  const preferredPort = portArg ? Number(portArg.split("=")[1]) : SERVER_CONFIG.port;
  const srv = await startServer(preferredPort);
  const url = `http://${SERVER_CONFIG.host}:${srv.port}`;
  const runtime =
    typeof (globalThis as { Bun?: unknown }).Bun !== "undefined"
      ? "Bun"
      : `Node ${process.version}`;
  console.log(`[jira-controller] Offline Jira Vault (${runtime}) running at ${url}`);

  if (process.argv.includes("--open")) {
    openInAppBrowser(url);
  }

  const shutdown = () => {
    srv.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

const isEntry =
  (import.meta as { main?: boolean }).main === true ||
  (Boolean(process.argv[1]) &&
    resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]));

if (isEntry) {
  void startCliServer();
}
