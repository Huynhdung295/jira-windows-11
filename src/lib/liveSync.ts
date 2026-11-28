import { jiraApi, type AppPreferences } from "./api.ts";

export type VaultSyncKind = "tickets_changed" | "preferences_changed" | "audit_changed" | "focus";

export interface VaultSyncNotification {
  type: VaultSyncKind;
  ticketKey?: string;
  ts: number;
}

type VaultListener = (ev: VaultSyncNotification) => void;
type PrefsListener = (prefs: AppPreferences) => void;

const vaultListeners = new Set<VaultListener>();
const prefsListeners = new Set<PrefsListener>();
let eventSource: EventSource | null = null;
let focusAttached = false;
let lastPrefsCache: AppPreferences | null = null;

function notifyVaultListeners(ev: VaultSyncNotification): void {
  for (const fn of vaultListeners) {
    try {
      fn(ev);
    } catch {
      // isolate listener errors
    }
  }
}

export async function refreshSharedPreferences(): Promise<AppPreferences | null> {
  try {
    const prefs = await jiraApi.getPreferences();
    lastPrefsCache = prefs;
    for (const fn of prefsListeners) {
      try {
        fn(prefs);
      } catch {
        // isolate preference listener errors
      }
    }
    return prefs;
  } catch {
    return lastPrefsCache;
  }
}

function ensureLiveSyncStarted(): void {
  if (typeof window === "undefined") return;

  if (!eventSource && typeof EventSource !== "undefined") {
    eventSource = new EventSource("/api/events");
    eventSource.addEventListener("vault", (raw) => {
      try {
        const parsed = JSON.parse((raw as MessageEvent<string>).data) as VaultSyncNotification;
        if (parsed.type === "preferences_changed") {
          void refreshSharedPreferences();
        }
        notifyVaultListeners(parsed);
      } catch {
        // ignore malformed frame
      }
    });
  }

  if (!focusAttached) {
    focusAttached = true;
    const onFocusOrVisible = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      void refreshSharedPreferences();
      notifyVaultListeners({ type: "focus", ts: Date.now() });
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
  }
}

export function subscribeVaultSync(listener: VaultListener): () => void {
  ensureLiveSyncStarted();
  vaultListeners.add(listener);
  return () => {
    vaultListeners.delete(listener);
  };
}

export function subscribePreferencesSync(listener: PrefsListener): () => void {
  ensureLiveSyncStarted();
  prefsListeners.add(listener);
  if (lastPrefsCache) {
    listener(lastPrefsCache);
  } else {
    void refreshSharedPreferences();
  }
  return () => {
    prefsListeners.delete(listener);
  };
}
