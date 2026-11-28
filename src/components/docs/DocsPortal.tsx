import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Menu,
  Moon,
  Search,
  Sun,
  X,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { APP_BRAND_NAME, DOCS_HTML_TITLE_SUFFIX } from "../../../shared/brand.ts";
import { DOC_PAGES, resolveDocPage } from "../../docs/content/index.ts";
import { DOC_ICON_MAP } from "../../docs/iconMap.ts";
import { useTheme } from "../../hooks/useTheme.ts";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { buildDocHref, parseAppRoute } from "../../lib/appRoute.ts";
import { BrandLogo } from "../BrandLogo.tsx";
import { DocsBlockRenderer } from "./DocsBlockRenderer.tsx";
import { DocsSearchModal } from "./DocsSearchModal.tsx";
import { DocsSidebar } from "./DocsSidebar.tsx";
import { DocsToc } from "./DocsToc.tsx";
import { InlineRichText } from "./InlineRichText.tsx";

export function DocsPortal() {
  const { isDark, toggleTheme } = useTheme();
  const { lang, toggleLang } = useI18n();
  const initial = parseAppRoute(window.location.pathname, window.location.hash);

  const [basePrefix, setBasePrefix] = useState<"/docs" | "/guide">(initial.basePrefix);
  const [activeSlug, setActiveSlug] = useState(initial.docSlug);
  const [activeAnchor, setActiveAnchor] = useState(initial.hash);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const scrollMainRef = useRef<HTMLDivElement | null>(null);
  const mobileDrawerRef = useRef<HTMLDialogElement | null>(null);
  const mobileTitleId = useId();

  const currentPage = useMemo(() => resolveDocPage(activeSlug), [activeSlug]);
  const currentIdx = useMemo(
    () => DOC_PAGES.findIndex((p) => p.slug === currentPage.slug),
    [currentPage.slug],
  );
  const prevPage = currentIdx > 0 ? DOC_PAGES[currentIdx - 1] : null;
  const nextPage =
    currentIdx >= 0 && currentIdx < DOC_PAGES.length - 1 ? DOC_PAGES[currentIdx + 1] : null;

  const makeHref = useCallback(
    (slug: string, anchor?: string) => buildDocHref(slug, basePrefix, anchor),
    [basePrefix],
  );

  const scrollToTarget = useCallback((anchor?: string) => {
    requestAnimationFrame(() => {
      if (anchor) {
        const target = document.getElementById(anchor);
        if (target) {
          target.scrollIntoView({ behavior: "auto", block: "start" });
          return;
        }
      }
      scrollMainRef.current?.scrollTo({ top: 0 });
    });
  }, []);

  const navigateDoc = useCallback(
    (slug: string, anchor?: string) => {
      const nextHref = buildDocHref(slug, basePrefix, anchor);
      window.history.pushState({}, "", nextHref);
      setActiveSlug(slug);
      setActiveAnchor(anchor ?? "");
      setMobileMenuOpen(false);
      scrollToTarget(anchor);
    },
    [basePrefix, scrollToTarget],
  );

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseAppRoute(window.location.pathname, window.location.hash);
      if (parsed.mode !== "docs") {
        window.location.reload();
        return;
      }
      setBasePrefix(parsed.basePrefix);
      setActiveSlug(parsed.docSlug);
      setActiveAnchor(parsed.hash);
      scrollToTarget(parsed.hash);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [scrollToTarget]);

  useEffect(() => {
    if (initial.hash) scrollToTarget(initial.hash);
  }, []);

  useEffect(() => {
    document.title = `${currentPage.navLabel[lang]} - ${DOCS_HTML_TITLE_SUFFIX}`;
  }, [currentPage, lang]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      } else if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const dlg = mobileDrawerRef.current;
    if (!dlg) return;
    if (mobileMenuOpen && !dlg.open) dlg.showModal();
    else if (!mobileMenuOpen && dlg.open) dlg.close();
  }, [mobileMenuOpen]);

  const PageIcon = DOC_ICON_MAP[currentPage.icon];

  return (
    <div className="flex h-full flex-col bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-zinc-200 bg-white px-4 dark:border-zinc-800 dark:bg-zinc-950 lg:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            aria-label={lang === "vi" ? "Mở menu mục lục" : "Open docs navigation"}
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-md border border-zinc-200 bg-white p-1.5 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 lg:hidden"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>

          <a
            href="/"
            className="inline-flex shrink-0 items-center gap-2 text-sm font-bold tracking-tight text-zinc-950 hover:opacity-80 dark:text-zinc-50"
          >
            <BrandLogo size={22} decorative />
            <span>{APP_BRAND_NAME}</span>
          </a>

          <span className="text-zinc-300 dark:text-zinc-700">/</span>

          <a
            href={basePrefix}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              navigateDoc("overview");
            }}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-200 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            <span>Docs</span>
          </a>
        </div>

        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="hidden w-full max-w-sm cursor-pointer items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-500 hover:border-zinc-400 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 md:flex"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{lang === "vi" ? "Tìm hướng dẫn, Dashboard, MCP tool..." : "Search documentation..."}</span>
          </span>
          <kbd className="rounded border border-zinc-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400">
            Ctrl K
          </kbd>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            aria-label={lang === "vi" ? "Tìm kiếm tài liệu" : "Search docs"}
            onClick={() => setSearchOpen(true)}
            className="rounded-md border border-zinc-200 bg-white p-1.5 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 md:hidden"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={toggleLang}
            aria-label="Toggle language VI / EN"
            className="cursor-pointer rounded-md border border-zinc-200 bg-white px-2 py-1 font-mono text-[11px] font-bold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {lang === "vi" ? "VI" : "EN"}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="cursor-pointer rounded-md border border-zinc-200 bg-white p-1.5 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          <a
            href="/"
            className="inline-flex items-center gap-1 rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{lang === "vi" ? "Mở Danh sách Ticket" : "Ticket List"}</span>
          </a>
        </div>
      </header>

      <div className="mx-auto flex min-h-0 w-full max-w-[1440px] flex-1 overflow-hidden">
        <aside className="hidden w-72 shrink-0 overflow-y-auto border-r border-zinc-200 bg-white px-4 py-5 dark:border-zinc-800 dark:bg-zinc-950 lg:block">
          <DocsSidebar
            activeSlug={currentPage.slug}
            activeAnchor={activeAnchor}
            lang={lang}
            buildHref={makeHref}
            onNavigateDoc={navigateDoc}
          />
        </aside>

        <div
          ref={scrollMainRef}
          role="region"
          tabIndex={0}
          aria-label={lang === "vi" ? "Nội dung hướng dẫn" : "Documentation content"}
          className="min-w-0 flex-1 overflow-y-auto bg-white px-5 py-8 dark:bg-zinc-950 md:px-10 lg:px-12"
        >
          <main className="mx-auto w-full max-w-3xl pb-16">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              <span>Docs</span>
              <ChevronRight className="h-3 w-3" aria-hidden="true" />
              <span>{currentPage.category[lang]}</span>
              <span className="ml-auto rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                {currentPage.contentType}
              </span>
            </div>

            <div className="border-b border-zinc-200 pb-6 dark:border-zinc-800">
              <div className="flex items-start gap-3">
                <span className="mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
                  <PageIcon className="h-4 w-4" aria-hidden="true" />
                </span>
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
                  {currentPage.title[lang]}
                </h1>
              </div>

              <p className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 text-[14.5px] leading-7 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-200">
                <InlineRichText text={currentPage.tldr[lang]} />
              </p>
            </div>

            <div className="mt-8 space-y-10">
              {currentPage.sections.map((section) => (
                <section
                  key={section.id}
                  id={section.id}
                  tabIndex={-1}
                  className="docs-section space-y-4 focus:outline-none"
                >
                  <div className="space-y-1.5 border-b border-zinc-100 pb-2 dark:border-zinc-900">
                    <h2 className="group flex items-center gap-2 text-xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
                      <a href={`#${section.id}`} className="hover:underline">
                        {section.title[lang]}
                      </a>
                    </h2>
                    {section.summary && (
                      <p className="text-[13.5px] leading-6 text-zinc-500 dark:text-zinc-400">
                        <InlineRichText text={section.summary[lang]} />
                      </p>
                    )}
                  </div>

                  <DocsBlockRenderer
                    blocks={section.blocks}
                    lang={lang}
                    buildHref={makeHref}
                    onNavigateDoc={navigateDoc}
                  />

                  {section.subsections?.map((sub) => (
                    <div
                      key={sub.id}
                      id={sub.id}
                      tabIndex={-1}
                      className="docs-section mt-6 space-y-3 focus:outline-none"
                    >
                      <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-100">
                        <a href={`#${sub.id}`} className="hover:underline">
                          {sub.title[lang]}
                        </a>
                      </h3>
                      <DocsBlockRenderer
                        blocks={sub.blocks}
                        lang={lang}
                        buildHref={makeHref}
                        onNavigateDoc={navigateDoc}
                      />
                    </div>
                  ))}
                </section>
              ))}
            </div>

            <footer className="mt-12 grid grid-cols-1 gap-3 border-t border-zinc-200 pt-6 dark:border-zinc-800 sm:grid-cols-2">
              {prevPage ? (
                <a
                  href={makeHref(prevPage.slug)}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    navigateDoc(prevPage.slug);
                  }}
                  className="flex flex-col rounded-xl border border-zinc-200 p-4 text-left hover:border-zinc-950 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:border-zinc-400 dark:hover:bg-zinc-900/50"
                >
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500">
                    <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                    {lang === "vi" ? "Trang trước" : "Previous"}
                  </span>
                  <span className="mt-1 text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                    {prevPage.navLabel[lang]}
                  </span>
                </a>
              ) : (
                <div />
              )}

              {nextPage ? (
                <a
                  href={makeHref(nextPage.slug)}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    navigateDoc(nextPage.slug);
                  }}
                  className="flex flex-col items-end rounded-xl border border-zinc-200 p-4 text-right hover:border-zinc-950 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:border-zinc-400 dark:hover:bg-zinc-900/50"
                >
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500">
                    {lang === "vi" ? "Trang tiếp theo" : "Next"}
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </span>
                  <span className="mt-1 text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                    {nextPage.navLabel[lang]}
                  </span>
                </a>
              ) : (
                <div />
              )}
            </footer>
          </main>
        </div>

        <aside className="hidden w-56 shrink-0 overflow-y-auto px-4 py-8 xl:block">
          <div className="sticky top-0">
            <DocsToc
              sections={currentPage.sections}
              lang={lang}
              scrollContainerRef={scrollMainRef}
              activeSlug={currentPage.slug}
            />
          </div>
        </aside>
      </div>

      <dialog
        ref={mobileDrawerRef}
        closedby="closerequest"
        aria-labelledby={mobileTitleId}
        onClose={() => setMobileMenuOpen(false)}
        className="ml-0 h-full max-h-dvh w-[min(85vw,320px)] rounded-none border-r border-zinc-200 p-4 dark:border-zinc-800"
      >
        <div className="flex items-center justify-between border-b border-zinc-200 pb-3 dark:border-zinc-800">
          <h1 id={mobileTitleId} className="inline-flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-zinc-100">
            <BrandLogo size={20} decorative />
            <span>{DOCS_HTML_TITLE_SUFFIX}</span>
          </h1>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label={lang === "vi" ? "Đóng menu" : "Close navigation"}
            className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-4">
          <DocsSidebar
            activeSlug={currentPage.slug}
            activeAnchor={activeAnchor}
            lang={lang}
            buildHref={makeHref}
            onNavigateDoc={navigateDoc}
          />
        </div>
      </dialog>

      <DocsSearchModal
        open={searchOpen}
        lang={lang}
        onClose={() => setSearchOpen(false)}
        onSelect={navigateDoc}
      />
    </div>
  );
}
