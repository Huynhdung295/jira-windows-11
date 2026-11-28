import { History } from "lucide-react";
import type { TicketHistoryEntry } from "../../shared/types.ts";
import { useProgressiveSlice } from "../hooks/useInfiniteScroll.ts";
import { useI18n } from "../i18n/I18nContext.tsx";
import { formatCrawlTimestamp } from "../lib/dateTime.ts";

interface TicketHistoryViewProps {
  history: TicketHistoryEntry[];
}

function actorBadgeClass(actor: TicketHistoryEntry["actor"]): string {
  if (actor === "mcp") {
    return "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950";
  }
  if (actor === "extension") {
    return "border border-zinc-300 bg-zinc-100 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200";
  }
  return "border border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300";
}

function actionLabel(action: TicketHistoryEntry["action"]): string {
  switch (action) {
    case "status_changed":
      return "STATUS";
    case "push_marked":
      return "PUSHED";
    case "push_unmarked":
      return "UNPUSH";
    case "feedback_marked":
      return "FEEDBACK";
    case "feedback_unmarked":
      return "UNFEEDBACK";
    case "branch_added":
      return "BRANCH +";
    case "branch_updated":
      return "BRANCH ~";
    case "branch_removed":
      return "BRANCH -";
    case "branch_push_toggled":
      return "BRANCH PUSH";
    case "session_added":
      return "SESSION +";
    case "session_removed":
      return "SESSION -";
    case "ai_summary_updated":
      return "AI SUMMARY";
    case "noted_updated":
      return "NOTED";
    case "rootcause_updated":
      return "ROOTCAUSE";
    case "snapshot_captured":
      return "SNAPSHOT";
    default:
      return action;
  }
}

export function TicketHistoryView({ history }: TicketHistoryViewProps) {
  const { t } = useI18n();
  const { visibleItems, visibleCount, totalCount, hasMore, loadMore, sentinelRef } = useProgressiveSlice(
    history,
    20,
    history[0]?.ticketKey ?? history.length,
  );

  if (history.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900/50">
        <History className="mx-auto mb-2 h-6 w-6 text-zinc-400" />
        <p className="text-xs text-zinc-500">{t("history_empty")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-zinc-500" />
          <h3 className="text-sm font-bold">
            {t("history_title")} ({history.length} / max 100)
          </h3>
        </div>
        <span className="font-mono text-[11px] text-zinc-500">
          {visibleCount} / {totalCount}
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
        <table className="w-full text-left text-xs">
          <thead className="bg-zinc-100 font-mono text-[10.5px] uppercase text-zinc-500 dark:bg-zinc-950">
            <tr>
              <th className="px-3 py-2">Time</th>
              <th className="px-3 py-2">Actor</th>
              <th className="px-3 py-2">Action</th>
              <th className="px-3 py-2">Detail</th>
            </tr>
          </thead>
          <tbody>
            {visibleItems.map((item) => (
              <tr key={item.id} className="jc-virtual-row border-t border-zinc-200 dark:border-zinc-800">
                <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-zinc-500">
                  {formatCrawlTimestamp(item.createdAt)}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${actorBadgeClass(item.actor)}`}
                  >
                    {item.actor}
                  </span>
                </td>
                <td className="px-3 py-2 font-mono text-[10.5px] font-bold text-zinc-800 dark:text-zinc-200">
                  {actionLabel(item.action)}
                </td>
                <td className="px-3 py-2 text-zinc-700 dark:text-zinc-300">
                  {item.detail || (item.afterVal ? `${item.beforeVal || "-"} -> ${item.afterVal}` : "-")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-[11px] text-zinc-500">
        <span className="font-mono">
          {t("infinite_showing")} {visibleCount} / {totalCount}
        </span>
        {hasMore && (
          <button
            type="button"
            onClick={loadMore}
            className="rounded border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
          >
            {t("infinite_load_more")}
          </button>
        )}
      </div>
      <div ref={sentinelRef} aria-hidden="true" className="h-1 w-full" />
    </div>
  );
}
