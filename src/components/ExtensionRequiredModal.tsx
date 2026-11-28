import {
  AlertTriangle,
  ArrowUpCircle,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Puzzle,
  RefreshCw,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/I18nContext.tsx";
import type {
  BrowserExtensionsTarget,
  ExtensionConnectionState,
  ExtensionUpdateReason,
} from "../hooks/useExtensionBridge.ts";

interface ExtensionRequiredModalProps {
  open: boolean;
  status: ExtensionConnectionState;
  installedVersion: string | null;
  expectedVersion: string | null;
  installedBuildId: string | null;
  expectedBuildId: string | null;
  reason: ExtensionUpdateReason;
  canOneClickReload: boolean;
  canOpenExtensionsTab: boolean;
  browserTarget: BrowserExtensionsTarget;
  extensionPath: string;
  neverRemindMissing: boolean;
  neverRemindUpdate: boolean;
  onChangeNeverRemindMissing: (value: boolean) => void;
  onChangeNeverRemindUpdate: (value: boolean) => void;
  onRecheck: () => void;
  onReloadExtension: () => void;
  onOpenExtensionsPage: () => Promise<"opened_tab" | "copied_url">;
  onClose: () => void;
}

export function ExtensionRequiredModal({
  open,
  status,
  installedVersion,
  expectedVersion,
  installedBuildId,
  expectedBuildId,
  reason,
  canOneClickReload,
  canOpenExtensionsTab,
  browserTarget,
  extensionPath,
  neverRemindMissing,
  neverRemindUpdate,
  onChangeNeverRemindMissing,
  onChangeNeverRemindUpdate,
  onRecheck,
  onReloadExtension,
  onOpenExtensionsPage,
  onClose,
}: ExtensionRequiredModalProps) {
  const { t } = useI18n();
  const dlgRef = useRef<HTMLDialogElement | null>(null);
  const ctaRef = useRef<HTMLAnchorElement | null>(null);
  const primaryUpdateBtnRef = useRef<HTMLButtonElement | null>(null);
  const pointerDownOutsideRef = useRef(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [copiedExtUrlHint, setCopiedExtUrlHint] = useState(false);
  const [recheckHint, setRecheckHint] = useState(false);

  const isOutdated = status === "outdated";
  const showBuild = reason === "build_mismatch";
  const nextLabel = expectedVersion
    ? showBuild && expectedBuildId
      ? `v${expectedVersion} (${expectedBuildId})`
      : `v${expectedVersion}`
    : "v1.1.0";
  const curLabel = installedVersion
    ? showBuild && installedBuildId
      ? `v${installedVersion} (${installedBuildId})`
      : `v${installedVersion}`
    : "";

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      setRecheckHint(false);
      setCopiedExtUrlHint(false);
      dlg.showModal();
      if (isOutdated && primaryUpdateBtnRef.current) {
        primaryUpdateBtnRef.current.focus();
      } else {
        ctaRef.current?.focus();
      }
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open, isOutdated]);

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

  const handleOpenExtensionsAction = async () => {
    const mode = await onOpenExtensionsPage();
    if (mode === "copied_url") {
      setCopiedExtUrlHint(true);
    }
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
        pointerDownOutsideRef.current = Boolean(
          dlg && !("closedBy" in HTMLDialogElement.prototype) && isOutsideDialog(e, dlg),
        );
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
      {open && isOutdated && (
        <div className="p-5 text-xs">
          <div className="mb-3 flex items-start justify-between gap-3 border-b border-zinc-200 pb-3 dark:border-zinc-800">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded bg-sky-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  <ArrowUpCircle className="h-3 w-3" />
                  {t("ext_modal_update_badge")}
                </span>
                <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                  {curLabel ? `${curLabel} -> ${nextLabel}` : nextLabel}
                </span>
              </div>
              <h1 id="ext-required-modal-title" className="text-sm font-bold text-zinc-950 dark:text-zinc-100">
                {t("ext_modal_update_title", { next: nextLabel })}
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

          <p className="leading-relaxed text-zinc-700 dark:text-zinc-300">
            {installedVersion
              ? t("ext_modal_update_intro_version", { cur: curLabel, next: nextLabel })
              : t("ext_modal_update_intro_legacy", { next: nextLabel })}
          </p>

          <div className="mt-3 rounded-lg border border-sky-300/90 bg-sky-50/80 p-3 dark:border-sky-800/80 dark:bg-sky-950/30">
            <div className="mb-1.5 flex items-center gap-1.5 font-bold text-sky-950 dark:text-sky-200">
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t("ext_modal_update_steps_heading", { browser: browserTarget.browserName })}</span>
            </div>
            <ol className="list-decimal space-y-1 pl-4 leading-relaxed text-sky-950/90 dark:text-sky-100/90">
              <li>
                {t("ext_modal_update_step_1", {
                  browser: browserTarget.browserName,
                  url: browserTarget.extensionsUrl,
                })}
              </li>
              <li>{t("ext_modal_update_step_2")}</li>
              <li>{t("ext_modal_update_step_3", { next: nextLabel })}</li>
            </ol>
          </div>

          {copiedExtUrlHint && (
            <div className="mt-2.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
              {t("ext_modal_copied_ext_url", {
                browser: browserTarget.browserName,
                url: browserTarget.extensionsUrl,
              })}
            </div>
          )}

          {recheckHint && isOutdated && (
            <div className="mt-2.5 rounded-md border border-sky-200 bg-sky-50 px-3 py-1.5 text-[11px] font-medium text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
              {t("ext_modal_still_outdated", { next: nextLabel, url: browserTarget.extensionsUrl })}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={neverRemindUpdate}
                onChange={(e) => onChangeNeverRemindUpdate(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-zinc-950 dark:accent-zinc-100"
              />
              <span>{t("ext_modal_never_remind_update", { next: nextLabel })}</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              {canOneClickReload && (
                <button
                  ref={primaryUpdateBtnRef}
                  type="button"
                  onClick={onReloadExtension}
                  className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 dark:bg-sky-500 dark:text-zinc-950 dark:hover:bg-sky-400"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{t("ext_banner_reload_now")}</span>
                </button>
              )}
              <button
                ref={!canOneClickReload ? primaryUpdateBtnRef : undefined}
                type="button"
                onClick={() => void handleOpenExtensionsAction()}
                className={`inline-flex select-none items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                  canOneClickReload
                    ? "border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                    : "bg-sky-600 text-white hover:bg-sky-500 dark:bg-sky-500 dark:text-zinc-950 dark:hover:bg-sky-400"
                }`}
              >
                {canOpenExtensionsTab ? (
                  <ExternalLink className="h-3.5 w-3.5" />
                ) : copiedExtUrlHint ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {canOpenExtensionsTab
                    ? t("ext_modal_open_ext_cta", {
                        browser: browserTarget.browserName,
                        url: browserTarget.extensionsUrl,
                      })
                    : copiedExtUrlHint
                      ? `${t("copied")} ${browserTarget.extensionsUrl}`
                      : t("ext_modal_copy_ext_cta", { url: browserTarget.extensionsUrl })}
                </span>
              </button>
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
            </div>
          </div>
        </div>
      )}

      {open && !isOutdated && (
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
            <div className="mb-2 flex items-start justify-between gap-2 rounded border border-sky-200 bg-sky-50/80 px-2.5 py-1.5 text-[11px] leading-relaxed text-sky-950 dark:border-sky-900/70 dark:bg-sky-950/30 dark:text-sky-200">
              <span>
                {t("ext_modal_already_installed_hint", {
                  browser: browserTarget.browserName,
                  url: browserTarget.extensionsUrl,
                  next: nextLabel,
                })}
              </span>
              <button
                type="button"
                onClick={() => void handleOpenExtensionsAction()}
                className="inline-flex shrink-0 select-none items-center gap-1 rounded border border-sky-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-sky-950 hover:bg-sky-100 dark:border-sky-700 dark:bg-zinc-900 dark:text-sky-200 dark:hover:bg-sky-950"
              >
                {copiedExtUrlHint ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                <span>
                  {copiedExtUrlHint
                    ? t("copied")
                    : t("ext_modal_copy_ext_cta", { url: browserTarget.extensionsUrl })}
                </span>
              </button>
            </div>
            <div className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
              {t("ext_modal_path_label", { url: browserTarget.extensionsUrl })}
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
              {t("ext_modal_still_missing", {
                browser: browserTarget.browserName,
                url: browserTarget.extensionsUrl,
              })}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={neverRemindMissing}
                onChange={(e) => onChangeNeverRemindMissing(e.target.checked)}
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
