import {
  detectActiveTicketKey,
  ensureCommentsExpanded,
  extractJiraIssueFromDocument,
  resolveActiveIssueRoot,
} from "./extractor.ts";

interface StatusResult {
  ok: boolean;
  exists?: boolean;
  syncState?: "synced" | "stub";
  currentRevision?: number;
  unreadChanges?: boolean;
  error?: string;
}

const PILL_HOST_ID = "jira-controller-floating-host";
const AUTO_CLIP_DELAY_MS = 2000;
let currentKey: string | null = null;
let statusCache: StatusResult | null = null;
let busy = false;
let toastText = "";
let autoClipEnabled = false;
let autoClipTimer: ReturnType<typeof setTimeout> | null = null;
let lastAutoClippedHref = "";

function clearAutoClipTimer(): void {
  if (autoClipTimer) {
    clearTimeout(autoClipTimer);
    autoClipTimer = null;
  }
}

function scheduleAutoClipIfNeeded(expectedKey: string): void {
  if (!autoClipEnabled || busy) return;
  const hrefSnapshot = location.href;
  if (lastAutoClippedHref === hrefSnapshot) return;
  if (!resolveActiveIssueRoot(document)) return;
  clearAutoClipTimer();
  autoClipTimer = setTimeout(() => {
    autoClipTimer = null;
    if (!autoClipEnabled || busy || location.href !== hrefSnapshot) return;
    if (detectActiveTicketKey(document, location.href) !== expectedKey) return;
    if (!resolveActiveIssueRoot(document)) return;
    lastAutoClippedHref = hrefSnapshot;
    void performClip();
  }, AUTO_CLIP_DELAY_MS);
}

function sendRuntimeMessage<T>(msg: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(msg, (resp: T) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(resp);
      });
    } catch (err) {
      reject(err);
    }
  });
}

