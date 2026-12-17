import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { internalMutation, mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import {
  parseDateFromStorage,
  formatDateForStorage,
  getAllDaysInRange,
  distributePagesAcrossDays,
  distributeChaptersAcrossDays,
} from "./dateUtils";
import {
  getBookProgressPercent,
  getEffectivePagesReadForStats,
  isChapterOnlyBook,
} from "./bookProgress";
import { normalizeTagKey, sanitizeTags } from "../lib/bookTags";
import { getBookStatus } from "../lib/bookStatus";
import { registerUserTags } from "./userTags";
import {
  nextResetGeneration,
  planUndoReset,
  snapshotForReset,
} from "./resetUndo";
import { getClerkId, requireClerkId } from "./authHelpers";
import { scheduleReaderStatsRefresh } from "./readerStats";

/**
 * Look up the profile slug (username) for each book owner, so links can use
 * /user/<slug> instead of the raw Clerk ID. One lookup per distinct owner.
 */
async function getOwnerSlugs(ctx: QueryCtx, clerkIds: string[]) {
  const slugs = new Map<string, string | undefined>();
  await Promise.all(
    Array.from(new Set(clerkIds)).map(async (clerkId) => {
      const user = await ctx.db
        .query("users")
        .withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId))
        .first();
      slugs.set(clerkId, user?.slug);
    })
  );
  return slugs;
}

const isValidPositiveInteger = (value: number | undefined): value is number =>
  value !== undefined && Number.isInteger(value) && value > 0;

const isValidPositiveNumber = (value: number | undefined): value is number =>
  value !== undefined && Number.isFinite(value) && value > 0;

const isChapterOnlyTracking = (options: {
  progressStyle?: "pages" | "chapters";
  ignorePages?: boolean;
}) => options.progressStyle === "chapters" && options.ignorePages === true;

export const createBook = mutation({
  args: {
    name: v.string(),
    author: v.optional(v.string()),
    totalPages: v.optional(v.number()),
    totalChapters: v.optional(v.number()),
    readingMode: v.union(v.literal("calendar"), v.literal("fixed-days")),
    startMonth: v.optional(v.string()),
    endMonth: v.optional(v.string()),
    startYear: v.optional(v.number()),
    endYear: v.optional(v.number()),
    daysToRead: v.optional(v.number()),
    startDate: v.string(),
    endDate: v.string(),
    bookOrder: v.optional(v.number()),
    isPublic: v.optional(v.boolean()),
    showCreatorName: v.optional(v.boolean()),
    showCreatorEmail: v.optional(v.boolean()),
    creatorName: v.optional(v.string()),
    creatorEmail: v.optional(v.string()),
    buyLink: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    progressStyle: v.optional(
      v.union(v.literal("pages"), v.literal("chapters"))
    ),
    ignorePages: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    const progressStyle = args.progressStyle ?? "pages";
    const ignorePages = isChapterOnlyTracking({
      progressStyle,
      ignorePages: args.ignorePages,
    });

    if (progressStyle === "chapters" && !isValidPositiveInteger(args.totalChapters)) {
      throw new Error("Total chapters is required for chapter-based books");
    }
    if (!ignorePages && !isValidPositiveNumber(args.totalPages)) {
      throw new Error("Total pages is required unless pages are ignored");
    }

    const bookData: {
      userId: string;
      name: string;
      author?: string;
      totalPages?: number;
      totalChapters?: number;
      progressStyle: "pages" | "chapters";
      ignorePages: boolean;
      readingMode: "calendar" | "fixed-days";
      startMonth?: string;
      endMonth?: string;
      startYear?: number;
      endYear?: number;
      daysToRead?: number;
      startDate: string;
      endDate: string;
      createdAt: number;
      bookOrder?: number;
      isPublic: boolean;
      showCreatorName: boolean;
      showCreatorEmail: boolean;
      creatorName?: string;
      creatorEmail?: string;
      buyLink?: string;
      tags?: string[];
      isArchived: boolean;
      shareMergedReflection: boolean;
    } = {
      userId,
      name: args.name,
      progressStyle,
      ignorePages,
      readingMode: args.readingMode,
      startMonth: args.startMonth,
      endMonth: args.endMonth,
      startYear: args.startYear,
      endYear: args.endYear,
      daysToRead: args.daysToRead,
      startDate: args.startDate,
      endDate: args.endDate,
      createdAt: Date.now(),
      bookOrder: args.bookOrder,
      isPublic: args.isPublic ?? false,
      showCreatorName: args.showCreatorName ?? false,
      showCreatorEmail: args.showCreatorEmail ?? false,
      creatorName: args.creatorName,
      creatorEmail: args.creatorEmail,
      isArchived: false,
      // Daily notes are public by default; visitors only see them while the book is public.
      shareMergedReflection: true,
    };

    // Only include author if it's provided (not undefined)
    if (args.author !== undefined) {
      bookData.author = args.author;
    }

    // Only include buy link if it's provided (not undefined)
    if (args.buyLink !== undefined) {
      bookData.buyLink = args.buyLink;
    }

    const sanitizedTags = sanitizeTags(args.tags);
    if (sanitizedTags.length > 0) {
      bookData.tags = sanitizedTags;
    }
    await registerUserTags(ctx, userId, sanitizedTags);

    if (bookData.progressStyle === "chapters") {
      bookData.totalChapters = args.totalChapters;
    }
    if (args.totalPages !== undefined) {
      bookData.totalPages = args.totalPages;
    }

    console.log("Book data being inserted:", JSON.stringify(bookData, null, 2));

    const bookId = await ctx.db.insert("books", bookData);
    // A first public book puts the reader on the leaderboard.
    if (bookData.isPublic) {
      await scheduleReaderStatsRefresh(ctx, userId);
    }

    return bookId;
  },
});

