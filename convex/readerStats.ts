import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  getBookProgressPercent,
  getEffectivePagesReadForStats,
  isChapterOnlyBook,
} from "./bookProgress";
import { summarizeReadDays } from "../lib/readingStreak";
import { lastReadDateFromSessions } from "./bookStatsCache";

/**
 * Leaderboard stats per reader: longest streak, last read day (with the run
 * ending on it), pages read and public book count. Stored so the leaderboard
 * reads one small row per reader instead of everyone's reading history on
 * every visit. Each book's progress is cached in `bookStats` at the same time,
 * for the public pages.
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
    // Progress, streaks and pages only count read days.
    ctx.db
      .query("readingSessions")
      .withIndex("by_user_and_read", (q) =>
        q.eq("userId", userId).eq("isRead", true)
      )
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
  const bookStats = books.map((book) => {
    const bookSessions = sessionsByBook.get(book._id) ?? [];
    const progress = getBookProgressPercent(book, bookSessions);
    if (!isChapterOnlyBook(book)) {
      pagesRead += ((book.totalPages ?? 0) * progress) / 100;
    }
    return {
      bookId: book._id,
      progress,
      pagesRead: getEffectivePagesReadForStats(book, bookSessions),
      lastReadDate: lastReadDateFromSessions(bookSessions),
    };
  });

  // Days marked ahead of time don't count until they arrive (as on the
  // profile). The server only knows UTC, so for readers ahead of UTC a day
  // that starts before UTC's is picked up by their next change or the daily
  // refresh; their streak stays alive meanwhile because the last counted
  // day is still "yesterday".
  const latestDate = new Date().toISOString().slice(0, 10);

  return {
    stats: {
      ...summarizeReadDays(readDays, latestDate),
      pagesRead: Math.round(pagesRead),
      publicBookCount: books.filter((book) => book.isPublic).length,
    },
    bookStats,
  };
}

async function writeReaderStats(ctx: MutationCtx, userId: string) {
  const { stats, bookStats } = await computeReaderStats(ctx, userId);
  await writeBookStats(ctx, userId, bookStats);
  const existing = await ctx.db
    .query("readerStats")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  if (existing) {
    // Leave unchanged rows alone: every write re-runs every open leaderboard.
    const unchanged =
      existing.longestStreak === stats.longestStreak &&
      existing.lastReadDate === stats.lastReadDate &&
      existing.lastRunLength === stats.lastRunLength &&
      existing.pagesRead === stats.pagesRead &&
      existing.publicBookCount === stats.publicBookCount;
    if (!unchanged) {
      await ctx.db.patch(existing._id, { ...stats, updatedAt: Date.now() });
    }
  } else {
    await ctx.db.insert("readerStats", { userId, ...stats, updatedAt: Date.now() });
  }
}

/**
 * Saves each book's progress to `bookStats`, touching only rows that changed
 * (every write re-runs the public pages), and drops rows for deleted books.
 */
async function writeBookStats(
  ctx: MutationCtx,
  userId: string,
  bookStats: {
    bookId: Id<"books">;
    progress: number;
    pagesRead: number;
    lastReadDate: string | null;
  }[]
) {
  const existingRows = await ctx.db
    .query("bookStats")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  const existingByBook = new Map(existingRows.map((row) => [row.bookId, row]));

  for (const book of bookStats) {
    const existing = existingByBook.get(book.bookId);
    existingByBook.delete(book.bookId);
    if (!existing) {
      await ctx.db.insert("bookStats", { userId, ...book });
    } else if (
      existing.progress !== book.progress ||
      existing.pagesRead !== book.pagesRead ||
      existing.lastReadDate !== book.lastReadDate
    ) {
      await ctx.db.patch(existing._id, {
        progress: book.progress,
        pagesRead: book.pagesRead,
        lastReadDate: book.lastReadDate,
      });
    }
  }
  // Whatever is left belongs to books that no longer exist.
  for (const row of existingByBook.values()) {
    await ctx.db.delete(row._id);
  }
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
  const bookRows = await ctx.db
    .query("bookStats")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const row of bookRows) await ctx.db.delete(row._id);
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
