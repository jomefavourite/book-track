import { v } from "convex/values";
import { query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getClerkId } from "./authHelpers";
import {
  isDateKey,
  summarizeRecentReading,
  type StreakSession,
} from "../lib/readingStreak";

const MAX_LIMIT = 200;

/**
 * Every reader who shares at least one public (non-archived) book, ranked by
 * their current reading streak. Readers on a streak get a rank (equal streaks
 * share one: 1, 1, 3); the rest follow unranked, most recently read first.
 *
 * The streak counts every book, so it matches the number on their profile.
 * `today` is the viewer's local date (yyyy-MM-dd), the same "today" the
 * profile page uses, so the two never disagree by a day.
 *
 * Ranking needs every reader, so it is always computed in full; `limit` only
 * trims the list sent back. `viewer` is the signed-in reader's own entry
 * wherever it falls, so the page can show their standing without loading
 * every page.
 */
export const getStreakLeaderboard = query({
  args: { today: v.string(), limit: v.number() },
  handler: async (ctx, args) => {
    if (!isDateKey(args.today)) throw new Error("Invalid date");
    const today = args.today;
    const limit = Math.max(1, Math.min(MAX_LIMIT, Math.floor(args.limit)));
    const viewerId = await getClerkId(ctx);

    const publicBooks = await ctx.db
      .query("books")
      .withIndex("by_public", (q) => q.eq("isPublic", true))
      .collect();
    const publicBookCounts = new Map<string, number>();
    for (const book of publicBooks) {
      if (book.isArchived) continue;
      publicBookCounts.set(book.userId, (publicBookCounts.get(book.userId) ?? 0) + 1);
    }

    const readers = await Promise.all(
      Array.from(publicBookCounts, async ([userId, publicBookCount]) => {
        const user = await ctx.db
          .query("users")
          .withIndex("by_clerk_id", (q) => q.eq("clerkId", userId))
          .unique();
        if (!user) return null;

        // Sessions of deleted books don't count, same as the profile heatmap.
        const bookExists = new Map<Id<"books">, boolean>();
        async function* sessions(): AsyncGenerator<StreakSession> {
          const newestFirst = ctx.db
            .query("readingSessions")
            .withIndex("by_user_and_date", (q) =>
              q.eq("userId", userId).lte("date", today)
            )
            .order("desc");
          for await (const session of newestFirst) {
            let counts = session.isRead && !session.isMissed;
            if (counts) {
              let exists = bookExists.get(session.bookId);
              if (exists === undefined) {
                exists = (await ctx.db.get(session.bookId)) !== null;
                bookExists.set(session.bookId, exists);
              }
              counts = exists;
            }
            yield { date: session.date, counts };
          }
        }
        const reading = await summarizeRecentReading(sessions(), today);

        return {
          slug: user.slug,
          name: user.name || "Reader",
          imageUrl: user.imageUrl ?? null,
          streakDays: reading.days,
          readToday: reading.readToday,
          lastReadDate: reading.lastReadDate,
          publicBooks: publicBookCount,
          isViewer: viewerId !== null && userId === viewerId,
        };
      })
    );

    const sorted = readers
      .filter((reader) => reader !== null)
      .sort(
        (a, b) =>
          b.streakDays - a.streakDays ||
          Number(b.readToday) - Number(a.readToday) ||
          (b.lastReadDate ?? "").localeCompare(a.lastReadDate ?? "") ||
          a.name.localeCompare(b.name)
      );

    let previousStreak = -1;
    let previousRank = 0;
    const ranked = sorted.map((reader, position) => {
      let rank: number | null = null;
      if (reader.streakDays > 0) {
        rank = reader.streakDays === previousStreak ? previousRank : position + 1;
        previousStreak = reader.streakDays;
        previousRank = rank;
      }
      return { ...reader, rank, position };
    });

    return {
      entries: ranked.slice(0, limit),
      total: ranked.length,
      onStreak: ranked.filter((reader) => reader.rank !== null).length,
      signedIn: viewerId !== null,
      viewer: ranked.find((reader) => reader.isViewer) ?? null,
    };
  },
});
