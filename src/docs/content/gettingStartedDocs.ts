import type { DocPage } from "../types.ts";

export const GETTING_STARTED_PAGES: DocPage[] = [
  {
    slug: "overview",
    category: { vi: "Bắt đầu & Kiến trúc", en: "Getting Started" },
    contentType: "Conceptual",
    icon: "book",
    badge: "Start",
    title: {
      vi: "Tổng quan Jira Controller: Kho Jira Offline, Dashboard & MCP Bridge",
      en: "Overview of Jira Controller: Offline Vault, Dashboard & MCP Bridge",
    },
    navLabel: { vi: "Tổng quan hệ thống", en: "Architecture Overview" },
    tldr: {
      vi: "Jira Controller biến toàn bộ ticket Jira, hình ảnh dán trong Spec/Comment, lịch sử thay đổi và ngữ cảnh dev (Git branches, AI Chat Sessions, AI Summary) thành kho SQLite offline siêu nhanh dưới `127.0.0.1` - 0% Docker/Podman, 0% API Token và kết nối thẳng vào Codex CLI, Antigravity & Claude qua MCP.",
      en: "Jira Controller turns Jira issues, inline pasted screenshots, revision diffs, and developer workflow context (Git branches, AI Chat Sessions, AI Summaries) into a local-first SQLite vault at `127.0.0.1` - zero Docker/Podman, zero API token, natively wired to Codex CLI, Antigravity & Claude over MCP.",
    },
    keywords: [
      "overview",
      "tong quan",
      "architecture",
      "sqlite",
      "fts5",
      "sse",
      "docker",
      "podman",
      "infinite scroll",
    ],
    sections: [
      {
        id: "module-map",
        title: {
          vi: "Toàn cảnh các module chính",
          en: "Platform Modules at a Glance",
        },
        summary: {
          vi: "Chọn bất kỳ thẻ bên dưới để đi thẳng vào tài liệu chi tiết của module tương ứng.",
          en: "Click any card below to jump directly to detailed module documentation.",
        },
        blocks: [
          {
            type: "cardGrid",
            cards: [
              {
                icon: "puzzle",
                badge: "Chrome MV3",
                slug: "extension",
                title: { vi: "Web Clipper Extension", en: "Web Clipper Extension" },
                desc: {
                  vi: "Bấm Save Offline (Alt+Shift+S) trực tiếp trên tab Jira đang đăng nhập. Auto-pair, bung comment ẩn, kéo ảnh, bỏ qua video.",
                  en: "Press Save Offline (Alt+Shift+S) on any open Jira issue. Auto-pairs, expands nested comments, caches images, skips videos.",
                },
              },
              {
                icon: "dashboard",
                badge: "/dashboard",
                slug: "dashboard",
                title: { vi: "Dashboard & Trace Ngày", en: "Dashboard & Date Trace" },
                desc: {
                  vi: "Lọc Từ/Đến ngày độc lập, trace trạng thái quá khứ kèm badge màu Hiện tại, ẩn/hiện cột, KPI realtime & Infinite Scroll.",
                  en: "Independent From/To date picker, Time-Travel status badges, toggleable columns, SQL KPIs & Infinite Scroll.",
                },
              },
              {
                icon: "flag",
                badge: "Locks",
                slug: "workflow-notes",
                title: { vi: "Status, Push & Feedback", en: "Status, Push & Feedback" },
                desc: {
                  vi: "Khóa an toàn OPEN/IN PROGRESS/DONE <-> Đã push và tách luồng Feedback không mất dấu vết release.",
                  en: "Enforced OPEN/IN PROGRESS/DONE <-> Push lock and Feedback workflow isolation.",
                },
              },
              {
                icon: "sparkles",
                badge: "AI Context",
                slug: "workflow-notes",
                anchor: "ai-summary-sessions",
                title: { vi: "Branches, Sessions & Summary", en: "Branches, Sessions & Summary" },
                desc: {
                  vi: "Gắn 1-N nhánh Git, cặp Chat Session (Name + ID), AI Ticket Summary dài hạn, Noted và Rootcause & Solution.",
                  en: "Link 1-to-many Git branches, Chat Sessions (Name + ID), MCP AI Summaries, Noted & manual Rootcause.",
                },
              },
              {
                icon: "git-compare",
                badge: "Diff & Graph",
                slug: "diff-graph-media",
                title: { vi: "Snapshot Diff & Graph", en: "Snapshot Diff & Graph" },
                desc: {
                  vi: "So sánh từng dòng Description, comment sửa ngầm/xóa, SHA-256 ảnh theo mốc DD/MM/YYYY HH:mm:ss & sơ đồ STUB.",
                  en: "Compare Description lines, silently edited/deleted comments, SHA-256 asset byte changes & STUB graph.",
                },
              },
              {
                icon: "bot",
                badge: "7 Tools",
                slug: "mcp-bridge",
                title: { vi: "Safe Local MCP Bridge", en: "Safe Local MCP Bridge" },
                desc: {
                  vi: "Cấp 7 MCP tools dưới 5ms kèm built-in Playbook instructions cho Codex CLI, Antigravity & Claude Code.",
                  en: "Exposes 7 sub-5ms offline tools plus automatic Playbook instructions for Codex CLI, Antigravity & Claude.",
                },
              },
            ],
          },
        ],
      },
      {
        id: "local-first-design",
        title: {
          vi: "Kiến trúc Local-First (0% Docker / 0% Cloud trung gian)",
          en: "Local-First Architecture (Zero Docker / Zero Cloud Proxy)",
        },
        blocks: [
          {
            type: "callout",
            variant: "info",
            title: {
              vi: "Tại sao phù hợp cả trên máy bị khóa quyền Administrator?",
              en: "Why this runs cleanly even on restricted machines",
            },
            body: {
              vi: "Không cần Jira API Token, không cần Atlassian Rovo AI, không cần cài Docker/Podman hay cấp quyền Administrator. Jira Controller chạy thuần trên tiến trình Node.js 22.5+ (`node:sqlite` WAL + FTS5) hoặc Bun, lắng nghe duy nhất tại `127.0.0.1:4590`, đọc trực tiếp DOM trang Jira bạn đã mở hợp lệ trên Chrome.",
              en: "Zero Jira API tokens, zero Rovo AI dependency, zero Docker/Podman, and zero Admin elevation required. Jira Controller runs natively on Node.js 22.5+ (`node:sqlite` WAL + FTS5) or Bun, binds strictly to `127.0.0.1:4590`, and reads only pages you intentionally clip in Chrome.",
            },
          },
          {
            type: "code",
            lang: "text",
            title: { vi: "Luồng dữ liệu End-to-End", en: "End-to-End Data Flow" },
            code: [
              "[Jira Cloud/Server Tab in Chrome]",
              "   └─(Click Save / Alt+Shift+S)──▶ [Extension MV3: expand comments, grab inline images, skip videos]",
              "                                          │  POST /api/ingest (auto-paired x-jira-controller-key)",
              "                                          ▼",
              "[Node 22.5+ / Bun Server on 127.0.0.1:4590]",
              "   ├──▶ .data/jira-vault.sqlite    (WAL + FTS5 + Normalized Graph + Workflow + 100-cap History)",
              "   ├──▶ .data/attachments/<sha256> (Content-addressed Images & .docx/.xlsx/.pdf/.json specs)",
              "   └──▶ GET /api/events (SSE)      (Realtime sync across Chrome, Edge & open tabs)",
              "                                          ▲",
              "[Codex CLI / Antigravity / Claude] ───────┘  stdio JSON-RPC (bin/mcp.mjs, <5ms query + Audit Log)",
            ].join("\n"),
          },
          {
            type: "table",
            headers: [
              { vi: "Cơ chế", en: "Mechanism" },
              { vi: "Cách hoạt động", en: "How it works" },
              { vi: "Lợi ích thực tế", en: "Practical Benefit" },
            ],
            rows: [
              {
                monoFirst: true,
                cells: [
                  "Normalized Nodes",
                  {
                    vi: "Mỗi mã ticket chỉ lưu 1 bản ghi duy nhất (`synced` hoặc `stub`).",
                    en: "Each ticket key exists once in `tickets` (`synced` vs `stub`).",
                  },
                  {
                    vi: "`PSD-123` và `PSD-456` cùng link `PSD-789` -> chỉ crawl `PSD-789` 1 lần, không nhân bản DB.",
                    en: "Cross-referenced tickets share a single node; clipping once upgrades all inbound links.",
                  },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "Infinite Scroll + CV",
                  {
                    vi: "Tải từng cụm `limit=20..25&offset=...` kết hợp `IntersectionObserver` và `content-visibility: auto`.",
                    en: "Paged `limit/offset` chunks + `IntersectionObserver` sentinels + CSS `content-visibility: auto`.",
                  },
                  {
                    vi: "Sidebar, Dashboard, Comments, History & Audit mượt kể cả khi kho có hàng nghìn ticket.",
                    en: "Sidebar, Dashboard, Comments, History & Audit stay snappy across thousands of tickets.",
                  },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "Live Cross-Browser",
                  {
                    vi: "Mọi tab trên Chrome/Edge đều nghe SSE `/api/events` và đọc cùng file `.data/jira-vault.sqlite`.",
                    en: "All local browser windows listen to `/api/events` SSE backed by one SQLite WAL file.",
                  },
                  {
                    vi: "Đổi Status/Theme/Lang hay clip ticket ở trình duyệt A -> trình duyệt B tự cập nhật ngay.",
                    en: "Status edits, theme/lang toggles, or new clips propagate instantaneously across browsers.",
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: "installation",
    category: { vi: "Bắt đầu & Kiến trúc", en: "Getting Started" },
    contentType: "How-to",
    icon: "rocket",
    badge: "Win11",
    title: {
      vi: "Khởi chạy Zero-Admin & Tự dò Runtime (Windows / macOS / Linux)",
      en: "Zero-Admin Setup & Automatic Runtime Discovery",
    },
    navLabel: { vi: "Khởi chạy Zero-Admin", en: "Zero-Admin Setup" },
    tldr: {
      vi: "Không cần Docker, không cần quyền Administrator và không cần sửa System `PATH`. Click đúp `start-jira.bat` trên Windows (hoặc `./start-jira.sh` trên Git Bash/macOS/Linux) để tự nhận Node.js 22.5+ / Bun hoặc tải Node LTS portable cục bộ vào `.runtime/node/`.",
      en: "Zero Docker, zero Administrator rights, and zero system `PATH` edits. Double-click `start-jira.bat` on Windows (or run `./start-jira.sh`) to auto-discover Node.js 22.5+ / Bun or unpack portable Node LTS into `.runtime/node/`.",
    },
    keywords: ["install", "setup", "start-jira.bat", "start-jira.sh", "node", "bun", "portable", "admin", "win11"],
    sections: [
      {
        id: "quick-launch",
        title: { vi: "3 bước khởi chạy lần đầu", en: "First Launch in 3 Steps" },
        blocks: [
          {
            type: "steps",
            steps: [
              {
                title: { vi: "Cài dependencies một lần", en: "Install dependencies once" },
                body: {
                  vi: "Chạy trong thư mục `jira-controller` bằng `bun install` (hoặc `yarn install` / `npm install`). Build sẵn giao diện và Extension bundle bằng `yarn build` (hoặc `bun run build:bun`).",
                  en: "Run `bun install` (or `yarn install` / `npm install`) inside `jira-controller`, then compile the UI & Extension bundle with `yarn build`.",
                },
                code: { lang: "powershell", value: "cd jira-controller\nbun install\nyarn build" },
              },
              {
                title: { vi: "Mở server tại 127.0.0.1:4590", en: "Start local server on 127.0.0.1:4590" },
                body: {
                  vi: "Double-click `start-jira.bat` hoặc chạy `yarn start`. Server tự mở trình duyệt tới `http://127.0.0.1:4590`.",
                  en: "Double-click `start-jira.bat` or run `yarn start`. Your browser opens automatically at `http://127.0.0.1:4590`.",
                },
              },
              {
                title: { vi: "Cài Extension & Kết nối AI", en: "Load Extension & Connect AI" },
                body: {
                  vi: "Nạp thư mục `extension/` vào `chrome://extensions` (bắt buộc nếu muốn Save Offline & Refresh cập nhật ticket trực tiếp từ Jira). Sau đó mở **MCP Bridge** (`/mcp`) trên thanh Header để copy cấu hình cho Codex / Antigravity / Claude.",
                  en: "Load `extension/` in `chrome://extensions` (required to Save Offline & Refresh live updates from Jira), then open **MCP Bridge** (`/mcp`) from the top header to copy snippets for Codex / Antigravity / Claude.",
                },
              },
            ],
          },
          {
            type: "codeTabs",
            caption: {
              vi: "Chọn cách khởi chạy hoặc kiểm tra phù hợp với môi trường của bạn.",
              en: "Pick the launch or verification command for your shell.",
            },
            tabs: [
              {
                id: "win-bat",
                label: "Windows (No Admin)",
                lang: "bat",
                code: "start-jira.bat\n# Hoac chay lenh:\nnode bin/serve.mjs --open",
              },
              {
                id: "posix-sh",
                label: "Git Bash / macOS / Linux",
                lang: "bash",
                code: "./start-jira.sh\n# Hoac build + start:\nyarn build && yarn start",
              },
              {
                id: "verify",
                label: "Verify Release Gate",
                lang: "powershell",
                code: "bun run typecheck\nbun run build:bun\nnode scripts/verify-all.mjs",
              },
            ],
          },
        ],
      },
      {
        id: "runtime-fallback",
        title: { vi: "Cơ chế Portable Node.js khi máy bị khóa PATH", en: "Portable Node.js Fallback Mechanism" },
        blocks: [
          {
            type: "accordion",
            items: [
              {
                id: "acc-runtime-order",
                summary: {
                  vi: "`start-jira.bat` tìm Node/Bun theo thứ tự nào?",
                  en: "How does `start-jira.bat` resolve a compatible runtime?",
                },
                body: {
                  vi: "Script quét lần lượt: (1) `.runtime\\node\\node.exe` cục bộ -> (2) `%USERPROFILE%\\.bun\\bin\\bun.exe` -> (3) `where node` qua `scripts/runtime-resolver.mjs --print-best` -> (4) Nếu thiếu Node `>= 22.5`, tự tải Node.js `v22.14.0` zip vào `.runtime\\node\\` bằng `curl.exe` + `tar.exe` hoàn toàn không cần Admin.",
                  en: "It scans: (1) repo-local `.runtime\\node\\node.exe` -> (2) `%USERPROFILE%\\.bun\\bin\\bun.exe` -> (3) `where node` validated by `scripts/runtime-resolver.mjs --print-best` -> (4) downloads portable Node.js `v22.14.0` zip via built-in `curl.exe` + `tar.exe` into `.runtime\\node\\` with zero Admin prompts.",
                },
              },
              {
                id: "acc-build-output",
                summary: {
                  vi: "Dữ liệu & build artifacts nằm ở đâu?",
                  en: "Where do database files and built bundles live?",
                },
                body: {
                  vi: "`dist/` chứa web UI đã biên dịch, `extension/` chứa các file runtime của Chrome Extension (`background.js`, `content.js`, `vaultBridge.js`, `popup.js`, `icons/`), còn toàn bộ dữ liệu cá nhân nằm gọn trong `.data/jira-vault.sqlite` và `.data/attachments/`.",
                  en: "`dist/` holds the compiled web app, `extension/` holds compiled Chrome Extension scripts & icons (`background.js`, `content.js`, `vaultBridge.js`, `popup.js`, `icons/`), and all user vault state lives inside `.data/jira-vault.sqlite` and `.data/attachments/`.",
                },
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: "extension",
    category: { vi: "Bắt đầu & Kiến trúc", en: "Getting Started" },
    contentType: "How-to",
    icon: "puzzle",
    badge: "MV3",
    title: {
      vi: "Chrome / Edge Extension: Chụp Ticket Không Cần Token",
      en: "Chrome / Edge Extension: Zero-Token Capture",
    },
    navLabel: { vi: "Chrome / Edge Extension", en: "Chrome / Edge Extension" },
    tldr: {
      vi: "**Cài Extension là bắt buộc nếu muốn bấm Save Offline & Refresh cập nhật ticket mới trực tiếp từ Jira** (nếu thiếu Extension, thanh trạng thái ngay dưới Header sẽ cảnh báo và bạn chỉ có thể xem/import XML-JSON thủ công). Extension tự động Auto-Pair, hỗ trợ bấm **Save Offline** (`Alt+Shift+S`) hoặc bật tùy chọn **Auto-Clip 2s (mặc định Tắt)**, tự bung comment/sub-reply ẩn, lưu ảnh dán inline và bỏ qua 100% video nặng.",
      en: "**Installing the Extension is required to Save Offline or Refresh live Jira updates** (without it, the header strip warns cleanly and only manual XML/JSON import works). The Extension auto-pairs automatically, captures on **Save Offline** (`Alt+Shift+S`) or optional **Auto-Clip 2s (default OFF)**, expands hidden replies, caches inline images, and strictly skips video files.",
    },
    keywords: ["extension", "chrome", "edge", "pairing", "Alt+Shift+S", "video", "inline image", "refresh", "auto-clip"],
    sections: [
      {
        id: "ext-setup",
        title: { vi: "Cài Load Unpacked, Auto-Pair & Phát hiện trực tiếp trên Web UI", en: "Load Unpacked, Auto-Pair & Live Web UI Detection" },
        blocks: [
          {
            type: "callout",
            variant: "warning",
            title: {
              vi: "Bắt buộc cài Extension để Save Offline & Refresh dữ liệu từ Jira thật",
              en: "Extension Required for Live Jira Capture & Snapshot Refresh",
            },
            body: {
              vi: "Vì `jira-controller` không lưu Jira API Token cá nhân, mọi thao tác lấy mới hoặc **Refresh** Spec/Comment/Ảnh dán từ Jira thật đều đi qua Extension trên trình duyệt của bạn. Giao diện chính có **thanh trạng thái nằm ngay dưới Header (trên hàng Tab)** tự kiểm tra kết nối và đối chiếu phiên bản (`manifest.json` + build checksum): chưa cài sẽ báo cảnh báo cài đặt (`missing`), đã cài nhưng khác bản mới trên kho sẽ báo nhắc vào `chrome://extensions` bấm **Reload** (`outdated`), còn khớp bản mới sẽ hiện badge xanh **Đã kết nối Extension**.",
              en: "Because `jira-controller` stores zero Jira API tokens, clipping new issues or **Refreshing** updates from live Jira requires the Chrome/Edge Extension. The banner below the Header compares Extension `version` & build checksum: showing a missing warning if absent, an **Extension Update / Reload** prompt when your loaded Extension lags behind the workspace build, or a green **Extension Connected** badge when synced.",
            },
          },
          {
            type: "callout",
            variant: "tip",
            title: {
              vi: "Không cần copy/paste Local Pairing Key thủ công",
              en: "Zero Manual Pairing Key Pasting Needed",
            },
            body: {
              vi: "Khi bạn mở popup Extension hoặc bấm **Save Offline** trên Jira, Extension tự gọi `/api/system/pairing-key` từ loopback nội bộ `127.0.0.1:4590` để tự xác thực mượt mà không cần thao tác copy key thủ công.",
              en: "Clicking the popup or pressing **Save Offline** automatically negotiates the loopback key with `127.0.0.1:4590` seamlessly without any manual key copy.",
            },
          },
          {
            type: "steps",
            steps: [
              {
                title: { vi: "Mở trang Extensions & bật Developer mode", en: "Open Extensions & enable Developer mode" },
                body: {
                  vi: "Truy cập `chrome://extensions` (Chrome) hoặc `edge://extensions` (Edge), gạt công tắc **Developer mode** ở góc trên.",
                  en: "Visit `chrome://extensions` or `edge://extensions` and toggle **Developer mode** ON.",
                },
              },
              {
                title: { vi: "Chọn Load unpacked -> thư mục extension/", en: "Click Load unpacked -> select extension/" },
                body: {
                  vi: "Trỏ đúng tới thư mục `<repo>/extension` (đã có sẵn `manifest.json`, `popup.html`, `background.js`, `content.js`, `vaultBridge.js`, `popup.js` và `icons/`). Pin icon Jira Controller lên thanh công cụ nếu muốn dùng nhanh.",
                  en: "Select `<repo>/extension` containing `manifest.json`, `popup.html`, compiled `.js` bundles, and `icons/`. Pin the icon if desired.",
                },
              },
              {
                title: { vi: "Mở ticket Jira & bấm Save Offline (hoặc bật Auto-Clip 2s tùy chọn)", en: "Open any Jira issue & press Save Offline (or optional 2s Auto-Clip)" },
                body: {
                  vi: "Hỗ trợ mọi URL dạng `/browse/KEY-123`, board `?selectedIssue=KEY-123`, hoặc `/issues/`. Mặc định Extension **không tự crawl khi chỉ lướt xem**: hãy bấm nút nổi **Save Offline / Refresh**, nhấn [[Alt+Shift+S]], hoặc bật công tắc **Auto-Clip on Jira open (2s)** (mặc định **TẮT**) trong popup icon Extension nếu muốn tự lưu sau 2 giây mở ticket.",
                  en: "Supports `/browse/KEY-123`, board `?selectedIssue=KEY-123`, and `/issues/`. By default Extension does **not** crawl while browsing: click **Save Offline / Refresh**, press [[Alt+Shift+S]], or toggle **Auto-Clip on Jira open (2s)** (**OFF** by default) inside the Extension popup.",
                },
              },
            ],
          },
        ],
      },
      {
        id: "inline-media",
        title: { vi: "Ảnh dán trong Spec/Comment & Chính sách Bỏ qua Video", en: "Inline Pasted Images, Byte Diff & Video-Skip Policy" },
        blocks: [
          {
            type: "table",
            headers: [
              { vi: "Loại nội dung", en: "Asset Type" },
              { vi: "Hành vi Extension & Vault", en: "Capture & Vault Behavior" },
              { vi: "Khi bị sửa trên Jira", en: "When Updated on Jira" },
            ],
            rows: [
              {
                monoFirst: true,
                cells: [
                  "Inline Image (Spec & Comment)",
                  {
                    vi: "Tải binary ảnh (`.png`, `.jpg`, `.webp`, `.svg`), lưu theo `SHA-256` và render trực tiếp trong Spec/Comment kèm zoom Lightbox.",
                    en: "Downloads image bytes, deduplicates by `SHA-256`, and renders inline inside Spec/Comments with click-to-zoom Lightbox.",
                  },
                  {
                    vi: "Dù giữ nguyên tên `image.png`, đổi nội dung byte sẽ ra `SHA-256` mới -> tạo revision diff rõ ràng!",
                    en: "Even if filename stays `image.png`, changed bytes yield a new `SHA-256` hash -> logged cleanly in Diff!",
                  },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "Spec Docs (.pdf/.docx/.xlsx/.json)",
                  {
                    vi: "Lưu file gốc vào `.data/attachments/`, đồng thời trích text bằng JS/`fflate` đưa vào SQLite `FTS5` để tìm kiếm & cấp cho AI.",
                    en: "Caches file in `.data/attachments/` and extracts searchable text into SQLite `FTS5` for instant search & MCP.",
                  },
                  {
                    vi: "Tự động re-index text mới vào FTS5 và đánh dấu file thay đổi trong Snapshot Diff.",
                    en: "Re-indexes updated text into FTS5 and flags attachment modification in Snapshot Diff.",
                  },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "Video (.mp4/.mov/.webm/.avi/.mkv)",
                  {
                    vi: "**Bỏ qua 100% binary**, không tải về máy, chỉ giữ metadata tên file + badge `Video đã bỏ qua` để tiết kiệm ổ đĩa.",
                    en: "**Strictly skips binary bytes**, storing only lightweight filename + size metadata badge.",
                  },
                  {
                    vi: "Nếu đổi tên file video mới đính kèm, metadata danh sách video cũng được cập nhật theo revision.",
                    en: "Filename metadata updates across revisions without downloading heavy media.",
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "crawl-protection",
        title: { vi: "Cam kết bảo toàn trạng thái & ghi chú cá nhân khi Refresh", en: "Strict Isolation of Local Workflow & Notes on Refresh" },
        blocks: [
          {
            type: "callout",
            variant: "warning",
            title: {
              vi: "Crawl / Refresh Jira KHÔNG BAO GIỜ ghi đè Local Workflow của bạn",
              en: "Re-crawling Jira NEVER overwrites your Local Status or Notes",
            },
            body: {
              vi: "Cột status thực trên Jira (`To Do`, `Feedback`, `UAT`, ...) chỉ hiển thị làm tham chiếu ở snapshot. Trạng thái làm việc local (`OPEN / IN PROGRESS / DONE`), cờ `Đã push`, `Feedback`, `Git Branches`, `AI Chat Sessions`, `AI Summary`, `Noted` và `Rootcause & Solution` nằm hoàn toàn ở bảng `local_notes` độc lập và luôn được giữ nguyên.",
              en: "Jira's remote status stays isolated in `ticket_snapshots`. Your `localStatus` (`OPEN / IN PROGRESS / DONE`), `isPushed`, `isFeedback`, `branches`, `chatSessions`, `aiSummaryMd`, `devNotesMd`, and `rootcauseSolutionMd` stay untouched inside `local_notes` across refreshes.",
            },
          },
        ],
      },
    ],
  },
];
