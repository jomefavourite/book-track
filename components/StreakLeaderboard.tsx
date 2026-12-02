"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { format } from "date-fns";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { convexQuery } from "@convex-dev/react-query";
import type { FunctionReturnType } from "convex/server";
import {
  ArrowDown,
  Award,
  BookOpen,
  ChevronRight,
  Flame,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import LoadMoreOnScroll from "@/components/LoadMoreOnScroll";
import { POINTS } from "@/lib/readingStreak";
import { cn } from "@/lib/utils";

type LeaderboardData = FunctionReturnType<
  typeof api.leaderboard.getStreakLeaderboard
>;
export type LeaderboardEntry = LeaderboardData["entries"][number];

const PAGE_SIZE = 20;
const VIEWER_ROW_ID = "leaderboard-you";
export const HOW_RANKING_WORKS_ID = "how-ranking-works";

/**
 * Readers with public books, ranked by points. Uses the viewer's local date so
 * streaks match the ones shown on profiles. Keeps the previous result on
 * screen while a bigger page loads.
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

const compactNumber = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

function ordinal(n: number) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/* ------------------------------------------------------------------ */
/* The three things readers are ranked on                              */
/* ------------------------------------------------------------------ */

type StatKey = "currentStreak" | "longestStreak" | "pages";

const STATS: Record<
  StatKey,
  {
    label: string;
    icon: LucideIcon;
    iconClass: string;
    /** Points and what they're per, e.g. ["10 pts", "per day"]. */
    rate: [string, string];
    description: string;
  }
> = {
  currentStreak: {
    label: "Current streak",
    icon: Flame,
    iconClass: "text-orange-600 dark:text-orange-400",
    rate: [`${POINTS.perCurrentStreakDay} pts`, "per day"],
    description: "Days in a row you're reading right now. Counts the most.",
  },
  longestStreak: {
    label: "Longest streak",
    icon: Award,
    iconClass: "text-amber-600 dark:text-amber-400",
    rate: [`${POINTS.perLongestStreakDay} pts`, "per day"],
    description: "Your best run ever. You keep it even after a streak ends.",
  },
  pages: {
    label: "Pages read",
    icon: BookOpen,
    iconClass: "text-sky-600 dark:text-sky-400",
    rate: ["1 pt", `per ${POINTS.pagesPerPoint} pages`],
    description: "Every page you've read across your books.",
  },
};

function statValue(entry: LeaderboardEntry, key: StatKey) {
  switch (key) {
    case "currentStreak":
      return plural(entry.currentStreak, "day");
    case "longestStreak":
      return plural(entry.longestStreak, "day");
    case "pages":
      return entry.pagesRead.toLocaleString();
  }
}

/** Short wording for chips: "2-day streak", "Best 16 days", "35.7K pages". */
function chipLabel(entry: LeaderboardEntry, key: StatKey) {
  switch (key) {
    case "currentStreak":
      return entry.currentStreak > 0
        ? `${entry.currentStreak}-day streak`
        : "No streak";
    case "longestStreak":
      return `Best ${plural(entry.longestStreak, "day")}`;
    case "pages":
      return `${compactNumber.format(entry.pagesRead)} pages`;
  }
}

/**
 * The visible explanation of the ranking: what earns points and how ties are
 * broken. Lives at the top of /leaderboard, linked from Discover.
 */
export function HowRankingWorks({ className }: { className?: string }) {
  return (
    <section
      id={HOW_RANKING_WORKS_ID}
      aria-labelledby={`${HOW_RANKING_WORKS_ID}-title`}
      className={cn("scroll-mt-24 rounded-lg border border-border bg-muted/30 p-4", className)}
    >
      <h2
        id={`${HOW_RANKING_WORKS_ID}-title`}
        className="text-sm font-semibold text-foreground"
      >
        How ranking works
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
        Readers earn points from three things. Reading every day is the fastest
        way up, and a long streak still counts after it ends.
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-3">
        {(Object.keys(STATS) as StatKey[]).map((key) => {
          const stat = STATS[key];
          const Icon = stat.icon;
          return (
            <li
              key={key}
              className="flex items-center gap-3 rounded-md border border-border bg-card px-3 py-2 sm:flex-col sm:items-start sm:gap-1 sm:p-3"
            >
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Icon className={cn("h-4 w-4 shrink-0", stat.iconClass)} />
                  {stat.label}
                </p>
                <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">
                  {stat.description}
                </p>
              </div>
              <p className="shrink-0 text-right tabular-nums sm:order-first sm:text-left">
                <span className="text-base font-bold text-foreground">
                  {stat.rate[0]}
                </span>
                <span className="ml-1 text-xs text-muted-foreground">
                  {stat.rate[1]}
                </span>
              </p>
            </li>
          );
        })}
      </ul>
      <p className="mt-2.5 text-xs text-muted-foreground">
        Points are added up, highest first. Ties go to the longer current
        streak, then the longest streak, then pages read.
      </p>
    </section>
  );
}

/** Current streak, longest streak and pages, in words, with their icons. */
function StatChips({
  entry,
  stacked = false,
  singleLine = false,
  className,
}: {
  entry: LeaderboardEntry;
  /** One per line (podium) instead of in a row. */
  stacked?: boolean;
  /** Keep to one line, clipping what doesn't fit (sticky bar). */
  singleLine?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex text-xs text-muted-foreground",
        stacked
          ? "flex-col items-center gap-0.5 text-[11px] sm:text-xs"
          : singleLine
            ? "items-center gap-x-2.5 overflow-hidden"
            : "flex-wrap items-center gap-x-2.5 gap-y-0.5",
        className
      )}
    >
      {(Object.keys(STATS) as StatKey[]).map((key) => {
        const stat = STATS[key];
        const Icon = stat.icon;
        const muted = key === "currentStreak" && entry.currentStreak === 0;
        return (
          <span
            key={key}
            className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums"
            title={`${stat.label}: ${statValue(entry, key)}`}
          >
            <Icon
              className={cn("h-3 w-3 shrink-0", muted ? "opacity-60" : stat.iconClass)}
            />
            <span className={cn(!muted && "text-foreground/80")}>
              {chipLabel(entry, key)}
            </span>
          </span>
        );
      })}
    </span>
  );
}

