import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/** Book counts by status and pages read, over public books only. */
export const publicLibraryCounts = v.object({
  totalBooks: v.number(),
  completed: v.number(),
  inProgress: v.number(),
  notStarted: v.number(),
  stopped: v.number(),
  pagesRead: v.number(),
});

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    slug: v.string(),
    /** Links shown on the public profile, one per platform. URLs are normalized on save (lib/socialLinks.ts) */
    socialLinks: v.optional(
      v.array(v.object({ platform: v.string(), url: v.string() }))
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
    // Reminder settings
    remindersEnabled: v.optional(v.boolean()),
    reminder1Time: v.optional(v.string()),
    reminder2Time: v.optional(v.string()),
    reminderChannel: v.optional(
      v.union(
        v.literal("push"),
        v.literal("email"),
        v.literal("both")
      )
    ),
    timezone: v.optional(v.string()),
    reminder1LastSentDate: v.optional(v.string()),
    reminder2LastSentDate: v.optional(v.string()),
    reminder1ScheduledJobId: v.optional(v.string()),
    reminder2ScheduledJobId: v.optional(v.string()),
  })
    .index("by_clerk_id", ["clerkId"])
    .index("by_slug", ["slug"]),

  books: defineTable({
    userId: v.string(),
    /** URL slug from the name, set at creation and stable across renames. Absent on rows awaiting backfill */
    slug: v.optional(v.string()),
    name: v.string(),
    author: v.optional(v.string()),
    totalPages: v.optional(v.number()),
    /** Max chapter selectable in chapter-based tracking mode */
    totalChapters: v.optional(v.number()),
    /** Default "pages" when omitted (legacy rows). "chapters" = also log chapter number per day */
    progressStyle: v.optional(
      v.union(v.literal("pages"), v.literal("chapters"))
    ),
    /** When true for chapter-based books, page totals and page-based tracking are ignored */
    ignorePages: v.optional(v.boolean()),
    readingMode: v.union(v.literal("calendar"), v.literal("fixed-days")),
    startMonth: v.optional(v.string()),
    endMonth: v.optional(v.string()),
    startYear: v.optional(v.number()),
    endYear: v.optional(v.number()),
    daysToRead: v.optional(v.number()),
    startDate: v.string(),
    endDate: v.string(),
    createdAt: v.number(),
    bookOrder: v.optional(v.number()),
    isPublic: v.boolean(),
    showCreatorName: v.optional(v.boolean()),
    showCreatorEmail: v.optional(v.boolean()),
    creatorName: v.optional(v.string()),
    creatorEmail: v.optional(v.string()),
    /** Optional link where others can buy the book */
    buyLink: v.optional(v.string()),
    /** Topic tags (e.g. "Finance", "Relationships") for grouping on the profile */
    tags: v.optional(v.array(v.string())),
    isArchived: v.optional(v.boolean()),
    /** Set when the user marks the book complete without day-by-day tracking */
    markedCompleteAt: v.optional(v.number()),
    /** Allows the public book page to show the generated merged reflection */
    shareMergedReflection: v.optional(v.boolean()),
    /** Set when this personal book was created by tracking a community book */
    communityBookId: v.optional(v.id("communityBooks")),
    /** Current reading cycle. Bumped on reset; sessions with a lower generation are stale. Absent ⇒ 0 */
    resetGeneration: v.optional(v.number()),
    /** Timestamp of the most recent reset */
    lastResetAt: v.optional(v.number()),
    /**
     * One entry per reset still undoable, oldest first: the cycle that reset
     * left and its dates, so "Undo reset" can restore them. See resetUndo.ts
     */
    resetSnapshots: v.optional(
      v.array(
        v.object({
          generation: v.number(),
          startDate: v.string(),
          endDate: v.string(),
          readingMode: v.union(v.literal("calendar"), v.literal("fixed-days")),
          startMonth: v.optional(v.string()),
          endMonth: v.optional(v.string()),
          startYear: v.optional(v.number()),
          endYear: v.optional(v.number()),
          daysToRead: v.optional(v.number()),
          markedCompleteAt: v.optional(v.number()),
          lastResetAt: v.optional(v.number()),
        })
      )
    ),
  })
    .index("by_user", ["userId"])
    .index("by_user_and_order", ["userId", "bookOrder"])
    .index("by_public", ["isPublic"])
    .index("by_community_book_id", ["communityBookId"]),

  /**
   * A user's reusable tag vocabulary. Auto-seeded when tags are used on a book
   * and manageable from settings. `key` is the normalized (lowercased) label,
   * used to keep the vocabulary unique per user regardless of casing.
   */
  /**
   * Books a reader plans to read in a given year (optionally a given month) —
   * the "Reading plan" calendar on their profile. Kept separate from `books`
   * because a plan is just a title until the reader starts tracking it, at
   * which point `bookId` links it to the tracked book for live status.
   */
  plannedBooks: defineTable({
    userId: v.string(),
    year: v.number(),
    /** 1–12. Absent = "any time this year". */
    month: v.optional(v.number()),
    /** Empty for a category-only entry ("a Finance book"); then `tags` is non-empty */
    title: v.string(),
    author: v.optional(v.string()),
    totalPages: v.optional(v.number()),
    note: v.optional(v.string()),
    /** Categories, from the same vocabulary as book tags (lib/bookTags.ts) */
    tags: v.optional(v.array(v.string())),
    isPublic: v.boolean(),
    /** At most one per user per year (enforced in the mutation). */
    isBookOfTheYear: v.optional(v.boolean()),
    bookId: v.optional(v.id("books")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_and_year", ["userId", "year"]),

  /**
   * One general note per book, alongside the per-day
   * `readingSessions.reflectionNote`. Public by default: anyone who can see the
   * book can read it unless the owner marks it private. Kept out of `books` so
   * that visibility is enforced in one place (convex/bookNotes.ts).
   */
  bookNotes: defineTable({
    bookId: v.id("books"),
    userId: v.string(),
    /** Empty when the owner has only set privacy, or cleared the note */
    content: v.string(),
    /** Absent ⇒ public */
    isPrivate: v.optional(v.boolean()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_book", ["bookId"])
    .index("by_user", ["userId"]),

  /**
   * Words a reader saved while reading a book, with an optional meaning.
   * Private to the owner: shown on the book's Words tab and on their own
   * profile. Access is enforced in convex/bookWords.ts.
   */
  bookWords: defineTable({
    bookId: v.id("books"),
    userId: v.string(),
    word: v.string(),
    /** Absent or empty when the reader saved the word without a meaning */
    meaning: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_book", ["bookId"])
    .index("by_user", ["userId"]),

  /**
   * Books a reader would like to get or read some day — the profile's Wishlist
   * tab. Undated, unlike `plannedBooks`; "Add to plan" moves one into the plan.
   * Visitors see only public items (enforced in convex/wishlist.ts).
   */
  wishlistBooks: defineTable({
    userId: v.string(),
    title: v.string(),
    author: v.optional(v.string()),
    /** Why the reader wants it, who recommended it… */
    note: v.optional(v.string()),
    /** Where to get it. Normalized to an http(s) URL on save */
    link: v.optional(v.string()),
    /** The reader already has a copy */
    isOwned: v.optional(v.boolean()),
    isPublic: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_user", ["userId"]),

  userTags: defineTable({
    userId: v.string(),
    label: v.string(),
    key: v.string(),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_and_key", ["userId", "key"]),

  communities: defineTable({
    name: v.string(),
    slug: v.string(),
    description: v.optional(v.string()),
    visibility: v.union(v.literal("public"), v.literal("private")),
    joinPolicy: v.union(v.literal("invite_only")),
    /** Legacy current-read fields from the first community version. New books live in communityBooks. */
    currentBookTitle: v.optional(v.string()),
    currentBookAuthor: v.optional(v.string()),
    totalChapters: v.optional(v.number()),
    ownerClerkId: v.string(),
    ownerName: v.optional(v.string()),
    brandColor: v.optional(v.string()),
    instagramUrl: v.optional(v.string()),
    tiktokUrl: v.optional(v.string()),
    websiteUrl: v.optional(v.string()),
    logoStorageId: v.optional(v.id("_storage")),
    isArchived: v.optional(v.boolean()),
    /**
     * New communities start "pending" and only the owner can see them until a
     * BookTrackr admin approves. Absent ⇒ approved (communities created before
     * review existed).
     */
    reviewStatus: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("approved"),
        v.literal("rejected")
      )
    ),
    /** Why the creator is starting this community, shown to the reviewer */
    creationReason: v.optional(v.string()),
    /** Optional note from the reviewer, shown to the owner on rejection */
    reviewNote: v.optional(v.string()),
    /** Secret for the one-click review page linked from the admin email. Cleared once reviewed */
    reviewToken: v.optional(v.string()),
    reviewedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_visibility", ["visibility"])
    .index("by_review_token", ["reviewToken"]),

  communityBooks: defineTable({
    communityId: v.id("communities"),
    name: v.string(),
    author: v.optional(v.string()),
    totalPages: v.optional(v.number()),
    totalChapters: v.optional(v.number()),
    progressStyle: v.optional(
      v.union(v.literal("pages"), v.literal("chapters"))
    ),
    ignorePages: v.optional(v.boolean()),
    readingMode: v.union(v.literal("calendar"), v.literal("fixed-days")),
    startMonth: v.optional(v.string()),
    endMonth: v.optional(v.string()),
    startYear: v.optional(v.number()),
    endYear: v.optional(v.number()),
    daysToRead: v.optional(v.number()),
    startDate: v.string(),
    endDate: v.string(),
    createdByClerkId: v.string(),
    creatorName: v.optional(v.string()),
    /** Topic tags (e.g. "Finance", "Relationships") for grouping */
    tags: v.optional(v.array(v.string())),
    createdAt: v.number(),
    updatedAt: v.number(),
    isArchived: v.optional(v.boolean()),
    /** Library status; legacy rows without it are treated as "upcoming" */
    status: v.optional(
      v.union(
        v.literal("upcoming"),
        v.literal("active"),
        v.literal("completed")
      )
    ),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    coverImageStorageId: v.optional(v.id("_storage")),
  })
    .index("by_community", ["communityId"])
    .index("by_community_and_created", ["communityId", "createdAt"])
    .index("by_community_and_status", ["communityId", "status"]),

  /**
   * Community-defined vocabulary for schedule days. Each label carries one
   * `behavior` the reading/catch-up engine understands, so communities can name
   * their days ("Sabbath", "Recap") without the logic hardcoding those names.
   */
  communityDayLabels: defineTable({
    communityId: v.id("communities"),
    name: v.string(),
    /**
     * reading — assigns a target, loggable, unlogged counts as missed.
     * flex    — no target, loggable, never missed, gives catch-up capacity.
     * off     — nothing expected; invisible to progress and catch-up math.
     */
    behavior: v.union(
      v.literal("reading"),
      v.literal("flex"),
      v.literal("off")
    ),
    /** Key into DAY_ICONS in lib/scheduleDayType.ts */
    icon: v.optional(v.string()),
    /**
     * Set only on the four seeded defaults. Keeps seeding idempotent and lets
     * the backfill map legacy `communityBookSchedule.dayType` values exactly.
     */
    legacyDayType: v.optional(v.string()),
    order: v.number(),
    isArchived: v.optional(v.boolean()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_community", ["communityId"]),

  communityBookSchedule: defineTable({
    communityBookId: v.id("communityBooks"),
    date: v.string(),
    /** Current source of truth for what a day is for */
    dayLabelId: v.optional(v.id("communityDayLabels")),
    /**
     * Legacy day type. Still shadow-written for rollback safety and used as the
     * fallback for rows created before day labels existed. Never removed.
     */
    dayType: v.optional(
      v.union(
        v.literal("reading"),
        v.literal("rest"),
        v.literal("reflection"),
        v.literal("catchup")
      )
    ),
    /** Chapter assigned for reading days on chapter-based books */
    chapterNumber: v.optional(v.number()),
    /** Pages assigned for reading days on page-based books */
    plannedPages: v.optional(v.number()),
    /** Short admin label shown to members, e.g. "Discuss ch. 1-2" */
    notes: v.optional(v.string()),
  })
    .index("by_community_book", ["communityBookId"])
    .index("by_community_book_and_date", ["communityBookId", "date"]),

  communityMembers: defineTable({
    communityId: v.id("communities"),
    clerkId: v.string(),
    role: v.union(
      v.literal("owner"),
      v.literal("admin"),
      v.literal("moderator"),
      v.literal("member")
    ),
    status: v.union(v.literal("active"), v.literal("removed")),
    joinedAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_community", ["communityId"])
    .index("by_clerk", ["clerkId"])
    .index("by_community_and_clerk", ["communityId", "clerkId"]),

  communityInvites: defineTable({
    communityId: v.id("communities"),
    token: v.string(),
    createdByClerkId: v.string(),
    roleToGrant: v.union(
      v.literal("admin"),
      v.literal("moderator"),
      v.literal("member")
    ),
    expiresAt: v.optional(v.number()),
    maxUses: v.optional(v.number()),
    usedCount: v.number(),
    disabledAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_community", ["communityId"]),

  communityCreatorGrants: defineTable({
    clerkId: v.string(),
    grantedBy: v.optional(v.string()),
    createdAt: v.number(),
    revokedAt: v.optional(v.number()),
  }).index("by_clerk_id", ["clerkId"]),

  /**
   * Legacy: the old "request to create a community" flow. No longer written;
   * kept so existing rows stay valid. Every new community now goes through
   * review instead (see convex/communityReview.ts).
   */
  communityCreatorRequests: defineTable({
    clerkId: v.string(),
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    reason: v.optional(v.string()),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected")
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_clerk_id", ["clerkId"])
    .index("by_status", ["status"]),

  readingSessions: defineTable({
    bookId: v.id("books"),
    userId: v.string(),
    date: v.string(),
    plannedPages: v.number(),
    actualPages: v.optional(v.number()),
    /** Page number the reader stopped on for this day; actualPages remains the daily delta */
    stopPage: v.optional(v.number()),
    /** Chapter read that day when book uses chapter-based reading; null clears */
    chapterNumber: v.optional(v.union(v.number(), v.null())),
    /**
     * Adaptive target chapter frozen when the day was marked read (chapter-only).
     * Keeps the Target label stable after mark; null clears on unmark.
     */
    targetChapter: v.optional(v.union(v.number(), v.null())),
    /** Owner-private note for a read day */
    reflectionNote: v.optional(v.string()),
    isRead: v.boolean(),
    isMissed: v.optional(v.boolean()),
    createdAt: v.number(),
    /** Reading cycle this session belongs to. Stale when < book.resetGeneration. Absent ⇒ 0 */
    resetGeneration: v.optional(v.number()),
    // Legacy timer fields (may exist on older documents)
    timerDurationSec: v.optional(v.number()),
    timerLastUpdatedAt: v.optional(v.number()),
    timerRemainingSec: v.optional(v.number()),
    timerStatus: v.optional(v.string()),
  })
    .index("by_book", ["bookId"])
    .index("by_book_and_date", ["bookId", "date"])
    .index("by_user", ["userId"])
    .index("by_user_and_date", ["userId", "date"])
    // Only a reader's logged days, for stats that ignore planned ones.
    .index("by_user_and_read", ["userId", "isRead"])
    .index("by_book_and_read", ["bookId", "isRead"]),

  /**
   * Per-reader summary for the leaderboard, kept up to date by
   * convex/readerStats.ts. The current streak is derived from lastReadDate and
   * lastRunLength with the viewer's date, so it never goes stale.
   */
  readerStats: defineTable({
    userId: v.string(),
    longestStreak: v.number(),
    /** Most recent day with reading (yyyy-MM-dd); null when nothing was read */
    lastReadDate: v.union(v.string(), v.null()),
    /** Consecutive read days ending on lastReadDate */
    lastRunLength: v.number(),
    /** Same total as "Pages read" on the profile */
    pagesRead: v.number(),
    /** Public books (archived too); readers with none stay off the leaderboard */
    publicBookCount: v.optional(v.number()),
    /** This reader's share of `publicLibraryStats`; absent on older rows */
    publicLibrary: v.optional(publicLibraryCounts),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_public_book_count", ["publicBookCount"]),

  /**
   * One row: totals across every public book, for the /public page. Built by
   * readerStats.rebuildPublicLibraryStats from each reader's `publicLibrary`,
   * then kept current by applying each reader's change, so the page reads one
   * row instead of every public book.
   */
  publicLibraryStats: defineTable({
    ...publicLibraryCounts.fields,
    updatedAt: v.number(),
  }),

  /**
   * Cached progress per book, kept up to date alongside readerStats. Lets the
   * public pages show progress without reading every book's sessions. Kept
   * out of `books` so updating it doesn't re-run the owner's book queries.
   */
  bookStats: defineTable({
    bookId: v.id("books"),
    userId: v.string(),
    /** getBookProgressPercent */
    progress: v.number(),
    /** getEffectivePagesReadForStats */
    pagesRead: v.number(),
    /** Latest day marked read; null when never read, absent on older rows */
    lastReadDate: v.optional(v.union(v.string(), v.null())),
  })
    .index("by_book", ["bookId"])
    .index("by_user", ["userId"]),

  pushSubscriptions: defineTable({
    userId: v.id("users"),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    createdAt: v.number(),
  }).index("by_user", ["userId"]),
});
