# Hướng dẫn Cài đặt & Sử dụng `jira-controller` (Zero-Admin / Windows 11)

Ứng dụng chạy **thuần Node.js 22.5+ (`node:sqlite` WAL + FTS5) hoặc Bun** - không cần Docker, không cần Podman, không cần Jira API Token và không cần quyền Administrator.

> Sau khi khởi động server, nhấn nút **Docs** trên header (hoặc mở **`http://127.0.0.1:4590/docs`**) để xem tài liệu tương tác 3 cột kèm tìm kiếm nhanh `Ctrl+K`.

---

## 1. Yêu cầu & Khởi chạy Zero-Admin

### Yêu cầu hệ thống
- **Windows 10/11**, macOS hoặc Linux.
- **Node.js `>= 22.5`** (tích hợp sẵn `node:sqlite`) hoặc **Bun**.

### Cài đặt & Build lần đầu
```powershell
cd jira-controller
bun install    # hoặc yarn install / npm install
yarn build     # build web dist/ & script Chrome Extension trong extension/
```

### Cách chạy ứng dụng
- **Windows (khuyên dùng trên máy bạn nếu bị khóa quyền):** Click đúp **`start-jira.bat`**.
  - Script tự dò runtime theo thứ tự: `.runtime\node\node.exe` -> `%USERPROFILE%\.bun\bin\bun.exe` -> `node` hợp lệ trên `PATH`.
  - Nếu máy chưa có Node `>= 22.5`, `start-jira.bat` tự tải bản portable **Node.js `v22.14.0`** giải nén cục bộ vào `.runtime\node\` (0% quyền Admin, không sửa System `PATH`).
  - Nếu clone repo lần đầu và chưa có thư mục `node_modules/`, cả `start-jira.bat` và `start-jira.sh` sẽ tự chạy `bun install` / `yarn install` / `npm install` trước khi khởi động server (và bản `dist/` + `extension/` đã được build sẵn để chạy ngay bằng Node.js).
- **Terminal / CLI:** Chạy `yarn start` hoặc `node bin/serve.mjs --open` (truy cập **`http://127.0.0.1:4590`**).
- **Git Bash / macOS / Linux:** Chạy `./start-jira.sh`.

---

## 2. Cài Chrome / Edge Extension (Bắt buộc để Save Offline & Refresh từ Jira)

> **Lưu ý quan trọng:** Không có Extension thì bạn **không thể bấm Save Offline hay Refresh** để lấy/cập nhật Spec, Comment, Ảnh dán mới nhất từ Jira thật (chỉ xem/import XML-JSON thủ công). Giao diện web có thanh trạng thái ngay dưới Header (trên hàng Tab) tự phát hiện bạn đã kết nối Extension hay chưa và bật popup nhắc cài đặt (có checkbox **Không nhắc lại nữa**).

1. Mở `chrome://extensions` (Chrome) hoặc `edge://extensions` (Edge) -> bật **Developer mode**.
2. Bấm **Load unpacked** -> chọn thư mục **`extension/`** nằm ngay trong repo `jira-controller`.
3. Extension tự động bắt tay (auto-pair) với `http://127.0.0.1:4590` qua key nội bộ **mà không cần copy/paste thủ công**, đồng thời báo ngay trạng thái **Đã kết nối Extension** trên Web UI.
4. Mở bất kỳ ticket Jira nào (`/browse/KEY-123`, board `?selectedIssue=`, `/issues/`) và bấm nút nổi **Save Offline** / **Refresh** (hoặc nhấn **`Alt + Shift + S`**, hoặc bật công tắc tùy chọn **Auto-Clip on Jira open (2s)** - mặc định **TẮT** - trong popup icon Extension):
   - Tự động mở rộng comment & sub-reply bị ẩn trên Jira.
   - Tải ảnh dán trực tiếp trong Description & Comment, bóc tách text từ `.docx`, `.xlsx`, `.pdf`, `.json`, `.csv`, `.har`, `.txt` đưa vào FTS5.
   - **Bỏ qua 100% file video** (`.mp4`, `.mov`, `.webm`, `.avi`, `.mkv`), chỉ giữ badge metadata.
   - **Bảo toàn tuyệt đối:** Việc Refresh từ Jira không bao giờ ghi đè `Local Status`, `Feedback`, `Nhánh Git`, `AI Chat Sessions`, `AI Summary`, `Noted` hay `Rootcause & Solution` của bạn.

---

## 3. Dashboard Theo dõi & Trace Trạng thái Theo Ngày (`/dashboard`)

Bấm nút **Dashboard** trên thanh Header (hoặc mở `http://127.0.0.1:4590/dashboard`):

