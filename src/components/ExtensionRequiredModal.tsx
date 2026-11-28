import { AlertTriangle, BookOpen, Check, Copy, Puzzle, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/I18nContext.tsx";
import type { ExtensionConnectionState } from "../hooks/useExtensionBridge.ts";

interface ExtensionRequiredModalProps {
  open: boolean;
  status: ExtensionConnectionState;
  extensionPath: string;
  neverRemindAgain: boolean;
  onChangeNeverRemind: (value: boolean) => void;
  onRecheck: () => void;
  onClose: () => void;
}

export function ExtensionRequiredModal({
  open,
  status,
  extensionPath,
  neverRemindAgain,
  onChangeNeverRemind,
  onRecheck,
  onClose,
}: ExtensionRequiredModalProps) {
  const { t } = useI18n();
  const dlgRef = useRef<HTMLDialogElement | null>(null);
  const ctaRef = useRef<HTMLAnchorElement | null>(null);
  const pointerDownOutsideRef = useRef(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [recheckHint, setRecheckHint] = useState(false);

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      setRecheckHint(false);
      dlg.showModal();
      ctaRef.current?.focus();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const handleCopyPath = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(extensionPath);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 1600);
    }
  };

  const handleTriggerRecheck = () => {
    setRecheckHint(true);
    onRecheck();
  };

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>, dlg: HTMLDialogElement) => {
    const r = dlg.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  return (
    <dialog
      ref={dlgRef}
      closedby="any"
      aria-labelledby="ext-required-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        const dlg = dlgRef.current;
        pointerDownOutsideRef.current = Boolean(dlg && !("closedBy" in HTMLDialogElement.prototype) && isOutsideDialog(e, dlg));
      }}
      onPointerUp={(e) => {
        const dlg = dlgRef.current;
        if (pointerDownOutsideRef.current && dlg && isOutsideDialog(e, dlg)) {
          pointerDownOutsideRef.current = false;
          onClose();
        }
      }}
      className="w-full max-w-lg"
    >
      {open && (
        <div className="p-5 text-xs">
          <div className="mb-3 flex items-start justify-between gap-3 border-b border-zinc-200 pb-3 dark:border-zinc-800">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded bg-amber-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  <Puzzle className="h-3 w-3" />
                  Chrome / Edge Extension
                </span>
              </div>
              <h1 id="ext-required-modal-title" className="text-sm font-bold text-zinc-950 dark:text-zinc-100">
                {t("ext_modal_title")}
              </h1>
            </div>
            <button
              type="button"
              aria-label={t("common_close")}
              onClick={onClose}
              className="rounded p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="leading-relaxed text-zinc-700 dark:text-zinc-300">{t("ext_modal_intro")}</p>

          <div className="mt-3 rounded-lg border border-amber-300/90 bg-amber-50/80 p-3 dark:border-amber-800/80 dark:bg-amber-950/30">
            <div className="mb-1.5 flex items-center gap-1.5 font-bold text-amber-950 dark:text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{t("ext_modal_blocked_heading")}</span>
            </div>
            <ul className="list-disc space-y-1 pl-4 leading-relaxed text-amber-950/90 dark:text-amber-100/90">
              <li>{t("ext_modal_blocked_1")}</li>
              <li>{t("ext_modal_blocked_2")}</li>
              <li>{t("ext_modal_blocked_3")}</li>
            </ul>
          </div>

          <div className="mt-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <p className="mb-2 rounded border border-sky-200 bg-sky-50/80 px-2.5 py-1.5 text-[11px] leading-relaxed text-sky-950 dark:border-sky-900/70 dark:bg-sky-950/30 dark:text-sky-200">
              {t("ext_modal_already_installed_hint")}
            </p>
            <div className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
              {t("ext_modal_path_label")}
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <code className="min-w-0 flex-1 truncate rounded border border-zinc-200 bg-white px-2 py-1 font-mono text-[11px] text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
                {extensionPath}
              </code>
              <button
                type="button"
                onClick={handleCopyPath}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
              >
                {copiedPath ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                <span>{copiedPath ? t("copied") : "Copy"}</span>
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">{t("ext_modal_offline_still_ok")}</p>
          </div>

          {recheckHint && status === "missing" && (
            <div className="mt-2.5 rounded-md border border-zinc-200 bg-zinc-100 px-3 py-1.5 text-[11px] font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
              {t("ext_modal_still_missing")}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={neverRemindAgain}
                onChange={(e) => onChangeNeverRemind(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-zinc-950 dark:accent-zinc-100"
              />
              <span>{t("ext_modal_never_remind")}</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleTriggerRecheck}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{t("ext_banner_recheck")}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
              >
                {t("common_close")}
              </button>
              <a
                ref={ctaRef}
                href="/docs/extension"
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>{t("ext_modal_open_docs")}</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
