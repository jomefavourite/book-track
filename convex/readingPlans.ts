import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getClerkId, requireClerkId } from "./authHelpers";
import { getBookProgressPercent } from "./bookProgress";
import { getBookStats } from "./bookStatsCache";
import { registerUserTags } from "./userTags";
import { sanitizeTags } from "../lib/bookTags";
import { getBookStatus } from "../lib/bookStatus";

const MAX_TITLE = 200;
const MAX_AUTHOR = 200;
const MAX_NOTE = 500;
const MIN_YEAR = 1900;
const MAX_YEAR = 2200;

function cleanText(value: string | undefined, max: number, field: string) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > max) {
    throw new ConvexError(`${field} must be ${max} characters or fewer.`);
  }
  return trimmed;
}

function validateYear(year: number) {
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) {
    throw new ConvexError("Pick a valid year.");
  }
}

function validateMonth(month: number | undefined | null) {
  if (month == null) return;
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new ConvexError("Pick a valid month.");
  }
}

function validatePages(pages: number | undefined | null) {
  if (pages == null) return;
  if (!Number.isInteger(pages) || pages <= 0 || pages > 100000) {
    throw new ConvexError("Pages must be a whole number above zero.");
  }
}

/**
 * A plan entry needs a title, or at least one category for a "some Finance
 * book" placeholder whose title is picked later.
 */
function cleanTitleAndTags(rawTitle: string, rawTags: string[] | undefined) {
  const title = cleanText(rawTitle, MAX_TITLE, "Title") ?? "";
  const tags = sanitizeTags(rawTags);
  if (!title && tags.length === 0) {
    throw new ConvexError("Add a title or pick a category.");
  }
  return { title, tags };
}

async function getOwnedPlan(
  ctx: MutationCtx,
  id: Id<"plannedBooks">,
  userId: string
) {
  const plan = await ctx.db.get(id);
  if (!plan || plan.userId !== userId) {
    throw new ConvexError("Planned book not found.");
  }
  return plan;
}

/** Only one book of the year per reader per year. */
async function clearBookOfTheYear(
  ctx: MutationCtx,
  userId: string,
  year: number,
  exceptId?: Id<"plannedBooks">
) {
  const plans = await ctx.db
    .query("plannedBooks")
    .withIndex("by_user_and_year", (q) =>
      q.eq("userId", userId).eq("year", year)
    )
    .collect();
  for (const plan of plans) {
    if (plan.isBookOfTheYear && plan._id !== exceptId) {
      await ctx.db.patch(plan._id, { isBookOfTheYear: false });
    }
  }
}

export type PlanStatus = "planned" | "reading" | "finished" | "stopped";

/**
 * A reader's plan across all years. The owner sees everything; visitors see
 * only items marked public, and only get a link to the tracked book when that
 * book is itself public.
 */
export const getReadingPlan = query({
  args: { profileUserId: v.string() },
  handler: async (ctx, args) => {
    const viewerId = await getClerkId(ctx);
    const isOwner = viewerId != null && viewerId === args.profileUserId;

    const plans = await ctx.db
      .query("plannedBooks")
      .withIndex("by_user", (q) => q.eq("userId", args.profileUserId))
      .collect();
    const visible = isOwner ? plans : plans.filter((plan) => plan.isPublic);

    const items = await Promise.all(
      visible.map(async (plan) => {
        let status: PlanStatus = "planned";
        let progress = 0;
        let linkedBookId: Id<"books"> | null = null;

        const book: Doc<"books"> | null = plan.bookId
          ? await ctx.db.get(plan.bookId)
          : null;
        // A deleted (or foreign) book just falls back to "planned". So does a
        // private book for anyone but the owner: a public plan entry must not
        // reveal the progress of a book the reader keeps private.
        const ownBook = book !== null && book.userId === plan.userId;
        if (ownBook && (isOwner || book.isPublic)) {
          // Cached progress instead of every session.
          progress = Math.round((await getBookStats(ctx, book)).progress);
          // Tracked but nothing logged yet still reads as "planned". An
          // unfinished book that was archived reads as "stopped".
          const bookStatus = getBookStatus(progress, book.isArchived);
          status = bookStatus === "not-started" ? "planned" : bookStatus;
          linkedBookId = book._id;
        }

        return {
          _id: plan._id,
          year: plan.year,
          month: plan.month ?? null,
          title: plan.title,
          author: plan.author ?? null,
          tags: plan.tags ?? [],
          totalPages: plan.totalPages ?? null,
          note: plan.note ?? null,
          isPublic: plan.isPublic,
          isBookOfTheYear: plan.isBookOfTheYear === true,
          createdAt: plan.createdAt,
          status,
          progress,
          bookId: linkedBookId,
          isTracked: linkedBookId !== null,
        };
      })
    );

    return items.sort(
      (a, b) =>
        a.year - b.year ||
        (a.month ?? 0) - (b.month ?? 0) ||
        a.createdAt - b.createdAt
    );
  },
});

