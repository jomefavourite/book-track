import type { Metadata } from "next";
import { ConvexHttpClient } from "convex/browser";
import { unstable_cache } from "next/cache";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

export const SITE_NAME = "BookTrackr";
export const DEFAULT_DESCRIPTION =
  "Finish more books, together. Turn any book into a daily reading plan, keep your streak going and read along with friends in book clubs. Free.";
// Source: design/og-image.html. Rename the file when the image changes so
// social apps fetch the new one instead of their cached copy.
export const DEFAULT_OG_IMAGE = "/og-image-v2.png";
export const DEFAULT_OG_IMAGE_WIDTH = 1200;
export const DEFAULT_OG_IMAGE_HEIGHT = 630;
export const DEFAULT_OG_IMAGE_ALT =
  "BookTrackr: finish more books, together. Daily reading plans, streaks and book clubs.";
// Canonical host. The production site is served on the www subdomain (the apex
// permanently redirects to it), so canonical tags, the sitemap, and JSON-LD must
// all point at www to avoid split ranking signals. Override with NEXT_PUBLIC_APP_URL.
const DEFAULT_SITE_URL = "https://www.booktrackr.app";

export function getSiteUrl(): string {
  const configuredUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configuredUrl) {
    return configuredUrl.replace(/\/+$/, "");
  }
  return DEFAULT_SITE_URL;
}

export function getMetadataBase(): URL {
  return new URL(getSiteUrl());
}

export function absoluteUrl(path: string): string {
  return new URL(path, getMetadataBase()).toString();
}

type MetadataInput = {
  title: string;
  description: string;
  path: string;
  image?: string | null;
  noIndex?: boolean;
  openGraphType?: "website" | "article" | "book" | "profile";
  // When true, bypass the root layout's `%s | BookTrackr` template and use
  // `title` verbatim. Used for the homepage, whose title already carries the
  // brand ("BookTrackr | Reading Tracker").
  absoluteTitle?: boolean;
};

export function createPageMetadata({
  title,
  description,
  path,
  image,
  noIndex = false,
  openGraphType = "website",
  absoluteTitle = false,
}: MetadataInput): Metadata {
  const resolvedImage = image ?? absoluteUrl(DEFAULT_OG_IMAGE);
  const resolvedImageMetadata = resolvedImage
    ? [
        {
          url: resolvedImage,
          width: DEFAULT_OG_IMAGE_WIDTH,
          height: DEFAULT_OG_IMAGE_HEIGHT,
          alt: DEFAULT_OG_IMAGE_ALT,
        },
      ]
    : undefined;

  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: {
      canonical: path,
    },
    robots: noIndex
      ? {
          index: false,
          follow: false,
        }
      : undefined,
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      locale: "en_US",
      type: openGraphType,
      images: resolvedImageMetadata,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: resolvedImage
        ? [
            {
              url: resolvedImage,
              alt: DEFAULT_OG_IMAGE_ALT,
            },
          ]
        : undefined,
    },
  };
}

function getConvexClient(): ConvexHttpClient | null {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!convexUrl) {
    return null;
  }
  return new ConvexHttpClient(convexUrl);
}

type ProfileBook = {
  totalPages?: number;
  progress?: number;
  startDate: string;
  progressStyle?: "pages" | "chapters";
  ignorePages?: boolean;
};

/**
 * Page metadata (titles, descriptions) is cached for a few minutes. On a tap
 * between pages, Next.js waits for metadata before it switches, so running
 * these Convex queries on every request held Discover and profiles on screen
 * for most of a second. Errors aren't cached: the loaders throw, and the
 * exported helpers turn that into `null` outside the cache.
 */
const METADATA_REVALIDATE_SECONDS = 300;

const loadProfileMetadata = unstable_cache(
  async (slugOrId: string) => {
    const client = getConvexClient();
    if (!client) return null;
    const user = await client.query(api.users.getUserBySlugOrId, { slugOrId });
    if (!user) return null;

    const books = await client.query(api.books.getBooksForProfile, {
      profileUserId: user.clerkId,
    });

    const safeBooks = (books ?? []) as ProfileBook[];
    const totalBooks = safeBooks.length;
    const completed = safeBooks.filter((book) => (book.progress ?? 0) >= 100).length;
    const totalPagesRead = Math.round(
      safeBooks.reduce(
        (sum, book) =>
          book.progressStyle === "chapters" && book.ignorePages
            ? sum
            : sum + ((book.totalPages ?? 0) * (book.progress ?? 0)) / 100,
        0
      )
    );

    return {
      user,
      stats: {
        totalBooks,
        completed,
        totalPagesRead,
      },
    };
  },
  ["profile-metadata"],
  { revalidate: METADATA_REVALIDATE_SECONDS }
);

export async function getProfileMetadataBySlugOrId(slugOrId: string) {
  if (!slugOrId) return null;
  try {
    return await loadProfileMetadata(slugOrId);
  } catch {
    return null;
  }
}

const loadPublicBookMetadata = unstable_cache(
  async (bookId: string) => {
    const client = getConvexClient();
    if (!client) return null;
    const book = await client.query(api.books.getPublicBook, {
      bookId: bookId as Id<"books">,
    });
    return book ?? null;
  },
  ["public-book-metadata"],
  { revalidate: METADATA_REVALIDATE_SECONDS }
);

export async function getPublicBookMetadata(bookId: string) {
  if (!bookId) return null;
  try {
    return await loadPublicBookMetadata(bookId);
  } catch {
    return null;
  }
}

export async function getInviteMetadata(token: string) {
  const client = getConvexClient();
  if (!client || !token) {
    return null;
  }

  try {
    const invite = await client.query(api.communities.getInvitePreview, {
      token,
    });
    return invite ?? null;
  } catch {
    return null;
  }
}

const loadPublicLibraryMetadata = unstable_cache(
  async () => {
    const client = getConvexClient();
    if (!client) return null;
    return await client.query(api.books.getPublicBooksStats, {});
  },
  ["public-library-metadata"],
  { revalidate: METADATA_REVALIDATE_SECONDS }
);

export async function getPublicLibraryMetadata() {
  try {
    return await loadPublicLibraryMetadata();
  } catch {
    return null;
  }
}

/** Where readers can chip in to support BookTrackr. */
export const SUPPORT_URL = "https://buymeamalt.com/@favouritejome";
