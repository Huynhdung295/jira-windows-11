import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { detectTicketKeyFromUrl } from "../extension/src/extractor.ts";
import { APP_HTML_TITLE, renderBrandSvg } from "../shared/brand.ts";
import {
  detectBrowserExtensionsTarget,
  resolveExtensionConnectionState,
} from "../shared/extensionBridge.ts";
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

  it("distinguishes connected, version/build outdated, legacy unbridged, and missing Extension states", () => {
    const diagV11 = {
      extensionVersion: "1.1.0",
      extensionBuildId: "abcd1234",
      lastSeenExtVersion: null,
      lastSeenExtAt: null,
      hasExtensionSyncHistory: false,
    };

    assert.equal(resolveExtensionConnectionState("pending", diagV11).status, "checking");
    assert.equal(
      resolveExtensionConnectionState(
        { installed: true, version: "1.1.0", buildId: "abcd1234", paired: true, autoClip: false },
        null,
      ).status,
      "checking",
    );

    const okState = resolveExtensionConnectionState(
      {
        installed: true,
        version: "1.1.0",
        buildId: "abcd1234",
        paired: true,
        autoClip: true,
        supportsReload: true,
      },
      diagV11,
    );
    assert.equal(okState.status, "connected");
    assert.equal(okState.reason, null);
    assert.equal(okState.autoClip, true);

    const verMismatch = resolveExtensionConnectionState(
      {
        installed: true,
        version: "1.0.5",
        buildId: "old00001",
        paired: true,
        autoClip: false,
        supportsReload: true,
      },
      diagV11,
    );
    assert.equal(verMismatch.status, "outdated");
    assert.equal(verMismatch.reason, "version_mismatch");
    assert.equal(verMismatch.installedVersion, "1.0.5");
    assert.equal(verMismatch.expectedVersion, "1.1.0");
    assert.equal(verMismatch.canOneClickReload, true);

    const buildMismatch = resolveExtensionConnectionState(
      {
        installed: true,
        version: "1.1.0",
        buildId: "oldbuild",
        paired: true,
        autoClip: false,
        supportsReload: true,
      },
      diagV11,
    );
    assert.equal(buildMismatch.status, "outdated");
    assert.equal(buildMismatch.reason, "build_mismatch");
    assert.equal(buildMismatch.canOneClickReload, true);

    // Global DB history from Chrome must NEVER cause Edge (where extension isn't installed) to claim "outdated"!
    const edgeWithChromeDbHistoryOnly = resolveExtensionConnectionState(
      { installed: false },
      { ...diagV11, hasExtensionSyncHistory: true },
      "Microsoft Edge",
    );
    assert.equal(edgeWithChromeDbHistoryOnly.status, "missing");
    assert.equal(edgeWithChromeDbHistoryOnly.reason, "not_installed");

    // Per-browser legacy tracking marks ONLY Google Chrome as outdated while Edge stays missing
    const legacyDiagChromeOnly = {
      ...diagV11,
      seenBrowsers: {
        "Google Chrome": { version: "legacy", at: "2026-11-28T15:00:00.000Z" },
      },
    };
    const chromeLegacyOutdated = resolveExtensionConnectionState(
      { installed: false },
      legacyDiagChromeOnly,
      "Google Chrome",
    );
    assert.equal(chromeLegacyOutdated.status, "outdated");
    assert.equal(chromeLegacyOutdated.reason, "legacy_unbridged");
    assert.equal(chromeLegacyOutdated.expectedVersion, "1.1.0");

    const edgeStillMissing = resolveExtensionConnectionState(
      { installed: false },
      legacyDiagChromeOnly,
      "Microsoft Edge",
    );
    assert.equal(edgeStillMissing.status, "missing");
    assert.equal(edgeStillMissing.reason, "not_installed");

    // Brand new vault with no extension installed -> missing
    const freshMissing = resolveExtensionConnectionState({ installed: false }, diagV11, "Google Chrome");
    assert.equal(freshMissing.status, "missing");
    assert.equal(freshMissing.reason, "not_installed");

    // Updated extension already active in Chrome, Edge lacks it -> missing
    const secondaryBrowserMissing = resolveExtensionConnectionState(
      { installed: false },
      {
        ...diagV11,
        seenBrowsers: {
          "Google Chrome": { version: "1.1.0", at: "2026-11-28T15:00:00.000Z" },
        },
        hasExtensionSyncHistory: true,
      },
      "Microsoft Edge",
    );
    assert.equal(secondaryBrowserMissing.status, "missing");
    assert.equal(secondaryBrowserMissing.reason, "not_installed");

    assert.deepEqual(
      detectBrowserExtensionsTarget(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      ),
      { browserName: "Google Chrome", extensionsUrl: "chrome://extensions" },
    );
    assert.deepEqual(
      detectBrowserExtensionsTarget(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      ),
      { browserName: "Microsoft Edge", extensionsUrl: "edge://extensions" },
    );
    assert.deepEqual(
      detectBrowserExtensionsTarget(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 OPR/114.0.0.0",
      ),
      { browserName: "Opera", extensionsUrl: "opera://extensions" },
    );
  });
});
