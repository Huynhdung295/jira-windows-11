import { useEffect, useState, type RefObject } from "react";
import type { DocSection } from "../../docs/types.ts";

interface DocsTocProps {
  sections: DocSection[];
  lang: "vi" | "en";
  scrollContainerRef: RefObject<HTMLElement | null>;
  activeSlug: string;
}

export function DocsToc({
  sections,
  lang,
  scrollContainerRef,
  activeSlug,
}: DocsTocProps) {
  const [activeId, setActiveId] = useState(sections[0]?.id ?? "");

  const headings: { id: string; label: string; level: 2 | 3 }[] = [];
  for (const s of sections) {
    headings.push({ id: s.id, label: s.title[lang], level: 2 });
    if (s.subsections) {
      for (const sub of s.subsections) {
        headings.push({ id: sub.id, label: sub.title[lang], level: 3 });
      }
    }
  }

  useEffect(() => {
    setActiveId(sections[0]?.id ?? "");
    const rootEl = scrollContainerRef.current;
    if (!rootEl || headings.length === 0) return;

    const elements = headings
      .map((h) => document.getElementById(h.id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible.length > 0) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        root: rootEl,
        rootMargin: "-10% 0px -70% 0px",
        threshold: 0,
      },
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [activeSlug, lang, sections.length]);

  const jumpTo = (id: string) => {
    setActiveId(id);
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: "auto", block: "start" });
      target.focus({ preventScroll: true });
    }
  };

  if (headings.length === 0) return null;

  return (
    <nav
      aria-label={lang === "vi" ? "Trên trang này" : "On this page"}
      className="docs-toc space-y-2 text-[12.5px]"
    >
      <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
        {lang === "vi" ? "Trên trang này" : "On this page"}
      </div>
      <ul className="space-y-1 border-l border-zinc-200 dark:border-zinc-800">
        {headings.map((h) => {
          const active = activeId === h.id;
          return (
            <li key={h.id}>
              <a
                href={`#${h.id}`}
                aria-current={active ? "true" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  jumpTo(h.id);
                }}
                className={`-ml-px block border-l-2 py-1 pr-2 ${
                  h.level === 3 ? "pl-5 text-[12px]" : "pl-3"
                } ${
                  active
                    ? "border-zinc-950 font-semibold text-zinc-950 dark:border-zinc-100 dark:text-white"
                    : "border-transparent text-zinc-500 hover:border-zinc-400 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                }`}
              >
                {h.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
