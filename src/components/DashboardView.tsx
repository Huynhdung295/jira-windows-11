import {
  ArrowRight,
  Calendar,
  Check,
  Columns3,
  ExternalLink,
  GitBranch,
  LayoutDashboard,
  Loader2,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LocalTaskStatus, TicketRecord, VaultWorkflowStats } from "../../shared/types.ts";
import { useInfiniteSentinel } from "../hooks/useInfiniteScroll.ts";
import { useI18n } from "../i18n/I18nContext.tsx";
import { jiraApi } from "../lib/api.ts";
import { formatCrawlTimestamp } from "../lib/dateTime.ts";

interface DashboardViewProps {
  refreshSignal?: number;
}

type StatusFilterId = "open" | "in_progress" | "done" | "pushed" | "feedback";
type DashboardColumnId = "ticket" | "summary" | "workflow" | "branches" | "sessions" | "updated";

const DASHBOARD_CHUNK_SIZE = 20;

const STATUS_FILTER_OPTIONS: { id: StatusFilterId; label: string }[] = [
  { id: "open", label: "OPEN" },
  { id: "in_progress", label: "IN PROGRESS" },
  { id: "done", label: "DONE" },
  { id: "pushed", label: "PUSHED" },
  { id: "feedback", label: "FEEDBACK" },
];

const DEFAULT_VISIBLE_COLUMNS: DashboardColumnId[] = ["ticket", "summary", "workflow"];
const COLUMNS_STORAGE_KEY = "jc-dashboard-columns-v1";

function loadInitialColumns(): DashboardColumnId[] {
  if (typeof window === "undefined") return DEFAULT_VISIBLE_COLUMNS;
  try {
    const raw = window.localStorage.getItem(COLUMNS_STORAGE_KEY);
    if (!raw) return DEFAULT_VISIBLE_COLUMNS;
    const parsed = JSON.parse(raw) as string[];
    const valid = parsed.filter((c): c is DashboardColumnId =>
      ["ticket", "summary", "workflow", "branches", "sessions", "updated"].includes(c),
    );
    return valid.length > 0 ? valid : DEFAULT_VISIBLE_COLUMNS;
  } catch {
    return DEFAULT_VISIBLE_COLUMNS;
  }
}

