import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  Info,
  Lightbulb,
  ShieldAlert,
} from "lucide-react";
import { useState } from "react";
import { DOC_ICON_MAP } from "../../docs/iconMap.ts";
import type { DocBlock } from "../../docs/types.ts";
import { InlineRichText } from "./InlineRichText.tsx";

interface DocsBlockRendererProps {
  blocks: DocBlock[];
  lang: "vi" | "en";
  onNavigateDoc: (slug: string, anchor?: string) => void;
  buildHref: (slug: string, anchor?: string) => string;
}

function CodeCopyBox({
  code,
  langLabel,
  title,
  caption,
}: {
  code: string;
  langLabel: string;
  title?: string;
  caption?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard fallback ignored safely
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 text-zinc-100 dark:border-zinc-800">
      <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-3.5 py-2 text-[11px]">
        <div className="flex items-center gap-2 font-mono text-zinc-400">
          <span className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-200">
            {langLabel}
          </span>
          {title && <span className="truncate font-sans font-medium text-zinc-300">{title}</span>}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code snippet"
          className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[12.5px] leading-relaxed text-zinc-100">
        <code>{code}</code>
      </pre>
      {caption && (
        <div className="border-t border-zinc-800 bg-zinc-900/60 px-3.5 py-2 text-[11.5px] text-zinc-400">
          {caption}
        </div>
      )}
    </div>
  );
}