function PointsTotal({
  total,
  className,
}: {
  total: number;
  className?: string;
}) {
  return (
    <span className={cn("shrink-0 text-right tabular-nums", className)}>
      <span className="text-sm font-bold text-foreground">
        {total.toLocaleString()}
      </span>
      <span className="ml-0.5 text-xs text-muted-foreground">pts</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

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
      aria-label={rank !== null ? `Rank ${rank}` : "Not ranked yet"}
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
      <PointsTotal total={entry.points.total} className="mt-0.5" />
      <StatChips entry={entry} stacked className="mt-1.5" />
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
          <Skeleton className="h-3 w-24" />
        </div>
      ))}
    </div>
  );
}

/** "You're 12th of 45" with the reader's three stats under it. */
function ViewerSummary({
  viewer,
  total,
  withPoints = false,
}: {
  viewer: LeaderboardEntry;
  total?: number;
  /** Add " · 373 pts" to the title, for when there's no points column. */
  withPoints?: boolean;
}) {
  const place =
    viewer.rank === null
      ? "You're not ranked yet"
      : total !== undefined
        ? `You're ${ordinal(viewer.rank)} of ${total.toLocaleString()}`
        : `You're ${ordinal(viewer.rank)}`;
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-semibold text-foreground">
        {place}
        {withPoints && viewer.rank !== null && (
          <span className="font-medium text-muted-foreground">
            {" · "}
            {viewer.points.total.toLocaleString()} pts
          </span>
        )}
      </span>
      {viewer.rank === null ? (
        <span className="block truncate text-xs text-muted-foreground">
          Log a day of reading to earn points
        </span>
      ) : (
        <StatChips entry={viewer} singleLine className="mt-0.5" />
      )}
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
      <PointsTotal total={viewer.points.total} />
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/**
 * The three highest-ranked readers with what earned them their place, the
 * signed-in reader's own place, and links to the full leaderboard and its
 * explanation. Renders nothing until some reader shares a public book.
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
            Ranked by current streak, longest streak and pages read.{" "}
            <Link
              href={`/leaderboard#${HOW_RANKING_WORKS_ID}`}
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              How it works
            </Link>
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
            Nobody has earned points yet. Log a day of reading to take the top
            spot.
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

/** Column layout for sm+ rows and their header. */
const TABLE_COLUMNS =
  "sm:grid sm:grid-cols-[1.5rem_minmax(0,1fr)_6.5rem_6.5rem_6.5rem_4.5rem] sm:gap-4";

/** One stat cell on sm+: the value and the points it earned. */
function StatCell({
  entry,
  statKey,
  points,
}: {
  entry: LeaderboardEntry;
  statKey: StatKey;
  points: number;
}) {
  const stat = STATS[statKey];
  const Icon = stat.icon;
  const muted = statKey === "currentStreak" && entry.currentStreak === 0;
  return (
    <span className="hidden text-right tabular-nums sm:block">
      <span
        className={cn(
          "inline-flex items-center gap-1 text-sm",
          muted ? "text-muted-foreground" : "font-semibold text-foreground"
        )}
      >
        <Icon className={cn("h-3.5 w-3.5", muted ? "opacity-60" : stat.iconClass)} />
        {statValue(entry, statKey)}
      </span>
      <span className="block text-[11px] text-muted-foreground">
        +{points.toLocaleString()} pts
      </span>
    </span>
  );
}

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
        "flex scroll-mt-24 items-center gap-3 px-3 py-3 transition-colors hover:bg-muted/60 sm:items-center sm:px-4",
        TABLE_COLUMNS,
        entry.isViewer && "bg-primary/[0.06] dark:bg-primary/[0.09]"
      )}
    >
      <RankBadge rank={entry.rank} />
      <span className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar entry={entry} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-foreground">
              {entry.name}
            </span>
            {entry.isViewer && <YouPill />}
          </span>
          {/* Mobile: the three stats under the name. */}
          <StatChips entry={entry} className="mt-0.5 sm:hidden" />
          <span className="hidden truncate text-xs text-muted-foreground sm:block">
            {plural(entry.publicBooks, "public book")}
          </span>
        </span>
      </span>
      <StatCell entry={entry} statKey="currentStreak" points={entry.points.currentStreak} />
      <StatCell entry={entry} statKey="longestStreak" points={entry.points.longestStreak} />
      <StatCell entry={entry} statKey="pages" points={entry.points.pages} />
      <PointsTotal total={entry.points.total} />
    </Link>
  );
}

