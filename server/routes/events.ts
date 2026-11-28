import { getJiraDb } from "../storage/sqliteDb.ts";
import { buildCorsHeaders } from "./http.ts";

export type VaultEventType = "tickets_changed" | "preferences_changed" | "audit_changed";

export interface VaultSyncEvent {
  type: VaultEventType;
  ticketKey?: string;
  ts: number;
}

const encoder = new TextEncoder();
const subscribers = new Set<ReadableStreamDefaultController<Uint8Array>>();
let lastDataVersion = 0;
let dataWatchTimer: ReturnType<typeof setInterval> | null = null;
let keepAliveTimer: ReturnType<typeof setInterval> | null = null;

function stopWatchersIfIdle(): void {
  if (subscribers.size > 0) return;
  if (dataWatchTimer) {
    clearInterval(dataWatchTimer);
    dataWatchTimer = null;
  }
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

function readDataVersionSafe(): number {
  try {
    const row = getJiraDb().prepare("PRAGMA data_version").get() as { data_version?: number } | undefined;
    return Number(row?.data_version ?? 0);
  } catch {
    return lastDataVersion;
  }
}

function ensureWatchersRunning(): void {
  if (!dataWatchTimer) {
    lastDataVersion = readDataVersionSafe();
    dataWatchTimer = setInterval(() => {
      if (subscribers.size === 0) {
        stopWatchersIfIdle();
        return;
      }
      const next = readDataVersionSafe();
      if (next !== lastDataVersion && lastDataVersion !== 0) {
        lastDataVersion = next;
        emitVaultEvent("tickets_changed");
      } else {
        lastDataVersion = next;
      }
    }, 2000);
    dataWatchTimer.unref?.();
  }

  if (!keepAliveTimer) {
    keepAliveTimer = setInterval(() => {
      if (subscribers.size === 0) {
        stopWatchersIfIdle();
        return;
      }
      const ping = encoder.encode(": keepalive\n\n");
      for (const ctrl of Array.from(subscribers)) {
        try {
          ctrl.enqueue(ping);
        } catch {
          subscribers.delete(ctrl);
        }
      }
    }, 25000);
    keepAliveTimer.unref?.();
  }
}

export function emitVaultEvent(type: VaultEventType, ticketKey?: string): void {
  // Refresh known data_version so in-process writes don't double-fire via PRAGMA polling
  lastDataVersion = readDataVersionSafe();
  if (subscribers.size === 0) return;
  const payload: VaultSyncEvent = {
    type,
    ...(ticketKey ? { ticketKey } : {}),
    ts: Date.now(),
  };
  const frame = encoder.encode(`event: vault\ndata: ${JSON.stringify(payload)}\n\n`);
  for (const ctrl of Array.from(subscribers)) {
    try {
      ctrl.enqueue(frame);
    } catch {
      subscribers.delete(ctrl);
    }
  }
  stopWatchersIfIdle();
}

export function createVaultEventStreamResponse(req: Request): Response {
  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controllerRef = controller;
      subscribers.add(controller);
      ensureWatchersRunning();
      controller.enqueue(
        encoder.encode(`event: connected\ndata: ${JSON.stringify({ ok: true, ts: Date.now() })}\n\n`),
      );
    },
    cancel() {
      if (controllerRef) {
        subscribers.delete(controllerRef);
      }
      stopWatchersIfIdle();
    },
  });

  const headers = new Headers(buildCorsHeaders(req));
  headers.set("Content-Type", "text/event-stream; charset=utf-8");
  headers.set("Cache-Control", "no-cache, no-transform");
  headers.set("Connection", "keep-alive");
  headers.set("X-Accel-Buffering", "no");

  return new Response(stream, { status: 200, headers });
}
