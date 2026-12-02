import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { getBookProgressPercent, isChapterOnlyBook } from "./bookProgress";
import { summarizeReadDays } from "../lib/readingStreak";

/**
 * Leaderboard stats per reader: longest streak, last read day (with the run
 * ending on it) and pages read. Stored so the leaderboard reads one small row
 * per reader instead of everyone's reading history on every visit.
 *
 * Mutations that change reading call scheduleReaderStatsRefresh(); a daily
 * cron recomputes everyone as a safety net for anything that slips through.
 */

/** Recomputes one reader's stats from their full history. */
async function computeReaderStats(ctx: MutationCtx, userId: string) {
  const [books, sessions] = await Promise.all([
    ctx.db
      .query("books")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
    ctx.db
      .query("readingSessions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
  ]);

  const sessionsByBook = new Map<Id<"books">, Doc<"readingSessions">[]>();
  for (const session of sessions) {
    const list = sessionsByBook.get(session.bookId);
    if (list) list.push(session);
    else sessionsByBook.set(session.bookId, [session]);
  }

  // Same day rules as the profile heatmap: any book marked read, not missed,
  // and the book still exists.
  const bookIds = new Set(books.map((book) => book._id));
  const readDays = sessions
    .filter(
      (session) =>
        session.isRead && !session.isMissed && bookIds.has(session.bookId)
    )
    .map((session) => session.date);

  // Same total as "Pages read" on the profile (getProfileStats).
  let pagesRead = 0;
  for (const book of books) {
    if (isChapterOnlyBook(book)) continue;
    const progress = getBookProgressPercent(book, sessionsByBook.get(book._id) ?? []);
    pagesRead += ((book.totalPages ?? 0) * progress) / 100;
  }

  // Days marked ahead of time don't count until they arrive (as on the
  // profile). The server only knows UTC, so for readers ahead of UTC a day
  // that starts before UTC's is picked up by their next change or the daily
  // refresh; their streak stays alive meanwhile because the last counted
  // day is still "yesterday".
  const latestDate = new Date().toISOString().slice(0, 10);

  return {
    ...summarizeReadDays(readDays, latestDate),
    pagesRead: Math.round(pagesRead),
  };
}

async function writeReaderStats(ctx: MutationCtx, userId: string) {
  const stats = await computeReaderStats(ctx, userId);
  const existing = await ctx.db
    .query("readerStats")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  const row = { ...stats, updatedAt: Date.now() };
  if (existing) await ctx.db.patch(existing._id, row);
  else await ctx.db.insert("readerStats", { userId, ...row });
}

/** Call from any mutation that changes a reader's reading days or pages. */
export async function scheduleReaderStatsRefresh(
  ctx: MutationCtx,
  userId: string
) {
  await ctx.scheduler.runAfter(0, internal.readerStats.refreshReaderStats, {
    userId,
  });
}

export const refreshReaderStats = internalMutation({
  args: { userId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await writeReaderStats(ctx, args.userId);
    return null;
  },
});

export async function deleteReaderStats(ctx: MutationCtx, userId: string) {
  const existing = await ctx.db
    .query("readerStats")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  if (existing) await ctx.db.delete(existing._id);
}

const BATCH_SIZE = 10;

/**
 * Recomputes every user's stats, a batch at a time. Run daily by the cron,
 * and once after deploying to fill in existing readers:
 *   npx convex run readerStats:refreshAllReaderStats
 */
export const refreshAllReaderStats = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("users")
      .paginate({ cursor: args.cursor ?? null, numItems: BATCH_SIZE });
    for (const user of page.page) {
      await writeReaderStats(ctx, user.clerkId);
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.readerStats.refreshAllReaderStats, {
        cursor: page.continueCursor,
      });
    }
    return null;
  },
});
