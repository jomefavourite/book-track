"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

type PaginationStatus =
  | "LoadingFirstPage"
  | "CanLoadMore"
  | "LoadingMore"
  | "Exhausted";

/**
 * Sits under a paginated list and loads the next page when it scrolls into
 * view, and keeps loading while it stays in view. Filtered pages can come
 * back short or empty, so it also loads on its own until `loadedCount` reaches
 * one page: a loading skeleton can push it off screen, and the list would
 * otherwise wait for a scroll that never comes. The button is a fallback for
 * keyboards and for browsers without IntersectionObserver.
 */
export default function LoadMoreOnScroll({
  status,
  loadMore,
  pageSize,
  loadedCount,
  loadingLabel = "Loading more books…",
}: {
  status: PaginationStatus;
  loadMore: (numItems: number) => void;
  pageSize: number;
  /** How many matching items are loaded so far */
  loadedCount: number;
  loadingLabel?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      // Start loading a little before the user reaches the bottom.
      { rootMargin: "400px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (status !== "CanLoadMore") return;
    if (inView || loadedCount < pageSize) loadMore(pageSize);
  }, [inView, status, loadMore, pageSize, loadedCount]);

  if (status === "Exhausted" || status === "LoadingFirstPage") {
    return <div ref={ref} aria-hidden />;
  }

  return (
    <div ref={ref} className="mt-6 flex justify-center">
      {status === "LoadingMore" ? (
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {loadingLabel}
        </span>
      ) : (
        <Button variant="outline" size="sm" onClick={() => loadMore(pageSize)}>
          Load more
        </Button>
      )}
    </div>
  );
}
