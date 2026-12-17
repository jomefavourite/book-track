import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  getBookProgressPercent,
  getEffectivePagesReadForStats,
} from "./bookProgress";

/**
 * Reads of the per-book `bookStats` cache (written by convex/readerStats.ts).
 * Lists that show progress use these instead of reading every session of
 * every book, so they read one small row per book and don't re-run on every
 * logged or replanned day. A book without a cached row (or a row from before
 * a field existed) falls back to its sessions.
 */
export type BookStatsSummary = {
  progress: number;
  pagesRead: number;
  /** Latest day marked read (any reset cycle); null when never read */
  lastReadDate: string | null;
};

/** Latest read, non-missed day among a book's sessions. */
export function lastReadDateFromSessions(
  sessions: Pick<Doc<"readingSessions">, "isRead" | "isMissed" | "date">[]
): string | null {
  let latest: string | null = null;
  for (const session of sessions) {
    if (!session.isRead || session.isMissed) continue;
    if (latest === null || session.date > latest) latest = session.date;
  }
  return latest;
}

async function computeFromSessions(
  ctx: QueryCtx,
  book: Doc<"books">
): Promise<BookStatsSummary> {
  // Progress, pages and the last read day only count read days.
  const sessions = await ctx.db
    .query("readingSessions")
    .withIndex("by_book_and_read", (q) =>
      q.eq("bookId", book._id).eq("isRead", true)
    )
    .collect();
  return {
    progress: getBookProgressPercent(book, sessions),
    pagesRead: getEffectivePagesReadForStats(book, sessions),
    lastReadDate: lastReadDateFromSessions(sessions),
  };
}

function fromRow(row: Doc<"bookStats">): BookStatsSummary | null {
  // Rows written before lastReadDate existed can't answer for it.
  if (row.lastReadDate === undefined) return null;
  return {
    progress: row.progress,
    pagesRead: row.pagesRead,
    lastReadDate: row.lastReadDate,
  };
}

/** Cached stats for one book. */
export async function getBookStats(
  ctx: QueryCtx,
  book: Doc<"books">
): Promise<BookStatsSummary> {
  const row = await ctx.db
    .query("bookStats")
    .withIndex("by_book", (q) => q.eq("bookId", book._id))
    .unique();
  return (row && fromRow(row)) ?? computeFromSessions(ctx, book);
}

/** Cached stats for one reader's books, reading their cache rows in one go. */
export async function getBookStatsForOwner(
  ctx: QueryCtx,
  userId: string,
  books: Doc<"books">[]
): Promise<Map<Id<"books">, BookStatsSummary>> {
  const rows = await ctx.db
    .query("bookStats")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  const rowByBook = new Map(rows.map((row) => [row.bookId, row]));
  const entries = await Promise.all(
    books.map(async (book) => {
      const row = rowByBook.get(book._id);
      const stats = (row && fromRow(row)) ?? (await computeFromSessions(ctx, book));
      return [book._id, stats] as const;
    })
  );
  return new Map(entries);
}
