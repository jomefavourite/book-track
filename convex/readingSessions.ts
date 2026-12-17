import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  formatDateForStorage,
  parseDateFromStorage,
  distributePagesAcrossDays,
} from "./dateUtils";
import { getScheduleDayBehaviorForDate } from "./communitySchedule";
import { behaviorAllowsLogging } from "./dayBehavior";
import { getClerkId, requireClerkId } from "./authHelpers";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { scheduleReaderStatsRefresh } from "./readerStats";

/**
 * The parts of a session that feed leaderboard stats (streak days and pages
 * read). Unread and missed days count for nothing, so changes to them, like
 * replanned page targets, don't need a stats refresh.
 */
export function readerStatsKey(
  session: Pick<
    Doc<"readingSessions">,
    "isRead" | "isMissed" | "actualPages" | "plannedPages" | "chapterNumber"
  >
) {
  if (!session.isRead || session.isMissed) return "none";
  return JSON.stringify([
    session.actualPages ?? null,
    session.plannedPages ?? null,
    session.chapterNumber ?? null,
  ]);
}

async function assertLoggableDay(
  ctx: MutationCtx,
  book: Doc<"books">,
  date: string
) {
  if (!book.communityBookId) return;
  const day = await getScheduleDayBehaviorForDate(
    ctx,
    book.communityBookId,
    date
  );
  // Flexible days carry no assignment but members may still read on them to
  // catch up, so they are loggable. Only "off" days are blocked.
  if (day && !behaviorAllowsLogging(day.behavior)) {
    throw new Error(
      `This day is set to ${day.name} and can't be marked read or missed.`
    );
  }
}

const redactReflectionNote = (
  session: Doc<"readingSessions">
): Doc<"readingSessions"> => ({
  ...session,
  reflectionNote: undefined,
});

const normalizeReflectionNote = (note: string | undefined) => {
  if (note === undefined) {
    return undefined;
  }
  const trimmed = note.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

export const createSession = mutation({
  args: {
    bookId: v.id("books"),
    date: v.string(),
    plannedPages: v.number(),
    actualPages: v.optional(v.number()),
    stopPage: v.optional(v.number()),
    chapterNumber: v.optional(v.number()),
    targetChapter: v.optional(v.number()),
    reflectionNote: v.optional(v.string()),
    isRead: v.boolean(),
    isMissed: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    // Verify the book belongs to the user
    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }
    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }

    // Ensure isRead and isMissed are mutually exclusive
    const isRead = args.isMissed ? false : args.isRead;
    const isMissed = args.isRead ? false : (args.isMissed ?? false);

    if (isRead || isMissed) {
      await assertLoggableDay(ctx, book, args.date);
    }

    const sessionId = await ctx.db.insert("readingSessions", {
      bookId: args.bookId,
      userId,
      date: args.date,
      plannedPages: args.plannedPages,
      actualPages: args.actualPages,
      stopPage: args.stopPage,
      chapterNumber: args.chapterNumber,
      targetChapter: args.targetChapter,
      reflectionNote: normalizeReflectionNote(args.reflectionNote),
      isRead,
      isMissed,
      createdAt: Date.now(),
      resetGeneration: book.resetGeneration ?? 0,
    });
    if (isRead && !isMissed) {
      await scheduleReaderStatsRefresh(ctx, userId);
    }

    return sessionId;
  },
});

export const initializeSessionsForBook = mutation({
  args: {
    bookId: v.id("books"),
    startDate: v.string(),
    endDate: v.string(),
    totalPages: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    // Verify the book belongs to the user
    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }
    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }

    const start = parseDateFromStorage(args.startDate);
    const end = parseDateFromStorage(args.endDate);
    const distribution = distributePagesAcrossDays(args.totalPages, start, end);

    const sessionPromises = Array.from(distribution.entries()).map(
      ([date, plannedPages]) =>
      ctx.db.insert("readingSessions", {
        bookId: args.bookId,
          userId,
        date,
        plannedPages,
        isRead: false,
        createdAt: Date.now(),
        resetGeneration: book.resetGeneration ?? 0,
      })
    );

    await Promise.all(sessionPromises);
  },
});

