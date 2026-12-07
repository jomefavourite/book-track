import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getClerkId, requireClerkId } from "./authHelpers";

/** Longest word or phrase we accept. */
export const MAX_WORD_LENGTH = 100;
/** Longest meaning we accept. */
export const MAX_MEANING_LENGTH = 2_000;

/**
 * Saved words follow their book's visibility: words on a public book can be
 * read by anyone; words on a private book only by the reader who saved them.
 */

/** Words saved for one book, newest first. Empty when the viewer can't see the book. */
export const getWordsForBook = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const book = await ctx.db.get(args.bookId);
    if (!book) return [];
    const viewerId = await getClerkId(ctx);
    const isOwner = viewerId !== null && book.userId === viewerId;
    if (!isOwner && !book.isPublic) return [];

    return await ctx.db
      .query("bookWords")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .order("desc")
      .collect();
  },
});

/**
 * Every word a reader saved, newest first, with the book it came from. The
 * reader sees all of theirs; everyone else sees only words on public books.
 * Words whose book no longer exists are skipped.
 */
export const getProfileWords = query({
  args: { profileUserId: v.string() },
  handler: async (ctx, args) => {
    const viewerId = await getClerkId(ctx);
    const isOwner = viewerId !== null && viewerId === args.profileUserId;

    const words = await ctx.db
      .query("bookWords")
      .withIndex("by_user", (q) => q.eq("userId", args.profileUserId))
      .order("desc")
      .collect();

    const bookIds = [...new Set(words.map((word) => word.bookId))];
    const books = await Promise.all(bookIds.map((id) => ctx.db.get(id)));
    const bookById = new Map(
      books
        .filter((book) => book !== null)
        .filter((book) => isOwner || book.isPublic)
        .map((book) => [book._id, book] as const),
    );

    return words.flatMap((word) => {
      const book = bookById.get(word.bookId);
      if (!book) return [];
      return [
        {
          ...word,
          bookName: book.name,
          bookAuthor: book.author,
          bookIsArchived: Boolean(book.isArchived),
          bookIsPublic: book.isPublic,
        },
      ];
    });
  },
});

function cleanInput(word: string, meaning: string | undefined) {
  const cleanWord = word.trim().replace(/\s+/g, " ");
  const cleanMeaning = meaning?.trim() ?? "";
  if (!cleanWord) throw new ConvexError("Enter a word to save.");
  if (cleanWord.length > MAX_WORD_LENGTH) {
    throw new ConvexError(`Words can be up to ${MAX_WORD_LENGTH} characters.`);
  }
  if (cleanMeaning.length > MAX_MEANING_LENGTH) {
    throw new ConvexError(
      `Meanings can be up to ${MAX_MEANING_LENGTH.toLocaleString()} characters.`,
    );
  }
  return { word: cleanWord, meaning: cleanMeaning || undefined };
}

async function requireOwnedBook(ctx: MutationCtx, bookId: Id<"books">) {
  const userId = await requireClerkId(ctx);
  const book = await ctx.db.get(bookId);
  if (!book) throw new ConvexError("Book not found");
  if (book.userId !== userId) throw new ConvexError("Unauthorized");
  return userId;
}

async function requireOwnedWord(ctx: MutationCtx, wordId: Id<"bookWords">) {
  const userId = await requireClerkId(ctx);
  const word = await ctx.db.get(wordId);
  if (!word || word.userId !== userId) {
    throw new ConvexError("Word not found");
  }
  return word;
}

/** Save a word (and optionally its meaning) for a book the caller owns. */
export const addWord = mutation({
  args: {
    bookId: v.id("books"),
    word: v.string(),
    meaning: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireOwnedBook(ctx, args.bookId);
    const { word, meaning } = cleanInput(args.word, args.meaning);
    const now = Date.now();
    return await ctx.db.insert("bookWords", {
      bookId: args.bookId,
      userId,
      word,
      meaning,
      createdAt: now,
      updatedAt: now,
    });
  },
});

/** Change a saved word or its meaning. An empty meaning clears it. */
export const updateWord = mutation({
  args: {
    wordId: v.id("bookWords"),
    word: v.string(),
    meaning: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireOwnedWord(ctx, args.wordId);
    const { word, meaning } = cleanInput(args.word, args.meaning);
    await ctx.db.patch(args.wordId, { word, meaning, updatedAt: Date.now() });
  },
});

export const deleteWord = mutation({
  args: { wordId: v.id("bookWords") },
  handler: async (ctx, args) => {
    await requireOwnedWord(ctx, args.wordId);
    await ctx.db.delete(args.wordId);
  },
});
