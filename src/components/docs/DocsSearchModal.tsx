import { ArrowRight, FileText, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { searchDocs } from "../../docs/content/index.ts";

interface DocsSearchModalProps {
  open: boolean;
  lang: "vi" | "en";
  onClose: () => void;
  onSelect: (slug: string, anchor?: string) => void;
}

export function DocsSearchModal({
  open,
  lang,
  onClose,
  onSelect,
}: DocsSearchModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);

  const hits = useMemo(() => searchDocs(query, lang), [query, lang]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      setQuery("");
      setSelectedIdx(0);
      dlg.showModal();
      queueMicrotask(() => inputRef.current?.focus());
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => (hits.length ? (i + 1) % hits.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => (hits.length ? (i - 1 + hits.length) % hits.length : 0));
    } else if (e.key === "Enter" && hits[selectedIdx]) {
      e.preventDefault();
      onSelect(hits[selectedIdx].slug, hits[selectedIdx].anchor);
      onClose();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="closerequest"
      aria-labelledby={titleId}
      onClose={onClose}
      className="w-[min(94vw,640px)] overflow-hidden p-0"
    >
      <div className="flex flex-col" onKeyDown={handleKeyDown}>
        <div className="flex items-center gap-2.5 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <Search className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
          <h1 id={titleId} className="sr-only">
            {lang === "vi" ? "Tìm kiếm tài liệu jira-controller" : "Search jira-controller documentation"}
          </h1>
          <input
            ref={inputRef}
            id="jc-docs-search-input"
            name="docsSearch"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === "vi"
                ? "Tìm Dashboard, Feedback, Session, MCP tool, Extension, phím tắt..."
                : "Search Dashboard, Feedback, Sessions, MCP tools, Extension..."
            }
            aria-label={lang === "vi" ? "Từ khóa tìm kiếm tài liệu" : "Search documentation keywords"}
            className="w-full bg-transparent text-sm text-zinc-950 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === "vi" ? "Đóng" : "Close"}
            className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {hits.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-zinc-500">
              {lang === "vi"
                ? `Không tìm thấy mục nào khớp "${query}".`
                : `No documentation matches "${query}".`}
            </div>
          ) : (
            <ul className="space-y-1">
              {hits.map((hit, idx) => {
                const selected = idx === selectedIdx;
                return (
                  <li key={`${hit.slug}#${hit.anchor ?? ""}`}>
                    <button
                      type="button"
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={() => {
                        onSelect(hit.slug, hit.anchor);
                        onClose();
                      }}
                      className={`flex w-full cursor-pointer items-start justify-between gap-3 rounded-lg px-3 py-2.5 text-left ${
                        selected
                          ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                          : "text-zinc-800 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800/70"
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                          <FileText className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
                          <span>{hit.title}</span>
                          {hit.sectionTitle && (
                            <span className="opacity-70">/ {hit.sectionTitle}</span>
                          )}
                        </div>
                        <div
                          className={`truncate text-[11.5px] ${
                            selected ? "text-zinc-300 dark:text-zinc-700" : "text-zinc-500"
                          }`}
                        >
                          {hit.snippet.replace(/`|\*\*|\[\[|\]\]/g, "")}
                        </div>
                      </div>
                      <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-4 py-2 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
          <span>{lang === "vi" ? "↑↓ chọn mục · Enter để mở · Esc đóng" : "↑↓ navigate · Enter open · Esc close"}</span>
          <span className="font-mono">{hits.length} results</span>
        </div>
      </div>
    </dialog>
  );
}
