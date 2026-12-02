import type { Metadata } from "next";
import LeaderboardPageClient from "./LeaderboardPageClient";
import { createPageMetadata } from "@/lib/metadata";

export const metadata: Metadata = createPageMetadata({
  title: "Reading Streak Leaderboard",
  description:
    "Readers with the longest reading streaks going right now on BookTrackr.",
  path: "/leaderboard",
});

export default function LeaderboardPage() {
  return <LeaderboardPageClient />;
}
