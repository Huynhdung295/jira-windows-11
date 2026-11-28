import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bot,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  Flag,
  GitBranch,
  GitCompareArrows,
  History,
  LayoutDashboard,
  Lock,
  MessageSquare,
  Moon,
  Network,
  NotebookPen,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { APP_BRAND_NAME } from "../shared/brand.ts";
import type {
  ChatSessionEntry,
  LocalTaskStatus,
  TicketBranchEntry,
  TicketComment,
  TicketFullBundle,
  TicketRecord,
} from "../shared/types.ts";
import { AttachmentsView } from "./components/AttachmentsView.tsx";
import { BrandLogo } from "./components/BrandLogo.tsx";
import { DashboardView } from "./components/DashboardView.tsx";
import { ExtensionRequiredModal } from "./components/ExtensionRequiredModal.tsx";
import { ExtensionStatusBanner } from "./components/ExtensionStatusBanner.tsx";
import { ImportModal } from "./components/ImportModal.tsx";
import { MarkdownView } from "./components/MarkdownView.tsx";
import { McpBridgeView } from "./components/McpBridgeView.tsx";
import { SnapshotDiffView } from "./components/SnapshotDiffView.tsx";
import { StubTicketModal, type StubPopupTarget } from "./components/StubTicketModal.tsx";
import { TicketGraphView } from "./components/TicketGraphView.tsx";
import { TicketHistoryView } from "./components/TicketHistoryView.tsx";
import { TicketListSidebar } from "./components/TicketListSidebar.tsx";
import {
  getExtensionPromptDismissed,
  getExtensionUpdateDismissed,
  setExtensionPromptDismissed,
  setExtensionUpdateDismissed,
  useExtensionBridge,
} from "./hooks/useExtensionBridge.ts";
import { useProgressiveSlice } from "./hooks/useInfiniteScroll.ts";
import { useTheme } from "./hooks/useTheme.ts";
import { useI18n } from "./i18n/I18nContext.tsx";
import { jiraApi } from "./lib/api.ts";
import {
  DASHBOARD_ROUTE_BASE,
  DOCS_ROUTE_BASE,
  MCP_ROUTE_BASE,
  isDashboardPathname,
  isMcpPathname,
} from "./lib/appRoute.ts";
import { formatCrawlTimestamp } from "./lib/dateTime.ts";
import { subscribeVaultSync } from "./lib/liveSync.ts";

type ActiveTab =
  | "overview"
  | "diff"
  | "graph"
  | "attachments"
  | "notes"
  | "history";

type TopRoute = "tickets" | "dashboard" | "mcp";

const SIDEBAR_CHUNK_SIZE = 25;
const COMMENTS_CHUNK_SIZE = 12;

const LOCAL_STATUS_OPTIONS: { value: LocalTaskStatus; label: string }[] = [
  { value: "open", label: "OPEN" },
  { value: "in_progress", label: "IN PROGRESS" },
  { value: "done", label: "DONE" },
];

