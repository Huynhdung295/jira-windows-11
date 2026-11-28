import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  detectBrowserExtensionsTarget,
  resolveExtensionConnectionState,
  type BrowserExtensionsTarget,
  type ExtensionBridgeProbe,
  type ExtensionConnectionState,
  type ExtensionUpdateReason,
  type ServerExtensionDiagnostics,
} from "../../shared/extensionBridge.ts";
import { jiraApi } from "../lib/api.ts";

export type { BrowserExtensionsTarget, ExtensionConnectionState, ExtensionUpdateReason };

export interface ExtensionBridgeStatus {
  status: ExtensionConnectionState;
  version: string | null;
  installedVersion: string | null;
  expectedVersion: string | null;
  installedBuildId: string | null;
  expectedBuildId: string | null;
  reason: ExtensionUpdateReason;
  canOneClickReload: boolean;
  canOpenExtensionsTab: boolean;
  browserTarget: BrowserExtensionsTarget;
  paired: boolean;
  autoClip: boolean;
  extensionPath: string;
  recheck: () => void;
  triggerExtensionReload: () => void;
  openExtensionsPage: () => Promise<"opened_tab" | "copied_url">;
}

const WEB_SOURCE = "jira-controller-web";
const EXT_SOURCE = "jira-controller-extension";
const HIDE_EXT_MODAL_KEY = "jira-controller-hide-ext-modal";
const HIDE_EXT_UPDATE_PREFIX = "jira-controller-hide-ext-update-";
const PING_TIMEOUT_MS = 1000;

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

function buildUpdateDismissKey(expectedVersion: string | null, expectedBuildId: string | null): string {
  const ver = expectedVersion || "unknown";
  const build = expectedBuildId || "default";
  return `${HIDE_EXT_UPDATE_PREFIX}${ver}-${build}`;
}

export function getExtensionUpdateDismissed(
  expectedVersion: string | null,
  expectedBuildId: string | null,
): boolean {
  if (typeof window === "undefined" || (!expectedVersion && !expectedBuildId)) return false;
  try {
    return window.localStorage.getItem(buildUpdateDismissKey(expectedVersion, expectedBuildId)) === "1";
  } catch {
    return false;
  }
}

export function setExtensionUpdateDismissed(
  expectedVersion: string | null,
  expectedBuildId: string | null,
  hide: boolean,
): void {
  if (typeof window === "undefined" || (!expectedVersion && !expectedBuildId)) return;
  const key = buildUpdateDismissKey(expectedVersion, expectedBuildId);
  try {
    if (hide) window.localStorage.setItem(key, "1");
    else window.localStorage.removeItem(key);
  } catch {
    // ignore storage quota restrictions
  }
}

function readDomDatasetProbe(): ExtensionBridgeProbe {
  if (typeof document === "undefined") return "pending";
  const ver = document.documentElement?.dataset?.jcExtVersion?.trim();
  if (!ver) return "pending";
  return {
    installed: true,
    version: ver,
    buildId: document.documentElement?.dataset?.jcExtBuildId?.trim() || null,
    supportsReload: document.documentElement?.dataset?.jcExtSupportsReload === "1",
    paired: false,
    autoClip: false,
  };
}

