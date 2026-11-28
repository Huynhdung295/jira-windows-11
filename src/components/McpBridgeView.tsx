import {
  BookOpen,
  Bot,
  Check,
  Copy,
  LayoutDashboard,
  Play,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useProgressiveSlice } from "../hooks/useInfiniteScroll.ts";
import { useI18n } from "../i18n/I18nContext.tsx";
import { jiraApi, type SystemAuditResponse } from "../lib/api.ts";
import { formatCrawlTimestamp } from "../lib/dateTime.ts";
import { subscribeVaultSync } from "../lib/liveSync.ts";

export function McpBridgeView() {
  const { t } = useI18n();
  const [audit, setAudit] = useState<SystemAuditResponse | null>(null);
  const [clientTab, setClientTab] = useState<"codex" | "antigravity" | "claude">("codex");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [selfTestRes, setSelfTestRes] = useState<{
    ok: boolean;
    toolCount: number;
    tools: string[];
    latencyMs: number;
  } | null>(null);
  const auditScrollRef = useRef<HTMLDivElement | null>(null);
  const auditLogs = audit?.logs ?? [];
  const {
    visibleItems: visibleAuditLogs,
    visibleCount: auditVisibleCount,
    totalCount: auditTotalCount,
    hasMore: hasMoreAudit,
    loadMore: loadMoreAudit,
    sentinelRef: auditSentinelRef,
  } = useProgressiveSlice(auditLogs, 20, auditLogs.length, auditScrollRef);

  const loadAll = useCallback(async () => {
    try {
      const a = await jiraApi.getAudit();
      setAudit(a);
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    return subscribeVaultSync((ev) => {
      if (ev.type === "audit_changed" || ev.type === "focus") {
        void loadAll();
      }
    });
  }, [loadAll]);

  const copyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleSelfTest = async () => {
    setTesting(true);
    setSelfTestRes(null);
    setMcpError(null);
    try {
      const r = await jiraApi.runMcpSelfTest();
      setSelfTestRes(r);
      await loadAll();
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : String(err));
    } finally {
      setTesting(false);
    }
  };

  const handleClearAudit = async () => {
    await jiraApi.clearAudit();
    await loadAll();
  };

  return (
    <div className="space-y-4 text-xs">
      {mcpError && (
        <div className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-rose-900 dark:border-rose-900 dark:bg-rose-950/35 dark:text-rose-200">
          {mcpError}
        </div>
      )}

      {/* Top Page Header (mirrors Dashboard, global without ticket sidebar) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-zinc-600 dark:text-zinc-300" />
          <h1 className="text-sm font-bold">Safe Local MCP Bridge &amp; Agent Config</h1>
          <span className="rounded border border-emerald-300/70 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
            Extension Auto-Pair Active
          </span>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/docs/extension"
            className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-800"
          >
            <BookOpen className="h-3 w-3" />
            <span>Extension Docs</span>
          </a>
          <a
            href="/"
            className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-800"
          >
            <LayoutDashboard className="h-3 w-3" />
            <span>{t("nav_ticket_list")}</span>
          </a>
        </div>
      </div>

      {/* Safe Local MCP Bridge */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Bot className="h-4 w-4" />
            <span>Safe Local MCP Bridge (Codex CLI, Antigravity &amp; Claude)</span>
          </div>
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleSelfTest()}
            className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3 py-1.5 font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950"
          >
            <Play className="h-3.5 w-3.5" />
            {testing ? "Testing stdio..." : t("test_mcp_btn")}
          </button>
        </div>

        {selfTestRes && (
          <div
            className={`mb-3 rounded-md border p-2.5 font-mono text-[11px] ${
              selfTestRes.ok
                ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-200"
                : "border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/35 dark:text-rose-200"
            }`}
          >
            {selfTestRes.ok
              ? `PASS (${selfTestRes.latencyMs}ms) · ${selfTestRes.toolCount} MCP tools: ${selfTestRes.tools.join(", ")}`
              : `FAIL (${selfTestRes.latencyMs}ms)`}
          </div>
        )}

        <div className="mb-3 flex gap-1">
          {(
            [
              ["codex", "Codex CLI"],
              ["antigravity", "Antigravity"],
              ["claude", "Claude Code & Desktop"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setClientTab(id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                clientTab === id
                  ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {audit && clientTab === "codex" && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Codex CLI ({audit.environment.codexConfigPath})</span>
              <button
                type="button"
                onClick={() => copyText("codex", audit.snippets.codexTomlAbsolute)}
                className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2 py-0.5 text-[11px] dark:border-zinc-700"
              >
                {copiedId === "codex" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                Copy TOML
              </button>
            </div>
            <pre className="overflow-auto rounded-md border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-950">
              {audit.snippets.codexTomlAbsolute}
            </pre>
          </div>
        )}

        {audit && clientTab === "antigravity" && (
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="font-semibold">Antigravity CLI (`agy mcp add`)</span>
                <button
                  type="button"
                  onClick={() => copyText("agy", audit.snippets.agyCommand)}
                  className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2 py-0.5 text-[11px] dark:border-zinc-700"
                >
                  {copiedId === "agy" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  Copy Command
                </button>
              </div>
              <pre className="overflow-auto rounded-md border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-950">
                {audit.snippets.agyCommand}
              </pre>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="font-semibold">Antigravity JSON ({audit.environment.antigravityConfigPath})</span>
                <button
                  type="button"
                  onClick={() => copyText("agyJson", audit.snippets.antigravityJson)}
                  className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2 py-0.5 text-[11px] dark:border-zinc-700"
                >
                  {copiedId === "agyJson" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  Copy JSON
                </button>
              </div>
              <pre className="overflow-auto rounded-md border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-950">
                {audit.snippets.antigravityJson}
              </pre>
            </div>
          </div>
        )}

        {audit && clientTab === "claude" && (
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="font-semibold">Claude Code CLI (`--transport stdio`)</span>
                <button
                  type="button"
                  onClick={() => copyText("cc", audit.snippets.claudeCodeCommandAbsolute)}
                  className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2 py-0.5 text-[11px] dark:border-zinc-700"
                >
                  {copiedId === "cc" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  Copy CLI
                </button>
              </div>
              <pre className="overflow-auto rounded-md border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-950">
                {audit.snippets.claudeCodeCommandAbsolute}
              </pre>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="font-semibold">Claude Desktop ({audit.environment.claudeDesktopConfigPath})</span>
                <button
                  type="button"
                  onClick={() => copyText("cd", audit.snippets.claudeDesktopJsonAbsolute)}
                  className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2 py-0.5 text-[11px] dark:border-zinc-700"
                >
                  {copiedId === "cd" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  Copy JSON
                </button>
              </div>
              <pre className="overflow-auto rounded-md border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-950">
                {audit.snippets.claudeDesktopJsonAbsolute}
              </pre>
            </div>
          </div>
        )}
      </section>

      {/* MCP Audit Trail */}
      <section className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold">MCP Audit Trail ({auditTotalCount})</h3>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2 py-1 text-[11px] dark:border-zinc-700"
            >
              <RefreshCw className="h-3 w-3" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void handleClearAudit()}
              className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2 py-1 text-[11px] text-rose-700 dark:border-zinc-700 dark:text-rose-400"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          </div>
        </div>
        {auditTotalCount === 0 ? (
          <p className="py-4 text-center text-zinc-500">
            No MCP calls logged yet. Run a tool from Codex / Antigravity or click Test Live MCP Handshake.
          </p>
        ) : (
          <div className="space-y-2">
            <div ref={auditScrollRef} className="max-h-72 overflow-auto rounded border border-zinc-200 dark:border-zinc-800">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="bg-zinc-100 dark:bg-zinc-950">
                  <tr>
                    <th className="px-2.5 py-1.5">Time</th>
                    <th className="px-2.5 py-1.5">Tool</th>
                    <th className="px-2.5 py-1.5">Target / Query</th>
                    <th className="px-2.5 py-1.5">Status</th>
                    <th className="px-2.5 py-1.5">Latency</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAuditLogs.map((entry) => (
                    <tr key={entry.id} className="jc-virtual-row border-t border-zinc-200 dark:border-zinc-800">
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-zinc-500">
                        {formatCrawlTimestamp(entry.timestamp)}
                      </td>
                      <td className="px-2.5 py-1.5 font-semibold">{entry.toolName}</td>
                      <td className="max-w-xs truncate px-2.5 py-1.5">
                        {entry.ticketKey || entry.queryText || "-"}
                      </td>
                      <td className="px-2.5 py-1.5">{entry.status}</td>
                      <td className="px-2.5 py-1.5">{entry.durationMs}ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div ref={auditSentinelRef} aria-hidden="true" className="h-1 w-full" />
            </div>
            <div className="flex items-center justify-between text-[11px] text-zinc-500">
              <span className="font-mono">
                {t("infinite_showing")} {auditVisibleCount} / {auditTotalCount}
              </span>
              {hasMoreAudit && (
                <button
                  type="button"
                  onClick={loadMoreAudit}
                  className="rounded border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                >
                  {t("infinite_load_more")}
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
