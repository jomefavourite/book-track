"use client";

import Link from "next/link";
import { ChevronLeft, Trophy } from "lucide-react";
import Navigation from "@/components/Navigation";
import { HowRankingWorks, Leaderboard } from "@/components/StreakLeaderboard";

export default function LeaderboardPageClient() {
  return (
    <>
      <Navigation />
      <main className="mx-auto max-w-3xl px-3 pb-8 pt-4 sm:px-6 sm:pt-6">
        <Link
          href="/public"
          className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Discover
        </Link>
        <div className="mb-5 sm:mb-6">
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            <Trophy className="h-6 w-6 text-amber-500 sm:h-7 sm:w-7" />
            Leaderboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground sm:text-base">
            Everyone who shares a public book, ranked by points from their
            current streak, longest streak and pages read.
          </p>
        </div>
        <HowRankingWorks className="mb-5" />
        <Leaderboard />
      </main>
    </>
  );
}