export const setMergedReflectionSharing = mutation({
  args: {
    bookId: v.id("books"),
    shareMergedReflection: v.boolean(),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }
    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }

    await ctx.db.patch(args.bookId, {
      shareMergedReflection: args.shareMergedReflection,
    });
  },
});

/**
 * One-off: daily notes became public by default, so turn sharing on for books
 * created before that. Visitors still only see them while the book is public.
 * Run until isDone: `npx convex run books:backfillShareDailyNotes '{"cursor":<continueCursor>}'`
 */
export const backfillShareDailyNotes = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("books")
      .paginate({ cursor: args.cursor ?? null, numItems: args.batchSize ?? 200 });

    let updated = 0;
    for (const book of page.page) {
      if (book.shareMergedReflection === true) continue;
      await ctx.db.patch(book._id, { shareMergedReflection: true });
      updated += 1;
    }

    return {
      updated,
      skipped: page.page.length - updated,
      isDone: page.isDone,
      continueCursor: page.isDone ? null : page.continueCursor,
    };
  },
});

export const getBooks = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireClerkId(ctx);

    // Get only active (non-archived) books
    const allBooks = await ctx.db
      .query("books")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .collect();

    const books = allBooks.filter((book) => !(book.isArchived ?? false));

    // Calculate progress for each book
    const booksWithProgress = await Promise.all(
      books.map(async (book) => {
        const sessions = await ctx.db
          .query("readingSessions")
          .withIndex("by_book", (q) => q.eq("bookId", book._id))
          .collect();

        const progress = getBookProgressPercent(book, sessions);

        // Surface the linked community book's status so the UI can, e.g.,
        // block deleting a personal copy while the community book is active.
        const communityBook = book.communityBookId
          ? await ctx.db.get(book.communityBookId)
          : null;

        return {
          ...book,
          progress,
          communityBookStatus: communityBook?.status,
        };
      })
    );

    return booksWithProgress;
  },
});

export const getBook = query({
  args: {
    bookId: v.id("books"),
  },
  handler: async (ctx, args) => {
    const book = await ctx.db.get(args.bookId);
    if (!book) {
      return null;
    }

    // If user is authenticated and owns the book, return it
    const viewerId = await getClerkId(ctx);
    const isOwner = viewerId != null && book.userId === viewerId;
    if (!isOwner && !book.isPublic) {
      // If not owner and not public, return null instead of throwing
      // This allows the frontend to handle the case gracefully
      // (e.g., show "private book" message instead of error)
      return null;
    }
    const creatorSlug = (await getOwnerSlugs(ctx, [book.userId])).get(
      book.userId
    );
    if (isOwner) {
      return { ...book, creatorSlug };
    }

    // If book is public, allow access (even without auth)
    if (book.isPublic) {
      // Return book with conditional creator info
      const result = { ...book, creatorSlug };
      if (!book.showCreatorName) {
        result.creatorName = undefined;
      }
      if (!book.showCreatorEmail) {
        result.creatorEmail = undefined;
      }
      return result;
    }

    // If not owner and not public, return null instead of throwing
    // This allows the frontend to handle the case gracefully
    // (e.g., show "private book" message instead of error)
    return null;
  },
});

