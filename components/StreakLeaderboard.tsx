"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { format, parse } from "date-fns";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { convexQuery } from "@convex-dev/react-query";
import type { FunctionReturnType } from "convex/server";
import { ArrowDown, ChevronRight, Flame, Trophy } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import LoadMoreOnScroll from "@/components/LoadMoreOnScroll";
import { cn } from "@/lib/utils";

type LeaderboardData = FunctionReturnType<
  typeof api.leaderboard.getStreakLeaderboard
>;
export type LeaderboardEntry = LeaderboardData["entries"][number];

const PAGE_SIZE = 20;
const VIEWER_ROW_ID = "leaderboard-you";

/**
 * Readers with public books, ranked by current streak. Uses the viewer's local
 * date so streaks match the ones shown on profiles. Keeps the previous result
 * on screen while a bigger page loads.
 */
function useStreakLeaderboard(limit: number) {
  const [today] = useState(() => format(new Date(), "yyyy-MM-dd"));
  return useQuery({
    ...convexQuery(api.leaderboard.getStreakLeaderboard, { today, limit }),
    placeholderData: keepPreviousData,
  });
}

/** True while `node` is at least partly on screen. */
function useInView(node: Element | null) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) =>
      setInView(entry.isIntersecting)
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      setInView(false);
    };
  }, [node]);
  return inView;
}

const plural = (count: number, word: string) =>
  `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

function ordinal(n: number) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

function lastReadLabel(entry: LeaderboardEntry) {
  if (entry.rank !== null) {
    return entry.readToday ? "Read today" : "Last read yesterday";
  }
  if (!entry.lastReadDate) return "No recent reading";
  const date = parse(entry.lastReadDate, "yyyy-MM-dd", new Date());
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return `Last read ${format(date, sameYear ? "MMM d" : "MMM d, yyyy")}`;
}

/** Gold, silver, bronze for ranks 1–3. */
const MEDAL_STYLES: Record<number, string> = {
  1: "bg-amber-400 text-amber-950",
  2: "bg-slate-300 text-slate-800 dark:bg-slate-400 dark:text-slate-950",
  3: "bg-orange-300 text-orange-950 dark:bg-orange-400/90",
};

const AVATAR_RINGS: Record<number, string> = {
  1: "ring-2 ring-amber-400 ring-offset-2 ring-offset-card",
  2: "ring-2 ring-slate-300 ring-offset-2 ring-offset-card dark:ring-slate-400",
  3: "ring-2 ring-orange-300 ring-offset-2 ring-offset-card dark:ring-orange-400/90",
};

function Avatar({
  entry,
  size,
  className,
}: {
  entry: LeaderboardEntry;
  size: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted",
        className
      )}
      style={{ width: size, height: size }}
    >
      {entry.imageUrl ? (
        <Image
          src={entry.imageUrl}
          alt=""
          width={size}
          height={size}
          className="h-full w-full object-cover"
          unoptimized
        />
      ) : (
        <span
          className="font-semibold uppercase text-foreground"
          style={{ fontSize: size * 0.4 }}
        >
          {entry.name.charAt(0)}
        </span>
      )}
    </span>
  );
}

function RankBadge({
  rank,
  className,
}: {
  rank: number | null;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums",
        (rank !== null && MEDAL_STYLES[rank]) || "bg-muted text-muted-foreground",
        className
      )}
      aria-label={rank !== null ? `Rank ${rank}` : "Not ranked"}
    >
      {rank ?? "–"}
    </span>
  );
}

function YouPill() {
  return (
    <span className="shrink-0 rounded-full bg-primary px-1.5 py-px text-[10px] font-semibold uppercase leading-4 tracking-wide text-primary-foreground">
      You
    </span>
  );
}

function StreakCount({
  days,
  className,
}: {
  days: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-semibold tabular-nums",
        days > 0
          ? "text-orange-600 dark:text-orange-400"
          : "text-muted-foreground",
        className
      )}
    >
      <Flame className="h-3.5 w-3.5 shrink-0" />
      {plural(days, "day")}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Podium                                                              */
/* ------------------------------------------------------------------ */

/** sm+ grid order and offset for list positions 0–2, giving 2nd · 1st · 3rd. */
const PODIUM_SLOTS = [
  "sm:order-2",
  "sm:order-1 sm:pt-4",
  "sm:order-3 sm:pt-4",
];

function TopReader({
  entry,
  viewerRef,
}: {
  entry: LeaderboardEntry;
  viewerRef?: (node: HTMLElement | null) => void;
}) {
  return (
    <Link
      href={`/user/${entry.slug}`}
      id={entry.isViewer ? VIEWER_ROW_ID : undefined}
      ref={entry.isViewer ? viewerRef : undefined}
      className={cn(
        "group flex min-w-0 scroll-mt-24 flex-col items-center rounded-lg px-1 py-3 text-center transition-colors hover:bg-muted/60 sm:px-3 sm:py-4",
        entry.rank === 1 && "bg-amber-50/70 dark:bg-amber-400/[0.07]",
        entry.isViewer && "ring-1 ring-inset ring-primary/40"
      )}
    >
      <span className="relative">
        <Avatar
          entry={entry}
          size={entry.rank === 1 ? 64 : 52}
          className={entry.rank !== null ? AVATAR_RINGS[entry.rank] : undefined}
        />
        <RankBadge
          rank={entry.rank}
          className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 ring-2 ring-card"
        />
      </span>
      <span className="mt-3 flex w-full items-center justify-center gap-1.5">
        <span className="truncate text-sm font-semibold text-foreground group-hover:underline">
          {entry.name}
        </span>
        {entry.isViewer && <YouPill />}
      </span>
      <StreakCount days={entry.streakDays} className="mt-0.5 text-xs sm:text-sm" />
    </Link>
  );
}

/** Up to three readers; rank order on mobile, a podium on wider screens. */
function Podium({
  entries,
  viewerRef,
}: {
  entries: LeaderboardEntry[];
  viewerRef?: (node: HTMLElement | null) => void;
}) {
  return (
    <div
      className={cn(
        "grid gap-1 sm:gap-3",
        entries.length === 1
          ? "grid-cols-1"
          : entries.length === 2
            ? "grid-cols-2"
            : "grid-cols-3"
      )}
    >
      {entries.map((entry, index) => (
        <div
          key={entry.slug}
          className={cn("min-w-0", entries.length === 3 && PODIUM_SLOTS[index])}
        >
          <TopReader entry={entry} viewerRef={viewerRef} />
        </div>
      ))}
    </div>
  );
}

function PodiumSkeleton() {
  return (
    <div className="grid grid-cols-3 gap-2">
      {[0, 1, 2].map((index) => (
        <div key={index} className="flex flex-col items-center gap-2 py-3">
          <Skeleton className="h-14 w-14 rounded-full" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-3 w-12" />
        </div>
      ))}
    </div>
  );
}

/** "You're 12th" / "You're not on a streak" with the line under it. */
function ViewerSummary({
  viewer,
  total,
}: {
  viewer: LeaderboardEntry;
  total?: number;
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-semibold text-foreground">
        {viewer.rank === null
          ? "You're not on a streak"
          : total !== undefined
            ? `You're ${ordinal(viewer.rank)} of ${total.toLocaleString()}`
            : `You're ${ordinal(viewer.rank)}`}
      </span>
      <span className="block truncate text-xs text-muted-foreground">
        {viewer.rank !== null
          ? lastReadLabel(viewer)
          : "Log today's reading to get ranked"}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Discover: top three + your standing                                 */