export const updateSession = mutation({
  args: {
    sessionId: v.id("readingSessions"),
    actualPages: v.optional(v.number()),
    stopPage: v.optional(v.number()),
    plannedPages: v.optional(v.number()),
    chapterNumber: v.optional(v.union(v.number(), v.null())),
    targetChapter: v.optional(v.union(v.number(), v.null())),
    reflectionNote: v.optional(v.string()),
    isRead: v.optional(v.boolean()),
    isMissed: v.optional(v.boolean()),
    timerDurationSec: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    const session = await ctx.db.get(args.sessionId);
    if (!session) {
      throw new Error("Session not found");
    }

    // Verify the session belongs to the user
    if (session.userId !== userId) {
      throw new Error("Unauthorized");
    }

    const book = await ctx.db.get(session.bookId);

    // Reject edits to sessions from a previous (reset) cycle — they are frozen.
    if (
      book &&
      (session.resetGeneration ?? 0) !== (book.resetGeneration ?? 0)
    ) {
      throw new Error(
        "This reading record has been archived and can no longer be edited."
      );
    }

    // Community-scheduled books restrict which days can be logged.
    if ((args.isRead || args.isMissed) && book) {
      await assertLoggableDay(ctx, book, session.date);
    }

    const updateData: {
      actualPages?: number;
      stopPage?: number;
      plannedPages?: number;
      chapterNumber?: number | null;
      targetChapter?: number | null;
      reflectionNote?: string;
      isRead?: boolean;
      isMissed?: boolean;
      timerDurationSec?: number;
    } = {};

    if (args.actualPages !== undefined) {
      updateData.actualPages = args.actualPages;
    }

    if (args.stopPage !== undefined) {
      updateData.stopPage = args.stopPage;
    }

    if (args.plannedPages !== undefined) {
      updateData.plannedPages = args.plannedPages;
    }

    if (args.chapterNumber !== undefined) {
      updateData.chapterNumber = args.chapterNumber;
    }

    if (args.targetChapter !== undefined) {
      updateData.targetChapter = args.targetChapter;
    }

    if (args.reflectionNote !== undefined) {
      updateData.reflectionNote = normalizeReflectionNote(args.reflectionNote);
    }

    // Handle isRead and isMissed - ensure they're mutually exclusive
    if (args.isRead !== undefined) {
      updateData.isRead = args.isRead;
      // If marking as read, ensure isMissed is false
      if (args.isRead) {
        updateData.isMissed = false;
      } else {
        updateData.chapterNumber = null;
        updateData.targetChapter = null;
      }
    }

    if (args.isMissed !== undefined) {
      updateData.isMissed = args.isMissed;
      // If marking as missed, ensure isRead is false
      if (args.isMissed) {
        updateData.isRead = false;
        updateData.chapterNumber = null;
        updateData.targetChapter = null;
      }
    }

    if (args.timerDurationSec !== undefined) {
      updateData.timerDurationSec = args.timerDurationSec;
    }

    await ctx.db.patch(args.sessionId, updateData);
    if (
      readerStatsKey(session) !== readerStatsKey({ ...session, ...updateData })
    ) {
      await scheduleReaderStatsRefresh(ctx, userId);
    }
  },
});

const MAX_BULK_DAYS = 400;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const toPageCount = (value: number | undefined) =>
  value === undefined || !Number.isFinite(value)
    ? undefined
    : Math.max(0, Math.floor(value));

/** Whether a date key falls inside the book's reading window. */
function bookDateChecker(book: Doc<"books">) {
  // Fixed-days books run `daysToRead` days from the start, which can reach
  // past the stored end date.
  let lastDate = book.endDate;
  if (book.daysToRead && book.daysToRead > 0) {
    const fixedEnd = parseDateFromStorage(book.startDate);
    fixedEnd.setDate(fixedEnd.getDate() + book.daysToRead - 1);
    const fixedEndKey = formatDateForStorage(fixedEnd);
    if (fixedEndKey > lastDate) lastDate = fixedEndKey;
  }
  return (date: string) =>
    DATE_KEY_PATTERN.test(date) &&
    date >= book.startDate &&
    date <= lastDate;
}