export const updateBook = mutation({
  args: {
    bookId: v.id("books"),
    name: v.optional(v.string()),
    author: v.optional(v.string()),
    totalPages: v.optional(v.number()),
    totalChapters: v.optional(v.number()),
    readingMode: v.optional(
      v.union(v.literal("calendar"), v.literal("fixed-days"))
    ),
    startMonth: v.optional(v.string()),
    endMonth: v.optional(v.string()),
    startYear: v.optional(v.number()),
    endYear: v.optional(v.number()),
    daysToRead: v.optional(v.number()),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
    isPublic: v.optional(v.boolean()),
    showCreatorName: v.optional(v.boolean()),
    showCreatorEmail: v.optional(v.boolean()),
    creatorName: v.optional(v.string()),
    creatorEmail: v.optional(v.string()),
    buyLink: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    progressStyle: v.optional(
      v.union(v.literal("pages"), v.literal("chapters"))
    ),
    ignorePages: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }

    // Ensure the book belongs to the authenticated user
    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }
    // Page totals, dates (which replan days) and sharing all feed reader and
    // book stats; book edits are rare, so always refresh.
    await scheduleReaderStatsRefresh(ctx, userId);

    const updates: {
      name?: string;
      author?: string;
      totalPages?: number;
      totalChapters?: number;
      readingMode?: "calendar" | "fixed-days";
      startMonth?: string;
      endMonth?: string;
      startYear?: number;
      endYear?: number;
      daysToRead?: number;
      startDate?: string;
      endDate?: string;
      isPublic?: boolean;
      showCreatorName?: boolean;
      showCreatorEmail?: boolean;
      creatorName?: string;
      creatorEmail?: string;
      buyLink?: string;
      tags?: string[];
      progressStyle?: "pages" | "chapters";
      ignorePages?: boolean;
    } = {};

    if (args.name !== undefined) {
      updates.name = args.name;
    }
    if (args.author !== undefined) {
      updates.author = args.author;
    }
    if (args.totalPages !== undefined) {
      updates.totalPages = args.totalPages;
    }
    if (args.totalChapters !== undefined) {
      updates.totalChapters = args.totalChapters;
    }
    if (args.readingMode !== undefined) {
      updates.readingMode = args.readingMode;
    }
    if (args.startMonth !== undefined) {
      updates.startMonth = args.startMonth;
    }
    if (args.endMonth !== undefined) {
      updates.endMonth = args.endMonth;
    }
    if (args.startYear !== undefined) {
      updates.startYear = args.startYear;
    }
    if (args.endYear !== undefined) {
      updates.endYear = args.endYear;
    }
    if (args.daysToRead !== undefined) {
      updates.daysToRead = args.daysToRead;
    }
    if (args.startDate !== undefined) {
      updates.startDate = args.startDate;
    }
    if (args.endDate !== undefined) {
      updates.endDate = args.endDate;
    }
    if (args.isPublic !== undefined) {
      updates.isPublic = args.isPublic;
    }
    if (args.showCreatorName !== undefined) {
      updates.showCreatorName = args.showCreatorName;
    }
    if (args.showCreatorEmail !== undefined) {
      updates.showCreatorEmail = args.showCreatorEmail;
    }
    if (args.creatorName !== undefined) {
      updates.creatorName = args.creatorName;
    }
    if (args.creatorEmail !== undefined) {
      updates.creatorEmail = args.creatorEmail;
    }
    if (args.buyLink !== undefined) {
      updates.buyLink = args.buyLink;
    }
    if (args.tags !== undefined) {
      updates.tags = sanitizeTags(args.tags);
      await registerUserTags(ctx, userId, updates.tags);
    }
    if (args.progressStyle !== undefined) {
      updates.progressStyle = args.progressStyle;
    }
    if (args.ignorePages !== undefined) {
      updates.ignorePages = args.ignorePages;
    }

    const finalProgressStyle = args.progressStyle ?? book.progressStyle ?? "pages";
    const finalIgnorePages = isChapterOnlyTracking({
      progressStyle: finalProgressStyle,
      ignorePages: args.ignorePages ?? book.ignorePages,
    });
    const finalTotalChapters = args.totalChapters ?? book.totalChapters;
    const finalTotalPages =
      args.totalPages ?? (finalIgnorePages ? book.totalPages : book.totalPages);

    if (finalProgressStyle === "chapters") {
      if (!isValidPositiveInteger(finalTotalChapters)) {
        throw new Error("Total chapters is required for chapter-based books");
      }
      updates.totalChapters = finalTotalChapters;
    } else {
      delete updates.totalChapters;
      updates.ignorePages = false;
    }

    if (!finalIgnorePages && !isValidPositiveNumber(finalTotalPages)) {
      throw new Error("Total pages is required unless pages are ignored");
    }

    // Determine the final values after update
    const finalStartDate = args.startDate ?? book.startDate;
    const finalEndDate = args.endDate ?? book.endDate;

    // Check if dates or totalPages have changed
    const datesChanged =
      args.startDate !== undefined || args.endDate !== undefined;
    const totalPagesChanged = args.totalPages !== undefined;
    const ignorePagesChanged = args.ignorePages !== undefined;

    const currentGeneration = book.resetGeneration ?? 0;

    // If dates or totalPages changed, update reading sessions
    if (datesChanged || totalPagesChanged || ignorePagesChanged) {
      // Get existing sessions for the active cycle only (stale sessions are frozen)
      const existingSessions = (
        await ctx.db
          .query("readingSessions")
          .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
          .collect()
      ).filter((s) => (s.resetGeneration ?? 0) === currentGeneration);

      const newStartDate = parseDateFromStorage(finalStartDate);
      const newEndDate = parseDateFromStorage(finalEndDate);
      const newDistribution =
        !finalIgnorePages && isValidPositiveNumber(finalTotalPages)
          ? distributePagesAcrossDays(finalTotalPages, newStartDate, newEndDate)
          : null;
      const chapterDistribution =
        finalIgnorePages && isValidPositiveInteger(finalTotalChapters)
          ? distributeChaptersAcrossDays(
              finalTotalChapters,
              newStartDate,
              newEndDate
            )
          : null;

      // Create a map of existing sessions by date
      const existingSessionsMap = new Map();
      existingSessions.forEach((session) => {
        existingSessionsMap.set(session.date, session);
      });

      // Get all days in the new date range
      const newDays = getAllDaysInRange(newStartDate, newEndDate);

      // Update or create sessions for each day in the new range
      for (const day of newDays) {
        const dateKey = formatDateForStorage(day);
        const newPlannedPages = newDistribution?.get(dateKey) ?? 0;
        const expectedChapterForDay = chapterDistribution?.get(dateKey);
        const existingSession = existingSessionsMap.get(dateKey);

        if (existingSession) {
          if (!finalIgnorePages && newDistribution) {
            // Update existing session's plannedPages, preserve isRead, isMissed, actualPages
            await ctx.db.patch(existingSession._id, {
              plannedPages: newPlannedPages,
            });
          } else if (
            chapterDistribution &&
            existingSession.chapterNumber != null &&
            expectedChapterForDay !== undefined &&
            existingSession.chapterNumber > expectedChapterForDay
          ) {
            await ctx.db.patch(existingSession._id, {
              chapterNumber: expectedChapterForDay,
            });
          }
        } else {
          // Create new session for this date
          await ctx.db.insert("readingSessions", {
            bookId: args.bookId,
            userId,
            date: dateKey,
            plannedPages: newPlannedPages,
            isRead: false,
            createdAt: Date.now(),
            resetGeneration: currentGeneration,
          });
        }
      }

      // Note: We preserve sessions outside the new date range
      // They won't be shown in the UI but won't be deleted
      // This preserves user data in case they change dates back
    }

    if (
      finalProgressStyle === "chapters" &&
      isValidPositiveInteger(finalTotalChapters)
    ) {
      const existingSessions = (
        await ctx.db
          .query("readingSessions")
          .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
          .collect()
      ).filter((s) => (s.resetGeneration ?? 0) === currentGeneration);

      const shouldClamp =
        book.totalChapters === undefined || finalTotalChapters < book.totalChapters;

      if (shouldClamp) {
        for (const session of existingSessions) {
          if (
            session.chapterNumber !== undefined &&
            session.chapterNumber !== null &&
            session.chapterNumber > finalTotalChapters
          ) {
            await ctx.db.patch(session._id, {
              chapterNumber: finalTotalChapters,
            });
          }
        }
      }
    }

    await ctx.db.patch(args.bookId, updates);
  },
});

