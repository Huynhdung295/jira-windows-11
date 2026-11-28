import { type RefObject, useEffect, useRef, useState } from "react";

interface SentinelOptions {
  hasMore: boolean;
  loading?: boolean;
  onLoadMore: () => void;
  rootRef?: RefObject<Element | null>;
  rootMargin?: string;
}

/**
 * Triggers `onLoadMore` whenever the sentinel element enters the scroll viewport.
 */
export function useInfiniteSentinel({
  hasMore,
  loading = false,
  onLoadMore,
  rootRef,
  rootMargin = "160px",
}: SentinelOptions) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const cbRef = useRef(onLoadMore);
  cbRef.current = onLoadMore;

  useEffect(() => {
    if (!hasMore || loading) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          cbRef.current();
        }
      },
      {
        root: rootRef?.current ?? null,
        rootMargin,
      },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, rootRef, rootMargin]);

  return sentinelRef;
}

/**
 * Progressive infinite-scroll slice helper for in-memory lists (comments, history, audit log, attachments).
 */
export function useProgressiveSlice<T>(
  items: readonly T[],
  step = 20,
  resetKey?: unknown,
  rootRef?: RefObject<Element | null>,
) {
  const [visibleCount, setVisibleCount] = useState(step);

  useEffect(() => {
    setVisibleCount(step);
  }, [resetKey, step]);

  const clampedCount = Math.min(items.length, Math.max(step, visibleCount));
  const hasMore = clampedCount < items.length;

  const loadMore = () => {
    setVisibleCount((prev) => Math.min(items.length, prev + step));
  };

  const sentinelRef = useInfiniteSentinel({
    hasMore,
    onLoadMore: loadMore,
    rootRef,
  });

  return {
    visibleItems: items.slice(0, clampedCount),
    visibleCount: clampedCount,
    totalCount: items.length,
    hasMore,
    loadMore,
    sentinelRef,
  };
}
