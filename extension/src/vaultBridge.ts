const WEB_SOURCE = "jira-controller-web";
const EXT_SOURCE = "jira-controller-extension";

interface PingReply {
  ok?: boolean;
  installed?: boolean;
  version?: string;
  paired?: boolean;
  autoClip?: boolean;
}

function isJiraControllerDocument(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(document.querySelector('meta[name="application-name"][content="jira-controller"]'));
}

async function queryAndBroadcast(requestId?: string): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const reply = (await chrome.runtime.sendMessage({
      type: "JC_EXT_PING",
      serverUrl: window.location.origin,
    })) as PingReply | undefined;

    if (!reply?.ok) return;
    const version = String(reply.version || "1.0.0");
    if (document.documentElement) {
      document.documentElement.dataset.jcExtVersion = version;
    }

    window.postMessage(
      {
        source: EXT_SOURCE,
        type: "JC_EXT_PONG",
        requestId,
        installed: true,
        version,
        paired: Boolean(reply.paired),
        autoClip: Boolean(reply.autoClip),
      },
      window.location.origin,
    );
  } catch {
    // Extension context invalidated on reload; page re-pings cleanly on focus/recheck
  }
}

const winFlags = window as unknown as { __jcVaultBridgeBound?: boolean };
if (!winFlags.__jcVaultBridgeBound) {
  winFlags.__jcVaultBridgeBound = true;

  window.addEventListener("message", (event: MessageEvent) => {
    if (event.source !== window) return;
    const data = event.data as { source?: string; type?: string; requestId?: string } | null;
    if (!data || data.source !== WEB_SOURCE) return;
    if (data.type === "JC_EXT_PING") {
      void queryAndBroadcast(typeof data.requestId === "string" ? data.requestId : undefined);
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "JC_AUTO_CLIP_CHANGED" && isJiraControllerDocument()) {
      void queryAndBroadcast("auto-clip-sync");
    }
    return false;
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    if (isJiraControllerDocument()) {
      void queryAndBroadcast("ready");
    }
  });
} else if (isJiraControllerDocument()) {
  void queryAndBroadcast("ready");
}
