import type { DocPage } from "../types.ts";

export const MCP_REFERENCE_PAGES: DocPage[] = [
  {
    slug: "mcp-bridge",
    category: { vi: "MCP Bridge & Tham khảo", en: "MCP & Reference" },
    contentType: "Reference",
    icon: "bot",
    badge: "7 Tools",
    title: {
      vi: "Safe Local MCP Bridge: Kết nối Codex CLI, Antigravity & Claude",
      en: "Safe Local MCP Bridge: Codex CLI, Antigravity & Claude",
    },
    navLabel: { vi: "MCP Bridge & AI Playbook", en: "MCP Bridge & AI Playbook" },
    tldr: {
      vi: "`bin/mcp.mjs` chạy thuần stdio JSON-RPC dưới `<5ms` với **7 tools offline**, đính kèm sẵn **`JIRA_MCP_PLAYBOOK` (`instructions`)**: mặc định chỉ đọc, chỉ gọi `save_local_note` khi bạn yêu cầu, kiểm tra lock `DONE <-> Push` & `Feedback` và ghi `actor='mcp'` vào lịch sử ticket.",
      en: "`bin/mcp.mjs` serves **7 offline stdio MCP tools** in `<5ms` with **`JIRA_MCP_PLAYBOOK` (`instructions`)**: read-only by default, mutates via `save_local_note` only on explicit request, enforces `DONE <-> Push` & `Feedback` locks, and logs `actor='mcp'` history.",
    },
    keywords: ["mcp", "codex", "antigravity", "claude", "tools", "save_local_note", "search_tickets", "list_tickets", "playbook", "history", "actor"],
    sections: [
      {
        id: "mcp-setup",
        title: { vi: "Cấu hình nhanh cho từng AI Tool & Test Handshake", en: "Client Config Snippets & Live Handshake Test" },
        blocks: [
          {
            type: "paragraph",
            text: {
              vi: "Bấm nút **MCP Bridge** trên thanh Header (`/mcp`) để copy đúng đường dẫn máy bạn tự động và bấm nút **Test Live MCP Handshake** kiểm tra kết nối thật qua stdio.",
              en: "Click **MCP Bridge** (`/mcp`) in the top header to copy auto-detected machine paths and run **Test Live MCP Handshake** directly.",
            },
          },
          {
            type: "codeTabs",
            tabs: [
              {
                id: "mcp-codex",
                label: "Codex CLI (~/.codex/config.toml)",
                lang: "toml",
                code: '[mcp_servers.jira_controller]\ncommand = "node"\nargs = ["<DUONG_DAN>/jira-controller/bin/mcp.mjs"]',
              },
              {
                id: "mcp-agy",
                label: "Antigravity (CLI & JSON)",
                lang: "bash",
                code: 'agy mcp add jira-controller --command "node" --args "<DUONG_DAN>/jira-controller/bin/mcp.mjs"',
              },
              {
                id: "mcp-claude",
                label: "Claude Code & Desktop",
                lang: "bash",
                code: 'claude mcp add --transport stdio jira-controller -- node "<DUONG_DAN>/jira-controller/bin/mcp.mjs"',
              },
            ],
          },
        ],
      },
      {
        id: "mcp-tools-schema",
        title: { vi: "Tham khảo chi tiết 7 MCP Tools Offline", en: "7 Offline MCP Tools Reference" },
        blocks: [
          {
            type: "table",
            headers: [
              { vi: "Tên Tool", en: "Tool Name" },
              { vi: "Tham số hỗ trợ", en: "Parameters" },
              { vi: "Chức năng & Quy tắc", en: "Capabilities & Behavior" },
            ],
            rows: [
              {
                monoFirst: true,
                cells: [
                  "list_tickets",
                  "`q`, `syncState`, `localStatus`, `statuses[]`, `dateFrom`, `dateTo`, `limit`, `offset`",
                  {
                    vi: "Liệt kê/lọc ticket theo từ khóa (tìm cả nhánh Git & Chat Session), nhiều trạng thái và khoảng ngày (trả thêm `historicalWorkflow`).",
                    en: "Lists/filters tickets by text, Git branch, chat session, `statuses[]`, and `dateFrom`/`dateTo` (including `historicalWorkflow`).",
                  },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "search_tickets",
                  "`query`, `statuses[]`, `dateFrom`, `dateTo`, `limit`, `offset`",
                  {
                    vi: "Tìm kiếm toàn văn SQLite `FTS5` (tiêu đề, spec, comment, nhánh Git, Session ID/Name, AI Summary, `.docx/.xlsx/.json/.pdf`) + lọc ngày/trạng thái.",
                    en: "SQLite `FTS5` + metadata search across summary, spec, comments, branches, chat sessions, AI summary, extracted docs, plus date/status filters.",
                  },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "get_ticket_detail",
                  "`ticketKey`, `commentMode` (`all` | `pinned_or_recent`), `recentLimit`",
                  {
                    vi: "Trả trọn Markdown Spec, nested comment replies, `relations`, `attachments`, `activeBranches` (luôn chỉ chứa tên nhánh mới nhất), `localNote` (branches, sessions, AI Summary, Noted, Rootcause) và `history` gần nhất.",
                    en: "Returns clean Markdown Spec, nested comment threads, `relations`, `attachments`, `activeBranches` (always latest active branch names), full `localNote`, and recent `history`.",
                  },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "get_ticket_relations",
                  "`ticketKey`, `depth` (`1..3`)",
                  {
                    vi: "Lấy cây quan hệ `synced` vs `stub` nhiều hop không trùng dữ liệu.",
                    en: "Fetches normalized `1..3` hop relation graph nodes and typed edges.",
                  },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "get_ticket_diff",
                  "`ticketKey`, `fromRevision`, `toRevision`",
                  {
                    vi: "So sánh chênh lệch Description, Comment thêm/sửa ngầm/xóa, metadata và thay đổi SHA-256 giữa 2 snapshot.",
                    en: "Returns structured Description line diff, comment edits/deletions, metadata changes, and asset SHA-256 diffs.",
                  },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "get_ticket_attachments",
                  "`ticketKey`, `includeExtractedText`",
                  {
                    vi: "Trả đường dẫn file ảnh/spec cục bộ tuyệt đối + nội dung text đã bóc tách (tối đa 12,000 ký tự/file).",
                    en: "Returns local disk paths for cached images/specs (no videos) and extracted spec text.",
                  },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "save_local_note",
                  "`ticketKey`, `localStatus`, `isPushed`, `isFeedback`, `feedbackNote`, `addBranch`, `replaceBranch`, `removeBranch`, `addSession`, `removeSessionId`, `aiSummaryMd`, `notedAppend`",
                  {
                    vi: "Cập nhật trạng thái, thêm nhánh hoặc đổi nhánh mới (`replaceBranch: { oldName, newName, pushed }` khi cherry-pick/hotfix để giữ tên cũ gạch đỏ và chỉ giữ `newName` làm nhánh hiệu lực), Session ID/Name, AI Summary và nối thêm vào `Noted`. Ghi history `actor='mcp'` và **không bao giờ đụng `Rootcause & Solution`**.",
                    en: "Updates status, adds/replaces branches (`replaceBranch: { oldName, newName, pushed }` keeps old name struck-through while promoting `newName` as active), sessions, `aiSummaryMd`, and `Noted`. Logs `actor='mcp'` and **never overwrites `Rootcause & Solution`**.",
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "history-actors",
        title: { vi: "Quy tắc MCP Chỉ Ghi Khi Được Nhắc & Phân biệt History", en: "Explicit Write Rules & Actor History Attribution" },
        blocks: [
          {
            type: "callout",
            variant: "tip",
            title: { vi: "MCP mặc định chỉ đọc - Chỉ cập nhật ticket khi bạn yêu cầu", en: "Read-Only by Default - Mutates Only on Explicit Request" },
            body: {
              vi: "Server MCP gửi ngầm rule chuẩn qua trường `instructions` trong giao thức MCP `initialize` khi AI Agent kết nối (giữ giao diện `/mcp` gọn sạch): **AI chỉ tự do đọc/tìm ticket, tuyệt đối không tự ý đổi status hay sửa `AI Summary` nếu bạn chưa yêu cầu.**",
              en: "The MCP server negotiates workflow guardrails internally over MCP `initialize.instructions` (keeping `/mcp` clean): **AI queries tickets freely, and only calls `save_local_note` when you explicitly ask to update status, branches, sessions, AI Summary, or Noted.**",
            },
          },
          {
            type: "table",
            headers: [
              { vi: "Actor Badge", en: "Actor Badge" },
              { vi: "Nguồn phát sinh", en: "Triggered By" },
              { vi: "Hành động được ghi (Max 100/ticket)", en: "Recorded Events (Capped at 100/ticket)" },
            ],
            rows: [
              {
                monoFirst: true,
                cells: [
                  "USER",
                  { vi: "Thao tác tay trực tiếp trên giao diện Web UI.", en: "Manual edits inside the Web UI." },
                  { vi: "Đổi status, mark/unmark push, Feedback, sửa Noted, Rootcause, Branches, Sessions.", en: "Status changes, Push/Feedback toggles, Branches, Sessions, Noted, Rootcause." },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "MCP",
                  { vi: "Codex CLI, Antigravity hoặc Claude gọi tool `save_local_note`.", en: "AI agents calling `save_local_note` over MCP." },
                  { vi: "Ghi rõ agent đổi status, gắn branch, gắn session hay viết AI Summary; đồng thời log Audit Trail.", en: "Records status/branch/session/AI Summary mutations plus MCP Audit Trail metrics." },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "EXTENSION / SYSTEM",
                  { vi: "Chrome Extension Save/Refresh Jira hoặc Backup JSON Restore.", en: "Chrome Extension captures or JSON Backup restore." },
                  { vi: "Ghi mốc `SNAPSHOT` mới mỗi khi Jira có thay đổi thực tế hoặc khi restore vault.", en: "Records new `SNAPSHOT` captures or lossless vault restore events." },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: "backup-and-troubleshooting",
    category: { vi: "MCP Bridge & Tham khảo", en: "MCP & Reference" },
    contentType: "Troubleshooting",
    icon: "archive",
    badge: "Ref",
    title: {
      vi: "Backup JSON Nguyên trạng, FTS5 Search, Phím tắt & Xử lý sự cố",
      en: "Lossless JSON Backup, FTS5 Search, Shortcuts & Troubleshooting",
    },
    navLabel: { vi: "Backup JSON, Phím tắt & FAQ", en: "JSON Backup, Shortcuts & FAQ" },
    tldr: {
      vi: "Hướng dẫn sao lưu/khôi phục toàn bộ kho kèm workflow & ghi chú bằng **Backup JSON**, cú pháp tìm kiếm **FTS5**, bảng phím tắt nhanh và cách xử lý các tình huống thường gặp.",
      en: "How to export/restore complete ticket & `localNotes` state via **Backup JSON**, query syntax tips for **FTS5**, keyboard shortcuts, and quick troubleshooting.",
    },
    keywords: ["backup", "json", "import", "xml", "html", "fts5", "shortcut", "faq", "troubleshooting"],
    sections: [
      {
        id: "lossless-backup",
        title: { vi: "Backup JSON & Import Khôi phục Nguyên trạng", en: "Lossless JSON Backup & Import Restore" },
        blocks: [
          {
            type: "steps",
            steps: [
              {
                title: { vi: "Xuất toàn bộ vault qua nút Backup JSON", en: "Export complete vault with Backup JSON" },
                body: {
                  vi: "Bấm nút **Backup JSON** trên header để tải `jira-vault-backup.json` (hỗ trợ tới `5,000` ticket đã sync kèm mảng `localNotes` đầy đủ: Status, Push, Feedback, Branches, Chat Sessions, AI Summary, Noted & Rootcause).",
                  en: "Click **Backup JSON** in the header to download `jira-vault-backup.json` (up to `5,000` synced tickets plus complete `localNotes`).",
                },
              },
              {
                title: { vi: "Khôi phục sang máy khác qua Import / Nhập tay", en: "Restore onto another machine via Import / Manual" },
                body: {
                  vi: "Mở **Import / Nhập tay** -> tab **Official Jira XML / HTML / JSON Backup** -> chọn `Jira Controller Backup JSON (.json)`. Hệ thống nạp lại cả ticket lẫn toàn bộ trạng thái local workflow trước đây.",
                  en: "Open **Import / Manual** -> **Official Jira XML / HTML / JSON Backup** -> pick `.json` backup to restore tickets and all local workflow states cleanly.",
                },
              },
            ],
          },
        ],
      },
      {
        id: "fts5-search",
        title: { vi: "Tìm kiếm đa trường (FTS5 + Metadata)", en: "Multi-Field Search (FTS5 + Metadata)" },
        blocks: [
          {
            type: "list",
            items: [
              {
                term: { vi: "Tìm theo mã ticket có dấu gạch ngang", en: "Hyphenated Ticket Keys" },
                desc: {
                  vi: "Nhập thẳng `PSD-50230` hoặc `50230` - parser tự escape ký tự đặc biệt an toàn cho `SQLite FTS5` nên không bao giờ lỗi cú pháp.",
                  en: "Type `PSD-50230` or `50230` directly - queries are safely quoted before hitting `SQLite FTS5`.",
                },
              },
              {
                term: { vi: "Tìm ngược theo Nhánh Git hoặc Chat Session", en: "Reverse Lookup by Branch or Chat Session" },
                desc: {
                  vi: "Dán tên nhánh `feat/PSD-50230-bonus-modal` hoặc Session ID `sess-codex-...` / tên đoạn chat vào Sidebar, Dashboard hoặc `search_tickets` để tìm ra ticket sở hữu.",
                  en: "Paste a branch name `feat/PSD-50230-bonus-modal` or Chat Session ID/Name anywhere to locate the linked ticket immediately.",
                },
              },
            ],
          },
        ],
      },
      {
        id: "shortcuts-ref",
        title: { vi: "Bảng Phím tắt Nhanh", en: "Keyboard Shortcuts" },
        blocks: [
          {
            type: "shortcuts",
            items: [
              {
                scope: { vi: "Jira Tab", en: "Jira Tab" },
                action: { vi: "Lưu hoặc Refresh ticket hiện tại vào kho offline", en: "Save / Refresh current Jira issue offline" },
                keys: ["Alt", "Shift", "S"],
              },
              {
                scope: { vi: "Docs Portal", en: "Docs Portal" },
                action: { vi: "Mở ô tìm kiếm tài liệu nhanh toàn trang", en: "Open quick documentation search modal" },
                keys: ["Ctrl", "K"],
              },
              {
                scope: { vi: "Docs Portal", en: "Docs Portal" },
                action: { vi: "Mở nhanh ô tìm kiếm khi không focus input", en: "Quick focus docs search outside inputs" },
                keys: ["/"],
              },
              {
                scope: { vi: "Modals / Search", en: "Modals / Search" },
                action: { vi: "Di chuyển lên xuống & mở kết quả / Đóng popup", en: "Navigate hits & open result / Dismiss dialog" },
                keys: ["↑", "↓", "Enter", "Esc"],
              },
            ],
          },
        ],
      },
      {
        id: "troubleshooting",
        title: { vi: "Xử lý các tình huống thường gặp", en: "Troubleshooting FAQ" },
        blocks: [
          {
            type: "accordion",
            items: [
              {
                id: "faq-extension-required",
                summary: {
                  vi: "Vì sao giao diện báo `Chưa kết nối Extension` hoặc không Refresh được ticket mới từ Jira?",
                  en: "Why does the UI warn `Extension Not Connected` or why can't tickets auto-refresh from live Jira?",
                },
                body: {
                  vi: "Vì Jira Controller không dùng Jira API Token nên **bắt buộc phải cài Chrome/Edge Extension** (Load unpacked thư mục `extension/`) thì mới bấm **Save Offline** (`Alt+Shift+S`) hoặc **Refresh** kéo dữ liệu mới từ Jira được. Giao diện web tự kiểm tra Extension qua thanh thông báo nằm dưới Header; khi bạn cài xong và chuyển lại tab (hoặc bấm **Kiểm tra lại**), badge sẽ tự chuyển sang xanh **Đã kết nối Extension**. Nếu chưa muốn cài ngay, bạn có thể tick **Không nhắc lại nữa** trên popup và dùng Import XML/JSON thủ công.",
                  en: "Since Jira Controller never stores Jira API tokens, the Chrome/Edge Extension (`extension/` Load unpacked) is required to capture specs, comments, and refreshes from live Jira. The banner beneath the top header detects the active Extension automatically and turns green once loaded.",
                },
              },
              {
                id: "faq-push-disabled",
                summary: {
                  vi: "Vì sao nút `Đánh dấu đã push` không hiện hoặc không đổi được về `OPEN`?",
                  en: "Why is `Mark Pushed` hidden or why can't I switch back to `OPEN`?",
                },
                body: {
                  vi: "Theo quy tắc khóa workflow: nút **Đánh dấu đã push** chỉ xuất hiện khi trạng thái ticket là `DONE`. Khi đã mark push, status bị khóa ở `DONE` để tránh nhầm nhánh đã đẩy; hãy bấm **Hoàn tác (Chưa push)** trước rồi đổi status bình thường.",
                  en: "`Mark Pushed` requires status `DONE`. Once marked pushed, status locks to `DONE` until you click **Undo (Not Pushed)**.",
                },
              },
              {
                id: "faq-feedback-hidden",
                summary: {
                  vi: "Tại sao bấm `Đánh dấu đã Feedback` xong lại mất hàng nút Status & Push?",
                  en: "Where did Status and Push controls go after marking Feedback?",
                },
                body: {
                  vi: "Ticket đã Feedback nghĩa là bạn dừng xử lý trực tiếp hoặc đã fix ké vào ticket khác, nên thanh workflow ẩn Status & Push để bảng Dashboard/Sidebar hiển thị nhãn `FEEDBACK` sạch sẽ. Bấm **Hủy đánh dấu Feedback** bất kỳ lúc nào để khôi phục status cũ.",
                  en: "Feedback tickets isolate status & push buttons intentionally so trackers highlight `FEEDBACK`. Click **Undo Feedback** anytime to restore the previous workflow state.",
                },
              },
              {
                id: "faq-same-img-name",
                summary: {
                  vi: "Bên Jira sửa ảnh dán đính kèm trùng tên `screenshot.png` thì bấm Refresh có cập nhật không?",
                  en: "If Jira replaces an inline image while keeping the same filename `screenshot.png`, does Refresh update it?",
                },
                body: {
                  vi: "Có! Pipeline ingest tính mã băm `SHA-256` trên từng byte ảnh nhận về từ Extension và so sánh với revision trước, nên ảnh mới vẫn được cache và ghi vào Diff.",
                  en: "Yes! Ingestion hashes raw bytes via `SHA-256` and compares against the prior revision, so modified bytes create a fresh diff cleanly.",
                },
              },
            ],
          },
        ],
      },
    ],
  },
];
