import type { DocPage } from "../types.ts";

export const WORKFLOW_PAGES: DocPage[] = [
  {
    slug: "dashboard",
    category: { vi: "Dashboard & Quy trình", en: "Dashboard & Workflow" },
    contentType: "How-to",
    icon: "dashboard",
    badge: "New",
    title: {
      vi: "Dashboard Quản lý & Trace Trạng thái Ticket Theo Ngày (/dashboard)",
      en: "Dashboard & Time-Travel Status Tracker (/dashboard)",
    },
    navLabel: { vi: "Dashboard & Trace Ngày", en: "Dashboard & Date Trace" },
    tldr: {
      vi: "Trang `/dashboard` toàn màn hình (không có sidebar che diện tích) giúp bạn lọc độc lập **Từ ngày / Đến ngày**, chọn nhiều trạng thái (`OPEN`, `IN PROGRESS`, `DONE`, `PUSHED`, `FEEDBACK`), trace trạng thái lịch sử tại ngày đó kèm badge màu **Hiện tại**, ẩn/hiện cột và cuộn Infinite Scroll cực nhẹ.",
      en: "Full-width `/dashboard` route offering independent **From / To** date filters, multi-select status pills (`OPEN`, `IN PROGRESS`, `DONE`, `PUSHED`, `FEEDBACK`), historical Time-Travel badges alongside color-coded **Now** states, toggleable columns, and server-side Infinite Scroll.",
    },
    keywords: ["dashboard", "date", "time travel", "filter", "hien tai", "columns", "infinite scroll", "kpi"],
    sections: [
      {
        id: "date-time-travel",
        title: { vi: "Bộ lọc Ngày độc lập & Time-Travel Status", en: "Independent Date Filters & Time-Travel Status" },
        summary: {
          vi: "Tái hiện chính xác ticket từng nằm ở trạng thái nào trong quá khứ dù hôm nay nó đã hoàn thành.",
          en: "Reconstruct which workflow state any ticket held on a past date even after it moved to DONE.",
        },
        blocks: [
          {
            type: "callout",
            variant: "info",
            title: { vi: "Ví dụ thực tế: Ngày 27 đang làm, Ngày 28 xong", en: "Real Example: IN PROGRESS Yesterday -> DONE Today" },
            body: {
              vi: "Giả sử ngày `27/11/2026` bạn (hoặc Codex MCP) chuyển `PSD-50230` sang `IN PROGRESS`, rồi sang `28/11/2026` chuyển tiếp sang `DONE`. Khi vào `/dashboard`, chọn `Từ ngày: 27/11/2026` - `Đến ngày: 27/11/2026` và tick `IN PROGRESS`: bảng **vẫn tìm ra `PSD-50230`** với badge vàng `IN PROGRESS`, ngay bên dưới có dòng `Hiện tại:` kèm badge xanh lá `DONE`!",
              en: "Suppose `PSD-50230` moved to `IN PROGRESS` on `27/11/2026` and finished as `DONE` on `28/11/2026`. Filtering `27/11/2026` with `IN PROGRESS` still finds `PSD-50230` showing amber `IN PROGRESS` plus a color-coded `Now: DONE` badge underneath.",
            },
          },
          {
            type: "list",
            items: [
              {
                term: { vi: "Từ ngày / Đến ngày độc lập", en: "Independent From / To Bounds" },
                desc: {
                  vi: "Có thể chỉ chọn `Từ ngày` (không cần `Đến ngày`), hoặc chỉ chọn `Đến ngày`, hoặc dùng các nút nhanh `Hôm nay`, `7d`, `30d`, `Tất cả ngày`.",
                  en: "Set either bound alone or combine both alongside quick presets (`Today`, `7d`, `30d`, `All Dates`).",
                },
              },
              {
                term: { vi: "Lọc nhiều trạng thái cùng lúc", en: "Multi-Status Filter Chips" },
                desc: {
                  vi: "Bật đồng thời `OPEN`, `IN PROGRESS`, `DONE`, `PUSHED`, `FEEDBACK` theo logic OR để tổng hợp báo cáo cuối tuần/sprint.",
                  en: "Toggle any combination of `OPEN`, `IN PROGRESS`, `DONE`, `PUSHED`, and `FEEDBACK` together.",
                },
              },
            ],
          },
        ],
      },
      {
        id: "columns-infinite",
        title: { vi: "Ẩn/Hiện Cột, Hover Open Tab mới & Infinite Scroll", en: "Column Visibility, Hover Links & Infinite Scroll" },
        blocks: [
          {
            type: "paragraph",
            text: {
              vi: "Mặc định Dashboard chỉ bật 3 cột tinh gọn (`Ticket`, `Summary`, `Workflow`) để dễ quét nhanh. Bạn có thể tick thêm `Branches`, `Sessions` (tách riêng Name dòng 1 / ID dòng 2 theo cặp) và `Crawl / Updated` - lựa chọn được lưu vào `localStorage`.",
              en: "By default Dashboard shows 3 focused columns (`Ticket`, `Summary`, `Workflow`). Toggle `Branches`, `Sessions` (paired Name + ID rows), and `Crawl / Updated` anytime - saved cleanly in `localStorage`.",
            },
          },
          {
            type: "list",
            items: [
              {
                term: { vi: "Bấm Ticket hoặc Summary mở New Tab", en: "New-Tab Click Navigation" },
                desc: {
                  vi: "Hover vào mã ticket hoặc tiêu đề sẽ hiện icon `ExternalLink` gọn nhẹ, click mở thẳng `/?ticket=KEY` ở tab mới để không mất bộ lọc Dashboard đang xem.",
                  en: "Hovering `Ticket` or `Summary` reveals an `ExternalLink` icon and opens `/?ticket=KEY` in a new tab without losing your Dashboard filters.",
                },
              },
              {
                term: { vi: "Infinite Scroll `20` dòng/lần + SQL KPI", en: "20-Row Infinite Scroll + Exact SQL KPIs" },
                desc: {
                  vi: "Bảng tải `20` dòng đầu từ `/api/tickets`, tự nối thêm khi cuộn chạm đáy (`IntersectionObserver`), và thanh KPI 6 ô phía trên được tính bằng SQL tổng hợp trực tiếp nên luôn chính xác với mọi quy mô kho.",
                  en: "Loads chunks of `20` rows via `offset`, appends automatically on bottom intersection, while KPI counters compute directly via a fast SQL aggregate query.",
                },
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: "workflow-notes",
    category: { vi: "Dashboard & Quy trình", en: "Dashboard & Workflow" },
    contentType: "Reference",
    icon: "flag",
    badge: "Locks",
    title: {
      vi: "Status Workflow, Khóa Push, Chế độ Feedback & AI Context",
      en: "Workflow Status, Push Lock, Feedback & AI Context",
    },
    navLabel: { vi: "Status, Feedback & AI Context", en: "Status, Feedback & AI Context" },
    tldr: {
      vi: "Quản lý vòng đời ticket gọn sạch bằng 3 trạng thái `OPEN` - `IN PROGRESS` - `DONE`, ràng buộc chặt nút **Đánh dấu đã push**, cơ chế **Feedback** cho ticket fix ké, gắn nhiều **Git Branches**, nhiều **AI Chat Sessions**, **AI Ticket Summary** và 2 ô ghi chú tách biệt (`Noted` vs `Rootcause & Solution`).",
      en: "Manage ticket lifecycle cleanly across `OPEN`, `IN PROGRESS`, and `DONE` with strict **Mark Pushed** guards, **Feedback** isolation for merged tickets, 1-N **Git Branches**, **AI Chat Sessions**, persistent **AI Summary**, and separated `Noted` vs manual `Rootcause & Solution`.",
    },
    keywords: ["status", "open", "in progress", "done", "push", "feedback", "branch", "session", "ai summary", "noted", "rootcause"],
    sections: [
      {
        id: "status-push-lock",
        title: { vi: "Ràng buộc Status & Xác nhận Đã Push Code", en: "Strict Status & Push Confirmation Rules" },
        blocks: [
          {
            type: "table",
            headers: [
              { vi: "Trạng thái / Cờ", en: "State / Flag" },
              { vi: "Điều kiện hợp lệ & Validate backend", en: "Validation Rules & Locks" },
              { vi: "Cách hoàn tác", en: "How to Revert" },
            ],
            rows: [
              {
                monoFirst: true,
                cells: [
                  "OPEN / IN PROGRESS / DONE",
                  {
                    vi: "Thay đổi tự do qua UI hoặc MCP `save_local_note` khi chưa mark Push và chưa bật Feedback.",
                    en: "Freely changeable via Web UI or MCP `save_local_note` when unpushed and not Feedback.",
                  },
                  { vi: "Chọn thẳng nút trạng thái khác.", en: "Click another status pill." },
                ],
              },
              {
                monoFirst: true,
                cells: [
                  "PUSHED (Đã push code)",
                  {
                    vi: "**Chỉ hiện và cho phép bật khi Status = DONE**. Khi đã bật Push, toàn bộ nút chuyển sang `OPEN` / `IN PROGRESS` bị khóa cứng ở cả UI lẫn API (`HTTP 400`).",
                    en: "**Visible & allowed only when Status = DONE**. Locks status transitions in both UI and API (`HTTP 400`).",
                  },
                  {
                    vi: "Bấm nút **Hoàn tác (Chưa push)** (hoặc `isPushed: false` qua MCP) để mở khóa lại status.",
                    en: "Click **Undo (Not Pushed)** (or MCP `isPushed: false`) to unlock status.",
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "feedback-mode",
        title: { vi: "Chế độ Đánh dấu Đã Feedback (Không làm nữa / Fix ké)", en: "Feedback Mode (Stopped / Fixed Under Another Ticket)" },
        blocks: [
          {
            type: "callout",
            variant: "important",
            title: { vi: "Tách biệt hoàn toàn với luồng Status / Push", en: "Completely Isolates Workflow & Push Controls" },
            body: {
              vi: "Khi bật **Đánh dấu đã Feedback**, các nút `OPEN / IN PROGRESS / DONE` và `Đã push` được ẩn đi ngay để tránh nhầm lẫn. Bạn có thể ghi note trace như `Fix ké chung vào #PSD-50230 (Release v2.14.1)` - hệ thống tự nhận diện mã `#KEY` thành nút bấm mở sang ticket chính (hoặc hiện popup mở Jira nếu ticket chính còn là `STUB`). Khi bấm **Hủy đánh dấu Feedback**, mọi trạng thái cũ trước đó được khôi phục nguyên vẹn.",
              en: "Enabling **Mark Feedback** hides Status and Push buttons while keeping a trace input (e.g. `Fixed in #PSD-50230`). Mentioned `#KEY` tokens turn into clickable jump chips. Clicking **Undo Feedback** restores your exact prior workflow state.",
            },
          },
        ],
      },
      {
        id: "ai-summary-sessions",
        title: { vi: "Branches, AI Chat Sessions, AI Summary, Noted & Rootcause", en: "Git Branches, Chat Sessions, AI Summary, Noted & Rootcause" },
        blocks: [
          {
            type: "list",
            items: [
              {
                term: { vi: "Git Branches (1-N nhánh/ticket + Đổi nhánh khi Rebase/Hotfix)", en: "Git Branches (1-N per ticket + Cherry-Pick/Hotfix Replace)" },
                desc: {
                  vi: "Gắn 1 hoặc nhiều nhánh git. Khi cần tạo MR mới (cherry-pick do rebase hoặc đổi flow sang hotfix), bấm nút **Update (cây bút)** trên chip nhánh (hoặc bảo AI gọi `replaceBranch` qua MCP): tên nhánh cũ hiện **gạch ngang nền đỏ** bên trái `->` **tên nhánh mới** bên phải. Nút **Copy** chỉ copy tên nhánh mới nhất và MCP chỉ lấy nhánh hiện hành.",
                  en: "Attach one or more branches. When cherry-picking/rebasing into a new MR or switching to a hotfix branch, click **Update (pencil)** (or let AI call `replaceBranch` over MCP): old name renders **struck-through on a red badge** `->` **active new branch**. **Copy** and MCP tools strictly return the latest active branch.",
                },
              },
              {
                term: { vi: "AI Chat Sessions (Name + ID cặp)", en: "AI Chat Sessions (Name + ID Pairs)" },
                desc: {
                  vi: "Lưu tên đoạn chat Codex/Antigravity (dòng 1) + Session ID (dòng 2) + nút Copy ID 1 chạm. Hữu ích khi muốn quay lại đúng thread chat cũ nắm logic hàm.",
                  en: "Store AI chat thread name + session ID with 1-click Copy ID and tool badge (`codex` / `antigravity`).",
                },
              },
              {
                term: { vi: "AI Ticket Summary (Ngữ cảnh dài hạn qua MCP)", en: "AI Ticket Summary (Long-Term Context via MCP)" },
                desc: {
                  vi: "Khi bạn yêu cầu Codex/AI cập nhật qua MCP (không tự ý chạy khi chưa nhắc), AI lưu bản tóm tắt kỹ thuật chi tiết kèm timestamp vào SQLite - **dù đoạn chat cũ bị xóa**, AI mới vẫn đọc trọn logic tại đây.",
                  en: "When explicitly asked, AI writes a technical summary (root cause, modified files, caveats + timestamp) into SQLite via MCP - **never mutated unprompted**, keeping full context even if old chat threads are deleted.",
                },
              },
              {
                term: { vi: "Noted vs Rootcause & Solution", en: "Noted vs Rootcause & Solution" },
                desc: {
                  vi: "**Noted** cho phép bạn nhập tay hoặc nhờ MCP (`notedAppend`) bổ sung khi cần, luôn bảo toàn khi Refresh Jira. **Rootcause & Solution** là ô **chỉ bạn tự nhập tay** (không bị Jira crawl hay MCP đè, không lẫn comment báo sếp) kèm nút **Copy Report**.",
                  en: "**Noted** supports manual edits or MCP `notedAppend` when requested, preserved across Jira refreshes. **Rootcause & Solution** is strictly manual (never overwritten by Jira or MCP) with a 1-click **Copy Report** button.",
                },
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: "diff-graph-media",
    category: { vi: "Dashboard & Quy trình", en: "Dashboard & Workflow" },
    contentType: "Reference",
    icon: "git-compare",
    title: {
      vi: "Snapshot Diff theo Giây, Sơ đồ Liên kết Graph & Kho File Đính kèm",
      en: "Timestamp Snapshot Diff, Relation Graph & Attachment Vault",
    },
    navLabel: { vi: "Snapshot Diff, Graph & Files", en: "Snapshot Diff, Graph & Files" },
    tldr: {
      vi: "Mỗi lần Refresh trên Jira mà nội dung thay đổi, hệ thống tạo một snapshot mới theo thời gian thực `DD/MM/YYYY HH:mm:ss`, tự động phân tích line diff Description, comment mới/sửa ngầm/bị xóa, liên kết `STUB` chưa crawl và thay đổi byte `SHA-256` trên file/ảnh.",
      en: "Whenever a Jira Refresh captures substantive changes, a new `DD/MM/YYYY HH:mm:ss` snapshot records Description line diffs, added/silently-edited/deleted comments, normalized `STUB` links, and byte-level `SHA-256` attachment modifications.",
    },
    keywords: ["diff", "snapshot", "graph", "stub", "relation", "attachment", "sha256", "lightbox", "docx", "xlsx"],
    sections: [
      {
        id: "snapshot-diff",
        title: { vi: "So sánh thay đổi giữa 2 mốc thời gian Refresh", en: "Comparing Refresh Snapshots by Timestamp" },
        blocks: [
          {
            type: "paragraph",
            text: {
              vi: "Thay vì ký hiệu `v1`/`v2` khó đối chiếu ngày giờ, bộ chọn trong tab **So sánh thay đổi** hiển thị rõ từng mốc `DD/MM/YYYY HH:mm:ss`. Nếu bạn bấm Refresh mà không có gì đổi ở Spec, Comment hay File byte thì **không tạo snapshot dư thừa**.",
              en: "Instead of cryptic `v1`/`v2` numbers, snapshot selectors display exact `DD/MM/YYYY HH:mm:ss` timestamps. Refreshing an unchanged issue reuses the latest snapshot cleanly.",
            },
          },
          {
            type: "list",
            items: [
              {
                term: { vi: "Description Markdown Diff", en: "Description Line Diff" },
                desc: {
                  vi: "Highlight xanh/đỏ chính xác từng dòng được BA/PM thêm, bớt hoặc chỉnh sửa.",
                  en: "Color-coded line-by-line additions and removals.",
                },
              },
              {
                term: { vi: "Comment Diff (Thêm / Sửa ngầm / Xóa)", en: "Comment Diff (Added / Edited / Deleted)" },
                desc: {
                  vi: "Phát hiện cả trường hợp ai đó sửa ngầm hoặc xóa bình luận cũ trên Jira mà không gửi mail thông báo.",
                  en: "Catches silently edited or deleted comments across Jira refreshes.",
                },
              },
              {
                term: { vi: "Thay đổi File/Ảnh theo SHA-256", en: "SHA-256 File & Image Change Detection" },
                desc: {
                  vi: "Nhận diện ngay nếu ảnh mockup bị ghi đè cùng tên file nhờ so khớp mã băm SHA-256.",
                  en: "Detects replaced screenshots even when filenames stay identical via SHA-256 comparison.",
                },
              },
            ],
          },
        ],
      },
      {
        id: "normalized-graph",
        title: { vi: "Sơ đồ liên kết Normalized Graph (Đồng bộ 100% Real Ticket)", en: "Normalized Relation Graph (Always Synced with Real Ticket)" },
        blocks: [
          {
            type: "paragraph",
            text: {
              vi: "Phần **Normalized Relations** và tab **Sơ đồ liên kết** phản ánh đúng 100% dữ liệu thực tế từ Jira (`parent_subtask`, `jira_link` như `blocks`/`relates to`, và inline `#KEY` trong Spec/Comment/Sub-reply) - **không trộn gợi ý FTS5 gây rối**. Bất kỳ liên kết, parent hoặc `#KEY` nào bị gỡ trên Jira real đều tự động bị xóa khỏi Normalized Relations ngay khi bấm Refresh từ Extension.",
              en: "**Normalized Relations** and **Relation Graph** reflect strictly live Jira associations (`parent_subtask`, `jira_link`, and inline `#KEY` mentions in Spec/Comments/Replies) without noisy FTS5 guesses. Any unlinked issue, removed parent, or deleted `#KEY` on Jira is cleanly pruned on the next Extension Refresh.",
            },
          },
          {
            type: "paragraph",
            text: {
              vi: "Nút viền nét đứt (`STUB`) biểu thị ticket liên kết chưa crawl; bấm trực tiếp vào thẻ (hoặc chip `#KEY`) sẽ mở popup đưa thẳng sang trang Jira của ticket đó để bấm **Save Offline**.",
              en: "Dashed (`STUB`) nodes represent unclipped linked issues; clicking any stub chip opens a quick modal linking directly to Jira for one-click **Save Offline**.",
            },
          },
        ],
      },
      {
        id: "attachment-vault",
        title: { vi: "Kho Ảnh SHA-256, Lightbox Zoom & Trích text FTS5", en: "SHA-256 Image Vault, Lightbox Zoom & Spec Text Indexing" },
        blocks: [
          {
            type: "paragraph",
            text: {
              vi: "Tab **File đính kèm** gom toàn bộ ảnh spec, ảnh comment và file tài liệu đã cache (có hỗ trợ upload thêm file cục bộ, pin file quan trọng cho AI via `Pin for AI`, và preview trực tiếp). Video được liệt kê dạng badge metadata và hoàn toàn không tốn dung lượng ổ đĩa.",
              en: "**Attachments** displays deduplicated images and spec documents with Lightbox preview, local file upload, `Pin for AI` toggles, and extracted text indexed into FTS5 while videos remain lightweight skipped badges.",
            },
          },
        ],
      },
    ],
  },
];
