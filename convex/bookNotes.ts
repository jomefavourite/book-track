import { v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getClerkId, requireClerkId } from "./authHelpers";

/** Longest general note we accept, to keep documents a sane size. */
const MAX_NOTE_LENGTH = 50_000;

/**
 * The general (whole-book) note for a book.
 *
 * Notes are public by default: anyone who can see the book (the owner, or
 * everyone when the book is public) can read it. When the owner marks the note
 * private, only they get it back. Visitors get null when there is nothing to show.
 */
export const getBookNote = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const book = await ctx.db.get(args.bookId);
    if (!book) return null;

    const viewerId = await getClerkId(ctx);
    const isOwner = viewerId !== null && book.userId === viewerId;
    if (!isOwner && !book.isPublic) return null;

    const note = await ctx.db
      .query("bookNotes")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .first();
    const isPrivate = note?.isPrivate ?? false;

    if (!isOwner && (!note || isPrivate || !note.content)) return null;

    return {
      content: note?.content ?? "",
      updatedAt: note?.content ? note.updatedAt : undefined,
      isPrivate,
    };
  },
});

async function requireOwnedBook(ctx: MutationCtx, bookId: Id<"books">) {
  const userId = await requireClerkId(ctx);
  const book = await ctx.db.get(bookId);
  if (!book) throw new Error("Book not found");
  if (book.userId !== userId) throw new Error("Unauthorized");
  const existing = await ctx.db
    .query("bookNotes")
    .withIndex("by_book", (q) => q.eq("bookId", bookId))
    .first();
  return { userId, existing };
}

/** Create, replace or clear (empty content) the general note for a book. */
export const saveBookNote = mutation({
  args: { bookId: v.id("books"), content: v.string() },
  handler: async (ctx, args) => {
    const { userId, existing } = await requireOwnedBook(ctx, args.bookId);

    const content = args.content.trim();
    if (content.length > MAX_NOTE_LENGTH) {
      throw new Error(
        `Notes can be up to ${MAX_NOTE_LENGTH.toLocaleString()} characters.`
      );
    }

    const now = Date.now();
    if (existing) {
      // Clearing keeps the row so the privacy choice survives.
      await ctx.db.patch(existing._id, { content, updatedAt: now });
    } else if (content) {
      await ctx.db.insert("bookNotes", {
        bookId: args.bookId,
        userId,
        content,
        createdAt: now,
        updatedAt: now,
      });
    }
  },
});

/** Make the general note public (default) or private to the owner. */
export const setBookNotePrivacy = mutation({
  args: { bookId: v.id("books"), isPrivate: v.boolean() },
  handler: async (ctx, args) => {
    const { userId, existing } = await requireOwnedBook(ctx, args.bookId);
    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, { isPrivate: args.isPrivate });
    } else {
      await ctx.db.insert("bookNotes", {
        bookId: args.bookId,
        userId,
        content: "",
        isPrivate: args.isPrivate,
        createdAt: now,
        updatedAt: now,
      });
    }
  },
});
