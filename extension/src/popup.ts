declare const __JC_EXT_BUILD_ID__: string | undefined;

async function initPopup() {
  const serverUrlInput = document.getElementById("serverUrl") as HTMLInputElement;
  const pairingInput = document.getElementById("pairingKey") as HTMLInputElement;
  const autoClipToggle = document.getElementById("autoClipToggle") as HTMLInputElement | null;
  const statusEl = document.getElementById("status") as HTMLDivElement;
  const pairBadge = document.getElementById("pairBadge") as HTMLSpanElement;
  const updateBanner = document.getElementById("updateBanner") as HTMLDivElement | null;
  const updateText = document.getElementById("updateText") as HTMLDivElement | null;
  const reloadExtBtn = document.getElementById("reloadExtBtn") as HTMLButtonElement | null;

  const currentVersion = chrome.runtime.getManifest().version || "1.1.0";
  const currentBuildId =
    typeof __JC_EXT_BUILD_ID__ === "string" && __JC_EXT_BUILD_ID__ ? __JC_EXT_BUILD_ID__ : null;
  pairBadge.textContent = `v${currentVersion}`;

  const setStatus = (msg: string, isErr = false) => {
    statusEl.textContent = msg;
    statusEl.style.color = isErr ? "#dc2626" : "#16a34a";
  };

  reloadExtBtn?.addEventListener("click", () => {
    chrome.runtime.reload();
  });

  const saved = await chrome.storage.local.get(["serverUrl", "pairingKey", "autoClip"]);
  serverUrlInput.value = String(saved.serverUrl || "http://127.0.0.1:4590");
  pairingInput.value = String(saved.pairingKey || "");
  if (autoClipToggle) {
    autoClipToggle.checked = Boolean(saved.autoClip);
    autoClipToggle.addEventListener("change", async () => {
      const enabled = autoClipToggle.checked;
      await chrome.runtime.sendMessage({ type: "JC_SET_AUTO_CLIP", autoClip: enabled });
      setStatus(
        enabled
          ? "Auto-Clip ON: saves opened Jira tickets after 2s."
          : "Auto-Clip OFF: click Save Offline or Alt+Shift+S.",
      );
    });
  }

  const checkHealthAndPair = async (forcePair = false) => {
    const url = serverUrlInput.value.trim().replace(/\/+$/, "") || "http://127.0.0.1:4590";
    try {
      const r = await fetch(`${url}/api/health`, {
        headers: { "x-jira-controller-ext-version": currentVersion },
      });
      const j = (await r.json()) as {
        ok?: boolean;
        service?: string;
        extensionVersion?: string | null;
        extensionBuildId?: string | null;
      };
      if (!j.ok || j.service !== "jira-controller") {
        setStatus("Server answered unexpected service", true);
        pairBadge.textContent = `v${currentVersion} · Check Port`;
        return;
      }

      const verMismatch = Boolean(j.extensionVersion && j.extensionVersion !== currentVersion);
      const buildMismatch = Boolean(
        j.extensionBuildId && currentBuildId && j.extensionBuildId !== currentBuildId,
      );
      if (updateBanner && updateText) {
        if (verMismatch || buildMismatch) {
          updateBanner.classList.add("visible");
          updateText.textContent = verMismatch
            ? `Update available: v${currentVersion} -> v${j.extensionVersion}. Reload Extension to sync.`
            : `Updated extension bundle (${j.extensionBuildId}) detected on disk. Click Reload.`;
        } else {
          updateBanner.classList.remove("visible");
        }
      }

      const pairRes = (await chrome.runtime.sendMessage({
        type: "JC_AUTO_PAIR",
        serverUrl: url,
        force: forcePair,
      })) as { ok?: boolean; paired?: boolean } | undefined;

      const updated = await chrome.storage.local.get(["pairingKey"]);
      if (updated.pairingKey) {
        pairingInput.value = String(updated.pairingKey);
      }

      if (pairRes?.paired) {
        pairBadge.textContent = verMismatch || buildMismatch ? `v${currentVersion} -> Update` : `v${currentVersion} · Paired`;
        setStatus(`Connected & auto-paired (v${currentVersion})`);
      } else {
        pairBadge.textContent = `v${currentVersion} · Pair Needed`;
        setStatus("Connected, click Save & Re-Pair", true);
      }
    } catch {
      pairBadge.textContent = `v${currentVersion} · Offline`;
      setStatus("Jira Controller offline (run start-jira.bat)", true);
    }
  };

  document.getElementById("saveCfg")?.addEventListener("click", async () => {
    const nextUrl = serverUrlInput.value.trim().replace(/\/+$/, "") || "http://127.0.0.1:4590";
    const manualKey = pairingInput.value.trim();
    await chrome.storage.local.set({
      serverUrl: nextUrl,
      ...(manualKey ? { pairingKey: manualKey } : {}),
    });
    await checkHealthAndPair(!manualKey);
  });

  document.getElementById("clipCurrent")?.addEventListener("click", async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    setStatus("Capturing active Jira tab...");
    try {
      const resp = (await chrome.tabs.sendMessage(tab.id, { type: "JC_TRIGGER_CLIP" })) as {
        toast?: string;
      };
      setStatus(resp?.toast || "Done");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Open a Jira issue tab first", true);
    }
  });

  document.getElementById("clipAll")?.addEventListener("click", async () => {
    setStatus("Clipping open Jira tabs...");
    chrome.runtime.sendMessage({ type: "JC_BATCH_CLIP_TABS" }, (res: { count?: number }) => {
      setStatus(`Processed ${res?.count ?? 0} Jira tab(s).`);
    });
  });

  document.getElementById("openVault")?.addEventListener("click", () => {
    const url = serverUrlInput.value.trim().replace(/\/+$/, "") || "http://127.0.0.1:4590";
    chrome.tabs.create({ url });
  });

  await checkHealthAndPair(false);
}

void initPopup();