export function App() {
  const { isDark, toggleTheme } = useTheme();
  const { lang, toggleLang, t } = useI18n();

  const [topRoute, setTopRoute] = useState<TopRoute>(() => {
    if (typeof window === "undefined") return "tickets";
    if (isDashboardPathname(window.location.pathname)) return "dashboard";
    if (isMcpPathname(window.location.pathname)) return "mcp";
    return "tickets";
  });
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [totalTickets, setTotalTickets] = useState(0);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMoreList, setLoadingMoreList] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const qKey = new URLSearchParams(window.location.search).get("ticket");
    return qKey ? qKey.trim().toUpperCase() : null;
  });
  const [bundle, setBundle] = useState<TicketFullBundle | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [importOpen, setImportOpen] = useState(false);
  const [stubPopup, setStubPopup] = useState<StubPopupTarget | null>(null);

  const [noteDraft, setNoteDraft] = useState("");
  const [rootcauseDraft, setRootcauseDraft] = useState("");
  const [aiSummaryDraft, setAiSummaryDraft] = useState("");
  const [aiSummaryEditMode, setAiSummaryEditMode] = useState(false);
  const [feedbackNoteDraft, setFeedbackNoteDraft] = useState("");
  const [localStatusDraft, setLocalStatusDraft] = useState<LocalTaskStatus>("open");
  const [branchInput, setBranchInput] = useState("");
  const [editingBranchName, setEditingBranchName] = useState<string | null>(null);
  const [editingBranchValue, setEditingBranchValue] = useState("");
  const [sessionIdInput, setSessionIdInput] = useState("");
  const [sessionNameInput, setSessionNameInput] = useState("");
  const [sessionToolInput, setSessionToolInput] = useState("codex");
  const [copiedBranch, setCopiedBranch] = useState<string | null>(null);
  const [copiedSessionId, setCopiedSessionId] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [dashboardRefreshSignal, setDashboardRefreshSignal] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const extBridge = useExtensionBridge();
  const [extModalOpen, setExtModalOpen] = useState(false);
  const [hideExtPrompt, setHideExtPrompt] = useState<boolean>(() => getExtensionPromptDismissed());
  const [hideExtUpdatePrompt, setHideExtUpdatePrompt] = useState(false);
  const autoOpenedExtKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setHideExtUpdatePrompt(
      getExtensionUpdateDismissed(extBridge.expectedVersion, extBridge.expectedBuildId),
    );
  }, [extBridge.expectedVersion, extBridge.expectedBuildId]);

  useEffect(() => {
    if (extBridge.status === "connected") {
      setExtModalOpen(false);
      return;
    }
    if (extBridge.status === "outdated") {
      const updateKey = `outdated:${extBridge.expectedVersion || "next"}:${extBridge.expectedBuildId || "default"}`;
      const dismissed = getExtensionUpdateDismissed(
        extBridge.expectedVersion,
        extBridge.expectedBuildId,
      );
      if (!dismissed && autoOpenedExtKeyRef.current !== updateKey) {
        autoOpenedExtKeyRef.current = updateKey;
        setExtModalOpen(true);
      }
      return;
    }
    if (extBridge.status === "missing") {
      if (!hideExtPrompt && autoOpenedExtKeyRef.current !== "missing") {
        autoOpenedExtKeyRef.current = "missing";
        setExtModalOpen(true);
      }
    }
  }, [
    extBridge.status,
    extBridge.expectedVersion,
    extBridge.expectedBuildId,
    hideExtPrompt,
  ]);

  const selectedKeyRef = useRef<string | null>(selectedKey);
  selectedKeyRef.current = selectedKey;
  const ticketsLengthRef = useRef(0);
  ticketsLengthRef.current = tickets.length;

  useEffect(() => {
    ticketsLengthRef.current = 0;
  }, [searchQuery]);

  const refreshList = useCallback(async (): Promise<string | null> => {
    setLoadingList(true);
    try {
      const limit = Math.max(SIDEBAR_CHUNK_SIZE, ticketsLengthRef.current || SIDEBAR_CHUNK_SIZE);
      const res = await jiraApi.listTickets({
        q: searchQuery || undefined,
        limit,
        offset: 0,
      });
      setTickets(res.tickets);
      setTotalTickets(res.total);
      const prev = selectedKeyRef.current;
      const nextKey =
        prev && (res.tickets.some((tk) => tk.ticketKey === prev) || !searchQuery.trim())
          ? prev
          : res.tickets[0]?.ticketKey ?? null;
      selectedKeyRef.current = nextKey;
      setSelectedKey(nextKey);
      return nextKey;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
      return selectedKeyRef.current;
    } finally {
      setLoadingList(false);
    }
  }, [searchQuery]);

  const loadMoreTickets = useCallback(async () => {
    if (loadingList || loadingMoreList || ticketsLengthRef.current >= totalTickets) return;
    setLoadingMoreList(true);
    try {
      const res = await jiraApi.listTickets({
        q: searchQuery || undefined,
        limit: SIDEBAR_CHUNK_SIZE,
        offset: ticketsLengthRef.current,
      });
      setTickets((prev) => {
        const seen = new Set(prev.map((item) => item.ticketKey));
        const merged = [...prev];
        for (const tk of res.tickets) {
          if (!seen.has(tk.ticketKey)) {
            seen.add(tk.ticketKey);
            merged.push(tk);
          }
        }
        return merged;
      });
      setTotalTickets(res.total);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingMoreList(false);
    }
  }, [loadingList, loadingMoreList, totalTickets, searchQuery]);

  const loadDetail = useCallback(async (key: string | null) => {
    if (!key) {
      setBundle(null);
      return;
    }
    try {
      const res = await jiraApi.getTicket(key);
      setBundle(res);
      if (typeof document === "undefined" || document.activeElement?.id !== "jc-dev-notes-textarea") {
        setNoteDraft(res.localNote.devNotesMd);
      }
      if (typeof document === "undefined" || document.activeElement?.id !== "jc-rootcause-textarea") {
        setRootcauseDraft(res.localNote.rootcauseSolutionMd);
      }
      if (typeof document === "undefined" || document.activeElement?.id !== "jc-ai-summary-textarea") {
        setAiSummaryDraft(res.localNote.aiSummaryMd || "");
      }
      if (typeof document === "undefined" || document.activeElement?.id !== "jc-feedback-note") {
        setFeedbackNoteDraft(res.localNote.feedbackNote || "");
      }
      setLocalStatusDraft(res.localNote.localStatus);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
      setBundle(null);
    }
  }, []);

  const syncRefs = useRef({ refreshList, loadDetail });
  syncRefs.current = { refreshList, loadDetail };

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  useEffect(() => {
    setAiSummaryEditMode(false);
    setEditingBranchName(null);
    setEditingBranchValue("");
    void loadDetail(selectedKey);
  }, [selectedKey, loadDetail]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPop = () => {
      if (isDashboardPathname(window.location.pathname)) setTopRoute("dashboard");
      else if (isMcpPathname(window.location.pathname)) setTopRoute("mcp");
      else setTopRoute("tickets");
      const qKey = new URLSearchParams(window.location.search).get("ticket");
      if (qKey) setSelectedKey(qKey.trim().toUpperCase());
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigateRoute = (target: TopRoute, ticketKey?: string) => {
    if (typeof window !== "undefined") {
      if (target === "dashboard") {
        window.history.pushState({}, "", DASHBOARD_ROUTE_BASE);
      } else if (target === "mcp") {
        window.history.pushState({}, "", MCP_ROUTE_BASE);
      } else {
        const nextUrl = ticketKey ? `/?ticket=${encodeURIComponent(ticketKey)}` : "/";
        window.history.pushState({}, "", nextUrl);
      }
    }
    setTopRoute(target);
    if (target === "tickets" && ticketKey) {
      setSelectedKey(ticketKey);
      setActiveTab("overview");
    }
  };

  useEffect(() => {
    return subscribeVaultSync((ev) => {
      if (ev.type === "tickets_changed" || ev.type === "focus") {
        setDashboardRefreshSignal((n) => n + 1);
        void syncRefs.current.refreshList().then((nextKey) => {
          if (nextKey) {
            return syncRefs.current.loadDetail(nextKey);
          }
          setBundle(null);
          return undefined;
        });
      }
    });
  }, []);

  const handleSaveNotes = async (patch?: {
    devNotesMd?: string;
    rootcauseSolutionMd?: string;
    aiSummaryMd?: string;
    localStatus?: LocalTaskStatus;
    isPushed?: boolean;
    isFeedback?: boolean;
    feedbackNote?: string;
    branches?: TicketBranchEntry[];
    chatSessions?: ChatSessionEntry[];
  }) => {
    if (!selectedKey) return;
    setSavingNote(true);
    setActionError(null);
    try {
      await jiraApi.updateLocalNote(selectedKey, {
        devNotesMd: patch?.devNotesMd ?? noteDraft,
        rootcauseSolutionMd: patch?.rootcauseSolutionMd ?? rootcauseDraft,
        aiSummaryMd: patch?.aiSummaryMd,
        localStatus: patch?.localStatus ?? localStatusDraft,
        isPushed: patch?.isPushed,
        isFeedback: patch?.isFeedback,
        feedbackNote: patch?.feedbackNote,
        branches: patch?.branches,
        chatSessions: patch?.chatSessions,
      });
      setDashboardRefreshSignal((n) => n + 1);
      await Promise.all([refreshList(), loadDetail(selectedKey)]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
      await loadDetail(selectedKey);
    } finally {
      setSavingNote(false);
    }
  };

  const handleAddBranch = async () => {
    if (!bundle) return;
    const clean = branchInput.trim();
    if (!clean) return;
    const existing = bundle.localNote.branches ?? [];
    if (existing.some((b) => b.name === clean)) {
      setBranchInput("");
      return;
    }
    const nextBranches: TicketBranchEntry[] = [...existing, { name: clean, pushed: false }];
    setBranchInput("");
    await handleSaveNotes({ branches: nextBranches });
  };

  const handleStartEditBranch = (branchName: string) => {
    setEditingBranchName(branchName);
    setEditingBranchValue(branchName);
  };

  const handleSubmitEditBranch = async (oldName: string) => {
    if (!bundle) return;
    const nextName = editingBranchValue.trim();
    if (!nextName || nextName === oldName) {
      setEditingBranchName(null);
      setEditingBranchValue("");
      return;
    }
    const nowIso = new Date().toISOString();
    const existing = bundle.localNote.branches ?? [];
    const oldEntry = existing.find((b) => b.name === oldName);
    const prevChain = Array.from(new Set([...(oldEntry?.previousNames ?? []), oldName])).filter(
      (n) => n !== nextName,
    );
    const withoutDuplicateTarget = existing.filter((b) => b.name !== nextName);
    const nextBranches: TicketBranchEntry[] = withoutDuplicateTarget.map((b) =>
      b.name === oldName
        ? {
            ...b,
            name: nextName,
            previousName: oldName,
            previousNames: prevChain,
            pushed: false,
            pushedAt: undefined,
            replacedAt: nowIso,
          }
        : b,
    );
    setEditingBranchName(null);
    setEditingBranchValue("");
    await handleSaveNotes({ branches: nextBranches });
  };

  const handleToggleBranchPush = async (branchName: string) => {
    if (!bundle || localStatusDraft !== "done") return;
    const nowIso = new Date().toISOString();
    const nextBranches = (bundle.localNote.branches ?? []).map((b) => {
      if (b.name !== branchName) return b;
      const nextPushed = !b.pushed;
      return {
        ...b,
        pushed: nextPushed,
        ...(nextPushed ? { pushedAt: nowIso } : { pushedAt: undefined }),
      };
    });
    const anyPushed = nextBranches.some((b) => b.pushed);
    await handleSaveNotes({ branches: nextBranches, isPushed: anyPushed });
  };

  const handleRemoveBranch = async (branchName: string) => {
    if (!bundle) return;
    const nextBranches = (bundle.localNote.branches ?? []).filter((b) => b.name !== branchName);
    await handleSaveNotes({ branches: nextBranches });
  };

  const handleToggleTicketPushed = async () => {
    if (!bundle) return;
    const targetPushed = !bundle.localNote.isPushed;
    if (targetPushed && (localStatusDraft !== "done" || bundle.localNote.isFeedback)) return;
    await handleSaveNotes({ isPushed: targetPushed });
  };

  const handleToggleFeedback = async () => {
    if (!bundle) return;
    const targetFeedback = !bundle.localNote.isFeedback;
    await handleSaveNotes({
      isFeedback: targetFeedback,
      feedbackNote: feedbackNoteDraft.trim(),
    });
  };

  const handleAddSession = async () => {
    if (!bundle) return;
    const cleanId = sessionIdInput.trim();
    const cleanName = sessionNameInput.trim();
    if (!cleanId && !cleanName) return;
    const id = cleanId || cleanName;
    const name = cleanName || cleanId;
    const tool = sessionToolInput.trim() || "codex";
    const existing = bundle.localNote.chatSessions ?? [];
    const nextSessions: ChatSessionEntry[] = [
      ...existing.filter((s) => s.id !== id),
      { id, name, tool, addedAt: new Date().toISOString() },
    ];
    setSessionIdInput("");
    setSessionNameInput("");
    await handleSaveNotes({ chatSessions: nextSessions });
  };

  const handleRemoveSession = async (sessionId: string) => {
    if (!bundle) return;
    const nextSessions = (bundle.localNote.chatSessions ?? []).filter((s) => s.id !== sessionId);
    await handleSaveNotes({ chatSessions: nextSessions });
  };

  const copySessionId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedSessionId(id);
    setTimeout(() => setCopiedSessionId((prev) => (prev === id ? null : prev)), 1500);
  };

  const copyBranchName = (name: string) => {
    navigator.clipboard.writeText(name);
    setCopiedBranch(name);
    setTimeout(() => setCopiedBranch((prev) => (prev === name ? null : prev)), 1500);
  };

  const handleCopyRootcauseReport = () => {
    if (!bundle) return;
    const text = `[${bundle.ticket.ticketKey}] ${bundle.ticket.summary || ""}\n\n${rootcauseDraft.trim()}`;
    navigator.clipboard.writeText(text);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 1600);
  };

  const handleDeleteTicket = async () => {
    if (!selectedKey) return;
    const deletingKey = selectedKey;
    selectedKeyRef.current = null;
    setSelectedKey(null);
    setBundle(null);
    try {
      await jiraApi.deleteTicket(deletingKey);
      await refreshList();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleNavigateOrStubPopup = (
    targetKey: string,
    hint?: { summary?: string; relationLabel?: string; jiraUrl?: string },
  ) => {
    const rel = bundle?.relations.find((r) => r.peerKey === targetKey);
    const listRec = tickets.find((tk) => tk.ticketKey === targetKey);
    const isStub = rel?.peerSyncState === "stub" || listRec?.syncState === "stub";
    if (isStub) {
      setStubPopup({
        ticketKey: targetKey,
        summary: hint?.summary || listRec?.summary || rel?.peerSummary,
        relationLabel: hint?.relationLabel || rel?.relationLabel,
        jiraUrl: hint?.jiraUrl || listRec?.jiraUrl || rel?.peerUrl,
      });
      return;
    }
    setSelectedKey(targetKey);
    setTopRoute("tickets");
  };

  const tabs: { id: ActiveTab; label: string; icon: typeof FileText }[] = [
    { id: "overview", label: t("tab_overview"), icon: FileText },
    { id: "diff", label: t("tab_diff"), icon: GitCompareArrows },
    { id: "graph", label: t("tab_graph"), icon: Network },
    { id: "attachments", label: t("tab_attachments"), icon: Paperclip },
    { id: "notes", label: t("tab_notes"), icon: NotebookPen },
    { id: "history", label: t("tab_history"), icon: History },
  ];

  const comments = bundle?.latestSnapshot?.comments ?? [];
  const totalCommentCount = comments.reduce(
    (sum, c) => sum + 1 + (Array.isArray(c.replies) ? c.replies.length : 0),
    0,
  );
  const {
    visibleItems: pagedComments,
    visibleCount: visibleCommentThreads,
    totalCount: totalCommentThreads,
    hasMore: hasMoreComments,
    loadMore: loadMoreComments,
    sentinelRef: commentsSentinelRef,
  } = useProgressiveSlice(comments, COMMENTS_CHUNK_SIZE, `${selectedKey}:${comments.length}`);
  const isDone = localStatusDraft === "done";
  const isPushed = Boolean(bundle?.localNote.isPushed);
  const isFeedback = Boolean(bundle?.localNote.isFeedback);
  const feedbackTicketRefs = Array.from(
    new Set((feedbackNoteDraft || "").match(/\b[A-Z][A-Z0-9_]{1,14}-\d{1,7}\b/g) ?? []),
  );

  const renderCommentBlock = (c: TicketComment, isReply = false) => (
    <div
      key={c.id}
      className={
        isReply
          ? "rounded-md border border-zinc-200 bg-zinc-50/70 p-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-950/60"
          : "rounded-lg border border-zinc-200 p-3 text-xs dark:border-zinc-800"
      }
    >
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-bold">{c.author}</span>
          {c.isEdited && (
            <span className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[9.5px] text-zinc-500 dark:bg-zinc-800">
              edited
            </span>
          )}
        </div>
        {c.createdAt && <span className="font-mono text-[10px] text-zinc-500">{c.createdAt}</span>}
      </div>
      <MarkdownView
        markdown={c.bodyMd}
        attachments={bundle?.attachments}
        onSelectTicketKey={(k) => handleNavigateOrStubPopup(k)}
      />
      {Array.isArray(c.replies) && c.replies.length > 0 && (
        <div className="mt-2.5 ml-3 space-y-2 border-l-2 border-zinc-200 pl-3 dark:border-zinc-700">
          {c.replies.map((reply) => renderCommentBlock(reply, true))}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="flex flex-col gap-2 border-b border-zinc-200 bg-white px-4 py-2 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <a
              href="/"
              onClick={(e) => {
                if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) {
                  e.preventDefault();
                  navigateRoute("tickets");
                }
              }}
              className="flex items-center gap-2 font-bold tracking-tight hover:opacity-80"
            >
              <BrandLogo size={24} decorative />
              <span className="text-sm">{APP_BRAND_NAME}</span>
            </a>

            <a
              href={DASHBOARD_ROUTE_BASE}
              onClick={(e) => {
                if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) {
                  e.preventDefault();
                  navigateRoute(topRoute === "dashboard" ? "tickets" : "dashboard");
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                topRoute === "dashboard"
                  ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              <span>{t("tab_dashboard")}</span>
            </a>

            <a
              href={MCP_ROUTE_BASE}
              onClick={(e) => {
                if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) {
                  e.preventDefault();
                  navigateRoute(topRoute === "mcp" ? "tickets" : "mcp");
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                topRoute === "mcp"
                  ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              <span>{t("tab_mcp")}</span>
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
            >
              <FileUp className="h-3.5 w-3.5" />
              {t("header_import")}
            </button>
            <a
              href="/api/backup/export"
              download="jira-vault-backup.json"
              className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
            >
              <Download className="h-3.5 w-3.5" />
              {t("header_backup")}
            </a>
            <a
              href={DOCS_ROUTE_BASE}
              title={t("header_docs_title")}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
            >
              <BookOpen className="h-3.5 w-3.5" />
              {t("header_docs")}
            </a>
            <button
              type="button"
              onClick={toggleLang}
              className="rounded-md border border-zinc-300 bg-white px-2 py-1 font-mono text-xs font-bold dark:border-zinc-700 dark:bg-zinc-900"
            >
              {lang.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-md border border-zinc-300 bg-white p-1.5 dark:border-zinc-700 dark:bg-zinc-900"
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <ExtensionStatusBanner
          status={extBridge.status}
          installedVersion={extBridge.installedVersion}
          expectedVersion={extBridge.expectedVersion}
          installedBuildId={extBridge.installedBuildId}
          expectedBuildId={extBridge.expectedBuildId}
          reason={extBridge.reason}
          canOneClickReload={extBridge.canOneClickReload}
          canOpenExtensionsTab={extBridge.canOpenExtensionsTab}
          browserTarget={extBridge.browserTarget}
          autoClip={extBridge.autoClip}
          onRecheck={extBridge.recheck}
          onReloadExtension={extBridge.triggerExtensionReload}
          onOpenExtensionsPage={extBridge.openExtensionsPage}
          onOpenGuideModal={() => setExtModalOpen(true)}
        />

        {topRoute === "tickets" && (
          <nav
            role="tablist"
            aria-label="Jira Workspace Views"
            className="tablist-scroller gap-1 pt-0.5"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-t-md px-3 py-1.5 text-xs font-semibold ${
                    selected
                      ? "text-zinc-950 dark:text-white"
                      : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {topRoute === "tickets" && (
          <TicketListSidebar
            tickets={tickets}
            totalCount={totalTickets}
            selectedKey={selectedKey}
            searchQuery={searchQuery}
            loading={loadingList}
            loadingMore={loadingMoreList}
            hasMore={tickets.length < totalTickets}
            onSearchChange={setSearchQuery}
            onSelectTicket={(k) => {
              setSelectedKey(k);
            }}
            onLoadMore={() => void loadMoreTickets()}
          />
        )}

        <main className="min-w-0 flex-1 overflow-y-auto p-4 lg:p-6">
          {actionError && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/35 dark:text-rose-200">
              <span>{actionError}</span>
              <button type="button" onClick={() => setActionError(null)} className="font-semibold underline">
                {t("common_close")}
              </button>
            </div>
          )}

          {topRoute === "dashboard" ? (
            <DashboardView refreshSignal={dashboardRefreshSignal} />
          ) : topRoute === "mcp" ? (
            <div className="mx-auto max-w-5xl">
              <McpBridgeView />
            </div>
          ) : !bundle ? (
            <div className="mx-auto mt-16 max-w-lg rounded-xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900/60">
              <BrandLogo size={40} decorative className="mx-auto mb-3" />
              <h2 className="text-base font-bold">{t("empty_title")}</h2>
              <p className="mt-2 text-xs leading-relaxed text-zinc-500">{t("empty_desc")}</p>
              <div className="mt-5 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="rounded-md bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-950"
                >
                  {t("header_import")}
                </button>
                <button
                  type="button"
                  onClick={() => navigateRoute("mcp")}
                  className="rounded-md border border-zinc-300 px-3.5 py-2 text-xs font-semibold dark:border-zinc-700"
                >
                  {t("tab_mcp")}
                </button>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-5xl space-y-4">
              {/* Ticket Header Bar */}
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-zinc-300 bg-zinc-100 px-2 py-0.5 font-mono text-xs font-bold text-zinc-950 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
                        {bundle.ticket.ticketKey}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-500">
                        {bundle.ticket.syncState === "stub"
                          ? "STUB"
                          : `${t("crawled_at_label")}: ${formatCrawlTimestamp(
                              bundle.ticket.lastSyncedAt || bundle.ticket.firstSyncedAt,
                            )}`}
                      </span>
                      {activeTab !== "overview" && (
                        isFeedback ? (
                          <span className="inline-flex items-center gap-1 rounded border border-sky-300/70 bg-sky-100 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                            <Flag className="h-2.5 w-2.5" />
                            FEEDBACK
                          </span>
                        ) : (
                          <>
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                isDone
                                  ? "border-emerald-300/70 bg-emerald-100 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : localStatusDraft === "in_progress"
                                    ? "border-amber-300/70 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                    : "border-zinc-300/70 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                              }`}
                            >
                              {localStatusDraft === "in_progress" ? "IN PROGRESS" : localStatusDraft.toUpperCase()}
                            </span>
                            {isPushed && (
                              <span className="rounded bg-emerald-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-emerald-500 dark:text-zinc-950">
                                PUSHED
                              </span>
                            )}
                          </>
                        )
                      )}
                    </div>
                    <h1 className="text-lg font-bold tracking-tight">
                      {bundle.ticket.summary || bundle.ticket.ticketKey}
                    </h1>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {bundle.ticket.jiraUrl && (
                      <a
                        href={bundle.ticket.jiraUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {t("open_in_jira")}
                      </a>
                    )}
                    {activeTab === "overview" && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteTicket()}
                        title={t("common_delete")}
                        aria-label={t("common_delete")}
                        className="rounded-md border border-zinc-300 p-1.5 text-rose-700 hover:bg-rose-50 dark:border-zinc-700 dark:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Workflow Action Bar: strictly on Overview tab only (hidden on Diff, Graph, Attachments, Noted & AI, History) */}
                {activeTab === "overview" && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                  {isFeedback ? (
                    <div className="flex w-full flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-1 flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-100 px-2.5 py-1 font-mono text-[11px] font-bold text-sky-900 dark:bg-sky-950/60 dark:text-sky-200">
                          <Flag className="h-3 w-3" />
                          {t("feedback_badge")}
                        </span>
                        <input
                          id="jc-feedback-note"
                          name="feedbackNote"
                          type="text"
                          value={feedbackNoteDraft}
                          onChange={(e) => setFeedbackNoteDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleSaveNotes({ isFeedback: true, feedbackNote: feedbackNoteDraft });
                            }
                          }}
                          placeholder={t("feedback_trace_placeholder")}
                          aria-label={t("feedback_badge")}
                          className="min-w-[200px] flex-1 rounded-md border border-zinc-300 bg-zinc-50 px-2.5 py-1 text-xs focus:border-zinc-950 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                        />
                        <button
                          type="button"
                          disabled={savingNote}
                          onClick={() =>
                            void handleSaveNotes({ isFeedback: true, feedbackNote: feedbackNoteDraft })
                          }
                          className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                        >
                          {t("common_save")}
                        </button>
                        {feedbackTicketRefs.map((refKey) => (
                          <button
                            key={refKey}
                            type="button"
                            onClick={() => handleNavigateOrStubPopup(refKey)}
                            className="group inline-flex cursor-pointer items-center gap-1 rounded border border-sky-300 bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200 dark:hover:bg-sky-900/50"
                          >
                            <span>#{refKey}</span>
                            <ArrowUpRight className="h-3 w-3 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={savingNote}
                        onClick={() => void handleToggleFeedback()}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-400 bg-white px-3 py-1 text-xs font-semibold text-sky-900 hover:bg-sky-50 dark:border-sky-700 dark:bg-zinc-950 dark:text-sky-200 dark:hover:bg-sky-950/40"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{t("feedback_undo_action")}</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      <div
                        className="flex flex-wrap items-center gap-1.5"
                        role="group"
                        aria-label={t("workflow_local_status")}
                      >
                        <span className="mr-1 text-[11px] font-semibold text-zinc-500">
                          {t("workflow_local_status")}:
                        </span>
                        {LOCAL_STATUS_OPTIONS.map((opt) => {
                          const active = localStatusDraft === opt.value;
                          const lockedByPush = isPushed && opt.value !== "done";
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              disabled={lockedByPush || savingNote}
                              title={lockedByPush ? t("push_lock_status_hint") : undefined}
                              onClick={() => {
                                if (lockedByPush) return;
                                setLocalStatusDraft(opt.value);
                                void handleSaveNotes({ localStatus: opt.value });
                              }}
                              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-mono text-[11px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                                active
                                  ? opt.value === "done"
                                    ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-zinc-950"
                                    : opt.value === "in_progress"
                                      ? "bg-amber-500 text-zinc-950 dark:bg-amber-400 dark:text-zinc-950"
                                      : "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                                  : "border border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                              }`}
                            >
                              {lockedByPush && <Lock className="h-2.5 w-2.5" />}
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(isDone || isPushed) && (
                          <button
                            type="button"
                            disabled={savingNote}
                            onClick={() => void handleToggleTicketPushed()}
                            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                              isPushed
                                ? "border border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
                                : "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                            }`}
                          >
                            {isPushed ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                <span>{t("push_marked")}</span>
                                <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-black/15 px-1.5 py-0.5 text-[10px] font-medium dark:bg-black/20">
                                  <RotateCcw className="h-2.5 w-2.5" />
                                  {t("push_unmarked")}
                                </span>
                              </>
                            ) : (
                              <>
                                <GitBranch className="h-3.5 w-3.5" />
                                <span>{t("push_mark_action")}</span>
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={savingNote}
                          onClick={() => void handleToggleFeedback()}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          <Flag className="h-3 w-3" />
                          <span>{t("feedback_mark_action")}</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
                )}
              </div>

              {/* Active Tab Content - works for BOTH Synced & Stub tickets */}
              {activeTab === "overview" && (
                <div className="space-y-4">
                  {bundle.ticket.syncState === "stub" && (
                    <div className="rounded-xl border border-dashed border-zinc-400 bg-white p-5 dark:border-zinc-700 dark:bg-zinc-900/40">
                      <h3 className="text-sm font-bold">{t("stub_notice_title")}</h3>
                      <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                        {t("stub_notice_desc")}
                      </p>
                      {bundle.ticket.jiraUrl && (
                        <a
                          href={bundle.ticket.jiraUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-950"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {t("open_in_jira")}
                        </a>
                      )}
                    </div>
                  )}

                  {/* Linked Git Branches (1 or many per ticket, searchable by branch name) */}
                  <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-zinc-500">
                        <GitBranch className="h-3.5 w-3.5" />
                        <span>
                          {t("branches_title")} ({bundle.localNote.branches?.length ?? 0})
                        </span>
                      </h2>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleAddBranch();
                      }}
                      className="flex flex-wrap gap-2"
                    >
                      <input
                        id="jc-branch-input"
                        name="branchName"
                        type="text"
                        value={branchInput}
                        onChange={(e) => setBranchInput(e.target.value)}
                        placeholder={t("branches_placeholder")}
                        aria-label={t("branches_title")}
                        className="min-w-[220px] flex-1 rounded-md border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-950 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                      <button
                        type="submit"
                        disabled={!branchInput.trim() || savingNote}
                        className="inline-flex items-center gap-1 rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {t("branches_add")}
                      </button>
                    </form>

                    {!bundle.localNote.branches || bundle.localNote.branches.length === 0 ? (
                      <p className="mt-2.5 text-[11px] text-zinc-500">{t("branches_empty")}</p>
                    ) : (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {bundle.localNote.branches.map((br) => {
                          const isEditing = editingBranchName === br.name;
                          return (
                            <div
                              key={br.name}
                              className="inline-flex flex-wrap items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                            >
                              <GitBranch className="h-3 w-3 shrink-0 text-zinc-500" />
                              {isEditing ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    void handleSubmitEditBranch(br.name);
                                  }}
                                  className="inline-flex items-center gap-1"
                                >
                                  <span className="rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 font-mono text-[11px] text-rose-700 line-through dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300">
                                    {br.name}
                                  </span>
                                  <ArrowRight className="h-3 w-3 shrink-0 text-zinc-400" />
                                  <input
                                    id="jc-branch-replace-input"
                                    name="replaceBranchName"
                                    autoFocus
                                    type="text"
                                    value={editingBranchValue}
                                    onChange={(e) => setEditingBranchValue(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Escape") {
                                        e.preventDefault();
                                        setEditingBranchName(null);
                                        setEditingBranchValue("");
                                      }
                                    }}
                                    placeholder={t("branch_replace_placeholder")}
                                    aria-label={t("branch_update_action")}
                                    className="w-48 rounded border border-zinc-400 bg-white px-2 py-0.5 font-mono text-[11.5px] text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                                  />
                                  <button
                                    type="submit"
                                    disabled={savingNote || !editingBranchValue.trim()}
                                    aria-label={t("common_save")}
                                    className="cursor-pointer rounded bg-zinc-950 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-950"
                                  >
                                    {t("common_save")}
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={t("common_cancel")}
                                    onClick={() => {
                                      setEditingBranchName(null);
                                      setEditingBranchValue("");
                                    }}
                                    className="cursor-pointer rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-900 dark:hover:bg-zinc-800"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </form>
                              ) : (
                                <>
                                  {br.previousName && (
                                    <>
                                      <span
                                        title={
                                          br.previousNames && br.previousNames.length > 1
                                            ? `${br.previousNames.join(" -> ")} -> ${br.name}`
                                            : br.previousName
                                        }
                                        className="rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 font-mono text-[11px] text-rose-700 line-through dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300"
                                      >
                                        {br.previousName}
                                      </span>
                                      <ArrowRight className="h-3 w-3 shrink-0 text-zinc-400" />
                                    </>
                                  )}
                                  <code className="font-mono text-[11.5px] font-semibold text-zinc-950 dark:text-zinc-50">
                                    {br.name}
                                  </code>
                                  <button
                                    type="button"
                                    onClick={() => copyBranchName(br.name)}
                                    title={t("branch_copy_latest")}
                                    aria-label={`Copy ${br.name}`}
                                    className="cursor-pointer rounded p-0.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                                  >
                                    {copiedBranch === br.name ? (
                                      <Check className="h-3 w-3 text-emerald-600" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditBranch(br.name)}
                                    title={t("branch_update_action")}
                                    aria-label={`Update ${br.name}`}
                                    className="cursor-pointer rounded p-0.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </button>
                                  {(isDone || br.pushed) && (
                                    <button
                                      type="button"
                                      disabled={!isDone}
                                      onClick={() => void handleToggleBranchPush(br.name)}
                                      title={
                                        !isDone
                                          ? t("push_need_done_hint")
                                          : br.pushed
                                            ? t("push_undo_action")
                                            : t("push_mark_action")
                                      }
                                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold disabled:opacity-50 ${
                                        br.pushed
                                          ? "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-zinc-950"
                                          : "border border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                                      }`}
                                    >
                                      {br.pushed ? (
                                        <>
                                          <Check className="h-2.5 w-2.5" />
                                          <span>{t("push_marked")}</span>
                                        </>
                                      ) : (
                                        <span>{t("push_unmarked")}</span>
                                      )}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoveBranch(br.name)}
                                    aria-label={`Remove ${br.name}`}
                                    className="cursor-pointer rounded p-0.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {bundle.ticket.syncState === "synced" && (
                    <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-zinc-500">
                        Description Spec
                      </h2>
                      <MarkdownView
                        markdown={bundle.latestSnapshot?.descriptionMd || ""}
                        attachments={bundle.attachments}
                        onSelectTicketKey={(k) => handleNavigateOrStubPopup(k)}
                      />
                    </section>
                  )}

                  {bundle.relations.length > 0 && (
                    <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-zinc-500">
                        Normalized Relations ({bundle.relations.length})
                      </h2>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {bundle.relations.map((rel, i) => (
                          <button
                            key={`${rel.sourceKey}-${rel.targetKey}-${rel.relationType}-${i}`}
                            type="button"
                            onClick={() =>
                              handleNavigateOrStubPopup(rel.peerKey, {
                                summary: rel.peerSummary,
                                relationLabel: rel.relationLabel,
                                jiraUrl: rel.peerUrl,
                              })
                            }
                            className="group flex cursor-pointer items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-left text-xs hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:border-zinc-600 dark:hover:bg-zinc-900"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold dark:bg-zinc-800">
                                  {rel.relationLabel}
                                </span>
                                <span className="font-mono font-bold">{rel.peerKey}</span>
                                <ArrowUpRight className="h-3 w-3 text-zinc-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-zinc-500">
                                {rel.peerSummary || "(Click to inspect / open on Jira)"}
                              </div>
                            </div>
                            <span className="ml-2 shrink-0 font-mono text-[10px] text-zinc-500">
                              {rel.peerSyncState === "stub" ? "STUB" : "SYNCED"}
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {bundle.ticket.syncState === "synced" && (
                    <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                      <h2 className="mb-3 text-xs font-bold uppercase tracking-wide text-zinc-500">
                        Comments ({totalCommentCount})
                      </h2>

                      {comments.length === 0 ? (
                        <p className="py-4 text-center text-xs text-zinc-500">No comments yet.</p>
                      ) : (
                        <>
                          <div className="space-y-2.5">
                            {pagedComments.map((c) => renderCommentBlock(c, false))}
                          </div>
                          {totalCommentThreads > COMMENTS_CHUNK_SIZE && (
                            <div className="mt-3 flex items-center justify-between text-[11px] text-zinc-500">
                              <span className="font-mono">
                                {t("infinite_showing")} {visibleCommentThreads} / {totalCommentThreads}
                              </span>
                              {hasMoreComments && (
                                <button
                                  type="button"
                                  onClick={loadMoreComments}
                                  className="rounded border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                                >
                                  {t("infinite_load_more")}
                                </button>
                              )}
                            </div>
                          )}
                          <div ref={commentsSentinelRef} aria-hidden="true" className="h-1 w-full" />
                        </>
                      )}
                    </section>
                  )}
                </div>
              )}

              {activeTab === "diff" && <SnapshotDiffView bundle={bundle} />}

              {activeTab === "graph" && (
                <TicketGraphView
                  ticketKey={bundle.ticket.ticketKey}
                  refreshKey={`${bundle.ticket.currentRevision}:${bundle.ticket.lastCheckedAt}`}
                  onSelectTicket={(k) => handleNavigateOrStubPopup(k)}
                />
              )}

              {activeTab === "attachments" && (
                <AttachmentsView
                  ticketKey={bundle.ticket.ticketKey}
                  attachments={bundle.attachments}
                  onRefresh={() => loadDetail(bundle.ticket.ticketKey)}
                />
              )}

              {activeTab === "notes" && (
                <div className="space-y-4">
                  {/* Box 1: AI Ticket Summary (Written by Codex/Antigravity MCP or manually) */}
                  <section className="space-y-2.5 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold">
                            <Sparkles className="h-4 w-4 text-zinc-500" />
                            <span>{t("ai_summary_title")}</span>
                          </h3>
                          {bundle.localNote.aiSummaryUpdatedAt && (
                            <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                              {formatCrawlTimestamp(bundle.localNote.aiSummaryUpdatedAt)}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-zinc-500">{t("ai_summary_desc")}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {aiSummaryDraft.trim() && (
                          <button
                            type="button"
                            onClick={() => setAiSummaryEditMode((m) => !m)}
                            className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                          >
                            {aiSummaryEditMode ? "Preview" : "Edit"}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={savingNote}
                          onClick={() => {
                            setAiSummaryEditMode(false);
                            void handleSaveNotes({ aiSummaryMd: aiSummaryDraft });
                          }}
                          className="rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950"
                        >
                          {savingNote ? "Saving..." : t("common_save")}
                        </button>
                      </div>
                    </div>
                    {!aiSummaryEditMode && aiSummaryDraft.trim() ? (
                      <div className="rounded-md border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
                        <MarkdownView
                          markdown={aiSummaryDraft}
                          attachments={bundle.attachments}
                          onSelectTicketKey={(k) => handleNavigateOrStubPopup(k)}
                        />
                      </div>
                    ) : (
                      <textarea
                        id="jc-ai-summary-textarea"
                        name="aiSummary"
                        rows={7}
                        value={aiSummaryDraft}
                        onChange={(e) => setAiSummaryDraft(e.target.value)}
                        placeholder={t("ai_summary_placeholder")}
                        className="w-full rounded-md border border-zinc-300 bg-zinc-50 p-3 font-mono text-xs focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    )}
                  </section>

                  {/* Box 2: AI Chat Sessions (Codex / Antigravity) */}
                  <section className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                    <div>
                      <h3 className="inline-flex items-center gap-1.5 text-sm font-bold">
                        <MessageSquare className="h-4 w-4 text-zinc-500" />
                        <span>
                          {t("sessions_title")} ({bundle.localNote.chatSessions?.length ?? 0})
                        </span>
                      </h3>
                      <p className="mt-0.5 text-[11px] text-zinc-500">{t("sessions_desc")}</p>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleAddSession();
                      }}
                      className="flex flex-wrap gap-2"
                    >
                      <input
                        id="jc-session-id"
                        name="sessionId"
                        type="text"
                        value={sessionIdInput}
                        onChange={(e) => setSessionIdInput(e.target.value)}
                        placeholder={t("sessions_id_placeholder")}
                        className="min-w-[180px] flex-1 rounded-md border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs focus:border-zinc-950 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                      />
                      <input
                        id="jc-session-name"
                        name="sessionName"
                        type="text"
                        value={sessionNameInput}
                        onChange={(e) => setSessionNameInput(e.target.value)}
                        placeholder={t("sessions_name_placeholder")}
                        className="min-w-[200px] flex-1 rounded-md border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-xs focus:border-zinc-950 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                      />
                      <select
                        id="jc-session-tool"
                        name="sessionTool"
                        aria-label="Chat tool"
                        value={sessionToolInput}
                        onChange={(e) => setSessionToolInput(e.target.value)}
                        className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                      >
                        <option value="codex">Codex</option>
                        <option value="antigravity">Antigravity</option>
                        <option value="claude">Claude</option>
                      </select>
                      <button
                        type="submit"
                        disabled={(!sessionIdInput.trim() && !sessionNameInput.trim()) || savingNote}
                        className="inline-flex items-center gap-1 rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-950"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {t("sessions_add")}
                      </button>
                    </form>

                    {!bundle.localNote.chatSessions || bundle.localNote.chatSessions.length === 0 ? (
                      <p className="text-[11px] text-zinc-500">{t("sessions_empty")}</p>
                    ) : (
                      <div className="space-y-1.5">
                        {bundle.localNote.chatSessions.map((sess) => (
                          <div
                            key={sess.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {sess.tool && (
                                  <span className="rounded bg-zinc-950 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-white dark:bg-zinc-100 dark:text-zinc-950">
                                    {sess.tool}
                                  </span>
                                )}
                                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                  {sess.name}
                                </span>
                                {sess.addedAt && (
                                  <span className="font-mono text-[10px] text-zinc-400">
                                    {formatCrawlTimestamp(sess.addedAt)}
                                  </span>
                                )}
                              </div>
                              <div className="truncate font-mono text-[11px] text-zinc-500">{sess.id}</div>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => copySessionId(sess.id)}
                                title="Copy session ID"
                                className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-1 text-[10.5px] font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900"
                              >
                                {copiedSessionId === sess.id ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                ID
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove session ${sess.name}`}
                                onClick={() => void handleRemoveSession(sess.id)}
                                className="rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Box 3: Noted (Editable manually & appendable by MCP, preserved across Jira crawls) */}
                  <section className="space-y-2.5 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold">{t("noted_title")}</h3>
                        <p className="mt-0.5 text-[11px] text-zinc-500">{t("noted_desc")}</p>
                      </div>
                      <button
                        type="button"
                        disabled={savingNote}
                        onClick={() => void handleSaveNotes({ devNotesMd: noteDraft })}
                        className="rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950"
                      >
                        {savingNote ? "Saving..." : t("common_save")}
                      </button>
                    </div>
                    <textarea
                      id="jc-dev-notes-textarea"
                      name="devNotes"
                      rows={6}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder={t("noted_placeholder")}
                      className="w-full rounded-md border border-zinc-300 bg-zinc-50 p-3 font-mono text-xs focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </section>

                  {/* Box 4: Rootcause & Solution (Strictly manual report note + 1-click Copy Report) */}
                  <section className="space-y-2.5 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold">{t("rootcause_title")}</h3>
                        <p className="mt-0.5 text-[11px] text-zinc-500">{t("rootcause_desc")}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleCopyRootcauseReport}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                        >
                          {copiedReport ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedReport ? t("copied") : t("copy_report")}
                        </button>
                        <button
                          type="button"
                          disabled={savingNote}
                          onClick={() => void handleSaveNotes({ rootcauseSolutionMd: rootcauseDraft })}
                          className="rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950"
                        >
                          {savingNote ? "Saving..." : t("common_save")}
                        </button>
                      </div>
                    </div>
                    <textarea
                      id="jc-rootcause-textarea"
                      name="rootcauseSolution"
                      rows={6}
                      value={rootcauseDraft}
                      onChange={(e) => setRootcauseDraft(e.target.value)}
                      placeholder={t("rootcause_placeholder")}
                      className="w-full rounded-md border border-zinc-300 bg-zinc-50 p-3 font-mono text-xs focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </section>
                </div>
              )}

              {activeTab === "history" && <TicketHistoryView history={bundle.history ?? []} />}
            </div>
          )}
        </main>
      </div>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={async (k) => {
          await refreshList();
          if (k) setSelectedKey(k);
        }}
      />

      <StubTicketModal
        target={stubPopup}
        onClose={() => setStubPopup(null)}
        onInspectStub={(k) => {
          setSelectedKey(k);
          setActiveTab("overview");
        }}
      />

      <ExtensionRequiredModal
        open={extModalOpen}
        status={extBridge.status}
        installedVersion={extBridge.installedVersion}
        expectedVersion={extBridge.expectedVersion}
        installedBuildId={extBridge.installedBuildId}
        expectedBuildId={extBridge.expectedBuildId}
        reason={extBridge.reason}
        canOneClickReload={extBridge.canOneClickReload}
        canOpenExtensionsTab={extBridge.canOpenExtensionsTab}
        browserTarget={extBridge.browserTarget}
        extensionPath={extBridge.extensionPath}
        neverRemindMissing={hideExtPrompt}
        neverRemindUpdate={hideExtUpdatePrompt}
        onChangeNeverRemindMissing={(val) => {
          setHideExtPrompt(val);
          setExtensionPromptDismissed(val);
        }}
        onChangeNeverRemindUpdate={(val) => {
          setHideExtUpdatePrompt(val);
          setExtensionUpdateDismissed(
            extBridge.expectedVersion,
            extBridge.expectedBuildId,
            val,
          );
        }}
        onRecheck={extBridge.recheck}
        onReloadExtension={extBridge.triggerExtensionReload}
        onOpenExtensionsPage={extBridge.openExtensionsPage}
        onClose={() => setExtModalOpen(false)}
      />
    </div>
  );
}