export const markBookCompleted = mutation({
  args: {
    bookId: v.id("books"),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }

    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }
    await scheduleReaderStatsRefresh(ctx, userId);

    if (book.markedCompleteAt != null) {
      return;
    }

    await ctx.db.patch(args.bookId, { markedCompleteAt: Date.now() });
  },
});

export const clearMarkedComplete = mutation({
  args: {
    bookId: v.id("books"),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }

    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }
    await scheduleReaderStatsRefresh(ctx, userId);

    if (book.markedCompleteAt == null) {
      return;
    }

    await ctx.db.patch(args.bookId, { markedCompleteAt: undefined });
  },
});

/**
 * Reset a book to start reading again from scratch. The current cycle's reading
 * sessions are preserved but become "stale" (frozen, read-only) by bumping the book's
 * resetGeneration. The book is collapsed to a single day (start = end = today) with no
 * active sessions, so progress reads 0. The client then sends the user to the edit page
 * to move the end date forward, which recreates fresh sessions for the new cycle.
 *
 * `startDate` is the client's local "today" (yyyy-MM-dd) to avoid server timezone drift.
 */
export const resetBook = mutation({
  args: {
    bookId: v.id("books"),
    startDate: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }

    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }
    await scheduleReaderStatsRefresh(ctx, userId);

    const sessions = await ctx.db
      .query("readingSessions")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .collect();

    await ctx.db.patch(args.bookId, {
      // Skips generations of undone cycles so their days stay hidden.
      resetGeneration: nextResetGeneration(book, sessions),
      resetSnapshots: [...(book.resetSnapshots ?? []), snapshotForReset(book)],
      lastResetAt: Date.now(),
      markedCompleteAt: undefined,
      startDate: args.startDate,
      endDate: args.startDate,
    });
  },
});