function MultiCodeTabs({
  block,
  lang,
}: {
  block: Extract<DocBlock, { type: "codeTabs" }>;
  lang: "vi" | "en";
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  const current = block.tabs[activeIdx] ?? block.tabs[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(current.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 text-zinc-100 dark:border-zinc-800">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {block.tabs.map((tab, i) => {
            const isActive = i === activeIdx;
            return (
              <button
                key={tab.id + tab.label}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveIdx(i)}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-[11.5px] font-semibold ${
                  isActive
                    ? "bg-zinc-100 text-zinc-950"
                    : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[12.5px] leading-relaxed text-zinc-100">
        <code>{current.code}</code>
      </pre>
      {block.caption && (
        <div className="border-t border-zinc-800 bg-zinc-900/60 px-3.5 py-2 text-[11.5px] text-zinc-400">
          {block.caption[lang]}
        </div>
      )}
    </div>
  );
}

const CALLOUT_STYLES = {
  info: {
    icon: Info,
    wrap: "border-zinc-300 bg-zinc-50 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-100",
    accent: "text-zinc-700 dark:text-zinc-300",
  },
  tip: {
    icon: Lightbulb,
    wrap: "border-emerald-300/80 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800/80 dark:bg-emerald-950/30 dark:text-emerald-100",
    accent: "text-emerald-700 dark:text-emerald-400",
  },
  warning: {
    icon: AlertTriangle,
    wrap: "border-amber-300 bg-amber-50/80 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100",
    accent: "text-amber-700 dark:text-amber-400",
  },
  important: {
    icon: ShieldAlert,
    wrap: "border-sky-300 bg-sky-50/70 text-sky-950 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-100",
    accent: "text-sky-700 dark:text-sky-400",
  },
} as const;

export function DocsBlockRenderer({
  blocks,
  lang,
  onNavigateDoc,
  buildHref,
}: DocsBlockRendererProps) {
  return (
    <div className="space-y-4">
      {blocks.map((block, bIdx) => {
        switch (block.type) {
          case "paragraph":
            return (
              <p
                key={bIdx}
                className="text-[14.5px] leading-7 text-zinc-700 dark:text-zinc-300"
              >
                <InlineRichText text={block.text[lang]} />
              </p>
            );

          case "callout": {
            const spec = CALLOUT_STYLES[block.variant];
            const Icon = spec.icon;
            return (
              <aside
                key={bIdx}
                className={`my-3 flex gap-3 rounded-xl border p-3.5 text-[13.5px] leading-relaxed ${spec.wrap}`}
              >
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${spec.accent}`} aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  {block.title && (
                    <div className="font-semibold text-zinc-950 dark:text-zinc-50">
                      <InlineRichText text={block.title[lang]} />
                    </div>
                  )}
                  <div>
                    <InlineRichText text={block.body[lang]} />
                  </div>
                </div>
              </aside>
            );
          }

          case "list": {
            const ListTag = block.ordered ? "ol" : "ul";
            return (
              <div key={bIdx} className="space-y-2">
                {block.lead && (
                  <p className="text-[14px] font-medium text-zinc-900 dark:text-zinc-100">
                    <InlineRichText text={block.lead[lang]} />
                  </p>
                )}
                <ListTag
                  className={`space-y-2 pl-5 text-[14px] leading-6 text-zinc-700 dark:text-zinc-300 ${
                    block.ordered ? "list-decimal" : "list-disc"
                  }`}
                >
                  {block.items.map((item, i) => (
                    <li key={i}>
                      {item.term && (
                        <strong className="font-semibold text-zinc-950 dark:text-zinc-50">
                          {item.term[lang]}:{" "}
                        </strong>
                      )}
                      <InlineRichText text={item.desc[lang]} />
                    </li>
                  ))}
                </ListTag>
              </div>
            );
          }

          case "steps":
            return (
              <div key={bIdx} className="my-3 space-y-4 border-l-2 border-zinc-200 pl-5 dark:border-zinc-800">
                {block.steps.map((step, sIdx) => (
                  <div key={sIdx} className="relative">
                    <span className="absolute -left-[31px] flex h-5 w-5 items-center justify-center rounded-full border border-zinc-300 bg-white font-mono text-[11px] font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100">
                      {sIdx + 1}
                    </span>
                    <div className="text-[14.5px] font-semibold text-zinc-950 dark:text-zinc-50">
                      {step.title[lang]}
                    </div>
                    <p className="mt-1 text-[13.5px] leading-6 text-zinc-700 dark:text-zinc-300">
                      <InlineRichText text={step.body[lang]} />
                    </p>
                    {step.code && (
                      <CodeCopyBox code={step.code.value} langLabel={step.code.lang} />
                    )}
                  </div>
                ))}
              </div>
            );

          case "code":
            return (
              <CodeCopyBox
                key={bIdx}
                code={block.code}
                langLabel={block.lang}
                title={block.title?.[lang]}
                caption={block.caption?.[lang]}
              />
            );

          case "codeTabs":
            return <MultiCodeTabs key={bIdx} block={block} lang={lang} />;

          case "accordion":
            return (
              <div key={bIdx} className="my-3 space-y-2">
                {block.items.map((item) => (
                  <details
                    key={item.id}
                    className="group rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/50"
                  >
                    <summary className="docs-summary flex cursor-pointer items-center gap-2 rounded-xl px-4 py-3 text-[13.5px] font-semibold text-zinc-900 select-none hover:bg-zinc-50 dark:text-zinc-100 dark:hover:bg-zinc-800/60">
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-zinc-500 group-open:rotate-90"
                        aria-hidden="true"
                      />
                      <span>
                        <InlineRichText text={item.summary[lang]} />
                      </span>
                    </summary>
                    <div className="space-y-3 border-t border-zinc-100 px-4 py-3 text-[13.5px] leading-6 text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
                      <p>
                        <InlineRichText text={item.body[lang]} />
                      </p>
                      {item.code && (
                        <CodeCopyBox code={item.code.value} langLabel={item.code.lang} />
                      )}
                      {item.nested && item.nested.length > 0 && (
                        <div className="space-y-2 border-l-2 border-zinc-200 pl-3 dark:border-zinc-700">
                          {item.nested.map((sub, nIdx) => (
                            <details
                              key={nIdx}
                              className="group/inner rounded-lg border border-zinc-200 bg-zinc-50/70 dark:border-zinc-800 dark:bg-zinc-950/50"
                            >
                              <summary className="docs-summary flex cursor-pointer items-center gap-2 px-3 py-2 text-[13px] font-medium text-zinc-900 select-none hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-zinc-900">
                                <ChevronRight
                                  className="h-3.5 w-3.5 shrink-0 text-zinc-500 group-open/inner:rotate-90"
                                  aria-hidden="true"
                                />
                                <span>{sub.summary[lang]}</span>
                              </summary>
                              <div className="border-t border-zinc-200/80 px-3 py-2 text-[13px] leading-6 text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
                                <InlineRichText text={sub.body[lang]} />
                                {sub.code && (
                                  <CodeCopyBox code={sub.code.value} langLabel={sub.code.lang} />
                                )}
                              </div>
                            </details>
                          ))}
                        </div>
                      )}
                    </div>
                  </details>
                ))}
              </div>
            );

          case "table":
            return (
              <div
                key={bIdx}
                className="my-3 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800"
              >
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-[11.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                    <tr>
                      {block.headers.map((h, hIdx) => (
                        <th key={hIdx} className="px-3.5 py-2.5">
                          {h[lang]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 bg-white dark:divide-zinc-800 dark:bg-zinc-950">
                    {block.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-900/40">
                        {row.cells.map((cell, cIdx) => {
                          const textVal = typeof cell === "string" ? cell : cell[lang];
                          return (
                            <td
                              key={cIdx}
                              className={`px-3.5 py-2.5 align-top leading-6 ${
                                cIdx === 0 && row.monoFirst
                                  ? "whitespace-nowrap font-mono text-[12px] font-semibold text-zinc-950 dark:text-zinc-100"
                                  : "text-zinc-700 dark:text-zinc-300"
                              }`}
                            >
                              <InlineRichText text={textVal} />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case "shortcuts":
            return (
              <div
                key={bIdx}
                className="my-3 divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950"
              >
                {block.items.map((item, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-[13.5px]"
                  >
                    <div className="min-w-0 flex-1 text-zinc-800 dark:text-zinc-200">
                      <span className="mr-2 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                        {item.scope[lang]}
                      </span>
                      <InlineRichText text={item.action[lang]} />
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {item.keys.map((k, kIdx) => (
                        <kbd
                          key={kIdx}
                          className="rounded border border-zinc-300 bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-900 shadow-[0_1px_0_rgba(0,0,0,0.08)] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            );

          case "cardGrid":
            return (
              <div
                key={bIdx}
                className="my-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
              >
                {block.cards.map((card) => {
                  const Icon = DOC_ICON_MAP[card.icon];
                  const href = buildHref(card.slug, card.anchor);
                  return (
                    <a
                      key={card.slug + card.title.en}
                      href={href}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                        e.preventDefault();
                        onNavigateDoc(card.slug, card.anchor);
                      }}
                      className="group flex cursor-pointer flex-col justify-between rounded-xl border border-zinc-200 bg-white p-4 hover:border-zinc-950 hover:bg-zinc-50/70 dark:border-zinc-800 dark:bg-zinc-900/50 dark:hover:border-zinc-300 dark:hover:bg-zinc-900"
                    >
                      <div>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100">
                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <div className="flex items-center gap-1">
                            {card.badge && (
                              <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400">
                                {card.badge}
                              </span>
                            )}
                            <ArrowUpRight
                              className="h-3.5 w-3.5 text-zinc-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                              aria-hidden="true"
                            />
                          </div>
                        </div>
                        <div className="text-[14px] font-semibold text-zinc-950 group-hover:underline dark:text-zinc-50">
                          {card.title[lang]}
                        </div>
                        <p className="mt-1 text-[12.5px] leading-5 text-zinc-600 dark:text-zinc-400">
                          {card.desc[lang]}
                        </p>
                      </div>
                    </a>
                  );
                })}
              </div>
            );
        }
      })}
    </div>
  );
}
