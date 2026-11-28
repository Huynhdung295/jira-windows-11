import { GETTING_STARTED_PAGES } from "./gettingStartedDocs.ts";
import { MCP_REFERENCE_PAGES } from "./mcpReferenceDocs.ts";
import { WORKFLOW_PAGES } from "./workflowDocs.ts";
import type { DocBlock, DocPage } from "../types.ts";

export const DOC_PAGES: DocPage[] = [
  ...GETTING_STARTED_PAGES,
  ...WORKFLOW_PAGES,
  ...MCP_REFERENCE_PAGES,
];

export const DOC_PAGE_MAP: Record<string, DocPage> = Object.fromEntries(
  DOC_PAGES.map((p) => [p.slug, p]),
);

export function resolveDocPage(slug: string): DocPage {
  return DOC_PAGE_MAP[slug] ?? DOC_PAGES[0];
}

export interface DocSearchHit {
  slug: string;
  anchor?: string;
  category: string;
  title: string;
  sectionTitle?: string;
  snippet: string;
  badge?: string;
}

function collectBlockText(block: DocBlock, lang: "vi" | "en"): string {
  switch (block.type) {
    case "paragraph":
      return block.text[lang];
    case "callout":
      return `${block.title?.[lang] ?? ""} ${block.body[lang]}`;
    case "list":
      return `${block.lead?.[lang] ?? ""} ${block.items.map((i) => `${i.term?.[lang] ?? ""} ${i.desc[lang]}`).join(" ")}`;
    case "steps":
      return block.steps.map((s) => `${s.title[lang]} ${s.body[lang]} ${s.code?.value ?? ""}`).join(" ");
    case "code":
      return `${block.title?.[lang] ?? ""} ${block.caption?.[lang] ?? ""} ${block.code}`;
    case "codeTabs":
      return `${block.caption?.[lang] ?? ""} ${block.tabs.map((t) => `${t.label} ${t.code}`).join(" ")}`;
    case "accordion":
      return block.items
        .map(
          (i) =>
            `${i.summary[lang]} ${i.body[lang]} ${i.nested?.map((n) => `${n.summary[lang]} ${n.body[lang]}`).join(" ") ?? ""}`,
        )
        .join(" ");
    case "table":
      return block.rows
        .map((r) => r.cells.map((c) => (typeof c === "string" ? c : c[lang])).join(" "))
        .join(" ");
    case "shortcuts":
      return block.items.map((i) => `${i.keys.join("+")} ${i.action[lang]}`).join(" ");
    case "cardGrid":
      return block.cards.map((c) => `${c.title[lang]} ${c.desc[lang]}`).join(" ");
  }
}

export function searchDocs(query: string, lang: "vi" | "en"): DocSearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return DOC_PAGES.slice(0, 8).map((p) => ({
      slug: p.slug,
      category: p.category[lang],
      title: p.title[lang],
      snippet: p.tldr[lang],
      badge: p.badge,
    }));
  }

  const hits: { score: number; hit: DocSearchHit }[] = [];
  for (const page of DOC_PAGES) {
    const titleStr = page.title[lang];
    const tldrStr = page.tldr[lang];
    const catStr = page.category[lang];
    const kwMatch = page.keywords.some((k) => k.toLowerCase().includes(q));
    if (
      titleStr.toLowerCase().includes(q) ||
      page.navLabel[lang].toLowerCase().includes(q) ||
      tldrStr.toLowerCase().includes(q) ||
      kwMatch
    ) {
      hits.push({
        score: titleStr.toLowerCase().includes(q) ? 10 : 6,
        hit: {
          slug: page.slug,
          category: catStr,
          title: page.navLabel[lang],
          snippet: tldrStr,
          badge: page.badge,
        },
      });
    }

    for (const sec of page.sections) {
      const secTitle = sec.title[lang];
      const secText = [
        sec.summary?.[lang] ?? "",
        ...sec.blocks.map((b) => collectBlockText(b, lang)),
        ...(sec.subsections?.flatMap((sub) => [
          sub.title[lang],
          ...sub.blocks.map((b) => collectBlockText(b, lang)),
        ]) ?? []),
      ].join(" ");
      if (
        secTitle.toLowerCase().includes(q) ||
        secText.toLowerCase().includes(q)
      ) {
        hits.push({
          score: secTitle.toLowerCase().includes(q) ? 8 : 3,
          hit: {
            slug: page.slug,
            anchor: sec.id,
            category: catStr,
            title: page.navLabel[lang],
            sectionTitle: secTitle,
            snippet: sec.summary?.[lang] || secText.slice(0, 140),
            badge: page.badge,
          },
        });
      }
    }
  }

  hits.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const unique: DocSearchHit[] = [];
  for (const item of hits) {
    const key = `${item.hit.slug}#${item.hit.anchor ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item.hit);
    if (unique.length >= 16) break;
  }
  return unique;
}