function TableHeader() {
  return (
    <div
      className={cn(
        "hidden border-b border-border bg-muted/40 px-4 py-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground sm:grid",
        TABLE_COLUMNS
      )}
      aria-hidden
    >
      <span>#</span>
      <span>Reader</span>
      <span className="text-right">{STATS.currentStreak.label}</span>
      <span className="text-right">{STATS.longestStreak.label}</span>
      <span className="text-right">{STATS.pages.label}</span>
      <span className="text-right">Points</span>
    </div>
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
 * Everyone who shares a public book, ranked by points: a podium for the top
 * three, then a table showing each reader's current streak, longest streak
 * and pages, and the points each earned. Loads 20 at a time. A signed-in
 * reader's own row stays pinned to the bottom of the screen until it scrolls
 * into view, with a button to jump to it.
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
          <Trophy className="h-6 w-6 text-muted-foreground" />
        </span>
        <p className="mt-3 text-base font-semibold text-foreground">
          No readers yet
        </p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Make one of your books public and log a day of reading to appear here.
        </p>
      </Card>
    );
  }

  const podium = data.entries.filter((entry) => entry.rank !== null).slice(0, 3);
  const rest = data.entries.slice(podium.length);
  const firstUnranked = rest.findIndex((entry) => entry.rank === null);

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
        <Card className="overflow-hidden">
          <TableHeader />
          <div className="divide-y divide-border">
            {rest.map((entry, index) => (
              <div key={entry.slug}>
                {index === firstUnranked && (
                  <p className="bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground sm:px-4">
                    No points yet
                  </p>
                )}
                <LeaderboardRow entry={entry} viewerRef={setViewerNode} />
              </div>
            ))}
          </div>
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
            <ViewerSummary viewer={viewer} withPoints />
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
