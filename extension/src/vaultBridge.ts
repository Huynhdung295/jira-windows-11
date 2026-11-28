const WEB_SOURCE = "jira-controller-web";
const EXT_SOURCE = "jira-controller-extension";
const BRIDGE_TOKEN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

interface PingReply {
  ok?: boolean;
  installed?: boolean;
  version?: string;
  buildId?: string | null;
  paired?: boolean;
  autoClip?: boolean;
  supportsReload?: boolean;
}

function isContextAlive(): boolean {
  try {
    return Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}

function isJiraControllerDocument(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(
    document.querySelector(
      'meta[name="application-name"][content="jira-controller"]',
    ),
  );
}

async function queryAndBroadcast(requestId?: string): Promise<void> {
  if (
    typeof window === "undefined" ||
    !isContextAlive() ||
    !isJiraControllerDocument()
  )
    return;
  try {
    const reply = (await chrome.runtime.sendMessage({
      type: "JC_EXT_PING",
      serverUrl: window.location.origin,
    })) as PingReply | undefined;

    if (!reply?.ok) return;
    const version = String(reply.version || "1.1.0");
    const buildId =
      typeof reply.buildId === "string" && reply.buildId ? reply.buildId : null;
    if (document.documentElement) {
      document.documentElement.dataset.jcExtVersion = version;
      if (buildId) {
        document.documentElement.dataset.jcExtBuildId = buildId;
      }
      if (reply.supportsReload) {
        document.documentElement.dataset.jcExtSupportsReload = "1";
      }
    }

    window.postMessage(
      {
        source: EXT_SOURCE,
        type: "JC_EXT_PONG",
        requestId,
        installed: true,
        version,
        buildId,
        paired: Boolean(reply.paired),
        autoClip: Boolean(reply.autoClip),
        supportsReload: Boolean(reply.supportsReload),
      },
      window.location.origin,
    );
  } catch {
    // Extension context invalidated on reload; page re-pings cleanly on focus/recheck
  }
}

const winFlags = window as unknown as {
  __jcVaultBridgeToken?: string;
  __jcVaultBridgeAlive?: () => boolean;
};

if (
  winFlags.__jcVaultBridgeToken !== BRIDGE_TOKEN &&
  !winFlags.__jcVaultBridgeAlive?.()
) {
  winFlags.__jcVaultBridgeToken = BRIDGE_TOKEN;
  winFlags.__jcVaultBridgeAlive = isContextAlive;

  window.addEventListener("message", (event: MessageEvent) => {
    if (winFlags.__jcVaultBridgeToken !== BRIDGE_TOKEN || !isContextAlive())
      return;
    if (event.source !== window || event.origin !== window.location.origin)
      return;
    if (!isJiraControllerDocument()) return;
    const data = event.data as {
      source?: string;
      type?: string;
      requestId?: string;
    } | null;
    if (!data || data.source !== WEB_SOURCE) return;
    if (data.type === "JC_EXT_PING") {
      void queryAndBroadcast(
        typeof data.requestId === "string" ? data.requestId : undefined,
      );
    } else if (data.type === "JC_EXT_RELOAD") {
      void chrome.runtime
        .sendMessage({ type: "JC_EXT_RELOAD" })
        .catch(() => {});
    } else if (data.type === "JC_EXT_OPEN_EXTENSIONS") {
      const extUrl =
        typeof (data as { extensionsUrl?: unknown }).extensionsUrl === "string"
          ? (data as { extensionsUrl: string }).extensionsUrl
          : "chrome://extensions";
      void chrome.runtime
        .sendMessage({ type: "JC_EXT_OPEN_EXTENSIONS", extensionsUrl: extUrl })
        .catch(() => {});
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (winFlags.__jcVaultBridgeToken !== BRIDGE_TOKEN || !isContextAlive())
      return false;
    if (msg?.type === "JC_AUTO_CLIP_CHANGED" && isJiraControllerDocument()) {
      void queryAndBroadcast("auto-clip-sync");
    }
    return false;
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    if (
      winFlags.__jcVaultBridgeToken === BRIDGE_TOKEN &&
      isJiraControllerDocument()
    ) {
      void queryAndBroadcast("ready");
    }
  });
} else if (
  winFlags.__jcVaultBridgeToken === BRIDGE_TOKEN &&
  isJiraControllerDocument()
) {
  void queryAndBroadcast("ready");
}
