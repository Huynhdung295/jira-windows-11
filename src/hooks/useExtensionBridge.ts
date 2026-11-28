import { useCallback, useEffect, useRef, useState } from "react";

export type ExtensionConnectionState = "checking" | "connected" | "missing";

export interface ExtensionBridgeStatus {
  status: ExtensionConnectionState;
  version: string | null;
  paired: boolean;
  autoClip: boolean;
  recheck: () => void;
}

const WEB_SOURCE = "jira-controller-web";
const EXT_SOURCE = "jira-controller-extension";
const HIDE_EXT_MODAL_KEY = "jira-controller-hide-ext-modal";
const PING_TIMEOUT_MS = 900;

export function getExtensionPromptDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(HIDE_EXT_MODAL_KEY) === "1";
  } catch {
    return false;
  }
}

export function setExtensionPromptDismissed(hide: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (hide) window.localStorage.setItem(HIDE_EXT_MODAL_KEY, "1");
    else window.localStorage.removeItem(HIDE_EXT_MODAL_KEY);
  } catch {
    // ignore storage quota / privacy mode restrictions
  }
}

export function useExtensionBridge(): ExtensionBridgeStatus {
  const [status, setStatus] = useState<ExtensionConnectionState>(() => {
    if (typeof document !== "undefined" && document.documentElement?.dataset?.jcExtVersion) {
      return "connected";
    }
    return "checking";
  });
  const [version, setVersion] = useState<string | null>(() => {
    if (typeof document !== "undefined") {
      return document.documentElement?.dataset?.jcExtVersion || null;
    }
    return null;
  });
  const [paired, setPaired] = useState(false);
  const [autoClip, setAutoClip] = useState(false);

  const resolvedRef = useRef(status === "connected");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sendPing = useCallback(() => {
    if (typeof window === "undefined") return;
    if (document.documentElement?.dataset?.jcExtVersion && !resolvedRef.current) {
      resolvedRef.current = true;
      setStatus("connected");
      setVersion(document.documentElement.dataset.jcExtVersion);
    }

    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const requestId = `jc-ping-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    try {
      window.postMessage(
        {
          source: WEB_SOURCE,
          type: "JC_EXT_PING",
          requestId,
        },
        window.location.origin,
      );
    } catch {
      // ignore postMessage failure in restricted frames
    }

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (!resolvedRef.current) {
        setStatus("missing");
      }
    }, PING_TIMEOUT_MS);
  }, []);

  const recheck = useCallback(() => {
    resolvedRef.current = false;
    setStatus("checking");
    sendPing();
  }, [sendPing]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window && event.origin !== window.location.origin) return;
      const data = event.data as {
        source?: string;
        type?: string;
        installed?: boolean;
        version?: string;
        paired?: boolean;
        autoClip?: boolean;
      } | null;

      if (!data || data.source !== EXT_SOURCE || data.type !== "JC_EXT_PONG") return;
      resolvedRef.current = true;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setStatus("connected");
      setVersion(data.version || document.documentElement?.dataset?.jcExtVersion || "1.0.0");
      setPaired(Boolean(data.paired));
      setAutoClip(Boolean(data.autoClip));
    };

    const onFocusOrVisible = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      sendPing();
    };

    window.addEventListener("message", onMessage);
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    sendPing();
    const retryTimer = setTimeout(() => {
      if (!resolvedRef.current) sendPing();
    }, 180);

    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      clearTimeout(retryTimer);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [sendPing]);

  return { status, version, paired, autoClip, recheck };
}