/** The session the views show for a date in the book's current cycle. */
async function getCurrentSessionForDate(
  ctx: MutationCtx,
  book: Doc<"books">,
  date: string
) {
  const generation = book.resetGeneration ?? 0;
  const sessions = await ctx.db
    .query("readingSessions")
    .withIndex("by_book_and_date", (q) =>
      q.eq("bookId", book._id).eq("date", date)
    )
    .collect();
  // If a date somehow has duplicate rows, act on the newest one — that's
  // the one the Days and Calendar views show (later rows win there).
  return sessions
    .filter((session) => (session.resetGeneration ?? 0) === generation)
    .at(-1);
}

/**
 * Logs many days at once in one transaction — marking them read or missed,
 * or clearing them back to unlogged (used by undo) — and saves the replanned
 * page targets for the days still left to read alongside it.
 * Only unlogged days are marked; `clear` only touches days in `clearFrom`.
 */
export const setDaysStatus = mutation({
  args: {
    bookId: v.id("books"),
    action: v.union(v.literal("read"), v.literal("missed"), v.literal("clear")),
    /** With `clear`: which state to clear days out of. */
    clearFrom: v.optional(v.union(v.literal("read"), v.literal("missed"))),
    days: v.array(
      v.object({
        date: v.string(),
        plannedPages: v.number(),
        actualPages: v.optional(v.number()),
        stopPage: v.optional(v.number()),
        chapterNumber: v.optional(v.union(v.number(), v.null())),
        targetChapter: v.optional(v.union(v.number(), v.null())),
      })
    ),
    /** Replanned targets for the days still left to read. */
    replannedDays: v.optional(
      v.array(
        v.object({
          date: v.string(),
          plannedPages: v.number(),
        })
      )
    ),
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
    if (args.days.length > MAX_BULK_DAYS) {
      throw new Error(`You can update at most ${MAX_BULK_DAYS} days at once.`);
    }
    if (args.action === "clear" && !args.clearFrom) {
      throw new Error("Say which days to clear.");
    }

    const generation = book.resetGeneration ?? 0;
    const isInBook = bookDateChecker(book);
    const getCurrentSession = (date: string) =>
      getCurrentSessionForDate(ctx, book, date);

    const changedDates = new Set<string>();
    let skipped = 0;

    for (const day of args.days) {
      if (!isInBook(day.date) || changedDates.has(day.date)) {
        skipped += 1;
        continue;
      }
      const session = await getCurrentSession(day.date);

      if (args.action === "clear") {
        const isInState =
          args.clearFrom === "read" ? session?.isRead : session?.isMissed;
        if (!session || !isInState) {
          skipped += 1;
          continue;
        }
        await ctx.db.patch(
          session._id,
          args.clearFrom === "read"
            ? {
                isRead: false,
                isMissed: false,
                actualPages: undefined,
                stopPage: undefined,
                chapterNumber: null,
                targetChapter: null,
              }
            : { isMissed: false }
        );
        changedDates.add(day.date);
        continue;
      }

      if (session?.isRead || session?.isMissed) {
        skipped += 1;
        continue;
      }
      await assertLoggableDay(ctx, book, day.date);

      const fields =
        args.action === "read"
          ? {
              isRead: true,
              isMissed: false,
              actualPages: toPageCount(day.actualPages),
              stopPage: toPageCount(day.stopPage),
              // Only touch chapter fields the client sent, like updateSession.
              ...(day.chapterNumber !== undefined
                ? { chapterNumber: day.chapterNumber }
                : {}),
              ...(day.targetChapter !== undefined
                ? { targetChapter: day.targetChapter }
                : {}),
            }
          : {
              isRead: false,
              isMissed: true,
              chapterNumber: null,
              targetChapter: null,
            };
      if (session) {
        await ctx.db.patch(session._id, fields);
      } else {
        await ctx.db.insert("readingSessions", {
          bookId: args.bookId,
          userId,
          date: day.date,
          plannedPages: Math.max(0, day.plannedPages),
          createdAt: Date.now(),
          resetGeneration: generation,
          ...fields,
        });
      }
      changedDates.add(day.date);
    }

    if (changedDates.size > 0) {
      for (const day of args.replannedDays ?? []) {
        if (!isInBook(day.date) || changedDates.has(day.date)) continue;
        const plannedPages = Math.max(0, day.plannedPages);
        const session = await getCurrentSession(day.date);
        if (session) {
          if (session.isRead || session.isMissed) continue;
          if (session.plannedPages !== plannedPages) {
            await ctx.db.patch(session._id, { plannedPages });
          }
        } else {
          await ctx.db.insert("readingSessions", {
            bookId: args.bookId,
            userId,
            date: day.date,
            plannedPages,
            isRead: false,
            isMissed: false,
            createdAt: Date.now(),
            resetGeneration: generation,
          });
        }
      }
    }

    // Missed days don't count toward stats, so only read changes refresh them.
    if (
      changedDates.size > 0 &&
      (args.action === "read" || args.clearFrom === "read")
    ) {
      await scheduleReaderStatsRefresh(ctx, userId);
    }

    return { updated: [...changedDates], skipped };
  },
});