async function refreshTicketBadge(): Promise<void> {
  const detected = detectActiveTicketKey(document, location.href);
  if (!detected) {
    clearAutoClipTimer();
    const existing = document.getElementById(PILL_HOST_ID);
    if (existing) existing.style.display = "none";
    currentKey = null;
    return;
  }

  if (detected !== currentKey) {
    clearAutoClipTimer();
    currentKey = detected;
    toastText = "";
    try {
      statusCache = await sendRuntimeMessage<StatusResult>({ type: "JC_CHECK_STATUS", ticketKey: detected });
    } catch {
      statusCache = { ok: false };
    }
  }
  renderFloatingPill();
  scheduleAutoClipIfNeeded(detected);
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function hydratePageLocalImages(attachments: NonNullable<ReturnType<typeof extractJiraIssueFromDocument>>["attachments"]) {
  for (const att of attachments) {
    if (att.isVideo || att.base64Content || !att.sourceUrl) continue;
    if (!att.sourceUrl.startsWith("blob:") && !att.sourceUrl.startsWith("data:image/")) continue;
    try {
      const res = await fetch(att.sourceUrl);
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (buf.byteLength === 0 || buf.byteLength > 25 * 1024 * 1024) continue;
      att.mimeType = res.headers.get("content-type") || att.mimeType || "image/png";
      att.sizeBytes = buf.byteLength;
      att.base64Content = arrayBufferToBase64(buf);
    } catch {
      // ignore unreadable blob url
    }
  }
}

async function performClip(): Promise<void> {
  if (busy) return;
  clearAutoClipTimer();
  const key = detectActiveTicketKey(document, location.href);
  if (!key) return;
  lastAutoClippedHref = location.href;
  busy = true;
  toastText = "Expanding comments & capturing...";
  renderFloatingPill();

  try {
    await ensureCommentsExpanded(document);
    const payload = extractJiraIssueFromDocument(document, location.href);
    if (!payload) {
      throw new Error("Could not extract issue DOM from active page.");
    }
    await hydratePageLocalImages(payload.attachments || []);
    const resp = await sendRuntimeMessage<{
      ok: boolean;
      error?: string;
      ticket?: { currentRevision: number; unreadChanges: boolean };
      changed?: boolean;
      revisionCreated?: boolean;
      diff?: { summaryBadges?: string[] };
    }>({ type: "JC_CLIP_PAYLOAD", payload });

    if (!resp?.ok) {
      throw new Error(resp?.error || "Ingest failed. Check that Jira Controller is running.");
    }

    const rev = resp.ticket?.currentRevision ?? 1;
    const diffMsg = resp.diff?.summaryBadges?.length
      ? ` · ${resp.diff.summaryBadges.join(", ")}`
      : resp.revisionCreated
        ? " · Initial snapshot saved"
        : " · Up to date (no change)";
    toastText = `Saved v${rev}${diffMsg}`;
    statusCache = {
      ok: true,
      exists: true,
      syncState: "synced",
      currentRevision: rev,
      unreadChanges: resp.ticket?.unreadChanges ?? false,
    };
  } catch (err) {
    toastText = `Error: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    busy = false;
    renderFloatingPill();
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderFloatingPill(): void {
  if (!currentKey) return;
  let host = document.getElementById(PILL_HOST_ID);
  if (!host) {
    host = document.createElement("div");
    host.id = PILL_HOST_ID;
    host.style.cssText = "position:fixed;right:20px;bottom:20px;z-index:2147483000;";
    host.attachShadow({ mode: "open" });
    document.body.appendChild(host);
  }
  host.style.display = "block";
  const shadow = host.shadowRoot!;
  const isSynced = statusCache?.exists && statusCache.syncState === "synced";
  const needsPair = !statusCache?.ok && Boolean(statusCache?.error?.includes("401"));
  const badgeLabel = !statusCache?.ok
    ? needsPair
      ? "Auto-Pair Pending"
      : "Vault Offline"
    : isSynced
      ? `v${statusCache.currentRevision}${statusCache.unreadChanges ? " (Unread)" : ""}`
      : statusCache?.exists
        ? "Stub Only"
        : "Not Saved";

  shadow.innerHTML = `
    <style>
      .wrap { font-family: system-ui, -apple-system, Segoe UI, sans-serif; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
      .pill { display: inline-flex; align-items: center; gap: 8px; background: #09090b; color: #fafafa; border: 1px solid #3f3f46; border-radius: 999px; padding: 6px 12px; box-shadow: 0 10px 25px rgba(0,0,0,0.28); font-size: 12px; }
      .btn { background: #ffffff; color: #09090b; border: none; border-radius: 999px; padding: 4px 10px; font-weight: 700; font-size: 11px; cursor: pointer; }
      .btn:hover { background: #e4e4e7; }
      .btn:disabled { opacity: 0.6; cursor: wait; }
      .meta { font-size: 11px; color: #a1a1aa; font-family: ui-monospace, monospace; }
      .toast { max-width: 340px; background: #18181b; color: #f4f4f5; border: 1px solid #3f3f46; border-radius: 8px; padding: 6px 10px; font-size: 11px; box-shadow: 0 8px 20px rgba(0,0,0,0.3); }
    </style>
    <div class="wrap">
      ${toastText ? `<div class="toast">${escapeHtml(toastText)}</div>` : ""}
      <div class="pill">
        <span style="font-weight:700">${escapeHtml(currentKey)}</span>
        <span class="meta">${escapeHtml(badgeLabel)}${autoClipEnabled ? " · Auto 2s" : ""}</span>
        <button class="btn" id="jc-save-btn" ${busy ? "disabled" : ""}>${busy ? "Saving..." : isSynced ? "Refresh" : "Save Offline"}</button>
      </div>
    </div>
  `;

  shadow.getElementById("jc-save-btn")?.addEventListener("click", () => {
    void performClip();
  });
}

const CONTENT_TOKEN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function isContentContextAlive(): boolean {
  try {
    return Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}

const jcContentWin = window as unknown as {
  __jcContentToken?: string;
  __jcContentAlive?: () => boolean;
};
if (jcContentWin.__jcContentToken !== CONTENT_TOKEN && !jcContentWin.__jcContentAlive?.()) {
  jcContentWin.__jcContentToken = CONTENT_TOKEN;
  jcContentWin.__jcContentAlive = isContentContextAlive;

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (jcContentWin.__jcContentToken !== CONTENT_TOKEN || !isContentContextAlive()) return false;
    if (msg?.type === "JC_TRIGGER_CLIP") {
      void performClip().then(() => sendResponse({ ok: true, key: currentKey, toast: toastText }));
      return true;
    }
    if (msg?.type === "JC_AUTO_CLIP_CHANGED") {
      autoClipEnabled = Boolean(msg.autoClip);
      if (!autoClipEnabled) clearAutoClipTimer();
      else if (currentKey) {
        lastAutoClippedHref = "";
        scheduleAutoClipIfNeeded(currentKey);
      }
      renderFloatingPill();
    }
    return false;
  });

  void chrome.storage.local
    .get(["autoClip"])
    .then((res) => {
      if (jcContentWin.__jcContentToken !== CONTENT_TOKEN) return;
      autoClipEnabled = Boolean(res.autoClip);
      if (currentKey) {
        renderFloatingPill();
        scheduleAutoClipIfNeeded(currentKey);
      }
    })
    .catch(() => {});

  // Watch Jira Cloud SPA URL changes cleanly without polling timers spamming CPU
  let lastHref = location.href;
  const observer = new MutationObserver(() => {
    if (jcContentWin.__jcContentToken !== CONTENT_TOKEN || !isContentContextAlive()) {
      observer.disconnect();
      return;
    }
    if (location.href !== lastHref) {
      lastHref = location.href;
      setTimeout(() => void refreshTicketBadge(), 500);
    } else if (!currentKey || document.getElementById(PILL_HOST_ID)?.style.display === "none") {
      const keyNow = detectActiveTicketKey(document, location.href);
      if (keyNow) void refreshTicketBadge();
    }
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => void refreshTicketBadge(), 600);
  }

  document.addEventListener("visibilitychange", () => {
    if (jcContentWin.__jcContentToken !== CONTENT_TOKEN || !isContentContextAlive()) return;
    if (!document.hidden && currentKey) {
      void sendRuntimeMessage<StatusResult>({ type: "JC_CHECK_STATUS", ticketKey: currentKey })
        .then((res) => {
          statusCache = res;
          renderFloatingPill();
        })
        .catch(() => {});
    }
  });
}
