<div align="center">

<img src="./assets/logo.svg" width="76" height="76" alt="Jira Controller Logo" />

# Jira Controller (`jira-controller`)

**Fast, Local-First Offline Jira Ticket Vault, Time-Travel Workflow Dashboard, Snapshot Diff Engine & Safe MCP Bridge**

Zero Docker · Zero Admin Rights · Zero Jira API Token Required · Native **Node.js 22.5+** (`node:sqlite`) & **Bun**

[![Runtime](https://img.shields.io/badge/Runtime-Node.js%2022.5%2B%20%7C%20Bun-09090b?style=flat-square)](#quick-start)
[![Storage](https://img.shields.io/badge/Vault-SQLite%20WAL%20%2B%20FTS5-09090b?style=flat-square)](#core-capabilities)
[![Clipper](https://img.shields.io/badge/Extension-Chrome%20%26%20Edge%20MV3-09090b?style=flat-square)](#core-capabilities)
[![MCP](https://img.shields.io/badge/MCP-Codex%20%7C%20Antigravity%20%7C%20Claude-09090b?style=flat-square)](#ai-assistant-integration-mcp-bridge)
[![Docs](https://img.shields.io/badge/Interactive%20Docs-%2Fdocs%20%26%20%2Fguide-09090b?style=flat-square)](#interactive-documentation-portal)

</div>

---

## Why `jira-controller`?

When environments restrict personal API tokens, Rovo AI, Docker/Podman, or Administrator elevation, **Jira Controller** keeps your entire engineering ticket workflow offline under `http://127.0.0.1:4590` with a crisp monochrome offline vault UI, live cross-browser `SSE` synchronization, strict workflow integrity guards, and sub-5ms MCP context for AI coding agents.

---

## Core Capabilities

| Module | What You Get |
| :--- | :--- |
| **Zero-Token Clipper (`extension/`)** | Manifest V3 extension for Chrome & Edge (`Load unpacked`, **required for live Jira Save Offline & Refresh**; live header banner detects connection status + dismissible install guide). Auto-pairs with `127.0.0.1:4590`, captures via **Save Offline** (`Alt+Shift+S`) or optional **Auto-Clip 2s** switch (default OFF), expands hidden comments, caches pasted inline images, indexes docs, and skips heavy videos. |
| **Dashboard & Time-Travel (`/dashboard`)** | Full-width tracker without sidebar clutter. Filter independently with custom **From / To** dates (`DD/MM/YYYY`), toggle multi-select workflow chips (`OPEN`, `IN PROGRESS`, `DONE`, `PUSHED`, `FEEDBACK`), trace past dates (e.g. `IN PROGRESS` on Day 1 + color-coded `Now: DONE` badge), toggle columns (`Branches`, `Sessions`, `Crawl / Updated`), and click Ticket/Summary hover links into new tabs. |
| **Status Locks & Feedback Isolation** | Strict guardrails: **Mark Pushed** unlocks only when status = `DONE` and locks status changes (`HTTP 400`) until reverted via **Undo (Not Pushed)**. **Mark Feedback** hides Status & Push controls for stopped/absorbed tickets while preserving a `#KEY` trace link until undone. Refreshing Jira never overwrites local workflow or notes. |
| **Branches, Sessions & AI Summary** | Attach multiple Git branches (1-to-many) with **Update/Replace Branch** support (`old (struck-through red) -> new` for rebased cherry-picks/hotfixes; Copy & MCP always resolve the latest active name), AI Chat Sessions (`Name` + `ID`), persistent **AI Ticket Summary**, shared **Noted**, and strictly manual **Rootcause & Solution** (`Copy Report`). |
| **Normalized Relations (Live Sync)** | Single-node SQLite entity model (`synced` vs `stub`) mirrors exact Jira links, parent/subtasks, and inline `#KEY` refs - any unlinked item, removed parent, or deleted comment ref on real Jira is automatically pruned on the next Extension Refresh. |
| **Infinite Scroll & Virtualized Rendering** | Incremental `limit/offset` API paging + `IntersectionObserver` sentinels + CSS `content-visibility: auto` across the Sidebar (`25/chunk`), Dashboard (`20/chunk`, SQL-aggregated KPI counters), Comments, Attachments, MCP Audit Trail, and `100`-entry History (`USER` / `MCP` / `EXTENSION` / `SYSTEM` actors). |
| **Snapshot Diff (`DD/MM/YYYY HH:mm:ss`)** | Compare any two capture timestamps line-by-line across Description Markdown edits, added/silently-edited/deleted comments, metadata changes, and **SHA-256 byte-level asset changes** (even when replaced screenshots keep the same filename). |
| **Normalized Graph & Media Vault** | Single-node SQLite entity model (`synced` vs `stub`) prevents duplicate ticket data across cross-references. Interactive 1-3 hop SVG graph + clickable `STUB` popup links directly to Jira. SHA-256 content-addressed storage for images + full-text extraction for `.docx`, `.xlsx`, `.pdf`, `.json`, `.csv`, `.har`, `.txt` (videos strictly skipped). |
| **Lossless JSON Backup & Restore** | `Backup JSON` exports up to `5,000` synced tickets alongside complete `localNotes` (workflow status, push flags, feedback notes, branches, chat sessions, AI summary, Noted, and Rootcause). Importing JSON restores both tickets and local states cleanly. |

---

## Interactive Documentation Portal

Explore the searchable 3-column **bilingual documentation hub** shipped inside the app:

- Open **`http://127.0.0.1:4590/docs`** or **`http://127.0.0.1:4590/guide`** directly, or click **`Docs`** in the top header.
- Includes expandable multi-layer navigation, instant **`Ctrl+K`** / **`/`** keyboard-driven search across guides, workflows, MCP tool schemas, and shortcuts, tabbed code snippets, collapsible deep-dive accordions, and a live **"On this page"** Scrollspy TOC.

---

## Quick Start

> For a detailed Vietnamese setup & workflow guide, see [GUIDE.md](./GUIDE.md).

```powershell
cd jira-controller
bun install    # or yarn install / npm install
yarn build     # compiles dist/ & Chrome Extension scripts + icons
yarn start     # starts http://127.0.0.1:4590 and opens the Ticket List UI
```

### Zero-Admin Launcher & Portable Runtime Discovery

On locked-down machines without Administrator rights or global Node `PATH`:

- **Windows:** Double-click **`start-jira.bat`**. Checks `.runtime\node\node.exe`, `~/.bun/bin/bun.exe`, and `where node` via `scripts/runtime-resolver.mjs`; if missing or outdated (`< 22.5`), automatically unpacks portable **Node.js `v22.14.0`** into `.runtime\node\` with zero Admin prompts. On a fresh clone without `node_modules/`, `start-jira.bat` and `start-jira.sh` also auto-install dependencies (`bun` / `yarn` / `npm`) using the bundled runtime before starting the server (`dist/` and `extension/` are prebuilt in the repo).
- **Git Bash / macOS / Linux:** Run **`./start-jira.sh`**.

---

## AI Assistant Integration (MCP Bridge)

`bin/mcp.mjs` exposes **7 local SQLite tools** over standard `stdio` JSON-RPC (`<5ms` latency, zero cloud/network leaks) and automatically advertises **`JIRA_MCP_PLAYBOOK`** (`instructions` on `initialize`):

| MCP Tool | Purpose |
| :--- | :--- |
| `list_tickets` | List/filter offline tickets by text, Git branch, chat session ID/name, `statuses[]`, `dateFrom`/`dateTo`, `limit`, and `offset` (returns `historicalWorkflow` on date queries). |
| `search_tickets` | SQLite `FTS5` + metadata search across specs, comments, branches, chat sessions, AI summaries, and extracted attachments - also supports `statuses[]` & `dateFrom`/`dateTo`. |
| `get_ticket_detail` | Retrieve full Markdown spec, nested comments, normalized relations, cached asset paths, complete `localNote`, and actor-attributed `history`. |
| `get_ticket_relations` | Traverse 1-3 hop normalized `parent_subtask`, `jira_link`, and inline `Ref` graphs showing `synced` vs `stub` status. |
| `get_ticket_diff` | Compare Description line diffs, added/edited/deleted comments, metadata, and SHA-256 asset changes between revisions. |
| `get_ticket_attachments` | Return safe absolute local file paths for cached images/specs (no videos) and extracted document text. |
| `save_local_note` | **Explicit-request only** mutation tool (`actor='mcp'`): update workflow status (`open \| in_progress \| done`), toggle Push (requires `DONE`), toggle `Feedback`, attach/replace branches (`replaceBranch`), attach `addSession`, write `aiSummaryMd`, and append `notedAppend` while keeping manual `Rootcause & Solution` untouched. |

Open **MCP Bridge** (`/mcp`) inside the top header to run **Test Live MCP Handshake** and inspect machine-specific configs:

### Codex CLI (`~/.codex/config.toml`)

```toml
[mcp_servers.jira_controller]
command = "node"
args = ["C:/path/to/jira-controller/bin/mcp.mjs"]
```

### Antigravity

```powershell
agy mcp add jira-controller --command "node" --args "C:/path/to/jira-controller/bin/mcp.mjs"
```

### Claude Code CLI & Claude Desktop

```powershell
claude mcp add --transport stdio jira-controller -- node "C:/path/to/jira-controller/bin/mcp.mjs"
```

---

## Verification & Testing

| Command | Purpose |
| :--- | :--- |
| `yarn verify` | Full verification gate (`scripts/verify-all.mjs`): validates Node `>=22.5` + `node:sqlite`, `dist/` & `extension/` bundles, isolated sandbox HTTP boot, video-skip policy, live MCP `stdio` round-trip (`instructions` + 7 tools), and all 7 test suites. |
| `yarn test` | Runs all 7 isolated integration/unit test files under Node.js (`scripts/run-tests.mjs`). |
| `yarn typecheck` | Runs strict TypeScript compiler checks (`tsc --noEmit`). |
| `yarn build` / `bun run build:bun` | Rebuilds browser assets into `dist/` and Extension scripts/icons inside `extension/`. |
