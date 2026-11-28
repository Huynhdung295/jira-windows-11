import { BRAND_MARK_GEOMETRY, BRAND_MARK_VIEWBOX } from "../../shared/brand.ts";

interface BrandLogoProps {
  size?: number;
  decorative?: boolean;
  label?: string;
  className?: string;
}

export function BrandLogo({
  size = 24,
  decorative = true,
  label = "Jira Controller",
  className = "",
}: BrandLogoProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-md bg-zinc-950 text-white shadow-xs ring-1 ring-zinc-950/10 dark:bg-zinc-100 dark:text-zinc-950 dark:ring-white/15 ${className}`}
      style={{ width: size, height: size }}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
    >
      <svg viewBox={BRAND_MARK_VIEWBOX} fill="none" className="h-full w-full" aria-hidden="true">
        <path fillRule="evenodd" d={BRAND_MARK_GEOMETRY.cardPath} fill="currentColor" />
        <path d={BRAND_MARK_GEOMETRY.cornerFoldPath} fill="currentColor" opacity="0.55" />
      </svg>
    </span>
  );
}
