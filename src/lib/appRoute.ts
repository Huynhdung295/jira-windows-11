export const DOCS_ROUTE_BASE = "/docs";
export const GUIDE_ROUTE_BASE = "/guide";
export const DASHBOARD_ROUTE_BASE = "/dashboard";
export const MCP_ROUTE_BASE = "/mcp";
export const DEFAULT_DOC_SLUG = "overview";

export interface AppRoute {
  mode: "tickets" | "dashboard" | "mcp" | "docs";
  basePrefix: "/docs" | "/guide";
  docSlug: string;
  hash: string;
}

export function isDocsPathname(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, "") || "/";
  return (
    clean === DOCS_ROUTE_BASE ||
    clean.startsWith(`${DOCS_ROUTE_BASE}/`) ||
    clean === GUIDE_ROUTE_BASE ||
    clean.startsWith(`${GUIDE_ROUTE_BASE}/`)
  );
}

export function isDashboardPathname(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, "") || "/";
  return clean === DASHBOARD_ROUTE_BASE || clean.startsWith(`${DASHBOARD_ROUTE_BASE}/`);
}

export function isMcpPathname(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, "") || "/";
  return clean === MCP_ROUTE_BASE || clean.startsWith(`${MCP_ROUTE_BASE}/`);
}

export function parseAppRoute(pathname: string, hash = ""): AppRoute {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (isDashboardPathname(clean)) {
    return {
      mode: "dashboard",
      basePrefix: DOCS_ROUTE_BASE,
      docSlug: DEFAULT_DOC_SLUG,
      hash,
    };
  }
  if (isMcpPathname(clean)) {
    return {
      mode: "mcp",
      basePrefix: DOCS_ROUTE_BASE,
      docSlug: DEFAULT_DOC_SLUG,
      hash,
    };
  }
  if (!isDocsPathname(clean)) {
    return {
      mode: "tickets",
      basePrefix: DOCS_ROUTE_BASE,
      docSlug: DEFAULT_DOC_SLUG,
      hash,
    };
  }
  const basePrefix: "/docs" | "/guide" = clean.startsWith(GUIDE_ROUTE_BASE)
    ? GUIDE_ROUTE_BASE
    : DOCS_ROUTE_BASE;
  const rest = clean.slice(basePrefix.length).replace(/^\/+/, "");
  const [slugPart] = rest.split("/");
  return {
    mode: "docs",
    basePrefix,
    docSlug: slugPart || DEFAULT_DOC_SLUG,
    hash: hash.replace(/^#/, ""),
  };
}

export function buildDocHref(
  slug: string,
  basePrefix: "/docs" | "/guide" = DOCS_ROUTE_BASE,
  anchor?: string,
): string {
  const cleanSlug = slug === DEFAULT_DOC_SLUG ? "" : `/${slug.replace(/^\/+/, "")}`;
  const hashPart = anchor ? `#${anchor.replace(/^#/, "")}` : "";
  return `${basePrefix}${cleanSlug}${hashPart}`;
}
