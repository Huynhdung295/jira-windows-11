import { FileUp, PlusCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/I18nContext.tsx";
import { jiraApi } from "../lib/api.ts";

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (ticketKey?: string) => Promise<void>;
}

export function ImportModal({ open, onClose, onImported }: ImportModalProps) {
  const { t } = useI18n();
  const dlgRef = useRef<HTMLDialogElement | null>(null);
  const [mode, setMode] = useState<"manual" | "file">("manual");
  const [ticketKey, setTicketKey] = useState("SCRUM-101");
  const [summary, setSummary] = useState("");
  const [status, setStatus] = useState("In Progress");
  const [descriptionMd, setDescriptionMd] = useState("");
  const [linksText, setLinksText] = useState("");
  const [importFormat, setImportFormat] = useState<"xml" | "html" | "json">("xml");
  const [rawContent, setRawContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const relations = linksText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [rel, key] = line.includes(":") ? line.split(":").map((s) => s.trim()) : ["Relates to", line];
          return {
            targetKey: key,
            relationType: rel.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
            relationLabel: rel,
            origin: "jira_link" as const,
          };
        });

      const res = await jiraApi.ingestPayload({
        ticketKey: ticketKey.trim().toUpperCase(),
        summary: summary.trim() || ticketKey.trim().toUpperCase(),
        descriptionMd,
        metadata: {
          status,
          fixVersions: [],
          components: [],
          labels: [],
          customFields: {},
        },
        comments: [],
        relations,
        attachments: [],
        capturedFrom: "manual",
      });
      await onImported(res.ticket.ticketKey);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitFile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await jiraApi.importOfficial(importFormat, rawContent);
      await onImported(res.tickets[0]?.ticketKey);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setRawContent(text);
    if (file.name.endsWith(".json")) setImportFormat("json");
    else if (file.name.endsWith(".html") || file.name.endsWith(".htm")) setImportFormat("html");
    else setImportFormat("xml");
  };

  return (
    <dialog
      ref={dlgRef}
      closedby="closerequest"
      aria-labelledby="import-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="w-full max-w-2xl"
    >
      {open && (
        <div className="flex flex-col p-4 text-xs">
          <div className="mb-3 flex items-center justify-between border-b border-zinc-200 pb-2 dark:border-zinc-800">
            <h1 id="import-modal-title" className="text-sm font-bold">
              {t("header_import")}
            </h1>
            <button
              type="button"
              aria-label={t("common_close")}
              onClick={onClose}
              className="rounded p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-3 flex gap-1.5">
            <button
              type="button"
              onClick={() => setMode("manual")}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-semibold ${
                mode === "manual"
                  ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "border border-zinc-300 dark:border-zinc-700"
              }`}
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Manual / Update Snapshot
            </button>
            <button
              type="button"
              onClick={() => setMode("file")}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-semibold ${
                mode === "file"
                  ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "border border-zinc-300 dark:border-zinc-700"
              }`}
            >
              <FileUp className="h-3.5 w-3.5" />
              Official Jira XML / HTML / JSON Backup
            </button>
          </div>

          {error && (
            <div className="mb-3 rounded border border-rose-300 bg-rose-50 px-3 py-2 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
              {error}
            </div>
          )}

          {mode === "manual" ? (
            <form onSubmit={handleSubmitManual} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Ticket Key</span>
                  <input
                    id="jc-import-ticket-key"
                    name="ticketKey"
                    required
                    value={ticketKey}
                    onChange={(e) => setTicketKey(e.target.value)}
                    placeholder="SCRUM-101"
                    className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Status</span>
                  <input
                    id="jc-import-status"
                    name="status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Summary</span>
                <input
                  id="jc-import-summary"
                  name="summary"
                  required
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Fix display alignment on bonus screen (Ref: #SCRUM-200)"
                  className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Description (Markdown)</span>
                <textarea
                  id="jc-import-description"
                  name="descriptionMd"
                  rows={5}
                  value={descriptionMd}
                  onChange={(e) => setDescriptionMd(e.target.value)}
                  className="rounded border border-zinc-300 bg-white p-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Explicit Links (1 per line, e.g. `blocks: SCRUM-205`)</span>
                <textarea
                  id="jc-import-links"
                  name="linksText"
                  rows={2}
                  value={linksText}
                  onChange={(e) => setLinksText(e.target.value)}
                  placeholder="blocks: SCRUM-205"
                  className="rounded border border-zinc-300 bg-white p-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded border border-zinc-300 px-3 py-1.5 font-medium dark:border-zinc-700"
                >
                  {t("common_cancel")}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded bg-zinc-950 px-3.5 py-1.5 font-semibold text-white dark:bg-zinc-100 dark:text-zinc-950"
                >
                  {busy ? "Saving..." : t("common_save")}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmitFile} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  id="jc-import-format"
                  name="importFormat"
                  aria-label="Import format"
                  value={importFormat}
                  onChange={(e) => setImportFormat(e.target.value as "xml" | "html" | "json")}
                  className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="xml">Jira Export XML (.xml)</option>
                  <option value="html">Jira Print / Word HTML (.html)</option>
                  <option value="json">Jira Controller Backup JSON (.json)</option>
                </select>
                <input
                  id="jc-import-file"
                  name="importFile"
                  type="file"
                  accept=".xml,.html,.htm,.json"
                  onChange={(e) => void handleFilePick(e.target.files?.[0])}
                  className="text-xs"
                />
              </div>
              <textarea
                id="jc-import-raw"
                name="rawContent"
                rows={8}
                required
                value={rawContent}
                onChange={(e) => setRawContent(e.target.value)}
                placeholder="Paste Jira XML export, HTML export, or Backup JSON here..."
                className="w-full rounded border border-zinc-300 bg-white p-2 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-950"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded border border-zinc-300 px-3 py-1.5 font-medium dark:border-zinc-700"
                >
                  {t("common_cancel")}
                </button>
                <button
                  type="submit"
                  disabled={busy || !rawContent.trim()}
                  className="rounded bg-zinc-950 px-3.5 py-1.5 font-semibold text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-950"
                >
                  {busy ? "Importing..." : "Import Into Vault"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </dialog>
  );
}
