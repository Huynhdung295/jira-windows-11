import type { DocNavNode } from "./types.ts";

export const DOC_NAV_TREE: DocNavNode[] = [
  {
    id: "group-getting-started",
    label: { vi: "Bắt đầu & Kiến trúc", en: "Getting Started" },
    defaultExpanded: true,
    children: [
      {
        id: "nav-overview",
        slug: "overview",
        icon: "book",
        label: { vi: "Tổng quan hệ thống", en: "Architecture Overview" },
      },
      {
        id: "nav-installation",
        slug: "installation",
        icon: "rocket",
        label: { vi: "Khởi chạy Zero-Admin", en: "Zero-Admin Setup" },
        badge: "Win11",
      },
      {
        id: "nav-extension",
        slug: "extension",
        icon: "puzzle",
        label: { vi: "Chrome / Edge Extension", en: "Chrome / Edge Extension" },
        badge: "MV3",
        defaultExpanded: false,
        children: [
          {
            id: "nav-ext-pair",
            slug: "extension",
            anchor: "ext-setup",
            label: { vi: "Load Unpacked & Auto-Pair", en: "Load Unpacked & Auto-Pair" },
          },
          {
            id: "nav-ext-media",
            slug: "extension",
            anchor: "inline-media",
            label: { vi: "Ảnh Spec/Comment & Bỏ qua Video", en: "Inline Media & Video Skip" },
          },
          {
            id: "nav-ext-guard",
            slug: "extension",
            anchor: "crawl-protection",
            label: { vi: "Bảo toàn Local khi Refresh", en: "Refresh Protection" },
          },
        ],
      },
    ],
  },
  {
    id: "group-workflow",
    label: { vi: "Dashboard & Quy trình", en: "Dashboard & Workflow" },
    defaultExpanded: true,
    children: [
      {
        id: "nav-dashboard",
        slug: "dashboard",
        icon: "dashboard",
        label: { vi: "Dashboard & Trace Ngày", en: "Dashboard & Date Trace" },
        badge: "New",
        defaultExpanded: false,
        children: [
          {
            id: "nav-dash-timetravel",
            slug: "dashboard",
            anchor: "date-time-travel",
            label: { vi: "Time-Travel Status & Ngày", en: "Time-Travel & Date Filters" },
          },
          {
            id: "nav-dash-scroll",
            slug: "dashboard",
            anchor: "columns-infinite",
            label: { vi: "Ẩn/Hiện Cột & Infinite Scroll", en: "Columns & Infinite Scroll" },
          },
        ],
      },
      {
        id: "nav-workflow-notes",
        slug: "workflow-notes",
        icon: "flag",
        label: { vi: "Status, Feedback & AI Context", en: "Status, Feedback & AI Context" },
        badge: "Locks",
        defaultExpanded: false,
        children: [
          {
            id: "nav-wf-locks",
            slug: "workflow-notes",
            anchor: "status-push-lock",
            label: { vi: "Quy tắc Status & Khóa Push", en: "Status & Push Lock Rules" },
          },
          {
            id: "nav-wf-feedback",
            slug: "workflow-notes",
            anchor: "feedback-mode",
            label: { vi: "Chế độ Feedback & Trace #KEY", en: "Feedback Lock & #KEY Trace" },
          },
          {
            id: "nav-wf-ai",
            slug: "workflow-notes",
            anchor: "ai-summary-sessions",
            label: { vi: "Branches, Sessions & AI Summary", en: "Branches, Sessions & AI Summary" },
          },
        ],
      },
      {
        id: "nav-diff-graph",
        slug: "diff-graph-media",
        icon: "git-compare",
        label: { vi: "Snapshot Diff, Graph & Files", en: "Snapshot Diff, Graph & Files" },
        defaultExpanded: false,
        children: [
          {
            id: "nav-dg-diff",
            slug: "diff-graph-media",
            anchor: "snapshot-diff",
            label: { vi: "So sánh thay đổi theo Giây", en: "Timestamp Snapshot Diff" },
          },
          {
            id: "nav-dg-graph",
            slug: "diff-graph-media",
            anchor: "normalized-graph",
            label: { vi: "Normalized Graph & Stub Popup", en: "Normalized Graph & Stub" },
          },
          {
            id: "nav-dg-att",
            slug: "diff-graph-media",
            anchor: "attachment-vault",
            label: { vi: "Kho ảnh SHA-256 & Spec Text", en: "SHA-256 Vault & Spec Text" },
          },
        ],
      },
    ],
  },
  {
    id: "group-mcp-ref",
    label: { vi: "MCP Bridge & Tham khảo", en: "MCP & Reference" },
    defaultExpanded: true,
    children: [
      {
        id: "nav-mcp",
        slug: "mcp-bridge",
        icon: "bot",
        label: { vi: "MCP Bridge & AI Playbook", en: "MCP Bridge & AI Playbook" },
        badge: "7 Tools",
        defaultExpanded: false,
        children: [
          {
            id: "nav-mcp-setup",
            slug: "mcp-bridge",
            anchor: "mcp-setup",
            label: { vi: "Cấu hình Codex / AGY / Claude", en: "Codex / AGY / Claude Config" },
          },
          {
            id: "nav-mcp-tools",
            slug: "mcp-bridge",
            anchor: "mcp-tools-schema",
            label: { vi: "Chi tiết 7 MCP Tools", en: "7 MCP Tools Reference" },
          },
          {
            id: "nav-mcp-history",
            slug: "mcp-bridge",
            anchor: "history-actors",
            label: { vi: "History USER / MCP / EXT", en: "Actor Audit & History Cap" },
          },
        ],
      },
      {
        id: "nav-backup-faq",
        slug: "backup-and-troubleshooting",
        icon: "archive",
        label: { vi: "Backup JSON, Phím tắt & FAQ", en: "JSON Backup, Shortcuts & FAQ" },
        badge: "Ref",
      },
    ],
  },
];