- **Lọc ngày độc lập (Từ ngày / Đến ngày):** Hỗ trợ chọn 1 đầu ngày hoặc cả khoảng, kèm preset `Hôm nay`, `7d`, `30d`, `Tất cả ngày`.
- **Time-Travel Historical Status:** Nếu ngày `27/11/2026` ticket ở trạng thái `IN PROGRESS` rồi sang `28/11/2026` chuyển sang `DONE`, khi lọc ngày `27/11/2026` + `IN PROGRESS`, bảng vẫn tìm đúng ticket đó với badge vàng `IN PROGRESS` và dòng **Hiện tại:** kèm badge màu **`DONE`** bên dưới.
- **Ẩn/Hiện cột & Mở tab mới:** Mặc định gọn `Ticket`, `Summary`, `Workflow`; có thể bật thêm `Branches`, `Sessions` (tách cặp Name + ID) và `Crawl / Updated`. Bấm `Ticket` hoặc `Summary` mở tab chi tiết Ticket mới.
- **Infinite Scroll nhẹ mượt:** Danh sách Sidebar (`25/lần`), Dashboard (`20/lần`), Comments, Attachments, History và MCP Audit tự nối thêm khi cuộn; KPI bar dùng SQL tổng hợp trực tiếp.

---

## 4. Quy tắc Status, Khóa Push, Feedback & Ghi chú AI

- **Workflow 3 trạng thái (`OPEN` - `IN PROGRESS` - `DONE`):**
  - Nút **Đánh dấu đã push** chỉ xuất hiện khi trạng thái là `DONE`. Khi đã mark push, việc đổi sang `OPEN`/`IN PROGRESS` bị khóa ở cả UI và API cho tới khi bấm **Hoàn tác (Chưa push)**.
- **Chế độ Feedback (Fix ké / Không làm nữa):**
  - Khi bật **Đánh dấu đã Feedback**, toàn bộ nút Status & Push tự động ẩn đi; bạn có thể ghi trace `Fix ké ở #PSD-50230` (bấm trực tiếp chip `#KEY` để nhảy sang ticket chính). Bấm **Hủy đánh dấu Feedback** sẽ trả lại đúng workflow cũ.
- **Git Branches & AI Chat Sessions & AI Summary:**
  - Gắn `1-N` nhánh git + hỗ trợ **Update / Đổi nhánh (`Cũ gạch ngang nền đỏ -> Mới`)** khi cherry-pick sang MR mới hoặc đổi sang `hotfix/...` (nút **Copy** chỉ lấy tên nhánh mới nhất và MCP luôn dùng đúng nhánh mới nhất qua `replaceBranch`).
  - Gắn nhiều cặp **AI Chat Session (`Name` + `ID`)** dễ tìm lại thread Codex/Antigravity cũ.
  - **Normalized Relations đồng bộ 100% theo Jira real:** Mọi liên kết, parent/subtask hay `#KEY` trong Spec/Comment/Sub-reply bị gỡ bên Jira real sẽ tự động cập nhật xóa sạch khi bấm Refresh Extension (không hiển thị gợi ý trùng gây rối).
  - **AI Ticket Summary:** Khi bạn yêu cầu Codex/AI cập nhật qua MCP, AI ghi tóm tắt kỹ thuật kèm timestamp để giữ trọn logic dự án ngay cả khi đoạn chat cũ bị xóa (AI không tự ý ghi khi chưa được nhắc).
  - **Noted** (nhập tay hoặc nhờ MCP ghi bổ sung khi cần, an toàn khi Refresh Jira) tách biệt hoàn toàn với **Rootcause & Solution** (chỉ nhập tay để bấm **Copy Report**).

---

## 5. Kết nối MCP Bridge & Backup JSON nguyên trạng

### Kết nối Codex CLI / Antigravity / Claude
Mở trang **MCP Bridge** (`/mcp`) trên thanh Header để bấm **Test Live MCP Handshake** và copy nhanh cấu hình theo đúng đường dẫn máy bạn:

```toml
# ~/.codex/config.toml
[mcp_servers.jira_controller]
command = "node"
args = ["C:/duong/dan/toi/jira-controller/bin/mcp.mjs"]
```

- **7 MCP tools offline (`<5ms`):** `list_tickets`, `search_tickets` (đều hỗ trợ `query`, tìm tên nhánh/session, `statuses[]`, `dateFrom`/`dateTo`), `get_ticket_detail`, `get_ticket_relations`, `get_ticket_diff`, `get_ticket_attachments`, `save_local_note`.
- Server MCP tự gửi kèm **`JIRA_MCP_PLAYBOOK`** (`instructions`) ngay khi Agent kết nối, và mọi cập nhật từ MCP được phân biệt rõ tác nhân **`MCP`** vs **`USER`** vs **`EXTENSION`** trong tab **Lịch sử** (giới hạn 100 bản ghi mới nhất/ticket).

### Backup & Restore JSON
- Bấm **Backup JSON** trên header để tải `jira-vault-backup.json` gồm toàn bộ ticket đã sync **kèm đầy đủ `localNotes`** (Status, Push, Feedback, Branches, Sessions, AI Summary, Noted, Rootcause).
- Dùng **Import / Nhập tay -> JSON Backup** để khôi phục nguyên trạng cả dữ liệu Jira lẫn workflow local.

---

## 6. Kiểm tra Hệ thống & Phím tắt

```powershell
bun run typecheck   # kiểm tra TypeScript (tsc --noEmit)
yarn verify         # kiểm tra toàn bộ: Node/SQLite, build bundle, HTTP API & Backup restore, live MCP stdio & 7 test suites
```

- `Alt + Shift + S` (trên tab Jira): Save Offline / Refresh nhanh ticket hiện tại.
- `Ctrl + K` hoặc `/` (trên `/docs`): Mở tìm kiếm nhanh toàn văn trong Docs Portal.
