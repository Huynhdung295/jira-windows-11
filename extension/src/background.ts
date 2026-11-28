import type { AttachmentIngestInput, JiraIngestPayload } from "../../shared/types.ts";

interface ExtensionSettings {
  serverUrl: string;
  pairingKey: string;
  autoClip: boolean;
}

const DEFAULT_SERVER_URL = "http://127.0.0.1:4590";
const ALLOWED_MEDIA_HOSTS = [
  /\.atlassian\.net$/i,
  /^media-cdn\.atlassian\.com$/i,
  /^api\.media\.atlassian\.com$/i,
];

async function loadSettings(): Promise<ExtensionSettings> {
  const data = await chrome.storage.local.get(["serverUrl", "pairingKey", "autoClip"]);
  return {
    serverUrl: String(data.serverUrl || DEFAULT_SERVER_URL).replace(/\/+$/, ""),
    pairingKey: String(data.pairingKey || ""),
    autoClip: Boolean(data.autoClip),
  };
}

async function ensurePairingKey(serverUrl: string, forceRefresh = false): Promise<string> {
  const current = await loadSettings();
  if (!forceRefresh && current.pairingKey) {
    return current.pairingKey;
  }
  try {
    const resp = await fetch(`${serverUrl}/api/system/pairing-key`);
    if (!resp.ok) return "";
    const json = (await resp.json()) as { pairingKey?: string };
    const nextKey = String(json.pairingKey || "").trim();
    if (nextKey) {
      await chrome.storage.local.set({ serverUrl, pairingKey: nextKey });
      return nextKey;
    }
  } catch {
    // Vault server may still be starting up
  }
  return forceRefresh ? "" : current.pairingKey;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function isAllowedMediaUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    return ALLOWED_MEDIA_HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
}

async function hydrateAttachmentsForIngest(
  attachments: AttachmentIngestInput[],
): Promise<AttachmentIngestInput[]> {
  const hydrated: AttachmentIngestInput[] = [];
  for (const att of attachments) {
    if (att.base64Content || att.isVideo || !att.sourceUrl || !isAllowedMediaUrl(att.sourceUrl)) {
      hydrated.push(att);
      continue;
    }

    try {
      const resp = await fetch(att.sourceUrl, { credentials: "include" });
      if (!resp.ok) {
        hydrated.push(att);
        continue;
      }
      const cType = resp.headers.get("content-type") || att.mimeType || "";
      if (cType.toLowerCase().startsWith("video/")) {
        hydrated.push({
          ...att,
          mimeType: cType,
          isVideo: true,
          sourceUrl: undefined,
        });
        continue;
      }
      const buf = await resp.arrayBuffer();
      if (buf.byteLength > 25 * 1024 * 1024) {
        hydrated.push({ ...att, sizeBytes: buf.byteLength });
        continue;
      }
      hydrated.push({
        ...att,
        mimeType: cType || att.mimeType,
        sizeBytes: buf.byteLength,
        base64Content: arrayBufferToBase64(buf),
      });
    } catch {
      hydrated.push(att);
    }
  }
  return hydrated;
}

async function checkTicketStatus(ticketKey: string) {
  const { serverUrl } = await loadSettings();
  try {
    let pairingKey = await ensurePairingKey(serverUrl);
    let resp = await fetch(`${serverUrl}/api/tickets/${encodeURIComponent(ticketKey)}/status`, {
      headers: pairingKey ? { "x-jira-controller-key": pairingKey } : {},
    });
    if (resp.status === 401) {
      pairingKey = await ensurePairingKey(serverUrl, true);
      if (pairingKey) {
        resp = await fetch(`${serverUrl}/api/tickets/${encodeURIComponent(ticketKey)}/status`, {
          headers: { "x-jira-controller-key": pairingKey },
        });
      }
    }
    if (!resp.ok) {
      return { ok: false, error: `HTTP ${resp.status}` };
    }
    const json = (await resp.json()) as Record<string, unknown>;
    return { ok: true, ...json };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function clipPayloadToLocalServer(payload: JiraIngestPayload) {
  const { serverUrl } = await loadSettings();
  try {
    let pairingKey = await ensurePairingKey(serverUrl);
    if (!pairingKey) {
      return {
        ok: false,
        error: `Cannot reach Jira Controller local vault at ${serverUrl}. Start server first (start-jira.bat).`,
      };
    }

    const hydratedAtts = await hydrateAttachmentsForIngest(payload.attachments || []);
    const bodyStr = JSON.stringify({ ...payload, attachments: hydratedAtts });

    let resp = await fetch(`${serverUrl}/api/ingest`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-jira-controller-key": pairingKey,
      },
      body: bodyStr,
    });

    if (resp.status === 401) {
      pairingKey = await ensurePairingKey(serverUrl, true);
      if (pairingKey) {
        resp = await fetch(`${serverUrl}/api/ingest`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-jira-controller-key": pairingKey,
          },
          body: bodyStr,
        });
      }
    }

    const data = (await resp.json()) as Record<string, unknown>;
    if (!resp.ok) {
      return { ok: false, error: String(data.error || `HTTP ${resp.status}`) };
    }
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function injectBridgeIntoOpenTabs(): Promise<void> {
  try {
    const localTabs = await chrome.tabs.query({ url: ["http://127.0.0.1/*", "http://localhost/*"] });
    for (const tab of localTabs) {
      if (!tab.id) continue;
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["vaultBridge.js"] }).catch(() => {});
    }
    const jiraTabs = await chrome.tabs.query({ url: ["https://*.atlassian.net/*"] });
    for (const tab of jiraTabs) {
      if (!tab.id) continue;
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] }).catch(() => {});
    }
  } catch {
    // ignore missing permissions during startup race
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void loadSettings().then(({ serverUrl }) => ensurePairingKey(serverUrl));
  void injectBridgeIntoOpenTabs();
});

