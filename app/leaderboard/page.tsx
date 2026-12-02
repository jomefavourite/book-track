import type { Metadata } from "next";
import LeaderboardPageClient from "./LeaderboardPageClient";
import { createPageMetadata } from "@/lib/metadata";

export const metadata: Metadata = createPageMetadata({
  title: "Reading Streak Leaderboard",
  description:
    "Every BookTrackr reader who shares a public book, ranked by their current reading streak.",
  path: "/leaderboard",
});

export default function LeaderboardPage() {
  return <LeaderboardPageClient />;
}
