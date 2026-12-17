import { v } from "convex/values";
import { query } from "./_generated/server";
import { getClerkId } from "./authHelpers";
import {
  currentStreakFor,
  isDateKey,
  leaderboardPoints,
} from "../lib/readingStreak";

const MAX_LIMIT = 200;

/**
 * Every reader who shares at least one public book (archived or not), ranked by
 * points (see POINTS in lib/readingStreak.ts):
 *   current streak days × 10 + longest streak days × 5 + pages read ÷ 20.
 * Ties go to the longer current streak, then longest streak, then pages.
 * Readers with no points yet are listed last, unranked.
 *
 * Stats and public book counts come from the readerStats table
 * (convex/readerStats.ts). Streaks and
 * pages count every book, so they match the reader's profile. `today` is the
 * viewer's local date, the same "today" the profile uses.
 *
 * Ranking needs every reader, so it's always computed in full; `limit` only
 * trims the list sent back. `viewer` is the signed-in reader's own entry
 * wherever it falls.
 */
export const getStreakLeaderboard = query({
  args: { today: v.string(), limit: v.number() },
  handler: async (ctx, args) => {
    if (!isDateKey(args.today)) throw new Error("Invalid date");
    const today = args.today;
    const limit = Math.max(1, Math.min(MAX_LIMIT, Math.floor(args.limit)));
    const viewerId = await getClerkId(ctx);

    // Readers with at least one public book (archived or not): archiving only
    // sets a book aside from the reader's active log, and their public
    // profile still lists it. The count is kept on readerStats so this never
    // reads the books table.
    const readerRows = await ctx.db
      .query("readerStats")
      .withIndex("by_public_book_count", (q) => q.gt("publicBookCount", 0))
      .collect();

    const readers = await Promise.all(
      readerRows.map(async (stats) => {
        const userId = stats.userId;
        const publicBookCount = stats.publicBookCount ?? 0;
        const user = await ctx.db
          .query("users")
          .withIndex("by_clerk_id", (q) => q.eq("clerkId", userId))
          .unique();
        if (!user) return null;

        const current = currentStreakFor(
          {
            lastReadDate: stats.lastReadDate,
            lastRunLength: stats.lastRunLength,
          },
          today
        );
        const longestStreak = Math.max(stats.longestStreak, current.days);
        const pagesRead = stats.pagesRead;
        const points = leaderboardPoints({
          currentStreak: current.days,
          longestStreak,
          pagesRead,
        });

        return {
          slug: user.slug,
          name: user.name || "Reader",
          imageUrl: user.imageUrl ?? null,
          currentStreak: current.days,
          readToday: current.readToday,
          longestStreak,
          pagesRead,
          lastReadDate: stats.lastReadDate,
          points,
          publicBooks: publicBookCount,
          isViewer: viewerId !== null && userId === viewerId,
        };
      })
    );

    const sorted = readers
      .filter((reader) => reader !== null)
      .sort(
        (a, b) =>
          b.points.total - a.points.total ||
          b.currentStreak - a.currentStreak ||
          b.longestStreak - a.longestStreak ||
          b.pagesRead - a.pagesRead ||
          (b.lastReadDate ?? "").localeCompare(a.lastReadDate ?? "") ||
          a.name.localeCompare(b.name)
      );

    // Readers with the same points share a rank (1, 1, 3).
    let previousPoints = -1;
    let previousRank = 0;
    const ranked = sorted.map((reader, position) => {
      let rank: number | null = null;
      if (reader.points.total > 0) {
        rank =
          reader.points.total === previousPoints ? previousRank : position + 1;
        previousPoints = reader.points.total;
        previousRank = rank;
      }
      return { ...reader, rank, position };
    });

    return {
      entries: ranked.slice(0, limit),
      total: ranked.length,
      onStreak: ranked.filter((reader) => reader.currentStreak > 0).length,
      signedIn: viewerId !== null,
      viewer: ranked.find((reader) => reader.isViewer) ?? null,
    };
  },
});