/* ------------------------------------------------------------------ */

/**
 * The signed-in reader's place, under the podium on Discover. Hidden when
 * they're already on the podium, and for signed-out visitors.
 */
function YourStanding({ data }: { data: LeaderboardData }) {
  const { viewer } = data;
  if (!data.signedIn) return null;

  const rowClass =
    "mt-3 flex items-center gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2.5 transition-colors hover:bg-muted";

  if (!viewer) {
    return (
      <Link href="/dashboard" className={rowClass}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted">
          <Trophy className="h-4 w-4 text-muted-foreground" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-foreground">
            You&apos;re not on the leaderboard yet
          </span>
          <span className="block text-xs text-muted-foreground">
            Make one of your books public to join
          </span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>
    );
  }

  if (viewer.rank !== null && viewer.position < 3) return null;

  return (
    <Link href={`/leaderboard#${VIEWER_ROW_ID}`} className={rowClass}>
      <RankBadge rank={viewer.rank} />
      <Avatar entry={viewer} size={36} />
      <ViewerSummary viewer={viewer} total={data.total} />
      {viewer.rank !== null && (
        <StreakCount days={viewer.streakDays} className="shrink-0 text-sm" />
      )}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/**
 * The three readers with the longest active streaks, the signed-in reader's
 * own place, and a link to the full leaderboard. Renders nothing until some
 * reader shares a public book.
 */
export function TopReaders({ className }: { className?: string }) {
  const { data, isPending } = useStreakLeaderboard(3);

  if (isPending) {
    return (
      <Card className={cn("p-4 sm:p-5", className)}>
        <Skeleton className="h-5 w-32" />
        <div className="mt-4">
          <PodiumSkeleton />
        </div>
      </Card>
    );
  }

  if (!data || data.total === 0) return null;
  const podium = data.entries.filter((entry) => entry.rank !== null);

  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Trophy className="h-4 w-4 text-amber-500" />
            Top readers
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
            Longest reading streaks going right now
          </p>
        </div>
        <Link
          href="/leaderboard"
          className="inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-1 text-xs font-medium text-primary hover:bg-muted sm:text-sm"
        >
          See all {data.total.toLocaleString()}
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      <div className="mt-3">
        {podium.length > 0 ? (
          <Podium entries={podium} />
        ) : (
          <p className="rounded-lg bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">
            Nobody is on a streak right now. Read today to take the top spot.
          </p>
        )}
      </div>
      <YourStanding data={data} />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* /leaderboard                                                        */
/* ------------------------------------------------------------------ */

function LeaderboardRow({
  entry,
  viewerRef,
}: {
  entry: LeaderboardEntry;
  viewerRef: (node: HTMLElement | null) => void;
}) {
  return (
    <Link
      href={`/user/${entry.slug}`}
      id={entry.isViewer ? VIEWER_ROW_ID : undefined}
      ref={entry.isViewer ? viewerRef : undefined}
      className={cn(
        "flex scroll-mt-24 items-center gap-3 px-3 py-3 transition-colors hover:bg-muted/60 sm:px-4",
        entry.isViewer && "bg-primary/[0.06] dark:bg-primary/[0.09]"
      )}
    >
      <RankBadge rank={entry.rank} />
      <Avatar entry={entry} size={40} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-foreground">
            {entry.name}
          </span>
          {entry.isViewer && <YouPill />}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {lastReadLabel(entry)}
          <span className="hidden sm:inline">
            {" · "}
            {plural(entry.publicBooks, "public book")}
          </span>
        </span>
      </span>
      <StreakCount days={entry.streakDays} className="shrink-0 text-sm" />
    </Link>
  );
}

function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Card className="divide-y divide-border">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="h-6 w-6 rounded-full" />
          <Skeleton className="h-10 w-10 rounded-full" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="ml-auto h-4 w-16" />
        </div>
      ))}
    </Card>
  );
}

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** A page-size multiple that includes list position `position`. */
function pagesUpTo(position: number) {
  return Math.ceil((position + 1) / PAGE_SIZE) * PAGE_SIZE;
}