chrome.runtime.onStartup.addListener(() => {
  void loadSettings().then(({ serverUrl }) => ensurePairingKey(serverUrl));
  void injectBridgeIntoOpenTabs();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "JC_EXT_PING") {
    void (async () => {
      const settings = await loadSettings();
      const targetUrl = String(msg.serverUrl || settings.serverUrl || DEFAULT_SERVER_URL).replace(/\/+$/, "");
      if (!settings.pairingKey) {
        void ensurePairingKey(targetUrl);
      }
      sendResponse({
        ok: true,
        installed: true,
        version: chrome.runtime.getManifest().version,
        paired: Boolean(settings.pairingKey),
        autoClip: settings.autoClip,
        serverUrl: targetUrl,
      });
    })();
    return true;
  }
  if (msg?.type === "JC_SET_AUTO_CLIP") {
    void (async () => {
      const autoClip = Boolean(msg.autoClip);
      await chrome.storage.local.set({ autoClip });
      const tabs = await chrome.tabs.query({
        url: ["https://*.atlassian.net/*", "http://127.0.0.1/*", "http://localhost/*"],
      });
      for (const t of tabs) {
        if (!t.id) continue;
        chrome.tabs.sendMessage(t.id, { type: "JC_AUTO_CLIP_CHANGED", autoClip }).catch(() => {});
      }
      sendResponse({ ok: true, autoClip });
    })();
    return true;
  }
  if (msg?.type === "JC_AUTO_PAIR") {
    void (async () => {
      const targetUrl = String(msg.serverUrl || (await loadSettings()).serverUrl || DEFAULT_SERVER_URL).replace(
        /\/+$/,
        "",
      );
      const key = await ensurePairingKey(targetUrl, Boolean(msg.force));
      void injectBridgeIntoOpenTabs();
      sendResponse({ ok: Boolean(key), serverUrl: targetUrl, paired: Boolean(key) });
    })();
    return true;
  }
  if (msg?.type === "JC_CHECK_STATUS" && msg.ticketKey) {
    void checkTicketStatus(String(msg.ticketKey)).then(sendResponse);
    return true;
  }
  if (msg?.type === "JC_CLIP_PAYLOAD" && msg.payload) {
    void clipPayloadToLocalServer(msg.payload as JiraIngestPayload).then(sendResponse);
    return true;
  }
  if (msg?.type === "JC_BATCH_CLIP_TABS") {
    void (async () => {
      const tabs = await chrome.tabs.query({ url: ["https://*.atlassian.net/*"] });
      const results: { tabId: number; url: string; result: unknown }[] = [];
      for (const t of tabs) {
        if (!t.id || !t.url) continue;
        try {
          const r = await chrome.tabs.sendMessage(t.id, { type: "JC_TRIGGER_CLIP" });
          results.push({ tabId: t.id, url: t.url, result: r });
        } catch (e) {
          results.push({ tabId: t.id, url: t.url, result: { ok: false, error: String(e) } });
        }
      }
      sendResponse({ ok: true, count: results.length, results });
    })();
    return true;
  }
  return false;
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "clip-current-jira") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: "JC_TRIGGER_CLIP" }).catch(() => {});
  }
});
