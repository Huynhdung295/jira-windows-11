import { ExternalLink, Layers, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useI18n } from "../i18n/I18nContext.tsx";

export interface StubPopupTarget {
  ticketKey: string;
  summary?: string;
  relationLabel?: string;
  jiraUrl?: string;
}

interface StubTicketModalProps {
  target: StubPopupTarget | null;
  onClose: () => void;
  onInspectStub: (ticketKey: string) => void;
}

export function StubTicketModal({ target, onClose, onInspectStub }: StubTicketModalProps) {
  const { t } = useI18n();
  const dlgRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (target && !dlg.open) dlg.showModal();
    else if (!target && dlg.open) dlg.close();
  }, [target]);

  return (
    <dialog
      ref={dlgRef}
      closedby="closerequest"
      aria-labelledby="stub-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="w-full max-w-md"
    >
      {target && (
        <div className="p-5 text-xs">
          <div className="mb-3 flex items-start justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-800">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="rounded bg-zinc-950 px-2 py-0.5 font-mono text-[11px] font-bold text-white dark:bg-zinc-100 dark:text-zinc-950">
                  {target.ticketKey}
                </span>
                <span className="rounded border border-dashed border-zinc-400 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-600 dark:border-zinc-600 dark:text-zinc-300">
                  STUB
                </span>
                {target.relationLabel && (
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                    {target.relationLabel}
                  </span>
                )}
              </div>
              <h1 id="stub-modal-title" className="text-sm font-bold">
                {t("stub_popup_title")}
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

          {target.summary && (
            <div className="mb-3 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 font-medium text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
              {target.summary}
            </div>
          )}

          <p className="leading-relaxed text-zinc-600 dark:text-zinc-400">
            {t("stub_popup_desc")}
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                const k = target.ticketKey;
                onClose();
                onInspectStub(k);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <Layers className="h-3.5 w-3.5" />
              {t("stub_popup_view_stub")}
            </button>
            {target.jiraUrl ? (
              <a
                href={target.jiraUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {t("open_in_jira")}
              </a>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="rounded-md bg-zinc-950 px-3.5 py-1.5 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-950"
              >
                {t("common_close")}
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