/** The caller's own planned book — used to prefill "Start tracking". */
export const getPlannedBook = query({
  // A plain string: it comes from a URL (?plan=), so tolerate junk values.
  args: { id: v.string() },
  handler: async (ctx, args) => {
    const userId = await getClerkId(ctx);
    if (!userId) return null;
    const id = ctx.db.normalizeId("plannedBooks", args.id);
    if (!id) return null;
    const plan = await ctx.db.get(id);
    if (!plan || plan.userId !== userId) return null;
    return plan;
  },
});

export const addPlannedBook = mutation({
  args: {
    year: v.number(),
    month: v.optional(v.number()),
    title: v.string(),
    author: v.optional(v.string()),
    totalPages: v.optional(v.number()),
    note: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    isPublic: v.boolean(),
    isBookOfTheYear: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);
    validateYear(args.year);
    validateMonth(args.month);
    validatePages(args.totalPages);
    const { title, tags } = cleanTitleAndTags(args.title, args.tags);
    await registerUserTags(ctx, userId, tags);

    if (args.isBookOfTheYear) {
      await clearBookOfTheYear(ctx, userId, args.year);
    }

    const now = Date.now();
    return await ctx.db.insert("plannedBooks", {
      userId,
      year: args.year,
      month: args.month,
      title,
      author: cleanText(args.author, MAX_AUTHOR, "Author"),
      totalPages: args.totalPages,
      note: cleanText(args.note, MAX_NOTE, "Note"),
      tags: tags.length > 0 ? tags : undefined,
      isPublic: args.isPublic,
      isBookOfTheYear: args.isBookOfTheYear === true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updatePlannedBook = mutation({
  args: {
    id: v.id("plannedBooks"),
    year: v.number(),
    month: v.union(v.number(), v.null()),
    title: v.string(),
    author: v.union(v.string(), v.null()),
    totalPages: v.union(v.number(), v.null()),
    note: v.union(v.string(), v.null()),
    /** Omitted by older clients: keep the entry's current categories */
    tags: v.optional(v.array(v.string())),
    isPublic: v.boolean(),
    isBookOfTheYear: v.boolean(),
  },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);
    const existing = await getOwnedPlan(ctx, args.id, userId);
    validateYear(args.year);
    validateMonth(args.month);
    validatePages(args.totalPages);
    const { title, tags } = cleanTitleAndTags(
      args.title,
      args.tags ?? existing.tags
    );
    await registerUserTags(ctx, userId, tags);

    if (args.isBookOfTheYear) {
      await clearBookOfTheYear(ctx, userId, args.year, args.id);
    }

    await ctx.db.patch(args.id, {
      year: args.year,
      month: args.month ?? undefined,
      title,
      author: cleanText(args.author ?? undefined, MAX_AUTHOR, "Author"),
      totalPages: args.totalPages ?? undefined,
      note: cleanText(args.note ?? undefined, MAX_NOTE, "Note"),
      tags: tags.length > 0 ? tags : undefined,
      isPublic: args.isPublic,
      isBookOfTheYear: args.isBookOfTheYear,
      updatedAt: Date.now(),
    });
  },
});

export const setBookOfTheYear = mutation({
  args: { id: v.id("plannedBooks"), value: v.boolean() },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);
    const plan = await getOwnedPlan(ctx, args.id, userId);
    if (args.value) {
      await clearBookOfTheYear(ctx, userId, plan.year, plan._id);
    }
    await ctx.db.patch(plan._id, {
      isBookOfTheYear: args.value,
      updatedAt: Date.now(),
    });
  },
});

