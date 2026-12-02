"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { format } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { convexQuery } from "@convex-dev/react-query";
import type { FunctionReturnType } from "convex/server";
import { ChevronRight, Flame, Trophy } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type LeaderboardEntry = FunctionReturnType<
  typeof api.leaderboard.getStreakLeaderboard
>[number];

/**
 * Readers on an active streak, longest first. Uses the viewer's local date so
 * streaks match the ones shown on profiles.
 */
export function useStreakLeaderboard() {
  const [today] = useState(() => format(new Date(), "yyyy-MM-dd"));
  return useQuery(
    convexQuery(api.leaderboard.getStreakLeaderboard, { today })
  );
}

const plural = (count: number, word: string) =>
  `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

/** Gold, silver, bronze for ranks 1–3. */
const MEDAL_STYLES: Record<number, string> = {
  1: "bg-amber-400 text-amber-950 dark:bg-amber-400 dark:text-amber-950",
  2: "bg-slate-300 text-slate-800 dark:bg-slate-400 dark:text-slate-950",
  3: "bg-orange-300 text-orange-950 dark:bg-orange-400/90 dark:text-orange-950",
};

const AVATAR_RINGS: Record<number, string> = {
  1: "ring-amber-400",
  2: "ring-slate-300 dark:ring-slate-400",
  3: "ring-orange-300 dark:ring-orange-400/90",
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

function RankBadge({ rank, className }: { rank: number; className?: string }) {
  return (
    <span
      className={cn(
        "flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums",
        MEDAL_STYLES[rank] ?? "bg-muted text-muted-foreground",
        className
      )}
    >
      {rank}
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
        "inline-flex items-center gap-1 font-semibold tabular-nums text-orange-600 dark:text-orange-400",
        className
      )}
    >
      <Flame className="h-3.5 w-3.5 shrink-0" />
      {plural(days, "day")}
    </span>
  );
}

/** sm+ grid order and offset for list positions 0–2, giving 2nd · 1st · 3rd. */
const PODIUM_SLOTS = [
  "sm:order-2",
  "sm:order-1 sm:pt-4",
  "sm:order-3 sm:pt-4",
];

/** One of the top three readers, shown side by side on Discover. */
function TopReader({ entry }: { entry: LeaderboardEntry }) {
  return (
    <Link
      href={`/user/${entry.slug}`}
      className={cn(
        "group flex min-w-0 flex-col items-center rounded-lg px-1 py-3 text-center transition-colors hover:bg-muted/60 sm:px-3 sm:py-4",
        entry.rank === 1 && "bg-amber-50/70 dark:bg-amber-400/[0.07]"
      )}
    >
      <span className="relative">
        <Avatar
          entry={entry}
          size={entry.rank === 1 ? 64 : 52}
          className={cn("ring-2 ring-offset-2 ring-offset-card", AVATAR_RINGS[entry.rank])}
        />
        <RankBadge
          rank={entry.rank}
          className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 ring-2 ring-card"
        />
      </span>
      <span className="mt-3 w-full truncate text-sm font-semibold text-foreground group-hover:underline">
        {entry.name}
      </span>
      <StreakCount days={entry.streakDays} className="mt-0.5 text-xs sm:text-sm" />
    </Link>
  );
}

/**
 * The three readers with the longest active streaks, with a link to the full
 * leaderboard. Renders nothing when nobody is on a streak.
 */
export function TopReaders({ className }: { className?: string }) {
  const { data, isPending } = useStreakLeaderboard();

  if (isPending) {
    return (
      <Card className={cn("p-4 sm:p-5", className)}>
        <Skeleton className="h-5 w-32" />
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex flex-col items-center gap-2 py-3">
              <Skeleton className="h-14 w-14 rounded-full" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3 w-12" />
            </div>
          ))}
        </div>
      </Card>
    );
  }

  if (!data || data.length === 0) return null;

  const top = data.slice(0, 3);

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
          {data.length > 3 ? `All ${data.length}` : "Leaderboard"}
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      <div
        className={cn(
          "mt-3 grid gap-1 sm:gap-3",
          top.length === 1 ? "grid-cols-1" : top.length === 2 ? "grid-cols-2" : "grid-cols-3"
        )}
      >
        {/* Rank order on mobile; on wider screens a podium with the leader
            raised in the middle (2nd, 1st, 3rd). */}
        {top.map((entry, index) => (
          <div
            key={entry.slug}
            className={cn(
              "min-w-0",
              top.length === 3 && PODIUM_SLOTS[index]
            )}
          >
            <TopReader entry={entry} />
          </div>
        ))}
      </div>
    </Card>
  );
}

/** Full ranked list for /leaderboard. */
export function LeaderboardList() {
  const { data, isPending } = useStreakLeaderboard();

  if (isPending) {
    return (
      <Card className="divide-y divide-border">
        {Array.from({ length: 6 }).map((_, index) => (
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

  if (!data || data.length === 0) {
    return (
      <Card className="flex flex-col items-center p-8 text-center sm:p-12">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <Flame className="h-6 w-6 text-muted-foreground" />
        </span>
        <p className="mt-3 text-base font-semibold text-foreground">
          No active streaks yet
        </p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Mark a day as read on a public book to start yours and appear here.
        </p>
      </Card>
    );
  }

  return (
    <Card className="divide-y divide-border overflow-hidden">
      {data.map((entry) => (
        <Link
          key={entry.slug}
          href={`/user/${entry.slug}`}
          className={cn(
            "flex items-center gap-3 px-3 py-3 transition-colors hover:bg-muted/60 sm:px-4",
            entry.rank === 1 && "bg-amber-50/70 dark:bg-amber-400/[0.07]"
          )}
        >
          <RankBadge rank={entry.rank} />
          <Avatar
            entry={entry}
            size={40}
            className={cn(
              entry.rank <= 3 && "ring-2 ring-offset-2 ring-offset-card",
              AVATAR_RINGS[entry.rank]
            )}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-foreground">
              {entry.name}
            </span>
            <span className="block text-xs text-muted-foreground">
              {entry.readToday ? "Read today" : "Last read yesterday"}
            </span>
          </span>
          <StreakCount days={entry.streakDays} className="shrink-0 text-sm" />
        </Link>
      ))}
    </Card>
  );
}