/**
 * Undoes the latest reset: brings back the previous reading cycle with its
 * dates. Days logged since the reset are kept but hidden. See resetUndo.ts
 */
export const undoResetBook = mutation({
  args: {
    bookId: v.id("books"),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }

    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }

    const sessions = await ctx.db
      .query("readingSessions")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .collect();

    const plan = planUndoReset(book, sessions);
    if (!plan) {
      throw new Error("This book has no reset to undo");
    }

    await scheduleReaderStatsRefresh(ctx, userId);
    await ctx.db.patch(args.bookId, plan.patch);
  },
});

export const getArchivedBooks = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireClerkId(ctx);

    // Get only archived books
    const allBooks = await ctx.db
      .query("books")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .collect();

    const books = allBooks.filter((book) => book.isArchived ?? false);

    // Calculate progress for each book
    const booksWithProgress = await Promise.all(
      books.map(async (book) => {
        const sessions = await ctx.db
          .query("readingSessions")
          .withIndex("by_book", (q) => q.eq("bookId", book._id))
          .collect();

        const progress = getBookProgressPercent(book, sessions);

        return {
          ...book,
          progress,
        };
      })
    );

    return booksWithProgress;
  },
});

export const archiveBook = mutation({
  args: {
    bookId: v.id("books"),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }

    // Ensure the book belongs to the authenticated user
    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }

    await ctx.db.patch(args.bookId, { isArchived: true });
  },
});

export const unarchiveBook = mutation({
  args: {
    bookId: v.id("books"),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }

    // Ensure the book belongs to the authenticated user
    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }

    await ctx.db.patch(args.bookId, { isArchived: false });
  },
});

export const deleteBook = mutation({
  args: {
    bookId: v.id("books"),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }

    // Ensure the book belongs to the authenticated user
    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }
    await scheduleReaderStatsRefresh(ctx, userId);

    // A community book that is still actively being read can't be deleted.
    if (book.communityBookId) {
      const communityBook = await ctx.db.get(book.communityBookId);
      if (communityBook?.status === "active") {
        throw new Error(
          "This community book is still active and can't be deleted."
        );
      }
    }

    // Delete all reading sessions associated with this book
    const sessions = await ctx.db
      .query("readingSessions")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .collect();

    for (const session of sessions) {
      await ctx.db.delete(session._id);
    }

    const bookNotes = await ctx.db
      .query("bookNotes")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .collect();
    for (const note of bookNotes) {
      await ctx.db.delete(note._id);
    }

    const bookWords = await ctx.db
      .query("bookWords")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .collect();
    for (const word of bookWords) {
      await ctx.db.delete(word._id);
    }

    // Delete the book
    await ctx.db.delete(args.bookId);
  },
});

/**
 * A book's progress and pages read, from the bookStats cache (kept fresh by
 * convex/readerStats.ts) so lists don't read every book's sessions. Falls
 * back to the sessions for a book that hasn't been cached yet.
 */
async function getCachedBookProgress(ctx: QueryCtx, book: Doc<"books">) {
  const cached = await ctx.db
    .query("bookStats")
    .withIndex("by_book", (q) => q.eq("bookId", book._id))
    .unique();
  if (cached) {
    return { progress: cached.progress, pagesRead: cached.pagesRead };
  }
  const sessions = await ctx.db
    .query("readingSessions")
    .withIndex("by_book", (q) => q.eq("bookId", book._id))
    .collect();
  return {
    progress: getBookProgressPercent(book, sessions),
    pagesRead: getEffectivePagesReadForStats(book, sessions),
  };
}