/**
 * Saves new page targets for days still left to read, in one transaction.
 * The Days and Calendar views call this after a day is logged or cleared,
 * instead of one updateSession per remaining day. Read and missed days are
 * left alone, and unread days don't count toward stats, so this never
 * refreshes reader stats.
 */
export const replanDays = mutation({
  args: {
    bookId: v.id("books"),
    days: v.array(
      v.object({
        date: v.string(),
        plannedPages: v.number(),
      })
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }
    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }
    if (args.days.length > MAX_BULK_DAYS) {
      throw new Error(`You can update at most ${MAX_BULK_DAYS} days at once.`);
    }

    const isInBook = bookDateChecker(book);
    const seen = new Set<string>();
    for (const day of args.days) {
      if (!isInBook(day.date) || seen.has(day.date)) continue;
      seen.add(day.date);
      const plannedPages = toPageCount(day.plannedPages) ?? 0;
      const session = await getCurrentSessionForDate(ctx, book, day.date);
      if (session) {
        if (session.isRead || session.isMissed) continue;
        if (session.plannedPages !== plannedPages) {
          await ctx.db.patch(session._id, { plannedPages });
        }
      } else {
        await ctx.db.insert("readingSessions", {
          bookId: args.bookId,
          userId,
          date: day.date,
          plannedPages,
          isRead: false,
          isMissed: false,
          createdAt: Date.now(),
          resetGeneration: book.resetGeneration ?? 0,
        });
      }
    }
    return null;
  },
});

export const getSessionsForBook = query({
  args: {
    bookId: v.id("books"),
  },
  handler: async (ctx, args) => {
    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }

    // If user is authenticated and owns the book, allow access
    const viewerId = await getClerkId(ctx);
    if (viewerId && book.userId === viewerId) {
      return await ctx.db
        .query("readingSessions")
        .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
        .order("asc")
        .collect();
    }

    // If book is public, allow read-only access (even without auth)
    if (book.isPublic) {
      const sessions = await ctx.db
        .query("readingSessions")
        .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
        .order("asc")
        .collect();
      return sessions.map(redactReflectionNote);
    }

    // If not owner and not public, unauthorized
    if (viewerId) {
      throw new Error("Unauthorized");
    }
    throw new Error("Not authenticated");
  },
});

export const getReflectionsForBook = query({
  args: {
    bookId: v.id("books"),
  },
  handler: async (ctx, args) => {
    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }

    const viewerId = await getClerkId(ctx);
    const isOwner = viewerId !== null && book.userId === viewerId;
    const canReadPublicMerged = book.isPublic && book.shareMergedReflection;

    if (!isOwner && !canReadPublicMerged) {
      if (viewerId) {
        throw new Error("Unauthorized");
      }
      throw new Error("Not authenticated");
    }

    // Logged days only: reflections live on read days, and planned days
    // outside the read set can change without re-running this.
    const sessions = await ctx.db
      .query("readingSessions")
      .withIndex("by_book_and_read", (q) =>
        q.eq("bookId", args.bookId).eq("isRead", true)
      )
      .order("asc")
      .collect();

    const activeGeneration = book.resetGeneration ?? 0;

    return sessions
      .filter(
        (session) =>
          (session.resetGeneration ?? 0) === activeGeneration &&
          session.isRead &&
          !session.isMissed &&
          typeof session.reflectionNote === "string" &&
          session.reflectionNote.trim().length > 0
      )
      .map((session) => ({
        _id: session._id,
        date: session.date,
        reflectionNote: session.reflectionNote!.trim(),
      }));
  },
});

