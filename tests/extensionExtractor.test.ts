import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { detectTicketKeyFromUrl } from "../extension/src/extractor.ts";
import { APP_HTML_TITLE, renderBrandSvg } from "../shared/brand.ts";
import { DOC_PAGES, resolveDocPage, searchDocs } from "../src/docs/content/index.ts";
import { buildDocHref, isDashboardPathname, isDocsPathname, isMcpPathname, parseAppRoute } from "../src/lib/appRoute.ts";
import { handleRequest } from "../server.ts";

describe("Extension URL Detection, Docs Routing & Brand Favicon Assets", () => {
  it("extracts ticket key accurately from full /browse, board ?selectedIssue=, and /issues routes", () => {
    assert.equal(
      detectTicketKeyFromUrl("https://demo.atlassian.net/browse/SCRUM-3"),
      "SCRUM-3",
    );
    assert.equal(
      detectTicketKeyFromUrl("https://example.atlassian.net/jira/software/projects/PSD/boards/1?selectedIssue=PSD-50230"),
      "PSD-50230",
    );
    assert.equal(
      detectTicketKeyFromUrl("https://demo.atlassian.net/jira/your-work"),
      null,
    );
  });

  it("handles /docs, /guide, /dashboard, and /mcp routes without affecting root ticket view and serves SVG assets", async () => {
    assert.equal(isDocsPathname("/"), false);
    assert.equal(parseAppRoute("/").mode, "tickets");
    assert.equal(isDashboardPathname("/dashboard"), true);
    assert.equal(isMcpPathname("/mcp"), true);
    assert.equal(parseAppRoute("/dashboard").mode, "dashboard");
    assert.equal(parseAppRoute("/mcp").mode, "mcp");
    assert.equal(isDocsPathname("/docs"), true);
    assert.equal(isDocsPathname("/guide/extension"), true);
    assert.equal(parseAppRoute("/docs/extension").docSlug, "extension");
    assert.equal(buildDocHref("diff-and-mcp", "/guide"), "/guide/diff-and-mcp");

    const svg = renderBrandSvg({ variant: "badge", adaptiveDark: true });
    assert.ok(svg.includes("<svg") && svg.includes("prefers-color-scheme:dark"));

    const [resHtml, resDash, resMcp, resDocs, resIco] = await Promise.all([
      handleRequest(new Request("http://127.0.0.1:4590/")),
      handleRequest(new Request("http://127.0.0.1:4590/dashboard")),
      handleRequest(new Request("http://127.0.0.1:4590/mcp")),
      handleRequest(new Request("http://127.0.0.1:4590/docs")),
      handleRequest(new Request("http://127.0.0.1:4590/favicon.ico")),
    ]);
    assert.equal(resHtml.status, 200);
    assert.equal(resDash.status, 200);
    assert.equal(resMcp.status, 200);
    assert.equal(resDocs.status, 200);
    assert.equal(resIco.status, 204);
    const html = await resHtml.text();
    assert.ok(html.includes(`<title>${APP_HTML_TITLE}</title>`));
    assert.ok(html.includes('name="application-name" content="jira-controller"'));
    assert.ok(html.includes('/favicon.svg'));

    // Multi-page Docs Portal & Ctrl+K full-text search index sanity checks
    assert.ok(DOC_PAGES.length >= 8);
    assert.equal(resolveDocPage("dashboard").slug, "dashboard");
    const mcpHits = searchDocs("save_local_note", "vi");
    assert.ok(mcpHits.some((h) => h.slug === "mcp-bridge"));
    const extHits = searchDocs("auto-clip", "vi");
    assert.ok(extHits.some((h) => h.slug === "extension"));
    const ttHits = searchDocs("Time-Travel", "en");
    assert.ok(ttHits.some((h) => h.slug === "dashboard"));
  });
});
