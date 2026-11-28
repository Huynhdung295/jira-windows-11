export const APP_BRAND_NAME = "Jira Controller";
export const APP_HTML_TITLE = "Jira Controller";
export const DOCS_HTML_TITLE_SUFFIX = "Jira Controller Docs";
export const SERVICE_ID = "jira-controller";

export const BRAND_MARK_VIEWBOX = "0 0 32 32";

/**
 * Monochrome Jira Controller icon on a 32x32 grid:
 * - Outer ticket frame with right-top corner cut & inner spec lines
 * - Overlapping lower-right snapshot/sync badge cut smoothly via evenodd
 */
export const BRAND_MARK_GEOMETRY = {
  // Clean geometric stacked ticket + offline vault pulse on 32x32 grid
  cardPath:
    "M8.25 6.5 H20.25 L24.25 10.5 V23.5 A2 2 0 0 1 22.25 25.5 H8.25 A2 2 0 0 1 6.25 23.5 V8.5 A2 2 0 0 1 8.25 6.5 Z M10 11.5 H18.5 V13.6 H10 Z M10 15.6 H20.5 V17.7 H10 Z M10 19.7 H16.5 V21.8 H10 Z",
  cornerFoldPath: "M20.25 6.5 V10.5 H24.25 Z",
} as const;

export function renderBrandSvg(options?: {
  variant?: "badge" | "mark";
  adaptiveDark?: boolean;
}): string {
  const variant = options?.variant ?? "badge";
  const adaptiveDark = options?.adaptiveDark ?? true;
  const glyphColor = variant === "mark" ? "currentColor" : "#ffffff";
  const styleBlock =
    variant === "badge" && adaptiveDark
      ? `<style>
    .jc-bg{fill:#09090b;stroke:#27272a}
    @media (prefers-color-scheme:dark){
      .jc-bg{fill:#09090b;stroke:#52525b}
    }
  </style>`
      : "";
  const backgroundRect =
    variant === "badge"
      ? `<rect class="jc-bg" x="1.25" y="1.25" width="29.5" height="29.5" rx="7.5" fill="#09090b" stroke="#27272a" stroke-width="1.2"/>`
      : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${BRAND_MARK_VIEWBOX}" fill="none">
  ${styleBlock}
  ${backgroundRect}
  <path fill-rule="evenodd" d="${BRAND_MARK_GEOMETRY.cardPath}" fill="${glyphColor}"/>
  <path d="${BRAND_MARK_GEOMETRY.cornerFoldPath}" fill="${glyphColor}" opacity="0.55"/>
</svg>
`;
}
