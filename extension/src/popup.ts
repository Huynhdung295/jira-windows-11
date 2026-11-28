async function initPopup() {
  const serverUrlInput = document.getElementById("serverUrl") as HTMLInputElement;
  const pairingInput = document.getElementById("pairingKey") as HTMLInputElement;
  const autoClipToggle = document.getElementById("autoClipToggle") as HTMLInputElement | null;
  const statusEl = document.getElementById("status") as HTMLDivElement;
  const pairBadge = document.getElementById("pairBadge") as HTMLSpanElement;

  const setStatus = (msg: string, isErr = false) => {
    statusEl.textContent = msg;
    statusEl.style.color = isErr ? "#dc2626" : "#16a34a";
  };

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
      const r = await fetch(`${url}/api/health`);
      const j = (await r.json()) as { ok?: boolean; service?: string };
      if (!j.ok || j.service !== "jira-controller") {
        setStatus("Server answered unexpected service", true);
        pairBadge.textContent = "Check Port";
        return;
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
        pairBadge.textContent = "Auto-Paired";
        setStatus("Connected & auto-paired with Jira Controller");
      } else {
        pairBadge.textContent = "Pair Needed";
        setStatus("Connected, click Save & Re-Pair", true);
      }
    } catch {
      pairBadge.textContent = "Offline";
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
