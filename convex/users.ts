import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getClerkId, requireClerkId } from "./authHelpers";
import {
  MAX_SOCIAL_LINKS,
  isSocialPlatform,
  normalizeSocialLink,
  type SocialLink,
} from "../lib/socialLinks";

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export const syncUser = mutation({
  args: {
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const clerkId = await requireClerkId(ctx);

    const now = Date.now();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId))
      .unique();

    const name = args.name ?? existing?.name ?? undefined;
    const email = args.email ?? existing?.email ?? undefined;
    const imageUrl = args.imageUrl ?? existing?.imageUrl ?? undefined;

    let slug: string;
    if (existing) {
      const nameBasedSlug =
        name && slugify(name).length > 0 ? slugify(name) : null;
      const isFallbackSlug = existing.slug.startsWith("user-");

      if (nameBasedSlug && (isFallbackSlug || existing.slug !== nameBasedSlug)) {
        let candidate = nameBasedSlug;
        let suffix = 0;
        while (true) {
          const taken = await ctx.db
            .query("users")
            .withIndex("by_slug", (q) => q.eq("slug", candidate))
            .unique();
          if (!taken || taken.clerkId === clerkId) break;
          suffix += 1;
          candidate = `${nameBasedSlug}-${suffix}`;
        }
        slug = candidate;
      } else {
        slug = existing.slug;
      }
    } else {
      const baseSlug =
        name && slugify(name).length > 0
          ? slugify(name)
          : `user-${clerkId.replace(/[^a-z0-9]/gi, "").slice(-8)}`;
      let candidate = baseSlug;
      let suffix = 0;
      while (true) {
        const taken = await ctx.db
          .query("users")
          .withIndex("by_slug", (q) => q.eq("slug", candidate))
          .unique();
        if (!taken || taken.clerkId === clerkId) break;
        suffix += 1;
        candidate = `${baseSlug}-${suffix}`;
      }
      slug = candidate;
    }

    if (existing) {
      await ctx.db.patch(existing._id, {
        name,
        email,
        imageUrl,
        slug,
        updatedAt: now,
      });

      // Keep books in sync: update creatorName/creatorEmail on all this user's books
      const books = await ctx.db
        .query("books")
        .withIndex("by_user", (q) => q.eq("userId", clerkId))
        .collect();
      for (const book of books) {
        await ctx.db.patch(book._id, {
          creatorName: name ?? book.creatorName,
          creatorEmail: email ?? book.creatorEmail,
        });
      }

      return { userId: existing._id, isNew: false, slug };
    }

    const userId = await ctx.db.insert("users", {
      clerkId,
      name,
      email,
      imageUrl,
      slug,
      createdAt: now,
      updatedAt: now,
    });
    return { userId, isNew: true, slug };
  },
});

/** The signed-in caller's own user record, or null when signed out. */
export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const clerkId = await getClerkId(ctx);
    if (!clerkId) return null;
    return await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId))
      .unique();
  },
});

export const getUserBySlugOrId = query({
  args: { slugOrId: v.string() },
  handler: async (ctx, args) => {
    const slugOrId = args.slugOrId;
    // Try as clerkId first
    const byClerk = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", slugOrId))
      .unique();
    // Then by slug
    const user =
      byClerk ??
      (await ctx.db
        .query("users")
        .withIndex("by_slug", (q) => q.eq("slug", slugOrId))
        .unique());
    if (!user) return null;
    // Profiles are public: never send the email address to the client.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { email: _email, ...publicUser } = user;
    return publicUser;
  },
});

export const updateProfile = mutation({
  args: {
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    slug: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const clerkId = await requireClerkId(ctx);

    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId))
      .unique();
    if (!user) throw new Error("User not found");

    const now = Date.now();
    const updates: {
      name?: string;
      email?: string;
      imageUrl?: string;
      slug?: string;
      updatedAt: number;
    } = { updatedAt: now };

    if (args.name !== undefined) updates.name = args.name;
    if (args.email !== undefined) updates.email = args.email;
    if (args.imageUrl !== undefined) updates.imageUrl = args.imageUrl;

    if (args.slug !== undefined) {
      const candidate = slugify(args.slug) || user.slug;
      const taken = await ctx.db
        .query("users")
        .withIndex("by_slug", (q) => q.eq("slug", candidate))
        .unique();
      if (!taken || taken.clerkId === clerkId) {
        updates.slug = candidate;
      }
    }

    await ctx.db.patch(user._id, updates);

    // Sync creator fields to all this user's books
    const books = await ctx.db
      .query("books")
      .withIndex("by_user", (q) => q.eq("userId", clerkId))
      .collect();
    const name = updates.name ?? user.name;
    const email = updates.email ?? user.email;
    for (const book of books) {
      await ctx.db.patch(book._id, {
        ...(name !== undefined && { creatorName: name }),
        ...(email !== undefined && { creatorEmail: email }),
      });
    }

    return user._id;
  },
});

/**
 * Replaces the caller's profile social links. Each value can be a handle or a
 * link; it's normalized to a canonical URL on the platform's own site, so the
 * profile never links somewhere the reader didn't intend.
 */
export const updateSocialLinks = mutation({
  args: {
    links: v.array(v.object({ platform: v.string(), value: v.string() })),
  },
  handler: async (ctx, args) => {
    const clerkId = await requireClerkId(ctx);
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId))
      .unique();
    if (!user) throw new Error("User not found");

    if (args.links.length > MAX_SOCIAL_LINKS) {
      throw new Error(`You can add up to ${MAX_SOCIAL_LINKS} links.`);
    }

    const seen = new Set<string>();
    const socialLinks: SocialLink[] = [];
    for (const link of args.links) {
      if (!isSocialPlatform(link.platform)) {
        throw new Error("Pick a platform for each link.");
      }
      if (seen.has(link.platform)) {
        throw new Error("Each platform can only be added once.");
      }
      seen.add(link.platform);
      socialLinks.push({
        platform: link.platform,
        url: normalizeSocialLink(link.platform, link.value),
      });
    }

    await ctx.db.patch(user._id, {
      socialLinks: socialLinks.length > 0 ? socialLinks : undefined,
      updatedAt: Date.now(),
    });
    return socialLinks;
  },
});