function toLocalDateStr(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDisplayDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function WorkflowBadges({
  wf,
}: {
  wf: { localStatus: LocalTaskStatus; isPushed: boolean; isFeedback: boolean };
}) {
  if (wf.isFeedback) {
    return (
      <span className="inline-flex items-center rounded border border-sky-300/70 bg-sky-100 px-2 py-0.5 font-mono text-[10.5px] font-bold text-sky-900 dark:border-sky-700/70 dark:bg-sky-950/60 dark:text-sky-300">
        FEEDBACK
      </span>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span
        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
          wf.localStatus === "done"
            ? "border-emerald-300/70 bg-emerald-100 text-emerald-800 dark:border-emerald-700/70 dark:bg-emerald-950/60 dark:text-emerald-300"
            : wf.localStatus === "in_progress"
              ? "border-amber-300/70 bg-amber-100 text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-300"
              : "border-zinc-300/70 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
        }`}
      >
        {wf.localStatus === "in_progress" ? "IN PROGRESS" : wf.localStatus.toUpperCase()}
      </span>
      {wf.isPushed && (
        <span className="rounded bg-emerald-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-emerald-500 dark:text-zinc-950">
          PUSHED
        </span>
      )}
    </div>
  );
}

function PrettyDateInput({
  id,
  name,
  label,
  placeholder,
  value,
  clearLabel,
  onChange,
}: {
  id: string;
  name: string;
  label: string;
  placeholder: string;
  value: string;
  clearLabel: string;
  onChange: (next: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const openPicker = () => {
    const el = inputRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    if (!el) return;
    try {
      el.showPicker?.();
    } catch {
      el.focus();
    }
  };

  return (
    <div
      onClick={openPicker}
      className={`relative inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${
        value
          ? "border-zinc-400 bg-zinc-50 text-zinc-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          : "border-zinc-300 bg-white text-zinc-600 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-500"
      }`}
    >
      <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">{label}:</span>
      <span
        className={
          value
            ? "font-mono text-[11.5px] font-semibold text-zinc-900 dark:text-zinc-100"
            : "text-[11.5px] text-zinc-400 dark:text-zinc-500"
        }
      >
        {value ? formatDisplayDate(value) : placeholder}
      </span>
      <Calendar className="ml-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="date"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="jc-date-overlay absolute inset-0 z-[1] h-full w-full cursor-pointer opacity-0"
      />
      {value && (
        <button
          type="button"
          aria-label={clearLabel}
          onClick={(e) => {
            e.stopPropagation();
            onChange("");
          }}
          className="relative z-[2] rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

export function DashboardView({ refreshSignal }: DashboardViewProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState<StatusFilterId[]>([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [visibleCols, setVisibleCols] = useState<DashboardColumnId[]>(loadInitialColumns);
  const [rows, setRows] = useState<TicketRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<VaultWorkflowStats>({
    total: 0,
    open: 0,
    inProgress: 0,
    done: 0,
    pushed: 0,
    feedback: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const columnOptions: { id: DashboardColumnId; label: string }[] = [
    { id: "ticket", label: t("dashboard_col_ticket") },
    { id: "summary", label: t("dashboard_col_summary") },
    { id: "workflow", label: t("dashboard_col_workflow") },
    { id: "branches", label: t("dashboard_col_branches") },
    { id: "sessions", label: t("dashboard_col_sessions") },
    { id: "updated", label: t("dashboard_col_updated") },
  ];

  const rowsLengthRef = useRef(0);
  rowsLengthRef.current = rows.length;
  const reqSeqRef = useRef(0);

  const loadInitial = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    try {
      const targetLimit = Math.max(DASHBOARD_CHUNK_SIZE, rowsLengthRef.current || DASHBOARD_CHUNK_SIZE);
      const res = await jiraApi.listTickets({
        q: query.trim() || undefined,
        statuses: selectedStatuses.length > 0 ? selectedStatuses : undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        limit: targetLimit,
        offset: 0,
      });
      if (seq !== reqSeqRef.current) return;
      setRows(res.tickets);
      setTotal(res.total);
      if (res.stats) {
        setStats(res.stats);
      }
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  }, [query, selectedStatuses, dateFrom, dateTo, refreshSignal]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const hasMore = rows.length < total;

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || rowsLengthRef.current >= total) return;
    const seq = reqSeqRef.current;
    setLoadingMore(true);
    try {
      const res = await jiraApi.listTickets({
        q: query.trim() || undefined,
        statuses: selectedStatuses.length > 0 ? selectedStatuses : undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        limit: DASHBOARD_CHUNK_SIZE,
        offset: rowsLengthRef.current,
      });
      if (seq !== reqSeqRef.current) return;
      setRows((prev) => {
        const seen = new Set(prev.map((item) => item.ticketKey));
        const merged = [...prev];
        for (const item of res.tickets) {
          if (!seen.has(item.ticketKey)) {
            seen.add(item.ticketKey);
            merged.push(item);
          }
        }
        return merged;
      });
      setTotal(res.total);
      if (res.stats) setStats(res.stats);
    } finally {
      if (seq === reqSeqRef.current) {
        setLoadingMore(false);
      }
    }
  }, [loading, loadingMore, total, query, selectedStatuses, dateFrom, dateTo]);

  const sentinelRef = useInfiniteSentinel({
    hasMore,
    loading: loading || loadingMore,
    onLoadMore: () => void loadMore(),
  });

  const resetSliceForFilter = () => {
    rowsLengthRef.current = 0;
  };

  const toggleStatus = (id: StatusFilterId) => {
    resetSliceForFilter();
    setSelectedStatuses((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleColumn = (id: DashboardColumnId) => {
    setVisibleCols((prev) => {
      const next = prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id];
      if (next.length === 0) return prev;
      try {
        window.localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota
      }
      return next;
    });
  };

  const applyPreset = (days: number | null) => {
    resetSliceForFilter();
    if (days === null) {
      setDateFrom("");
      setDateTo("");
      return;
    }
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setDateFrom(toLocalDateStr(start));
    setDateTo(toLocalDateStr(end));
  };

  const resetFilters = () => {
    resetSliceForFilter();
    setQuery("");
    setSelectedStatuses([]);
    setDateFrom("");
    setDateTo("");
  };

  const isCol = (id: DashboardColumnId) => visibleCols.includes(id);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex items-center gap-2">
          <LayoutDashboard className="h-4 w-4 text-zinc-600 dark:text-zinc-300" />
          <h1 className="text-sm font-bold">{t("dashboard_title")}</h1>
        </div>
        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex items-center gap-1 rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          <RotateCcw className="h-3 w-3" />
          {t("dashboard_reset")}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: t("dashboard_stat_total"), value: stats.total, dotClass: "bg-zinc-500" },
          { label: "OPEN", value: stats.open, dotClass: "bg-zinc-400" },
          { label: "IN PROGRESS", value: stats.inProgress, dotClass: "bg-amber-500" },
          { label: "DONE", value: stats.done, dotClass: "bg-emerald-500" },
          { label: t("push_marked"), value: stats.pushed, dotClass: "bg-emerald-600" },
          { label: "FEEDBACK", value: stats.feedback, dotClass: "bg-sky-500" },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/60"
          >
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-zinc-500">
              <span className={`h-1.5 w-1.5 rounded-full ${card.dotClass}`} />
              <span>{card.label}</span>
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold text-zinc-950 dark:text-zinc-50">
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filters Panel */}
      <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-zinc-400" />
            <input
              id="jc-dash-search"
              name="dashboardSearch"
              type="search"
              value={query}
              onChange={(e) => {
                resetSliceForFilter();
                setQuery(e.target.value);
              }}
              placeholder={t("dashboard_search_placeholder")}
              className="w-full rounded-md border border-zinc-300 bg-zinc-50 py-1.5 pr-3 pl-8 text-xs focus:border-zinc-950 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:focus:border-zinc-300"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PrettyDateInput
              id="jc-dash-date-from"
              name="dateFrom"
              label={t("dashboard_from_date")}
              placeholder={t("date_placeholder")}
              value={dateFrom}
              clearLabel="Clear from date"
              onChange={(val) => {
                resetSliceForFilter();
                setDateFrom(val);
              }}
            />

            <PrettyDateInput
              id="jc-dash-date-to"
              name="dateTo"
              label={t("dashboard_to_date")}
              placeholder={t("date_placeholder")}
              value={dateTo}
              clearLabel="Clear to date"
              onChange={(val) => {
                resetSliceForFilter();
                setDateTo(val);
              }}
            />

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => applyPreset(0)}
                className="rounded border border-zinc-300 px-2 py-1 text-[11px] hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                {t("dashboard_today")}
              </button>
              <button
                type="button"
                onClick={() => applyPreset(7)}
                className="rounded border border-zinc-300 px-2 py-1 text-[11px] hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                7d
              </button>
              <button
                type="button"
                onClick={() => applyPreset(30)}
                className="rounded border border-zinc-300 px-2 py-1 text-[11px] hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                30d
              </button>
              <button
                type="button"
                onClick={() => applyPreset(null)}
                className="rounded border border-zinc-300 px-2 py-1 text-[11px] hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                {t("dashboard_all_dates")}
              </button>
            </div>
          </div>
        </div>

        {/* Multi-status filters + Column visibility checkboxes */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold text-zinc-500">
              {t("dashboard_multi_status")}:
            </span>
            {STATUS_FILTER_OPTIONS.map((opt) => {
              const active = selectedStatuses.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleStatus(opt.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-mono text-[11px] font-bold transition-colors ${
                    active
                      ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                      : "border border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  {active && <Check className="h-3 w-3" />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500">
              <Columns3 className="h-3.5 w-3.5" />
              {t("dashboard_columns")}:
            </span>
            {columnOptions.map((col) => {
              const checked = isCol(col.id);
              return (
                <label
                  key={col.id}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-800"
                >
                  <input
                    id={`jc-col-${col.id}`}
                    name={`col_${col.id}`}
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleColumn(col.id)}
                    className="h-3.5 w-3.5 accent-zinc-950 dark:accent-zinc-100"
                  />
                  <span>{col.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      {/* Results Table with Infinite Scroll & Content-Visibility Virtualization */}
      <div className="rounded-xl border border-zinc-200 bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
        {loading && rows.length === 0 ? (
          <div className="py-10 text-center text-zinc-500">Loading...</div>
        ) : rows.length === 0 ? (
          <div className="py-10 text-center text-zinc-500">{t("dashboard_empty")}</div>
        ) : (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-100 font-mono text-[10.5px] uppercase text-zinc-500 dark:bg-zinc-950">
                  <tr>
                    {isCol("ticket") && <th className="px-3 py-2">{t("dashboard_col_ticket")}</th>}
                    {isCol("summary") && <th className="px-3 py-2">{t("dashboard_col_summary")}</th>}
                    {isCol("workflow") && <th className="px-3 py-2">{t("dashboard_col_workflow")}</th>}
                    {isCol("branches") && <th className="px-3 py-2">{t("dashboard_col_branches")}</th>}
                    {isCol("sessions") && <th className="px-3 py-2">{t("dashboard_col_sessions")}</th>}
                    {isCol("updated") && <th className="px-3 py-2">{t("dashboard_col_updated")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((tk) => {
                    const ticketHref = `/?ticket=${encodeURIComponent(tk.ticketKey)}`;
                    const currentWf = {
                      localStatus: tk.localStatus,
                      isPushed: tk.isPushed,
                      isFeedback: tk.isFeedback,
                    };
                    const histWf = tk.historicalWorkflow;
                    const workflowDiffersFromCurrent = Boolean(
                      histWf &&
                        (histWf.localStatus !== currentWf.localStatus ||
                          histWf.isPushed !== currentWf.isPushed ||
                          histWf.isFeedback !== currentWf.isFeedback),
                    );
                    const shownWf = histWf ?? currentWf;

                    return (
                      <tr
                        key={tk.ticketKey}
                        className="jc-virtual-row border-t border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
                      >
                        {isCol("ticket") && (
                          <td className="whitespace-nowrap px-3 py-2.5 align-top">
                            <a
                              href={ticketHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] font-bold text-zinc-900 hover:border-zinc-400 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500 dark:hover:bg-zinc-800"
                            >
                              <span>{tk.ticketKey}</span>
                              <ExternalLink className="h-3 w-3 text-zinc-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
                            </a>
                            {tk.syncState === "stub" && (
                              <div className="mt-1 font-mono text-[10px] text-zinc-500">STUB</div>
                            )}
                          </td>
                        )}

                        {isCol("summary") && (
                          <td className="max-w-xl px-3 py-2.5 align-top">
                            <a
                              href={ticketHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group inline-flex cursor-pointer items-center gap-1.5 font-medium text-zinc-900 hover:underline dark:text-zinc-100"
                            >
                              <span>{tk.summary || tk.ticketKey}</span>
                              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-zinc-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
                            </a>
                            {tk.isFeedback && tk.feedbackNote && (
                              <div className="mt-1 text-[11px] text-zinc-500">
                                Trace: <span className="font-mono">{tk.feedbackNote}</span>
                              </div>
                            )}
                          </td>
                        )}

                        {isCol("workflow") && (
                          <td className="whitespace-nowrap px-3 py-2.5 align-top">
                            <WorkflowBadges wf={shownWf} />
                            {workflowDiffersFromCurrent && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[10px] font-medium text-zinc-500">
                                  {t("dashboard_now_prefix")}:
                                </span>
                                <WorkflowBadges wf={currentWf} />
                              </div>
                            )}
                          </td>
                        )}

                        {isCol("branches") && (
                          <td className="px-3 py-2.5 align-top">
                            {tk.branches.length === 0 ? (
                              <span className="text-zinc-400">-</span>
                            ) : (
                              <div className="flex flex-col gap-1">
                                {tk.branches.map((b) => (
                                  <span
                                    key={b.name}
                                    className="inline-flex flex-wrap items-center gap-1 font-mono text-[10.5px] text-zinc-700 dark:text-zinc-300"
                                  >
                                    <GitBranch className="h-3 w-3 shrink-0 text-zinc-400" />
                                    {b.previousName && (
                                      <>
                                        <span className="rounded border border-rose-200 bg-rose-50 px-1 text-rose-700 line-through dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300">
                                          {b.previousName}
                                        </span>
                                        <ArrowRight className="h-2.5 w-2.5 shrink-0 text-zinc-400" />
                                      </>
                                    )}
                                    <span className="font-semibold">{b.name}</span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                        )}

                        {isCol("sessions") && (
                          <td className="px-3 py-2.5 align-top">
                            {tk.chatSessions.length === 0 ? (
                              <span className="text-zinc-400">-</span>
                            ) : (
                              <div className="space-y-1.5">
                                {tk.chatSessions.map((s) => (
                                  <div
                                    key={s.id}
                                    className="border-l-2 border-zinc-300 pl-2 dark:border-zinc-700"
                                  >
                                    <div className="flex flex-wrap items-center gap-1 font-medium text-zinc-900 dark:text-zinc-100">
                                      {s.tool && (
                                        <span className="rounded bg-zinc-200 px-1 py-0.2 font-mono text-[9px] font-bold uppercase text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                                          {s.tool}
                                        </span>
                                      )}
                                      <span>{s.name}</span>
                                    </div>
                                    <div className="font-mono text-[10.5px] text-zinc-500">{s.id}</div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        )}

                        {isCol("updated") && (
                          <td className="whitespace-nowrap px-3 py-2.5 align-top font-mono text-[10.5px] text-zinc-500">
                            <div>{formatCrawlTimestamp(tk.lastSyncedAt || tk.firstSyncedAt) || "-"}</div>
                            {tk.localUpdatedAt && (
                              <div className="mt-0.5 text-[10px] opacity-75">
                                Note: {formatCrawlTimestamp(tk.localUpdatedAt)}
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
              <span className="font-mono">
                {t("infinite_showing")} {rows.length} / {total}
              </span>
              {hasMore ? (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadMore()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  {loadingMore && <Loader2 className="h-3 w-3 animate-spin" />}
                  {loadingMore ? t("infinite_loading_more") : `${t("infinite_load_more")} (+${Math.min(DASHBOARD_CHUNK_SIZE, total - rows.length)})`}
                </button>
              ) : (
                <span className="font-mono text-[10.5px] opacity-75">
                  {t("infinite_all_loaded")} ({total})
                </span>
              )}
            </div>
            <div ref={sentinelRef} aria-hidden="true" className="h-1 w-full" />
          </div>
        )}
      </div>
    </div>
  );
}
