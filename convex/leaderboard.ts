import { v } from "convex/values";
import { query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import {
  countCurrentStreak,
  isDateKey,
  type StreakSession,
} from "../lib/readingStreak";

/**
 * Readers on an active reading streak, longest first.
 *
 * Only readers who share at least one public (non-archived) book are listed,
 * since their profile is already public. The streak itself counts every book,
 * so it matches the number shown on their profile.
 *
 * `today` is the viewer's local date (yyyy-MM-dd), the same "today" the
 * profile page uses, so the two never disagree by a day.
 */
export const getStreakLeaderboard = query({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    if (!isDateKey(args.today)) throw new Error("Invalid date");
    const today = args.today;

    const publicBooks = await ctx.db
      .query("books")
      .withIndex("by_public", (q) => q.eq("isPublic", true))
      .collect();
    const readerIds = Array.from(
      new Set(
        publicBooks.filter((book) => !book.isArchived).map((book) => book.userId)
      )
    );

    const entries = await Promise.all(
      readerIds.map(async (userId) => {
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

        const streak = await countCurrentStreak(sessions(), today);
        if (streak.days === 0) return null;

        const user = await ctx.db
          .query("users")
          .withIndex("by_clerk_id", (q) => q.eq("clerkId", userId))
          .unique();
        if (!user) return null;

        return {
          slug: user.slug,
          name: user.name || "Reader",
          imageUrl: user.imageUrl ?? null,
          streakDays: streak.days,
          readToday: streak.readToday,
        };
      })
    );

    const ranked = entries
      .filter((entry) => entry !== null)
      .sort(
        (a, b) =>
          b.streakDays - a.streakDays ||
          Number(b.readToday) - Number(a.readToday) ||
          a.name.localeCompare(b.name)
      );

    // Equal streaks share a rank (1, 1, 3).
    return ranked.map((entry) => {
      const firstWithSameStreak = ranked.findIndex(
        (other) => other.streakDays === entry.streakDays
      );
      return { ...entry, rank: firstWithSameStreak + 1 };
    });
  },
});
