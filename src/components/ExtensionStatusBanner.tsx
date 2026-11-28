import { AlertTriangle, BookOpen, CheckCircle2, HelpCircle, Puzzle, RefreshCw } from "lucide-react";
import { useI18n } from "../i18n/I18nContext.tsx";
import type { ExtensionConnectionState } from "../hooks/useExtensionBridge.ts";

interface ExtensionStatusBannerProps {
  status: ExtensionConnectionState;
  version: string | null;
  autoClip: boolean;
  onRecheck: () => void;
  onOpenGuideModal: () => void;
}

export function ExtensionStatusBanner({
  status,
  version,
  autoClip,
  onRecheck,
  onOpenGuideModal,
}: ExtensionStatusBannerProps) {
  const { t } = useI18n();

  if (status === "checking") {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
      >
        <div className="flex items-center gap-2">
          <Puzzle className="h-3.5 w-3.5 text-zinc-400" />
          <span className="font-semibold">{t("ext_banner_checking")}</span>
        </div>
      </div>
    );
  }

  if (status === "connected") {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-[11px] text-emerald-950 dark:border-emerald-900/70 dark:bg-emerald-950/25 dark:text-emerald-200"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded bg-emerald-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-emerald-700">
            <CheckCircle2 className="h-3 w-3" />
            {t("ext_banner_connected_badge")}
            {version ? ` v${version}` : ""}
          </span>
          <span className="text-emerald-900 dark:text-emerald-200">{t("ext_banner_connected_desc")}</span>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
              autoClip
                ? "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200"
                : "border border-emerald-300/80 bg-white/80 text-emerald-900 dark:border-emerald-800 dark:bg-zinc-900/60 dark:text-emerald-300"
            }`}
          >
            {autoClip ? t("ext_autoclip_on_badge") : t("ext_autoclip_off_badge")}
          </span>
        </div>

        <a
          href="/docs/extension"
          className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-zinc-900 dark:text-emerald-200 dark:hover:bg-emerald-950"
        >
          <BookOpen className="h-3 w-3" />
          <span>{t("ext_banner_guide_link")}</span>
        </a>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50/90 px-3 py-1.5 text-[11px] text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/30 dark:text-amber-200"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded bg-amber-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-amber-700">
          <AlertTriangle className="h-3 w-3" />
          {t("ext_banner_missing_badge")}
        </span>
        <span className="font-medium leading-snug text-amber-950 dark:text-amber-100">
          {t("ext_banner_missing_desc")}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onRecheck}
          className="inline-flex items-center gap-1 rounded border border-amber-400/80 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-zinc-900 dark:text-amber-200 dark:hover:bg-amber-950"
        >
          <RefreshCw className="h-3 w-3" />
          <span>{t("ext_banner_recheck")}</span>
        </button>
        <button
          type="button"
          onClick={onOpenGuideModal}
          className="inline-flex items-center gap-1 rounded border border-amber-400/80 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-zinc-900 dark:text-amber-200 dark:hover:bg-amber-950"
        >
          <HelpCircle className="h-3 w-3" />
          <span>{t("ext_banner_details_btn")}</span>
        </button>
        <a
          href="/docs/extension"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded bg-amber-950 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-amber-900 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
        >
          <BookOpen className="h-3 w-3" />
          <span>{t("ext_banner_install_cta")}</span>
        </a>
      </div>
    </div>
  );
}