export const getPublicBooks = query({
  /** `limit`: newest public books only (the landing page shows a few). */
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const newestFirst = ctx.db
      .query("books")
      .withIndex("by_public", (q) => q.eq("isPublic", true))
      .order("desc");
    const allBooks =
      args.limit === undefined
        ? await newestFirst.collect()
        : await newestFirst.take(Math.max(1, Math.min(50, Math.floor(args.limit))));

    // Include all public books (archived or not) so archived+public books still appear on public page
    const books = allBooks;
    const ownerSlugs = await getOwnerSlugs(
      ctx,
      books.map((book) => book.userId)
    );

    // Calculate progress and filter creator info based on visibility flags
    const booksWithProgress = await Promise.all(
      books.map(async (book) => {
        const { progress } = await getCachedBookProgress(ctx, book);

        // Filter creator info based on visibility flags
        const result: typeof book & {
          progress: number;
          creatorSlug?: string;
        } = {
          ...book,
          progress,
          creatorSlug: ownerSlugs.get(book.userId),
        };

        if (!book.showCreatorName) {
          result.creatorName = undefined;
        }
        if (!book.showCreatorEmail) {
          result.creatorEmail = undefined;
        }

        return result;
      })
    );

    return booksWithProgress;
  },
});

export const getPublicBooksStats = query({
  handler: async (ctx) => {
    const allBooks = await ctx.db
      .query("books")
      .withIndex("by_public", (q) => q.eq("isPublic", true))
      .collect();

    // Include all public books (archived or not) so community stats reflect archived+public books
    const books = allBooks;

    let completed = 0;
    let inProgress = 0;
    let notStarted = 0;
    let stopped = 0;
    let totalPagesRead = 0;

    for (const book of books) {
      const { progress, pagesRead } = await getCachedBookProgress(ctx, book);

      totalPagesRead += pagesRead;
      const status = getBookStatus(progress, book.isArchived);
      if (status === "finished") completed += 1;
      else if (status === "reading") inProgress += 1;
      else if (status === "stopped") stopped += 1;
      else notStarted += 1;
    }

    return {
      totalBooks: books.length,
      completed,
      inProgress,
      notStarted,
      stopped,
      totalPagesRead,
    };
  },
});

export const getPublicBook = query({
  args: {
    bookId: v.id("books"),
  },
  handler: async (ctx, args) => {
    const book = await ctx.db.get(args.bookId);
    if (!book) {
      return null;
    }

    // Only return if book is public
    if (!book.isPublic) {
      return null;
    }

    // Calculate progress
    const sessions = await ctx.db
      .query("readingSessions")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .collect();

    const progress = getBookProgressPercent(book, sessions);

    // Filter creator info based on visibility flags
    const result = {
      ...book,
      progress,
      creatorSlug: (await getOwnerSlugs(ctx, [book.userId])).get(book.userId),
    };

    if (!book.showCreatorName) {
      result.creatorName = undefined;
    }
    if (!book.showCreatorEmail) {
      result.creatorEmail = undefined;
    }

    return result;
  },
});

export const getPublicBooksByUserId = query({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const allBooks = await ctx.db
      .query("books")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();

    // Include all public books (archived or not)
    const books = allBooks.filter((book) => book.isPublic);

    const booksWithProgress = await Promise.all(
      books.map(async (book) => {
        const sessions = await ctx.db
          .query("readingSessions")
          .withIndex("by_book", (q) => q.eq("bookId", book._id))
          .collect();

        const progress = getBookProgressPercent(book, sessions);

        const result: typeof book & { progress: number } = {
          ...book,
          progress,
        };

        if (!book.showCreatorName) {
          result.creatorName = undefined;
        }
        if (!book.showCreatorEmail) {
          result.creatorEmail = undefined;
        }

        return result;
      })
    );

    return booksWithProgress;
  },
});

