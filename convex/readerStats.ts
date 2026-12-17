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
import {
  EMPTY_PUBLIC_LIBRARY,
  applyPublicLibraryChange,
  countPublicLibrary,
  samePublicLibrary,
  sumPublicLibrary,
  type PublicLibraryCounts,
} from "./publicLibrary";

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

  const publicLibrary = countPublicLibrary(
    books.map((book, index) => ({
      isPublic: book.isPublic,
      isArchived: book.isArchived,
      progress: bookStats[index].progress,
      pagesRead: bookStats[index].pagesRead,
    }))
  );

  return {
    stats: {
      ...summarizeReadDays(readDays, latestDate),
      pagesRead: Math.round(pagesRead),
      publicBookCount: publicLibrary.totalBooks,
      publicLibrary,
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
      existing.publicBookCount === stats.publicBookCount &&
      samePublicLibrary(existing.publicLibrary, stats.publicLibrary);
    if (!unchanged) {
      await ctx.db.patch(existing._id, { ...stats, updatedAt: Date.now() });
      await updatePublicLibraryStats(
        ctx,
        existing.publicLibrary ?? EMPTY_PUBLIC_LIBRARY,
        stats.publicLibrary
      );
    }
  } else {
    await ctx.db.insert("readerStats", { userId, ...stats, updatedAt: Date.now() });
    await updatePublicLibraryStats(ctx, EMPTY_PUBLIC_LIBRARY, stats.publicLibrary);
  }
}

/**
 * Moves the /public totals by one reader's change. Does nothing until
 * rebuildPublicLibraryStats has created the row (getPublicBooksStats counts
 * the books directly until then), and skips the write when nothing moved.
 */
async function updatePublicLibraryStats(
  ctx: MutationCtx,
  previous: PublicLibraryCounts,
  next: PublicLibraryCounts
) {
  if (samePublicLibrary(previous, next)) return;
  const row = await ctx.db.query("publicLibraryStats").first();
  if (!row) return;
  await ctx.db.patch(row._id, {
    ...applyPublicLibraryChange(row, previous, next),
    updatedAt: Date.now(),
  });
}

/**
 * Rebuilds the /public totals from every reader's stored share. Runs after
 * each full refresh, so any drift lasts a day at most. Reads only readers
 * with public books (a few small rows).
 */
async function writePublicLibraryStats(ctx: MutationCtx) {
  const readers = await ctx.db
    .query("readerStats")
    .withIndex("by_public_book_count", (q) => q.gt("publicBookCount", 0))
    .collect();
  const totals = sumPublicLibrary(readers.map((reader) => reader.publicLibrary));
  const row = await ctx.db.query("publicLibraryStats").first();
  if (!row) {
    await ctx.db.insert("publicLibraryStats", { ...totals, updatedAt: Date.now() });
  } else if (!samePublicLibrary(row, totals)) {
    await ctx.db.patch(row._id, { ...totals, updatedAt: Date.now() });
  }
}

export const rebuildPublicLibraryStats = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await writePublicLibraryStats(ctx);
    return null;
  },
});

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
  if (existing) {
    await ctx.db.delete(existing._id);
    if (existing.publicLibrary) {
      await updatePublicLibraryStats(
        ctx,
        existing.publicLibrary,
        EMPTY_PUBLIC_LIBRARY
      );
    }
  }
  const bookRows = await ctx.db
    .query("bookStats")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const row of bookRows) await ctx.db.delete(row._id);
}

const BATCH_SIZE = 10;

/**
 * Recomputes every user's stats, a batch at a time, then rebuilds the /public
 * totals. Run daily by the cron, and once after deploying to fill in
 * existing readers:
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
    } else {
      await writePublicLibraryStats(ctx);
    }
    return null;
  },
});