/**
 * The owner's own tracked books they read during `year` (a read day that year,
 * or marked complete that year) and that aren't already on that year's plan.
 * Lets a reader crown a book they read without planning it first.
 */
export const getBooksReadInYear = query({
  args: { year: v.number() },
  handler: async (ctx, args) => {
    const userId = await getClerkId(ctx);
    if (!userId) return [];
    const prefix = `${args.year}-`;

    // Logged days only: they decide which books were read this year and,
    // with progress counting read days alone, each book's progress.
    const sessions = await ctx.db
      .query("readingSessions")
      .withIndex("by_user_and_read", (q) =>
        q.eq("userId", userId).eq("isRead", true)
      )
      .collect();
    const readIds = new Set<Id<"books">>(
      sessions
        .filter((session) => session.isRead && session.date.startsWith(prefix))
        .map((session) => session.bookId)
    );

    const books = await ctx.db
      .query("books")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    const planned = await ctx.db
      .query("plannedBooks")
      .withIndex("by_user_and_year", (q) =>
        q.eq("userId", userId).eq("year", args.year)
      )
      .collect();
    const plannedBookIds = new Set(planned.map((plan) => plan.bookId));

    const readThisYear = books.filter(
      (book) =>
        !plannedBookIds.has(book._id) &&
        (readIds.has(book._id) ||
          (book.markedCompleteAt !== undefined &&
            new Date(book.markedCompleteAt).getFullYear() === args.year))
    );

    const withProgress = await Promise.all(
      readThisYear.map(async (book) => {
        const bookSessions = sessions.filter(
          (session) => session.bookId === book._id
        );
        const progress = Math.round(getBookProgressPercent(book, bookSessions));
        const status = getBookStatus(progress, book.isArchived);
        return {
          _id: book._id,
          name: book.name,
          author: book.author ?? null,
          progress,
          isFinished: status === "finished",
          isStopped: status === "stopped",
        };
      })
    );

    // Finished books first, then the rest, each alphabetically.
    return withProgress.sort(
      (a, b) =>
        Number(b.isFinished) - Number(a.isFinished) ||
        a.name.localeCompare(b.name)
    );
  },
});

/**
 * Crowns one of the reader's tracked books as book of the year. A book that
 * isn't on that year's plan yet is added to it (no month, linked to the book)
 * so the plan keeps one source of truth for the pick.
 */
export const crownTrackedBook = mutation({
  args: { bookId: v.id("books"), year: v.number() },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);
    validateYear(args.year);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.userId !== userId) {
      throw new ConvexError("Book not found.");
    }

    const existing = (
      await ctx.db
        .query("plannedBooks")
        .withIndex("by_user_and_year", (q) =>
          q.eq("userId", userId).eq("year", args.year)
        )
        .collect()
    ).find((plan) => plan.bookId === book._id);

    await clearBookOfTheYear(ctx, userId, args.year, existing?._id);

    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        isBookOfTheYear: true,
        updatedAt: now,
      });
      return existing._id;
    }

    const tags = sanitizeTags(book.tags);
    const countsPages =
      !(book.progressStyle === "chapters" && book.ignorePages) &&
      book.totalPages !== undefined &&
      book.totalPages > 0;
    return await ctx.db.insert("plannedBooks", {
      userId,
      year: args.year,
      title: book.name,
      author: book.author,
      totalPages: countsPages ? book.totalPages : undefined,
      tags: tags.length > 0 ? tags : undefined,
      bookId: book._id,
      // Shown to visitors only when the book itself is public.
      isPublic: book.isPublic,
      isBookOfTheYear: true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const deletePlannedBook = mutation({
  args: { id: v.id("plannedBooks") },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);
    await getOwnedPlan(ctx, args.id, userId);
    await ctx.db.delete(args.id);
  },
});

/** Called after "Start tracking" creates a book from a planned one. */
export const linkPlannedBook = mutation({
  args: { id: v.id("plannedBooks"), bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);
    const plan = await getOwnedPlan(ctx, args.id, userId);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.userId !== userId) {
      throw new ConvexError("Book not found.");
    }
    // A category-only entry takes its title from the book it became.
    const fromBook = plan.title
      ? {}
      : { title: book.name, author: plan.author ?? book.author };
    await ctx.db.patch(args.id, {
      bookId: args.bookId,
      ...fromBook,
      updatedAt: Date.now(),
    });
  },
});
