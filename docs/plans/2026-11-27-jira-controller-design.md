# Jira Controller - Architecture & Implementation Design

**Date:** 2026-11-27
**Repository:** `jira-controller`
**Goal:** Local-first Offline Jira Ticket Vault, Snapshot Diff Engine, Normalized Relation Graph, Chrome/Edge Clipper Extension (zero API token required), and Safe Local MCP Bridge (`stdio`) for Codex CLI, Antigravity & Claude.

## Global Constraints
- **Zero Admin / Zero Docker / Zero Podman:** Runs natively on Node.js 22.5+ (`node:sqlite` WAL + FTS5) or Bun (`bun:sqlite`), with portable Node fallback scripts (`start-jira.bat`, `start-jira.sh`, `.runtime/`).
- **Zero Jira API Token Dependency:** Primary ingestion via local Chrome/Edge MV3 Web Clipper Extension reading active authenticated DOM on `*.atlassian.net`, backed by official Jira Export XML/HTML/JSON import fallback.
- **No Duplicate Ticket Records:** Normalized `tickets` graph keyed uniquely by `ticket_key` with explicit `sync_state` (`synced` vs `stub`) and directed typed edges in `ticket_relations` (`blocks`, `relates_to`, `duplicates`, `parent_of`, `subtask_of`, `inline_ref`).
- **Strict Media Policy:** Keep images and spec attachments deduplicated by SHA-256 on disk; strictly **ignore and never download videos** (`.mp4`, `.mov`, `.webm`, `.avi`, `.mkv`, `video/*`) while recording lightweight skipped metadata rows.
- **Localhost Security:** Bind strictly to `127.0.0.1` (default port `4590`), protect ingest endpoints with per-install `.vault/pairing.json` key (`X-Jira-Controller-Key`) and strict extension/localhost CORS checks; all `<dialog>` modals use `closedby="closerequest"`.
- **Clean Architecture & Verification Gate:** Strictly typed shared contracts (`shared/`), focused modular files (`server/`, `src/`, `extension/`), full unit + HTTP + MCP integration tests, TypeScript check, bundle build, and live browser UI/Extension checks.

## Approaches Considered
1. **Browser Extension DOM Clipper + Local SQLite Vault (Chosen):** Works cleanly even when personal API tokens and Rovo/Jira AI are unavailable; preserves rich spec, comment threads, expanded older comments, non-video attachments, and SHA-256 deduplicated files offline.
2. **REST API Token Poller only (Rejected):** Fails immediately when personal API tokens are disabled.
3. **Standalone Bookmarklet (Rejected):** Blocked by strict Atlassian CSP (`connect-src`, script-src) preventing posting payloads or fetching attachment blobs cleanly to `127.0.0.1`.

## Core Data Model (`node:sqlite` + FTS5)
- `tickets`: `ticket_key PK`, `site_host`, `jira_url`, `summary`, `issue_type`, `status`, `priority`, `assignee`, `reporter`, `sprint`, `parent_key`, `fix_versions_json`, `components_json`, `labels_json`, `due_date`, `story_points`, `jira_created_at`, `jira_updated_at`, `sync_state ('synced'|'stub')`, `current_revision`, `last_ack_revision`, `unread_changes`, `first_synced_at`, `last_synced_at`, `last_checked_at`.
- `ticket_snapshots`: `(ticket_key, revision) PK`, `captured_at`, `captured_from`, `content_hash`, `change_summary_json`, `summary`, `status`, `description_md`, `comments_json`, `relations_json`, `attachments_meta_json`, `metadata_json`.
- `ticket_relations`: `(source_key, target_key, relation_type) PK`, `relation_label`, `origin ('jira_link'|'parent_subtask'|'inline_ref')`, `created_at`.
- `attachments`: `id PK`, `ticket_key`, `revision`, `file_name`, `mime_type`, `size_bytes`, `size_label`, `media_id`, `sha256`, `local_rel_path`, `is_video`, `skipped_reason`, `extracted_text`, `is_pinned_for_ai`, `source_section`, `created_at`.
- `local_notes`: `ticket_key PK`, `local_status`, `dev_notes_md`, `pinned_comment_ids_json`, `role_tags_json`, `custom_tags_json`, `updated_at`.
- `tickets_fts`: `FTS5` virtual table indexing `ticket_key`, `summary`, `description_md`, `comments_text`, `dev_notes_md`, `attachments_text`, `labels`.
- `mcp_audit_logs`: `id PK`, `timestamp`, `source`, `tool_name`, `ticket_key`, `query_text`, `tool_args_json`, `status`, `duration_ms`, `result_count`, `response_preview`, `response_bytes`, `error_message`.