/** Scroll the reader's own row into view and flash it so it's easy to spot. */
function scrollToViewerRow(node: HTMLElement) {
  node.scrollIntoView({ behavior: "smooth", block: "center" });
  node.animate?.(
    [
      { boxShadow: "inset 0 0 0 2px var(--primary)" },
      { boxShadow: "inset 0 0 0 2px transparent" },
    ],
    { duration: 1800, delay: 300, easing: "ease-out" }
  );
}

/**
 * Everyone who shares a public book: a podium for the top three streaks, then
 * the rest of the streaks, then readers taking a break. Loads 20 at a time.
 * A signed-in reader's own row stays pinned to the bottom of the screen until
 * it scrolls into view, with a button to jump to it.
 */
export function Leaderboard() {
  // Arriving from "You're 12th" on Discover (/leaderboard#leaderboard-you)
  // loads down to the reader's row and scrolls to it. Read on every render:
  // after a client-side navigation the hash lands in the URL after mount.
  const arrivedForViewer = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash === `#${VIEWER_ROW_ID}`,
    () => false
  );
  const [pageLimit, setPageLimit] = useState(PAGE_SIZE);
  const [viewerPosition, setViewerPosition] = useState(-1);
  const limit = arrivedForViewer
    ? Math.max(pageLimit, pagesUpTo(viewerPosition))
    : pageLimit;
  const { data, isPending, isPlaceholderData } = useStreakLeaderboard(limit);

  const viewer = data?.viewer ?? null;
  const loadedCount = data?.entries.length ?? 0;
  // Remembered so the derived limit above can include the reader's page.
  if (viewer && viewer.position !== viewerPosition) {
    setViewerPosition(viewer.position);
  }

  const [viewerNode, setViewerNode] = useState<HTMLElement | null>(null);
  const viewerInView = useInView(viewerNode);
  const scrollWhenShown = useRef(false);
  const handledArrival = useRef(false);

  useEffect(() => {
    if (!viewerNode) return;
    const arriving = arrivedForViewer && !handledArrival.current;
    if (!arriving && !scrollWhenShown.current) return;
    handledArrival.current ||= arrivedForViewer;
    scrollWhenShown.current = false;
    scrollToViewerRow(viewerNode);
  }, [viewerNode, arrivedForViewer]);

  const jumpToViewer = () => {
    if (!viewer) return;
    if (viewerNode) {
      scrollToViewerRow(viewerNode);
    } else {
      // Their row isn't loaded yet: load down to it, then scroll.
      scrollWhenShown.current = true;
      setPageLimit((current) => Math.max(current, pagesUpTo(viewer.position)));
    }
  };

  if (isPending) {
    return (
      <>
        <Skeleton className="mb-3 h-4 w-40" />
        <Card className="mb-4 p-3 sm:p-4">
          <PodiumSkeleton />
        </Card>
        <ListSkeleton />
      </>
    );
  }

  if (!data || data.total === 0) {
    return (
      <Card className="flex flex-col items-center p-8 text-center sm:p-12">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <Flame className="h-6 w-6 text-muted-foreground" />
        </span>
        <p className="mt-3 text-base font-semibold text-foreground">
          No readers yet
        </p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Make one of your books public and mark a day as read to appear here.
        </p>
      </Card>
    );
  }

  const podium = data.entries.filter((entry) => entry.rank !== null).slice(0, 3);
  const rest = data.entries.slice(podium.length);
  const firstOffStreak = rest.findIndex((entry) => entry.rank === null);

  return (
    <>
      <p className="mb-3 text-sm text-muted-foreground">
        {plural(data.total, "reader")} ·{" "}
        <span className="font-medium text-orange-600 dark:text-orange-400">
          {data.onStreak.toLocaleString()} on a streak
        </span>
      </p>

      {data.signedIn && !viewer && (
        <Link
          href="/dashboard"
          className="mb-4 flex items-center gap-3 rounded-lg border border-dashed border-border px-4 py-3 text-sm transition-colors hover:bg-muted/60"
        >
          <Trophy className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 text-muted-foreground">
            <span className="font-medium text-foreground">
              You&apos;re not on the leaderboard yet.
            </span>{" "}
            Make one of your books public to join.
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Link>
      )}

      {podium.length > 0 && (
        <Card className="mb-4 p-3 sm:p-4">
          <Podium entries={podium} viewerRef={setViewerNode} />
        </Card>
      )}

      {rest.length > 0 && (
        <Card className="divide-y divide-border overflow-hidden">
          {rest.map((entry, index) => (
            <div key={entry.slug}>
              {index === firstOffStreak && (
                <p className="bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground sm:px-4">
                  Not on a streak right now
                </p>
              )}
              <LeaderboardRow entry={entry} viewerRef={setViewerNode} />
            </div>
          ))}
        </Card>
      )}

      <LoadMoreOnScroll
        status={
          isPlaceholderData
            ? "LoadingMore"
            : loadedCount < data.total
              ? "CanLoadMore"
              : "Exhausted"
        }
        loadMore={(count) => setPageLimit(Math.max(pageLimit, limit) + count)}
        pageSize={PAGE_SIZE}
        loadedCount={loadedCount}
        loadingLabel="Loading more readers…"
      />

      {/* Your row, pinned above the mobile tab bar until it's on screen. */}
      {viewer && (
        <div
          className={cn(
            "sticky bottom-[calc(var(--mobile-tabbar-offset)+0.75rem)] z-30 mt-4 transition-all duration-200",
            viewerInView
              ? "pointer-events-none translate-y-2 opacity-0"
              : "opacity-100"
          )}
          aria-hidden={viewerInView}
        >
          <div className="flex items-center gap-3 rounded-xl border border-primary/30 bg-card/95 px-3 py-2.5 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-card/85 sm:px-4">
            <RankBadge rank={viewer.rank} />
            <Avatar entry={viewer} size={36} />
            <ViewerSummary viewer={viewer} />
            {viewer.rank !== null && (
              <StreakCount
                days={viewer.streakDays}
                className="hidden shrink-0 text-sm min-[400px]:inline-flex"
              />
            )}
            <Button
              size="sm"
              variant="secondary"
              className="h-8 shrink-0 gap-1 rounded-full px-3"
              onClick={jumpToViewer}
              tabIndex={viewerInView ? -1 : undefined}
            >
              Jump
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
