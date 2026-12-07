import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getClerkId, requireClerkId } from "./authHelpers";

const MAX_TITLE = 200;
const MAX_AUTHOR = 200;
const MAX_NOTE = 500;
const MAX_LINK = 2_000;

function cleanText(value: string | undefined | null, max: number, field: string) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > max) {
    throw new ConvexError(`${field} must be ${max} characters or fewer.`);
  }
  return trimmed;
}

/** Accepts "amazon.com/…" or a full URL; only http(s) links are stored. */
function cleanLink(value: string | undefined | null) {
  const trimmed = cleanText(value, MAX_LINK, "Link");
  if (!trimmed) return undefined;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new ConvexError("Enter a valid link, like https://example.com.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ConvexError("Links must start with http:// or https://.");
  }
  return url.toString();
}

async function getOwnedItem(ctx: MutationCtx, id: Id<"wishlistBooks">) {
  const userId = await requireClerkId(ctx);
  const item = await ctx.db.get(id);
  if (!item || item.userId !== userId) {
    throw new ConvexError("Wishlist book not found.");
  }
  return item;
}

/**
 * A reader's wishlist, newest first. The owner sees everything; visitors see
 * only public items.
 */
export const getWishlist = query({
  args: { profileUserId: v.string() },
  handler: async (ctx, args) => {
    const viewerId = await getClerkId(ctx);
    const isOwner = viewerId !== null && viewerId === args.profileUserId;
    const items = await ctx.db
      .query("wishlistBooks")
      .withIndex("by_user", (q) => q.eq("userId", args.profileUserId))
      .order("desc")
      .collect();
    return isOwner ? items : items.filter((item) => item.isPublic);
  },
});

const itemFields = {
  title: v.string(),
  author: v.optional(v.string()),
  note: v.optional(v.string()),
  link: v.optional(v.string()),
  isOwned: v.boolean(),
  isPublic: v.boolean(),
};

function cleanItem(args: {
  title: string;
  author?: string;
  note?: string;
  link?: string;
  isOwned: boolean;
  isPublic: boolean;
}) {
  const title = cleanText(args.title, MAX_TITLE, "Title");
  if (!title) throw new ConvexError("Add a title.");
  return {
    title,
    author: cleanText(args.author, MAX_AUTHOR, "Author"),
    note: cleanText(args.note, MAX_NOTE, "Note"),
    link: cleanLink(args.link),
    isOwned: args.isOwned,
    isPublic: args.isPublic,
  };
}

export const addWishlistBook = mutation({
  args: itemFields,
  handler: async (ctx, args) => {
    const userId = await requireClerkId(ctx);
    const now = Date.now();
    return await ctx.db.insert("wishlistBooks", {
      userId,
      ...cleanItem(args),
      createdAt: now,
      updatedAt: now,
    });
  },
});

/** Replaces every editable field; omitted optional fields are cleared. */
export const updateWishlistBook = mutation({
  args: { id: v.id("wishlistBooks"), ...itemFields },
  handler: async (ctx, { id, ...fields }) => {
    await getOwnedItem(ctx, id);
    await ctx.db.patch(id, { ...cleanItem(fields), updatedAt: Date.now() });
  },
});

export const setWishlistBookOwned = mutation({
  args: { id: v.id("wishlistBooks"), isOwned: v.boolean() },
  handler: async (ctx, args) => {
    await getOwnedItem(ctx, args.id);
    await ctx.db.patch(args.id, {
      isOwned: args.isOwned,
      updatedAt: Date.now(),
    });
  },
});

export const deleteWishlistBook = mutation({
  args: { id: v.id("wishlistBooks") },
  handler: async (ctx, args) => {
    await getOwnedItem(ctx, args.id);
    await ctx.db.delete(args.id);
  },
});

/**
 * Moves a wishlist book into the reading plan (a year, optionally a month) and
 * removes it from the wishlist. Returns the new planned book's id.
 */
export const moveWishlistBookToPlan = mutation({
  args: {
    id: v.id("wishlistBooks"),
    year: v.number(),
    month: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const item = await getOwnedItem(ctx, args.id);
    if (!Number.isInteger(args.year) || args.year < 1900 || args.year > 2200) {
      throw new ConvexError("Pick a valid year.");
    }
    if (
      args.month !== undefined &&
      (!Number.isInteger(args.month) || args.month < 1 || args.month > 12)
    ) {
      throw new ConvexError("Pick a valid month.");
    }
    const now = Date.now();
    const planId = await ctx.db.insert("plannedBooks", {
      userId: item.userId,
      year: args.year,
      month: args.month,
      title: item.title,
      author: item.author,
      note: item.note,
      isPublic: item.isPublic,
      isBookOfTheYear: false,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.delete(item._id);
    return planId;
  },
});