export const getSessionsForDateRange = query({
  args: {
    bookId: v.id("books"),
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    // Verify the book belongs to the user
    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }
    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }

    const activeGeneration = book.resetGeneration ?? 0;
    const sessions = await ctx.db
      .query("readingSessions")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .collect();

    return sessions.filter(
      (session) =>
        (session.resetGeneration ?? 0) === activeGeneration &&
        session.date >= args.startDate &&
        session.date <= args.endDate
    );
  },
});

export const getSessionByDate = query({
  args: {
    bookId: v.id("books"),
    date: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);

    // Verify the book belongs to the user
    const book = await ctx.db.get(args.bookId);
    if (!book) {
      throw new Error("Book not found");
    }
    if (book.userId !== userId) {
      throw new Error("Unauthorized");
    }

    const activeGeneration = book.resetGeneration ?? 0;
    const sessions = await ctx.db
      .query("readingSessions")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .collect();

    return (
      sessions.find(
        (session) =>
          session.date === args.date &&
          (session.resetGeneration ?? 0) === activeGeneration
      ) || null
    );
  },
});

/**
 * Per-day reading activity for a profile's heatmap: which books were marked
 * read each day and how many pages that covered, across ALL of the user's
 * books. Book titles follow the same rule as `getBooksForProfile`: the owner
 * sees every title; visitors see public titles only, with private books
 * reduced to a count.
 *
 * Sessions from earlier reset cycles are kept on purpose: the reading still
 * happened on those days, even if it no longer counts toward progress. Days
 * from a cycle whose reset was undone are left out, as if it never happened.
 */
export const getReadingActivity = query({
  args: {
    profileUserId: v.string(),
  },
  handler: async (ctx, args) => {
    const viewerId = await getClerkId(ctx);
    const isOwner = viewerId != null && viewerId === args.profileUserId;

    const [sessions, books] = await Promise.all([
      // Read days only: planned days never show on the heatmap, and leaving
      // them out of the read set means replanning them doesn't re-run this.
      ctx.db
        .query("readingSessions")
        .withIndex("by_user_and_read", (q) =>
          q.eq("userId", args.profileUserId).eq("isRead", true)
        )
        .collect(),
      ctx.db
        .query("books")
        .withIndex("by_user", (q) => q.eq("userId", args.profileUserId))
        .collect(),
    ]);

    const bookById = new Map(books.map((book) => [book._id, book]));

    const byDate = new Map<
      string,
      {
        books: number;
        pages: number;
        titles: string[];
        privateBooks: number;
        bookIds: Set<string>;
      }
    >();
    for (const session of sessions) {
      if (!session.isRead || session.isMissed) continue;
      const book = bookById.get(session.bookId);
      if (!book) continue;
      // Days from a cycle whose reset was undone never counted. Skip them.
      if ((session.resetGeneration ?? 0) > (book.resetGeneration ?? 0)) {
        continue;
      }

      const day = byDate.get(session.date) ?? {
        books: 0,
        pages: 0,
        titles: [],
        privateBooks: 0,
        bookIds: new Set<string>(),
      };

      // Chapter-only books don't track pages, so their planned pages are noise.
      const chapterOnly =
        book.progressStyle === "chapters" && book.ignorePages === true;
      if (!chapterOnly) {
        day.pages += session.actualPages ?? session.plannedPages ?? 0;
      }

      if (!day.bookIds.has(book._id)) {
        day.bookIds.add(book._id);
        day.books += 1;
        if (isOwner || book.isPublic) {
          day.titles.push(book.name);
        } else {
          day.privateBooks += 1;
        }
      }
      byDate.set(session.date, day);
    }

    return Array.from(byDate, ([date, day]) => ({
      date,
      books: day.books,
      pages: day.pages,
      titles: day.titles,
      privateBooks: day.privateBooks,
    })).sort((a, b) => a.date.localeCompare(b.date));
  },
});