export function useExtensionBridge(): ExtensionBridgeStatus {
  const [bridgeProbe, setBridgeProbe] = useState<ExtensionBridgeProbe>(() => readDomDatasetProbe());
  const [serverDiag, setServerDiag] = useState<ServerExtensionDiagnostics | null>(null);
  const [extensionPath, setExtensionPath] = useState("jira-controller/extension");

  const resolvedProbeRef = useRef(bridgeProbe !== "pending" && bridgeProbe.installed);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const fetchDiagnostics = useCallback(async () => {
    try {
      const d = await jiraApi.getDiagnostics();
      if (!mountedRef.current) return;
      if (d.extensionPath) setExtensionPath(d.extensionPath);
      setServerDiag({
        extensionVersion: d.extensionVersion ?? null,
        extensionBuildId: d.extensionBuildId ?? null,
        lastSeenExtVersion: d.lastSeenExtVersion ?? null,
        lastSeenExtAt: d.lastSeenExtAt ?? null,
        hasExtensionSyncHistory: Boolean(d.hasExtensionSyncHistory),
        seenBrowsers: d.seenBrowsers ?? {},
      });
    } catch {
      if (!mountedRef.current) return;
      setServerDiag((prev) =>
        prev ?? {
          extensionVersion: null,
          extensionBuildId: null,
          lastSeenExtVersion: null,
          lastSeenExtAt: null,
          hasExtensionSyncHistory: false,
          seenBrowsers: {},
        },
      );
    }
  }, []);

  const sendPing = useCallback(() => {
    if (typeof window === "undefined") return;

    const ds = readDomDatasetProbe();
    if (ds !== "pending" && ds.installed && !resolvedProbeRef.current) {
      resolvedProbeRef.current = true;
      setBridgeProbe(ds);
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
      if (!resolvedProbeRef.current && mountedRef.current) {
        setBridgeProbe({ installed: false });
      }
    }, PING_TIMEOUT_MS);
  }, []);

  const recheck = useCallback(() => {
    resolvedProbeRef.current = false;
    setBridgeProbe("pending");
    void fetchDiagnostics();
    sendPing();
  }, [fetchDiagnostics, sendPing]);

  const triggerExtensionReload = useCallback(() => {
    if (typeof window === "undefined") return;
    resolvedProbeRef.current = false;
    setBridgeProbe("pending");
    try {
      window.postMessage(
        {
          source: WEB_SOURCE,
          type: "JC_EXT_RELOAD",
        },
        window.location.origin,
      );
    } catch {
      // ignore
    }
    setTimeout(() => {
      void fetchDiagnostics();
      sendPing();
    }, 450);
    setTimeout(() => {
      if (!resolvedProbeRef.current) sendPing();
    }, 1050);
    setTimeout(() => {
      if (!resolvedProbeRef.current) sendPing();
    }, 1750);
  }, [fetchDiagnostics, sendPing]);

  useEffect(() => {
    mountedRef.current = true;
    if (typeof window === "undefined") return;

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window && event.origin !== window.location.origin) return;
      const data = event.data as {
        source?: string;
        type?: string;
        installed?: boolean;
        version?: string;
        buildId?: string | null;
        paired?: boolean;
        autoClip?: boolean;
        supportsReload?: boolean;
      } | null;

      if (!data || data.source !== EXT_SOURCE || data.type !== "JC_EXT_PONG") return;
      resolvedProbeRef.current = true;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setBridgeProbe({
        installed: true,
        version: data.version || document.documentElement?.dataset?.jcExtVersion || "1.1.0",
        buildId:
          data.buildId !== undefined
            ? data.buildId
            : document.documentElement?.dataset?.jcExtBuildId || null,
        paired: Boolean(data.paired),
        autoClip: Boolean(data.autoClip),
        supportsReload: Boolean(
          data.supportsReload || document.documentElement?.dataset?.jcExtSupportsReload === "1",
        ),
      });
    };

    const onFocusOrVisible = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      void fetchDiagnostics();
      sendPing();
    };

    window.addEventListener("message", onMessage);
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    void fetchDiagnostics();
    sendPing();
    const retryTimer1 = setTimeout(() => {
      if (!resolvedProbeRef.current) sendPing();
    }, 180);
    const retryTimer2 = setTimeout(() => {
      if (!resolvedProbeRef.current) sendPing();
    }, 520);

    return () => {
      mountedRef.current = false;
      window.removeEventListener("message", onMessage);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      clearTimeout(retryTimer1);
      clearTimeout(retryTimer2);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [fetchDiagnostics, sendPing]);

  const browserTarget = useMemo(() => detectBrowserExtensionsTarget(), []);
  const canOpenExtensionsTab = Boolean(
    bridgeProbe !== "pending" && bridgeProbe.installed && bridgeProbe.supportsReload,
  );

  const openExtensionsPage = useCallback(async (): Promise<"opened_tab" | "copied_url"> => {
    if (canOpenExtensionsTab && typeof window !== "undefined") {
      try {
        window.postMessage(
          {
            source: WEB_SOURCE,
            type: "JC_EXT_OPEN_EXTENSIONS",
            extensionsUrl: browserTarget.extensionsUrl,
          },
          window.location.origin,
        );
        return "opened_tab";
      } catch {
        // fallback to clipboard below
      }
    }
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(browserTarget.extensionsUrl);
      } catch {
        // ignore clipboard permission errors
      }
    }
    return "copied_url";
  }, [browserTarget.extensionsUrl, canOpenExtensionsTab]);

  const resolved = useMemo(
    () => resolveExtensionConnectionState(bridgeProbe, serverDiag, browserTarget.browserName),
    [bridgeProbe, serverDiag, browserTarget.browserName],
  );

  return {
    status: resolved.status,
    version: resolved.installedVersion,
    installedVersion: resolved.installedVersion,
    expectedVersion: resolved.expectedVersion,
    installedBuildId: resolved.installedBuildId,
    expectedBuildId: resolved.expectedBuildId,
    reason: resolved.reason,
    canOneClickReload: resolved.canOneClickReload,
    canOpenExtensionsTab,
    browserTarget,
    paired: resolved.paired,
    autoClip: resolved.autoClip,
    extensionPath,
    recheck,
    triggerExtensionReload,
    openExtensionsPage,
  };
}
