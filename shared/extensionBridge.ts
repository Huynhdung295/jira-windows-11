export type ExtensionConnectionState = "checking" | "connected" | "outdated" | "missing";

export type ExtensionUpdateReason =
  | "version_mismatch"
  | "build_mismatch"
  | "legacy_unbridged"
  | "not_installed"
  | null;

export type ExtensionBridgeProbe =
  | "pending"
  | {
      installed: true;
      version: string;
      buildId?: string | null;
      paired: boolean;
      autoClip: boolean;
      supportsReload?: boolean;
    }
  | {
      installed: false;
    };

export interface SeenBrowserExtensionEntry {
  version: string;
  at: string;
}

export interface ServerExtensionDiagnostics {
  extensionVersion: string | null;
  extensionBuildId?: string | null;
  lastSeenExtVersion: string | null;
  lastSeenExtAt: string | null;
  hasExtensionSyncHistory: boolean;
  seenBrowsers?: Record<string, SeenBrowserExtensionEntry>;
}

export interface BrowserExtensionsTarget {
  browserName: "Microsoft Edge" | "Opera" | "Google Chrome";
  extensionsUrl: "edge://extensions" | "opera://extensions" | "chrome://extensions";
}

/** Detects current Chromium browser so update prompts route directly to the matching extensions page. */
export function detectBrowserExtensionsTarget(userAgent?: string): BrowserExtensionsTarget {
  const ua =
    userAgent ??
    (typeof navigator !== "undefined" ? navigator.userAgent : "");
  if (/\bEdg(?:A|iOS)?\//i.test(ua)) {
    return { browserName: "Microsoft Edge", extensionsUrl: "edge://extensions" };
  }
  if (/\bOPR\//i.test(ua)) {
    return { browserName: "Opera", extensionsUrl: "opera://extensions" };
  }
  return { browserName: "Google Chrome", extensionsUrl: "chrome://extensions" };
}

export interface ResolvedExtensionBridge {
  status: ExtensionConnectionState;
  installedVersion: string | null;
  expectedVersion: string | null;
  installedBuildId: string | null;
  expectedBuildId: string | null;
  reason: ExtensionUpdateReason;
  canOneClickReload: boolean;
  paired: boolean;
  autoClip: boolean;
}

/**
 * Resolves Extension status strictly per browser so having the Extension in Chrome never suppresses
 * the "Not Installed" setup prompt in another browser like Edge.
 */
export function resolveExtensionConnectionState(
  probe: ExtensionBridgeProbe,
  diag: ServerExtensionDiagnostics | null,
  currentBrowserName?: string,
): ResolvedExtensionBridge {
  if (probe === "pending") {
    return {
      status: "checking",
      installedVersion: null,
      expectedVersion: diag?.extensionVersion ?? null,
      installedBuildId: null,
      expectedBuildId: diag?.extensionBuildId ?? null,
      reason: null,
      canOneClickReload: false,
      paired: false,
      autoClip: false,
    };
  }

  if (probe.installed) {
    if (diag === null) {
      return {
        status: "checking",
        installedVersion: probe.version,
        expectedVersion: null,
        installedBuildId: probe.buildId ?? null,
        expectedBuildId: null,
        reason: null,
        canOneClickReload: false,
        paired: probe.paired,
        autoClip: probe.autoClip,
      };
    }

    const expectedVersion = diag.extensionVersion;
    const expectedBuildId = diag.extensionBuildId ?? null;
    const probeBuildId = probe.buildId?.trim() || null;

    if (expectedVersion && probe.version !== expectedVersion) {
      return {
        status: "outdated",
        installedVersion: probe.version,
        expectedVersion,
        installedBuildId: probeBuildId,
        expectedBuildId,
        reason: "version_mismatch",
        canOneClickReload: Boolean(probe.supportsReload),
        paired: probe.paired,
        autoClip: probe.autoClip,
      };
    }

    if (expectedBuildId && probeBuildId && probeBuildId !== expectedBuildId) {
      return {
        status: "outdated",
        installedVersion: probe.version,
        expectedVersion: expectedVersion ?? probe.version,
        installedBuildId: probeBuildId,
        expectedBuildId,
        reason: "build_mismatch",
        canOneClickReload: Boolean(probe.supportsReload),
        paired: probe.paired,
        autoClip: probe.autoClip,
      };
    }

    return {
      status: "connected",
      installedVersion: probe.version,
      expectedVersion: expectedVersion ?? probe.version,
      installedBuildId: probeBuildId,
      expectedBuildId,
      reason: null,
      canOneClickReload: false,
      paired: probe.paired,
      autoClip: probe.autoClip,
    };
  }

  if (diag === null) {
    return {
      status: "checking",
      installedVersion: null,
      expectedVersion: null,
      installedBuildId: null,
      expectedBuildId: null,
      reason: null,
      canOneClickReload: false,
      paired: false,
      autoClip: false,
    };
  }

  const expectedVersion = diag.extensionVersion;
  const expectedBuildId = diag.extensionBuildId ?? null;
  const browserKey = currentBrowserName || detectBrowserExtensionsTarget().browserName;
  const seenInThisBrowser = diag.seenBrowsers?.[browserKey]?.version ?? null;

  if (expectedVersion && seenInThisBrowser && seenInThisBrowser !== expectedVersion) {
    return {
      status: "outdated",
      installedVersion: seenInThisBrowser === "legacy" ? null : seenInThisBrowser,
      expectedVersion,
      installedBuildId: null,
      expectedBuildId,
      reason: seenInThisBrowser === "legacy" ? "legacy_unbridged" : "version_mismatch",
      canOneClickReload: false,
      paired: false,
      autoClip: false,
    };
  }

  return {
    status: "missing",
    installedVersion: null,
    expectedVersion,
    installedBuildId: null,
    expectedBuildId,
    reason: "not_installed",
    canOneClickReload: false,
    paired: false,
    autoClip: false,
  };
}
