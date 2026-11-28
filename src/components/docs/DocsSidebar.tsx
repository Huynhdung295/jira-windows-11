import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { useEffect, useState } from "react";
import { DOC_ICON_MAP } from "../../docs/iconMap.ts";
import { DOC_NAV_TREE } from "../../docs/navConfig.ts";
import type { DocNavNode } from "../../docs/types.ts";

interface DocsSidebarProps {
  activeSlug: string;
  activeAnchor: string;
  lang: "vi" | "en";
  buildHref: (slug: string, anchor?: string) => string;
  onNavigateDoc: (slug: string, anchor?: string) => void;
}

function collectExpandableIds(nodes: DocNavNode[]): string[] {
  const ids: string[] = [];
  for (const node of nodes) {
    if (node.children && node.children.length > 0) {
      ids.push(node.id);
      ids.push(...collectExpandableIds(node.children));
    }
  }
  return ids;
}

function collectDefaultExpanded(): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  const walk = (nodes: DocNavNode[]) => {
    for (const n of nodes) {
      if (n.children && n.children.length > 0) {
        map[n.id] = n.defaultExpanded ?? false;
        walk(n.children);
      }
    }
  };
  walk(DOC_NAV_TREE);
  return map;
}

function findAncestorIdsForSlug(nodes: DocNavNode[], targetSlug: string): string[] {
  for (const n of nodes) {
    if (n.slug === targetSlug && (!n.anchor || !n.children)) {
      return n.children?.length ? [n.id] : [];
    }
    if (n.children) {
      const childHits = findAncestorIdsForSlug(n.children, targetSlug);
      if (childHits.length > 0 || n.children.some((c) => c.slug === targetSlug)) {
        return [n.id, ...childHits];
      }
    }
  }
  return [];
}

export function DocsSidebar({
  activeSlug,
  activeAnchor,
  lang,
  buildHref,
  onNavigateDoc,
}: DocsSidebarProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>(collectDefaultExpanded);
  const allExpandableIds = collectExpandableIds(DOC_NAV_TREE);
  const allExpanded = allExpandableIds.every((id) => Boolean(expanded[id]));

  useEffect(() => {
    const ancestors = findAncestorIdsForSlug(DOC_NAV_TREE, activeSlug);
    if (ancestors.length === 0) return;
    setExpanded((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const id of ancestors) {
        if (!next[id]) {
          next[id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activeSlug]);

  const toggleNode = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleAll = () => {
    const nextVal = !allExpanded;
    const next: Record<string, boolean> = {};
    for (const id of allExpandableIds) next[id] = nextVal;
    setExpanded(next);
  };

  const renderNode = (node: DocNavNode, depth: number) => {
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const isOpen = Boolean(expanded[node.id]);
    const isCurrent =
      Boolean(node.slug) &&
      node.slug === activeSlug &&
      (node.anchor ? node.anchor === activeAnchor : !activeAnchor || hasChildren);
    const Icon = node.icon ? DOC_ICON_MAP[node.icon] : null;

    if (depth === 0) {
      return (
        <div key={node.id} className="space-y-1">
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={() => toggleNode(node.id)}
            className="flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-[11.5px] font-bold uppercase tracking-wider text-zinc-900 hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-zinc-900"
          >
            <span>{node.label[lang]}</span>
            {isOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            )}
          </button>
          {isOpen && node.children && (
            <ul className="space-y-0.5 pl-1">{node.children.map((c) => renderNode(c, depth + 1))}</ul>
          )}
        </div>
      );
    }

    return (
      <li key={node.id} className="space-y-0.5">
        <div className="flex items-center gap-0.5">
          {node.slug ? (
            <a
              href={buildHref(node.slug, node.anchor)}
              aria-current={isCurrent ? "page" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                if (hasChildren) {
                  setExpanded((prev) => ({ ...prev, [node.id]: true }));
                }
                onNavigateDoc(node.slug!, node.anchor);
              }}
              className={`flex min-w-0 flex-1 items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] ${
                isCurrent
                  ? "border-l-2 border-zinc-950 bg-zinc-100 font-semibold text-zinc-950 dark:border-zinc-100 dark:bg-zinc-900 dark:text-white"
                  : depth >= 2
                    ? "border-l border-zinc-200 pl-3 text-[12.5px] text-zinc-600 hover:bg-zinc-100/70 hover:text-zinc-950 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900/60 dark:hover:text-zinc-100"
                    : "text-zinc-700 hover:bg-zinc-100/70 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900/60 dark:hover:text-zinc-100"
              }`}
            >
              {Icon && <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />}
              <span className="truncate">{node.label[lang]}</span>
              {node.badge && (
                <span className="ml-auto shrink-0 rounded border border-zinc-300 bg-white px-1 py-0.5 font-mono text-[9.5px] font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                  {node.badge}
                </span>
              )}
            </a>
          ) : (
            <button
              type="button"
              onClick={() => toggleNode(node.id)}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              <span className="truncate">{node.label[lang]}</span>
            </button>
          )}

          {hasChildren && (
            <button
              type="button"
              aria-expanded={isOpen}
              aria-label={`Toggle ${node.label[lang]} subpages`}
              onClick={() => toggleNode(node.id)}
              className="shrink-0 cursor-pointer rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              {isOpen ? (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {hasChildren && isOpen && node.children && (
          <ul className="ml-3.5 space-y-0.5 border-l border-zinc-200 pl-2 dark:border-zinc-800">
            {node.children.map((child) => renderNode(child, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between border-b border-zinc-200 pb-2 dark:border-zinc-800">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          {lang === "vi" ? "Mục lục tính năng" : "Modules & Topics"}
        </span>
        <button
          type="button"
          aria-expanded={allExpanded}
          onClick={toggleAll}
          className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
        >
          {allExpanded ? (
            <>
              <ChevronsDownUp className="h-3 w-3" aria-hidden="true" />
              <span>{lang === "vi" ? "Thu gọn" : "Collapse"}</span>
            </>
          ) : (
            <>
              <ChevronsUpDown className="h-3 w-3" aria-hidden="true" />
              <span>{lang === "vi" ? "Mở rộng hết" : "Expand all"}</span>
            </>
          )}
        </button>
      </div>

      <nav aria-label={lang === "vi" ? "Điều hướng tài liệu" : "Documentation navigation"} className="space-y-4">
        {DOC_NAV_TREE.map((group) => renderNode(group, 0))}
      </nav>
    </div>
  );
}
