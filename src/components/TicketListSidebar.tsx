import {
  Check,
  ChevronRight,
  GitBranch,
  Link2,
  Loader2,
  MessageSquare,
  Paperclip,
  Search,
} from "lucide-react";
import { useRef } from "react";
import type { TicketRecord } from "../../shared/types.ts";
import { useInfiniteSentinel } from "../hooks/useInfiniteScroll.ts";
import { useI18n } from "../i18n/I18nContext.tsx";
import { formatCrawlTimestamp } from "../lib/dateTime.ts";

interface TicketListSidebarProps {
  tickets: TicketRecord[];
  totalCount: number;
  selectedKey: string | null;
  searchQuery: string;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onSearchChange: (q: string) => void;
  onSelectTicket: (key: string) => void;
  onLoadMore: () => void;
}

export function TicketListSidebar({
  tickets,
  totalCount,
  selectedKey,
  searchQuery,
  loading,
  loadingMore,
  hasMore,
  onSearchChange,
  onSelectTicket,
  onLoadMore,
}: TicketListSidebarProps) {
  const { t } = useI18n();
  const scrollRootRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useInfiniteSentinel({
    hasMore,
    loading: loading || loadingMore,
    onLoadMore,
    rootRef: scrollRootRef,
  });

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950 lg:w-80">
      <div className="border-b border-zinc-200 p-3 dark:border-zinc-800">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-zinc-400" />
          <input
            id="jc-sidebar-search"
            name="ticketSearch"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t("sidebar_search_placeholder")}
            aria-label={t("sidebar_search_placeholder")}
            className="w-full rounded-md border border-zinc-300 bg-zinc-50 py-1.5 pr-2.5 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-950 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-300"
          />
        </div>
      </div>

      <div ref={scrollRootRef} className="flex-1 overflow-y-auto p-2">
        {loading && tickets.length === 0 ? (
          <div className="py-10 text-center text-xs text-zinc-500">Loading vault...</div>
        ) : tickets.length === 0 ? (
          <div className="px-3 py-10 text-center text-xs text-zinc-500">
            No matching tickets.
          </div>
        ) : (
          <>
            <ul className="space-y-1.5">
              {tickets.map((tk) => {
                const selected = tk.ticketKey === selectedKey;
                const isStub = tk.syncState === "stub";
                const crawlTimeLabel = formatCrawlTimestamp(tk.lastSyncedAt || tk.firstSyncedAt);
                return (
                  <li key={tk.ticketKey} className="jc-virtual-card">
                    <button
                      type="button"
                      onClick={() => onSelectTicket(tk.ticketKey)}
                      className={`group w-full cursor-pointer rounded-lg border px-2.5 py-2 text-left ${
                        selected
                          ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                          : isStub
                            ? "border-dashed border-zinc-300 bg-zinc-50/70 text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-zinc-300"
                            : "border-zinc-200 bg-white text-zinc-900 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-100"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1 font-mono text-xs font-bold">
                          <span>{tk.ticketKey}</span>
                          <ChevronRight
                            className={`h-3 w-3 ${
                              selected
                                ? "opacity-80"
                                : "text-zinc-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                            }`}
                          />
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-medium ${
                            selected
                              ? "bg-zinc-800 text-zinc-200 dark:bg-zinc-200 dark:text-zinc-800"
                              : isStub
                                ? "bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                                : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                          }`}
                        >
                          {isStub ? "STUB" : crawlTimeLabel}
                        </span>
                      </div>

                      <p
                        className={`mt-1 line-clamp-2 text-[11.5px] leading-snug ${
                          selected
                            ? "text-zinc-200 dark:text-zinc-800"
                            : "text-zinc-700 dark:text-zinc-300"
                        }`}
                      >
                        {tk.summary || "(Unclipped reference node)"}
                      </p>

                      <div
                        className={`mt-1.5 flex flex-wrap items-center gap-2 text-[10px] ${
                          selected
                            ? "text-zinc-400 dark:text-zinc-600"
                            : "text-zinc-500 dark:text-zinc-400"
                        }`}
                      >
                        {!isStub && tk.isFeedback && (
                          <span
                            className={`rounded px-1.5 py-0.2 font-mono text-[9px] font-bold ${
                              selected
                                ? "bg-sky-300 text-zinc-950"
                                : "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-300"
                            }`}
                          >
                            FEEDBACK
                          </span>
                        )}
                        {!isStub && !tk.isFeedback && (
                          <span
                            className={`rounded px-1 py-0.2 font-mono text-[9px] font-bold ${
                              selected
                                ? "bg-zinc-800 text-zinc-200 dark:bg-zinc-200 dark:text-zinc-800"
                                : tk.localStatus === "done"
                                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : tk.localStatus === "in_progress"
                                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                    : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                            }`}
                          >
                            {tk.localStatus === "in_progress" ? "IN PROGRESS" : tk.localStatus.toUpperCase()}
                          </span>
                        )}
                        {!tk.isFeedback && tk.isPushed && (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded px-1 py-0.2 font-mono text-[9px] font-bold ${
                              selected
                                ? "bg-emerald-400 text-zinc-950"
                                : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            }`}
                          >
                            <Check className="h-2.5 w-2.5" />
                            PUSHED
                          </span>
                        )}
                        {tk.branches.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 font-mono">
                            <GitBranch className="h-2.5 w-2.5" />
                            {tk.branches.length}
                          </span>
                        )}
                        {tk.commentCount > 0 && (
                          <span className="inline-flex items-center gap-0.5">
                            <MessageSquare className="h-2.5 w-2.5" />
                            {tk.commentCount}
                          </span>
                        )}
                        {tk.attachmentCount > 0 && (
                          <span className="inline-flex items-center gap-0.5">
                            <Paperclip className="h-2.5 w-2.5" />
                            {tk.attachmentCount}
                          </span>
                        )}
                        {tk.relationCount > 0 && (
                          <span className="inline-flex items-center gap-0.5">
                            <Link2 className="h-2.5 w-2.5" />
                            {tk.relationCount}
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div ref={sentinelRef} aria-hidden="true" className="h-1 w-full" />
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-zinc-200 px-3 py-1.5 text-[10.5px] text-zinc-500 dark:border-zinc-800">
        <span className="font-mono">
          {tickets.length} / {totalCount}
        </span>
        {hasMore ? (
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {loadingMore && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
            {loadingMore ? t("infinite_loading_more") : t("infinite_load_more")}
          </button>
        ) : (
          <span className="font-mono text-[10px] opacity-75">{t("infinite_all_loaded")}</span>
        )}
      </div>
    </aside>
  );
}
