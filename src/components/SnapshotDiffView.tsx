import { GitCompareArrows } from "lucide-react";
import { useEffect, useState } from "react";
import type { SnapshotDiffResult, TicketFullBundle } from "../../shared/types.ts";
import { useI18n } from "../i18n/I18nContext.tsx";
import { jiraApi } from "../lib/api.ts";
import { formatCrawlTimestamp } from "../lib/dateTime.ts";

interface SnapshotDiffViewProps {
  bundle: TicketFullBundle;
}

export function SnapshotDiffView({ bundle }: SnapshotDiffViewProps) {
  const { t } = useI18n();
  const revisions = bundle.revisions;
  const latestRev = revisions[0]?.revision ?? 1;
  const defaultFrom =
    bundle.ticket.lastAckRevision > 0 && bundle.ticket.lastAckRevision < latestRev
      ? bundle.ticket.lastAckRevision
      : Math.max(1, latestRev - 1);

  const [fromRev, setFromRev] = useState(defaultFrom);
  const [toRev, setToRev] = useState(latestRev);
  const [diff, setDiff] = useState<SnapshotDiffResult | null>(bundle.diffFromLastAck);

  useEffect(() => {
    const nextLatest = bundle.revisions[0]?.revision ?? 1;
    const nextFrom =
      bundle.ticket.lastAckRevision > 0 && bundle.ticket.lastAckRevision < nextLatest
        ? bundle.ticket.lastAckRevision
        : Math.max(1, nextLatest - 1);
    setFromRev(nextFrom);
    setToRev(nextLatest);
    setDiff(bundle.diffFromLastAck);
  }, [bundle.ticket.ticketKey, bundle.ticket.currentRevision, bundle.ticket.lastAckRevision]);

  const loadCustomDiff = async (f: number, to: number) => {
    setFromRev(f);
    setToRev(to);
    try {
      const res = await jiraApi.getDiff(bundle.ticket.ticketKey, f, to);
      setDiff(res.diff);
    } catch {
      setDiff(null);
    }
  };

  if (revisions.length < 2) {
    return (
      <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900/50">
        <GitCompareArrows className="mx-auto mb-2 h-6 w-6 text-zinc-400" />
        <h3 className="text-sm font-semibold">{t("no_diff_title")}</h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-zinc-500">{t("no_diff_desc")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-zinc-600 dark:text-zinc-400">Compare:</span>
          <select
            id="jc-diff-from-rev"
            name="fromRev"
            aria-label="Base snapshot"
            value={fromRev}
            onChange={(e) => void loadCustomDiff(Number(e.target.value), toRev)}
            className="rounded-md border border-zinc-300 bg-white px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
          >
            {revisions.map((r) => (
              <option key={r.revision} value={r.revision}>
                {formatCrawlTimestamp(r.capturedAt)}
              </option>
            ))}
          </select>
          <span className="text-zinc-400">-&gt;</span>
          <select
            id="jc-diff-to-rev"
            name="toRev"
            aria-label="Target snapshot"
            value={toRev}
            onChange={(e) => void loadCustomDiff(fromRev, Number(e.target.value))}
            className="rounded-md border border-zinc-300 bg-white px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
          >
            {revisions.map((r) => (
              <option key={r.revision} value={r.revision}>
                {formatCrawlTimestamp(r.capturedAt)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {diff && (
        <div className="space-y-4">
          {diff.summaryBadges.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {diff.summaryBadges.map((b, i) => (
                <span
                  key={i}
                  className="rounded-full border border-zinc-300 bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                >
                  {b}
                </span>
              ))}
            </div>
          )}

          {diff.metaChanges.length > 0 && (
            <section className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-zinc-500">
                Metadata Changes
              </h4>
              <table className="w-full text-left text-xs">
                <tbody>
                  {diff.metaChanges.map((mc) => (
                    <tr key={mc.field} className="border-t border-zinc-200 dark:border-zinc-800">
                      <td className="w-36 py-1.5 font-semibold text-zinc-700 dark:text-zinc-300">
                        {mc.field}
                      </td>
                      <td className="py-1.5 font-mono text-rose-700 line-through dark:text-rose-400">
                        {mc.before}
                      </td>
                      <td className="py-1.5 font-mono text-emerald-700 dark:text-emerald-400">
                        {mc.after}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {diff.descriptionDiff.some((d) => d.type !== "same") && (
            <section className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="border-b border-zinc-200 px-3 py-2 text-xs font-bold uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                Description Markdown Diff
              </div>
              <div className="max-h-96 overflow-auto font-mono text-[11.5px]">
                {diff.descriptionDiff.map((line, idx) => (
                  <div
                    key={idx}
                    className={`whitespace-pre-wrap px-3 py-0.5 ${
                      line.type === "add"
                        ? "bg-emerald-50 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-200"
                        : line.type === "del"
                          ? "bg-rose-50 text-rose-950 dark:bg-rose-950/40 dark:text-rose-200"
                          : "text-zinc-600 dark:text-zinc-400"
                    }`}
                  >
                    <span className="mr-2 inline-block w-3 select-none opacity-60">
                      {line.type === "add" ? "+" : line.type === "del" ? "-" : " "}
                    </span>
                    {line.text || " "}
                  </div>
                ))}
              </div>
            </section>
          )}

          {(diff.commentDiff.added.length > 0 ||
            diff.commentDiff.edited.length > 0 ||
            diff.commentDiff.deleted.length > 0) && (
            <section className="space-y-2 rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
              <h4 className="text-xs font-bold uppercase tracking-wide text-zinc-500">
                Comment Thread Changes
              </h4>

              {diff.commentDiff.added.map((c) => (
                <div
                  key={`add-${c.id}`}
                  className="rounded border border-emerald-300 bg-emerald-50/50 p-2.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/25"
                >
                  <div className="mb-1 flex items-center justify-between font-semibold text-emerald-900 dark:text-emerald-200">
                    <span>+ NEW: {c.author}</span>
                    <span className="font-mono text-[10px] opacity-75">{c.createdAt}</span>
                  </div>
                  <p className="whitespace-pre-wrap">{c.bodyMd}</p>
                </div>
              ))}

              {diff.commentDiff.edited.map(({ before, after }) => (
                <div
                  key={`edit-${after.id}`}
                  className="rounded border border-amber-300 bg-amber-50/50 p-2.5 text-xs dark:border-amber-900 dark:bg-amber-950/25"
                >
                  <div className="mb-1 font-semibold text-amber-900 dark:text-amber-200">
                    EDITED COMMENT: {after.author} ({after.createdAt})
                  </div>
                  <div className="rounded bg-rose-50 p-1.5 font-mono text-[11px] text-rose-900 line-through dark:bg-rose-950/40 dark:text-rose-200">
                    {before.bodyMd}
                  </div>
                  <div className="mt-1 rounded bg-emerald-50 p-1.5 font-mono text-[11px] text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                    {after.bodyMd}
                  </div>
                </div>
              ))}

              {diff.commentDiff.deleted.map((c) => (
                <div
                  key={`del-${c.id}`}
                  className="rounded border border-rose-300 bg-rose-50/50 p-2.5 text-xs dark:border-rose-900 dark:bg-rose-950/25"
                >
                  <div className="mb-1 font-semibold text-rose-900 dark:text-rose-200">
                    DELETED ON JIRA (Preserved Offline): {c.author}
                  </div>
                  <p className="whitespace-pre-wrap line-through opacity-80">{c.bodyMd}</p>
                </div>
              ))}
            </section>
          )}

          {(diff.attachmentsAdded.length > 0 ||
            (diff.attachmentsModified?.length ?? 0) > 0 ||
            diff.attachmentsRemoved.length > 0) && (
            <section className="space-y-1.5 rounded-lg border border-zinc-200 bg-white p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
              <h4 className="text-xs font-bold uppercase tracking-wide text-zinc-500">
                Attachment & Image Changes
              </h4>
              {diff.attachmentsAdded.map((fn) => (
                <div key={`att-add-${fn}`} className="font-mono text-emerald-700 dark:text-emerald-300">
                  + Added: {fn}
                </div>
              ))}
              {(diff.attachmentsModified ?? []).map((m) => (
                <div key={`att-mod-${m.fileName}`} className="font-mono text-amber-700 dark:text-amber-300">
                  ~ Replaced file/image content: {m.fileName} ({m.beforeSha || "?"} -&gt; {m.afterSha || "?"})
                </div>
              ))}
              {diff.attachmentsRemoved.map((fn) => (
                <div key={`att-del-${fn}`} className="font-mono text-rose-700 dark:text-rose-300">
                  - Removed on Jira (earlier snapshot kept offline): {fn}
                </div>
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