export const getBooksForProfile = query({
  args: {
    profileUserId: v.string(),
  },
  handler: async (ctx, args) => {
    const actualViewerId = await getClerkId(ctx);
    const isOwner =
      actualViewerId != null && actualViewerId === args.profileUserId;

    const allBooks = await ctx.db
      .query("books")
      .withIndex("by_user", (q) => q.eq("userId", args.profileUserId))
      .order("desc")
      .collect();

    // Owner sees all books (including archived). Others see all public books (including archived+public).
    const books = (
      isOwner ? allBooks : allBooks.filter((book) => book.isPublic)
    ).map((book) => ({ ...book, creatorSlug: undefined as string | undefined }));
    const ownerSlug = (await getOwnerSlugs(ctx, [args.profileUserId])).get(
      args.profileUserId
    );
    for (const book of books) book.creatorSlug = ownerSlug;

    if (!isOwner) {
      const publicOnly = books;
      const booksWithProgress = await Promise.all(
        publicOnly.map(async (book) => {
          const sessions = await ctx.db
            .query("readingSessions")
            .withIndex("by_book", (q) => q.eq("bookId", book._id))
            .collect();

          const progress = getBookProgressPercent(book, sessions);

          const result: typeof book & { progress: number } = {
            ...book,
            progress,
          };

          if (!book.showCreatorName) {
            result.creatorName = undefined;
          }
          if (!book.showCreatorEmail) {
            result.creatorEmail = undefined;
          }

          return result;
        })
      );

      return booksWithProgress;
    }

    const booksWithProgress = await Promise.all(
      books.map(async (book) => {
        const sessions = await ctx.db
          .query("readingSessions")
          .withIndex("by_book", (q) => q.eq("bookId", book._id))
          .collect();

        const progress = getBookProgressPercent(book, sessions);

        const result: typeof book & { progress: number } = {
          ...book,
          progress,
        };

        if (!book.showCreatorName) {
          result.creatorName = undefined;
        }
        if (!book.showCreatorEmail) {
          result.creatorEmail = undefined;
        }

        return result;
      })
    );

    return booksWithProgress;
  },
});

// Aggregate reading stats over ALL of a user's books (public + private), so shared
// profiles show the owner's true totals. Returns only aggregate numbers — never
// individual book details — so no private book data is exposed to visitors.
export const getProfileStats = query({
  args: {
    profileUserId: v.string(),
  },
  handler: async (ctx, args) => {
    const allBooks = await ctx.db
      .query("books")
      .withIndex("by_user", (q) => q.eq("userId", args.profileUserId))
      .collect();

    // Progress comes from the bookStats cache (one small row per book), so
    // this doesn't read every session and doesn't re-run on every logged day.
    const cachedRows = await ctx.db
      .query("bookStats")
      .withIndex("by_user", (q) => q.eq("userId", args.profileUserId))
      .collect();
    const cachedByBook = new Map(cachedRows.map((row) => [row.bookId, row]));
    const withProgress = await Promise.all(
      allBooks.map(async (book) => {
        const cached = cachedByBook.get(book._id);
        const progress = cached
          ? cached.progress
          : (await getCachedBookProgress(ctx, book)).progress;
        return { book, progress };
      })
    );

    let completed = 0;
    let inProgress = 0;
    let totalPagesRead = 0;
    let progressSum = 0;
    let earliestStartDate: string | null = null;

    for (const { book, progress } of withProgress) {
      // Finished books still count as completed once archived. An unfinished
      // archived book is "stopped": neither completed nor reading.
      const status = getBookStatus(progress, book.isArchived);
      if (status === "finished") {
        completed++;
      } else if (status === "reading") {
        inProgress++;
      }
      if (!isChapterOnlyBook(book)) {
        totalPagesRead += ((book.totalPages ?? 0) * progress) / 100;
      }
      progressSum += progress;
      if (!earliestStartDate || book.startDate < earliestStartDate) {
        earliestStartDate = book.startDate;
      }
    }

    return {
      totalBooks: allBooks.length,
      completed,
      inProgress,
      totalPagesRead: Math.round(totalPagesRead),
      earliestStartDate,
      avgProgress: allBooks.length
        ? Math.round(progressSum / allBooks.length)
        : 0,
    };
  },
});

// ---------------------------------------------------------------------------
// Paginated book lists for Discover (/public) and the profile Books tab.
// Each page reads one slice of the index and only loads reading sessions for
// the books on that slice, so the first screen renders without scanning every
// book. Filters run on the slice, so a page can come back shorter than asked
// (or empty) while `isDone` is still false — the client keeps loading.
// ---------------------------------------------------------------------------

async function withPublicProgress(
  ctx: QueryCtx,
  book: Doc<"books">,
  creatorSlug: string | undefined
) {
  const { progress } = await getCachedBookProgress(ctx, book);
  return {
    ...book,
    progress,
    creatorSlug,
    creatorName: book.showCreatorName ? book.creatorName : undefined,
    creatorEmail: book.showCreatorEmail ? book.creatorEmail : undefined,
  };
}

const publicStatusValidator = v.union(
  v.literal("reading"),
  v.literal("finished"),
  v.literal("not-started"),
  v.literal("stopped")
);

export const getPublicBooksPage = query({
  args: {
    paginationOpts: paginationOptsValidator,
    status: v.optional(publicStatusValidator),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("books")
      .withIndex("by_public", (q) => q.eq("isPublic", true))
      .order("desc")
      .paginate(args.paginationOpts);

    // Match only what the card shows: a hidden creator name isn't searchable.
    const search = args.search?.trim().toLowerCase();
    const matching = search
      ? result.page.filter((book) =>
          [
            book.name,
            book.author,
            book.showCreatorName ? book.creatorName : undefined,
            ...(book.tags ?? []),
          ].some((value) => value?.toLowerCase().includes(search))
        )
      : result.page;

    const ownerSlugs = await getOwnerSlugs(
      ctx,
      matching.map((book) => book.userId)
    );
    const withProgress = await Promise.all(
      matching.map((book) =>
        withPublicProgress(ctx, book, ownerSlugs.get(book.userId))
      )
    );

    return {
      ...result,
      page: args.status
        ? withProgress.filter(
            (book) =>
              getBookStatus(book.progress, book.isArchived) === args.status
          )
        : withProgress,
    };
  },
});

/** Owner sees every book (archived too); visitors see public books only. */
async function getProfileViewer(ctx: QueryCtx, profileUserId: string) {
  const viewerId = await getClerkId(ctx);
  return viewerId != null && viewerId === profileUserId;
}

export const getProfileBooksPage = query({
  args: {
    profileUserId: v.string(),
    paginationOpts: paginationOptsValidator,
    /** Normalized tag key (see normalizeTagKey) */
    tag: v.optional(v.string()),
    /** "yyyy-MM": books whose reading range overlaps this month */
    month: v.optional(v.string()),
    /** Matches title, author or a tag, case-insensitively */
    search: v.optional(v.string()),
    /** Reading, finished, not started or stopped (see getBookStatus) */
    status: v.optional(publicStatusValidator),
  },
  handler: async (ctx, args) => {
    const isOwner = await getProfileViewer(ctx, args.profileUserId);
    const search = args.search?.trim().toLowerCase();
    const result = await ctx.db
      .query("books")
      .withIndex("by_user", (q) => q.eq("userId", args.profileUserId))
      .order("desc")
      .paginate(args.paginationOpts);

    const matching = result.page.filter((book) => {
      if (!isOwner && !book.isPublic) return false;
      if (
        args.tag &&
        !(book.tags ?? []).some((tag) => normalizeTagKey(tag) === args.tag)
      ) {
        return false;
      }
      if (args.month) {
        // Stored dates are "yyyy-MM-dd", so the month prefix compares as text.
        const start = book.startDate.slice(0, 7);
        const end = book.endDate.slice(0, 7);
        if (!(start <= args.month && args.month <= end)) return false;
      }
      if (
        search &&
        ![book.name, book.author, ...(book.tags ?? [])].some((value) =>
          value?.toLowerCase().includes(search)
        )
      ) {
        return false;
      }
      return true;
    });

    const ownerSlug = (await getOwnerSlugs(ctx, [args.profileUserId])).get(
      args.profileUserId
    );
    const page = await Promise.all(
      matching.map((book) => withPublicProgress(ctx, book, ownerSlug))
    );
    return {
      ...result,
      page: args.status
        ? page.filter(
            (book) =>
              getBookStatus(book.progress, book.isArchived) === args.status
          )
        : page,
    };
  },
});

/**
 * Small per-book rows (no descriptions or settings) for the profile Overview:
 * currently reading, topic groups, the month filter range and the tab count.
 */
export const getProfileBooksSummary = query({
  args: { profileUserId: v.string() },
  handler: async (ctx, args) => {
    const isOwner = await getProfileViewer(ctx, args.profileUserId);
    const allBooks = await ctx.db
      .query("books")
      .withIndex("by_user", (q) => q.eq("userId", args.profileUserId))
      .order("desc")
      .collect();
    const books = isOwner ? allBooks : allBooks.filter((book) => book.isPublic);

    return await Promise.all(
      books.map(async (book) => {
        const sessions = await ctx.db
          .query("readingSessions")
          .withIndex("by_book", (q) => q.eq("bookId", book._id))
          .collect();
        return {
          _id: book._id,
          name: book.name,
          author: book.author,
          tags: book.tags,
          startDate: book.startDate,
          endDate: book.endDate,
          isArchived: book.isArchived,
          progress: getBookProgressPercent(book, sessions),
        };
      })
    );
  },
});
