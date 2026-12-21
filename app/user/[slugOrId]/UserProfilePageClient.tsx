"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { convexQuery } from "@convex-dev/react-query";
// Cached version: keeps the subscription alive after leaving the page, so a
// revisit shows the first page instantly instead of "LoadingFirstPage".
import { usePaginatedQuery } from "convex-helpers/react/cache";
import { api } from "@/convex/_generated/api";
import Link from "next/link";
import Image from "next/image";
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import { useUser } from "@clerk/nextjs";
import {
  Calendar,
  Share2,
  Check,
  Tag,
  Flame,
  Settings as SettingsIcon,
  Pencil,
  ListFilter,
  Search,
  X,
} from "lucide-react";
import { format } from "date-fns";
import { parseDateFromStorage } from "@/lib/dateUtils";
import { normalizeTagKey } from "@/lib/bookTags";
import { getBookStatus, type BookStatus } from "@/lib/bookStatus";
import Navigation from "@/components/Navigation";
import PublicBookCard from "@/components/PublicBookCard";
import LoadMoreOnScroll from "@/components/LoadMoreOnScroll";
import ReadingHeatmap from "@/components/ReadingHeatmap";
import ReadingPlan, { ReadingPlanPreview } from "@/components/ReadingPlan";
import SavedWords from "@/components/SavedWords";
import Wishlist from "@/components/Wishlist";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getStreaks } from "@/lib/readingActivity";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import BookCardSkeleton from "@/components/BookCardSkeleton";
import { SkeletonText } from "@/components/ui/skeleton";
import {
  ProfileSkeleton,
  ProfileStatsSkeleton,
} from "@/components/CommunityCardSkeleton";
import { Button } from "@/components/ui/button";
import EditProfileDialog from "@/components/EditProfileDialog";
import SocialLinksList, { toSocialLinks } from "@/components/SocialLinks";
import { useConvexAuthGate } from "@/lib/useConvexAuthGate";

type ProfileTab = "overview" | "books" | "plan" | "wishlist" | "words";

const BOOKS_PAGE_SIZE = 12;

const STATUS_OPTIONS: { value: BookStatus; label: string }[] = [
  { value: "reading", label: "Reading" },
  { value: "finished", label: "Finished" },
  { value: "not-started", label: "Not started" },
  { value: "stopped", label: "Stopped" },
];

const TAG_CHIP =
  "shrink-0 rounded-full border px-3 py-1.5 text-sm transition-colors";
const TAG_CHIP_OFF =
  "border-input bg-background text-muted-foreground hover:border-ring hover:text-foreground";

// Books tab filters: same filled chips as Discover and the dashboard.
const BOOK_FILTER_CHIP =
  "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors";
const BOOK_FILTER_CHIP_ON = "bg-foreground text-background";
const BOOK_FILTER_CHIP_OFF =
  "bg-muted text-muted-foreground hover:text-foreground";

function StatItem({ value, label }: { value: string; label: string }) {
  return (
    <div className="px-2 py-3 text-center sm:px-4">
      <p className="text-lg font-bold tabular-nums leading-tight text-foreground sm:text-xl">
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-muted-foreground sm:text-xs">{label}</p>
    </div>
  );
}

export default function UserProfilePage() {
  const params = useParams();
  const { user: viewer } = useUser();
  const slugOrId = (params?.slugOrId as string) ?? "";

  const { data: liveProfileUser, isPending: userPending } = useQuery({
    ...convexQuery(api.users.getUserBySlugOrId, { slugOrId }),
    enabled: !!slugOrId,
  });
  // Saving a new name moves the profile to a new slug, so the live lookup under
  // the old slug briefly returns nothing before we navigate to the new link.
  // Keep showing the profile as it was (not "User not found") for that moment.
  const [renameSnapshot, setRenameSnapshot] = useState<typeof liveProfileUser>(null);
  const profileUser =
    liveProfileUser ??
    (renameSnapshot && renameSnapshot.slug === slugOrId ? renameSnapshot : liveProfileUser);

  // Owners see their private books and plans too, so wait until Convex knows
  // who is asking (see useConvexAuthGate).
  const { authResolved } = useConvexAuthGate();

  // Light rows for every book (Overview, topic chips, month filter, counts).
  // The Books tab grid itself loads full books a page at a time below.
  const { data: books = [], isPending: booksPending } = useQuery({
    ...convexQuery(
      api.books.getProfileBooksSummary,
      authResolved && profileUser?.clerkId
        ? { profileUserId: profileUser.clerkId }
        : "skip"
    ),
  });

  const { data: profileStats } = useQuery({
    ...convexQuery(
      api.books.getProfileStats,
      authResolved && profileUser?.clerkId
        ? { profileUserId: profileUser.clerkId }
        : "skip"
    ),
  });

  const { data: readingActivity } = useQuery({
    ...convexQuery(
      api.readingSessions.getReadingActivity,
      authResolved && profileUser?.clerkId
        ? { profileUserId: profileUser.clerkId }
        : "skip"
    ),
  });

  const { data: readingPlan } = useQuery({
    ...convexQuery(
      api.readingPlans.getReadingPlan,
      authResolved && profileUser?.clerkId
        ? { profileUserId: profileUser.clerkId }
        : "skip"
    ),
  });

  const isOwnProfile =
    !!profileUser?.clerkId && !!viewer?.id && viewer.id === profileUser.clerkId;

  // Visitors get only public wishlist books (filtered server-side).
  const { data: wishlist } = useQuery({
    ...convexQuery(
      api.wishlist.getWishlist,
      authResolved && profileUser?.clerkId
        ? { profileUserId: profileUser.clerkId }
        : "skip"
    ),
  });

  // Visitors get only words saved on public books (filtered server-side).
  const { data: profileWords } = useQuery({
    ...convexQuery(
      api.bookWords.getProfileWords,
      authResolved && profileUser?.clerkId
        ? { profileUserId: profileUser.clerkId }
        : "skip"
    ),
  });

  // The active tab lives in the URL (?tab=books / ?tab=plan) so it survives a
  // refresh and can be shared. Overview is the default and keeps a clean URL.
  const router = useRouter();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: ProfileTab =
    tabParam === "books" ||
    tabParam === "plan" ||
    tabParam === "wishlist" ||
    tabParam === "words"
      ? tabParam
      : "overview";
  const setActiveTab = (tab: ProfileTab) => {
    const next = new URLSearchParams(searchParams.toString());
    if (tab === "overview") next.delete("tab");
    else next.set("tab", tab);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  // Old links (and some shares) use the Clerk ID. Once we know the username,
  // swap the address bar to /user/<username> without a reload or new history
  // entry, keeping ?tab= and any other query.
  useEffect(() => {
    if (!profileUser?.slug || slugOrId === profileUser.slug) return;
    // The new URL remounts this page with a different lookup key. Seed the
    // cache under the username first so it renders the profile straight away
    // instead of flashing the loading skeleton.
    queryClient.setQueryData(
      convexQuery(api.users.getUserBySlugOrId, { slugOrId: profileUser.slug })
        .queryKey,
      profileUser
    );
    const query = searchParams.toString();
    router.replace(
      `/user/${profileUser.slug}${query ? `?${query}` : ""}`,
      { scroll: false }
    );
  }, [profileUser, slugOrId, searchParams, router, queryClient]);

  const streaks = useMemo(
    () => getStreaks(readingActivity ?? []),
    [readingActivity]
  );

  const stats = useMemo(() => {
    if (!profileStats) {
      return {
        totalBooks: 0,
        completed: 0,
        inProgress: 0,
        totalPagesRead: 0,
        readingSince: null as string | null,
        avgProgress: 0,
      };
    }
    const readingSince = profileStats.earliestStartDate
      ? format(parseDateFromStorage(profileStats.earliestStartDate), "MMM yyyy")
      : null;

    return {
      totalBooks: profileStats.totalBooks,
      completed: profileStats.completed,
      inProgress: profileStats.inProgress,
      totalPagesRead: profileStats.totalPagesRead,
      readingSince,
      avgProgress: profileStats.avgProgress,
    };
  }, [profileStats]);

  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<BookStatus | null>(null);
  const [bookSearch, setBookSearch] = useState("");
  // Wait for a pause in typing before searching, so each keystroke doesn't
  // restart the paginated query from the first page.
  const [bookSearchTerm, setBookSearchTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setBookSearchTerm(bookSearch.trim()), 300);
    return () => clearTimeout(timer);
  }, [bookSearch]);
  const hasBookFilters =
    bookSearch.trim() !== "" ||
    selectedTag !== null ||
    selectedMonth !== null ||
    selectedStatus !== null;
  const clearBookFilters = () => {
    setBookSearch("");
    setSelectedTag(null);
    setSelectedMonth(null);
    setSelectedStatus(null);
  };

  // All 12 months of every year the library spans (from the earliest reading
  // year to the latest), newest first. Full years so no month is skipped, and
  // multiple years are handled when reading ranges cross a year boundary.
  const monthOptions = useMemo(() => {
    if (books.length === 0) return [];
    let minYear = Infinity;
    let maxYear = -Infinity;
    for (const book of books) {
      const startYear = parseDateFromStorage(book.startDate).getFullYear();
      const endYear = parseDateFromStorage(book.endDate).getFullYear();
      minYear = Math.min(minYear, startYear, endYear);
      maxYear = Math.max(maxYear, startYear, endYear);
    }
    if (!Number.isFinite(minYear) || !Number.isFinite(maxYear)) return [];

    const options: { key: string; label: string }[] = [];
    for (let year = maxYear; year >= minYear; year--) {
      for (let month = 11; month >= 0; month--) {
        const date = new Date(year, month, 1);
        options.push({
          key: format(date, "yyyy-MM"),
          label: format(date, "MMMM yyyy"),
        });
      }
    }
    return options;
  }, [books]);

  // How many books are in each status, for the status picker.
  const statusCounts = useMemo(() => {
    const counts: Record<BookStatus, number> = {
      reading: 0,
      finished: 0,
      "not-started": 0,
      stopped: 0,
    };
    for (const book of books) {
      counts[getBookStatus(book.progress ?? 0, book.isArchived)] += 1;
    }
    return counts;
  }, [books]);

  // Group the visible books by tag with read (completed) / total counts.
  const tagGroups = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; total: number; read: number }
    >();
    for (const book of books) {
      const seenInBook = new Set<string>();
      for (const tag of book.tags ?? []) {
        const key = normalizeTagKey(tag);
        if (!key || seenInBook.has(key)) continue;
        seenInBook.add(key);
        const existing = map.get(key) ?? {
          key,
          label: tag,
          total: 0,
          read: 0,
        };
        existing.total += 1;
        if ((book.progress ?? 0) >= 100) existing.read += 1;
        map.set(key, existing);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [books]);

  // Search, tag and month filters run on the server (a book must match all of
  // them). A book counts for a month if its reading range overlaps that month.
  const {
    results: visibleBooks,
    status: booksPageStatus,
    loadMore: loadMoreBooks,
  } = usePaginatedQuery(
    api.books.getProfileBooksPage,
    // Owners see private books too, so wait until Convex knows who is asking.
    authResolved && profileUser?.clerkId
      ? {
          profileUserId: profileUser.clerkId,
          tag: selectedTag ?? undefined,
          month: selectedMonth ?? undefined,
          search: bookSearchTerm || undefined,
          status: selectedStatus ?? undefined,
        }
      : "skip",
    { initialNumItems: BOOKS_PAGE_SIZE }
  );
  // Filters run page by page, so "no matches" is only certain at the end.
  const booksGridPending =
    booksPageStatus === "LoadingFirstPage" ||
    (visibleBooks.length === 0 && booksPageStatus !== "Exhausted");

  const [copied, setCopied] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const socialLinks = useMemo(
    () => toSocialLinks(profileUser?.socialLinks),
    [profileUser?.socialLinks]
  );

  const handleProfileSaved = (newSlug: string) => {
    if (newSlug === profileUser?.slug) return;
    const query = searchParams.toString();
    router.replace(`/user/${newSlug}${query ? `?${query}` : ""}`, {
      scroll: false,
    });
  };

  const handleShare = async () => {
    const url =
      typeof window !== "undefined" && profileUser
        ? `${window.location.origin}/user/${profileUser.slug ?? slugOrId}`
        : "";
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textArea = document.createElement("textarea");
      textArea.value = url;
      textArea.style.position = "fixed";
      textArea.style.left = "-9999px";
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand("copy");
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } finally {
        document.body.removeChild(textArea);
      }
    }
  };

  const isPending = userPending;
  const notFound = !userPending && slugOrId && !profileUser;

  if (!slugOrId) {
    return (
      <>
        <Navigation />
        <div className="mx-auto max-w-6xl p-6">
          <p className="text-muted-foreground">Invalid profile URL.</p>
        </div>
      </>
    );
  }

  if (notFound) {
    return (
      <>
        <Navigation />
        <div className="mx-auto max-w-6xl p-6">
          <Card className="p-12 text-center">
            <h1 className="mb-2 text-xl font-semibold text-foreground">
              User not found
            </h1>
            <p className="mb-4 text-muted-foreground">
              This profile doesn&apos;t exist or hasn&apos;t been set up yet.
            </p>
            <Button
              asChild
              variant="outline"
            >
              <Link href="/public">Browse public books</Link>
            </Button>
          </Card>
        </div>
      </>
    );
  }

  if (isPending || !profileUser) {
    return (
      <>
        <Navigation />
        <div className="mx-auto max-w-6xl px-3 pb-8 pt-4 sm:px-6 sm:pt-6">
          <ProfileSkeleton />
        </div>
      </>
    );
  }

  const displayName =
    profileUser.name || "Reader";

  const currentlyReading = books
    .filter(
      (book) =>
        !book.isArchived && (book.progress ?? 0) > 0 && (book.progress ?? 0) < 100
    )
    .sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0))
    .slice(0, 4);
  const showPlanTab = isOwnProfile || (readingPlan?.length ?? 0) > 0;
  const showWordsTab = isOwnProfile || (profileWords?.length ?? 0) > 0;
  const showWishlistTab = isOwnProfile || (wishlist?.length ?? 0) > 0;
  // Keep the activity card's space while it loads instead of popping it in.
  const showActivity =
    isOwnProfile ||
    readingActivity === undefined ||
    readingActivity.length > 0;
  // A shared ?tab=plan / ?tab=wishlist / ?tab=words link for a profile with nothing public
  // there shows Overview.
  const currentTab: ProfileTab =
    (activeTab === "plan" && !showPlanTab) ||
    (activeTab === "wishlist" && !showWishlistTab) ||
    (activeTab === "words" && !showWordsTab)
      ? "overview"
      : activeTab;

  const openBooksForTag = (key: string) => {
    setSelectedTag(key);
    setActiveTab("books");
  };

  return (
    <>
      <Navigation />
      <div className="mx-auto max-w-6xl px-3 pb-8 pt-4 sm:px-6 sm:pt-6">
        {/* Hero */}
        <Card className="overflow-hidden">
          <div
            className="h-20 bg-gradient-to-r from-emerald-500/20 via-sky-500/15 to-violet-500/20 sm:h-24"
            aria-hidden="true"
          />
          <div className="px-4 pb-4 sm:px-6">
            <div className="-mt-10 flex items-end justify-between gap-3 sm:-mt-12">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full bg-muted ring-4 ring-card sm:h-24 sm:w-24">
                {profileUser.imageUrl ? (
                  <Image
                    src={profileUser.imageUrl}
                    alt={displayName}
                    width={96}
                    height={96}
                    className="h-full w-full object-cover"
                    unoptimized
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-2xl font-semibold uppercase text-foreground">
                    {displayName.charAt(0)}
                  </span>
                )}
              </div>
              <div className="flex gap-2 pb-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleShare}
                  className="gap-2 rounded-full"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4" />
                      <span className="hidden sm:inline">Share profile</span>
                      <span className="sm:hidden">Share</span>
                    </>
                  )}
                </Button>
                {isOwnProfile && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEditOpen(true)}
                    className="gap-2 rounded-full"
                  >
                    <Pencil className="h-4 w-4" />
                    <span className="hidden sm:inline">Edit profile</span>
                    <span className="sm:hidden">Edit</span>
                  </Button>
                )}
                {isOwnProfile && (
                  <Button
                    variant="outline"
                    size="icon"
                    asChild
                    className="h-9 w-9 rounded-full"
                    aria-label="Settings"
                  >
                    <Link href="/dashboard/settings">
                      <SettingsIcon className="h-4 w-4" />
                    </Link>
                  </Button>
                )}
              </div>
            </div>

            <div className="mt-3">
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {displayName}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span>Public reading tracker</span>
                {!profileStats ? (
                  // Hold the line's space until the date loads.
                  <SkeletonText>Reading since Jan 2026 xx</SkeletonText>
                ) : stats.readingSince && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    Reading since {stats.readingSince}
                  </span>
                )}
                {streaks.current > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-orange-600 dark:text-orange-400">
                    <Flame className="h-3.5 w-3.5" />
                    {streaks.current}-day streak
                  </span>
                )}
              </div>
              {socialLinks.length > 0 ? (
                <div className="mt-3">
                  <SocialLinksList links={socialLinks} isOwnProfile={isOwnProfile} />
                </div>
              ) : (
                isOwnProfile && (
                  <button
                    type="button"
                    onClick={() => setEditOpen(true)}
                    className="mt-3 text-sm font-medium text-primary hover:underline"
                  >
                    + Add your social links so readers can find you
                  </button>
                )
              )}
            </div>
          </div>

          {!profileStats ? (
            <ProfileStatsSkeleton />
          ) : stats.totalBooks > 0 && (
            <div className="grid grid-cols-4 divide-x divide-border border-t border-border sm:grid-cols-5">
              <StatItem value={stats.totalBooks.toLocaleString()} label={stats.totalBooks === 1 ? "Book" : "Books"} />
              <StatItem value={stats.completed.toLocaleString()} label="Completed" />
              <StatItem value={stats.inProgress.toLocaleString()} label="Reading" />
              <StatItem
                value={stats.totalPagesRead.toLocaleString()}
                label="Pages read"
              />
              <div className="hidden sm:block">
                <StatItem value={`${stats.avgProgress}%`} label="Avg. progress" />
              </div>
            </div>
          )}
        </Card>

        <Tabs
          value={currentTab}
          onValueChange={(value) => setActiveTab(value as ProfileTab)}
          className="mt-4 sm:mt-6"
        >
          <div className="sticky top-14 z-30 -mx-3 border-b border-border bg-background/85 px-3 backdrop-blur-lg supports-[backdrop-filter]:bg-background/70 sm:top-16 sm:mx-0 sm:px-0">
            <TabsList className="-mb-px h-auto w-full justify-start gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-none bg-transparent p-0 [scrollbar-width:none] sm:w-auto [&::-webkit-scrollbar]:hidden">
              {(
                [
                  { value: "overview", label: "Overview" },
                  {
                    value: "books",
                    label: isOwnProfile ? "Books" : "Public books",
                    count: books.length,
                  },
                  ...(showPlanTab
                    ? [{ value: "plan", label: "Plan", count: readingPlan?.length }]
                    : []),
                  ...(showWishlistTab
                    ? [{ value: "wishlist", label: "Wishlist", count: wishlist?.length }]
                    : []),
                  ...(showWordsTab
                    ? [{ value: "words", label: "Words", count: profileWords?.length }]
                    : []),
                ] as { value: ProfileTab; label: string; count?: number }[]
              ).map((tab) => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className="relative flex-1 shrink-0 gap-1.5 rounded-none px-2.5 py-3 text-muted-foreground shadow-none after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-foreground after:opacity-0 after:transition-opacity data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none data-[state=active]:after:opacity-100 sm:flex-none sm:px-4"
                >
                  {tab.label}
                  {tab.count ? (
                    <span className="rounded-full bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">
                      {tab.count}
                    </span>
                  ) : null}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          {/* Overview */}
          <TabsContent value="overview" className="mt-5 space-y-5 sm:mt-6">
            {showActivity && (
              <ReadingHeatmap
                activity={readingActivity}
                isOwnProfile={isOwnProfile}
              />
            )}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card className="flex flex-col p-4 sm:p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-foreground">
                    Currently reading
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab("books")}
                    className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    All books →
                  </button>
                </div>
                {booksPending ? (
                  <div className="space-y-2">
                    {Array.from({ length: 3 }).map((_, index) => (
                      <div key={index} className="h-12 animate-pulse rounded-md bg-muted" />
                    ))}
                  </div>
                ) : currentlyReading.length === 0 ? (
                  <p className="flex flex-1 items-center rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                    {isOwnProfile
                      ? "Nothing in progress right now. Start a book from your dashboard or your plan."
                      : "Nothing in progress right now."}
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {currentlyReading.map((book) => (
                      <li key={book._id}>
                        <Link
                          href={`/books/${book._id}`}
                          className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-muted/60"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-foreground">
                              {book.name}
                            </p>
                            {book.author && (
                              <p className="truncate text-xs text-muted-foreground">
                                {book.author}
                              </p>
                            )}
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full bg-blue-500"
                                style={{ width: `${Math.round(book.progress ?? 0)}%` }}
                              />
                            </div>
                          </div>
                          <span className="w-10 shrink-0 text-right text-xs font-medium tabular-nums text-muted-foreground">
                            {Math.round(book.progress ?? 0)}%
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <ReadingPlanPreview
                profileUserId={profileUser.clerkId}
                isOwnProfile={isOwnProfile}
                onOpenPlan={() => setActiveTab("plan")}
              />
            </div>

            {tagGroups.length > 0 && (
              <Card className="p-4 sm:p-5">
                <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-foreground">
                  <Tag className="h-4 w-4 text-muted-foreground" />
                  By topic
                </h3>
                <div className="flex flex-wrap gap-2">
                  {tagGroups.map((group) => (
                    <button
                      key={group.key}
                      type="button"
                      onClick={() => openBooksForTag(group.key)}
                      className={cn(TAG_CHIP, TAG_CHIP_OFF)}
                    >
                      {group.label}{" "}
                      <span className="text-muted-foreground">
                        {group.read}/{group.total} read
                      </span>
                    </button>
                  ))}
                </div>
              </Card>
            )}
          </TabsContent>

          {/* Books */}
          <TabsContent value="books" className="mt-5 sm:mt-6">
            {/* One toolbar: search and month share a row and a shape; topic
                chips sit underneath in the same style as Discover's filters. */}
            <div className="mb-3 flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  value={bookSearch}
                  onChange={(event) => setBookSearch(event.target.value)}
                  placeholder="Search books…"
                  title="Search by title, author or tag"
                  aria-label="Search books"
                  className="h-9 w-full rounded-full border border-input bg-background pl-9 pr-9 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 [&::-webkit-search-cancel-button]:hidden"
                />
                {bookSearch && (
                  <button
                    type="button"
                    onClick={() => setBookSearch("")}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {books.length > 0 && (
                <Select
                  value={selectedStatus ?? "all"}
                  onValueChange={(value) =>
                    setSelectedStatus(
                      value === "all" ? null : (value as BookStatus)
                    )
                  }
                >
                  <SelectTrigger
                    aria-label="Filter by status"
                    className={cn(
                      "h-9 w-auto shrink-0 gap-2 rounded-full px-3 text-sm sm:min-w-[150px]",
                      selectedStatus && "border-foreground/40 text-foreground"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <ListFilter className="h-4 w-4 text-muted-foreground" />
                      <span
                        className={cn(!selectedStatus && "sr-only sm:not-sr-only")}
                      >
                        <SelectValue placeholder="All statuses" />
                      </span>
                    </div>
                  </SelectTrigger>
                  <SelectContent align="end">
                    <SelectItem value="all">All statuses</SelectItem>
                    {STATUS_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                        <span className="ml-1.5 tabular-nums text-muted-foreground">
                          {statusCounts[option.value]}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {monthOptions.length > 0 && (
                <Select
                  value={selectedMonth ?? "all"}
                  onValueChange={(value) =>
                    setSelectedMonth(value === "all" ? null : value)
                  }
                >
                  <SelectTrigger
                    aria-label="Filter by month"
                    className={cn(
                      "h-9 w-auto shrink-0 gap-2 rounded-full px-3 text-sm sm:min-w-[170px]",
                      selectedMonth && "border-foreground/40 text-foreground"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-muted-foreground" />
                      {/* Icon-only on phones until a month is picked, so the
                          search box keeps its room. */}
                      <span
                        className={cn(!selectedMonth && "sr-only sm:not-sr-only")}
                      >
                        <SelectValue placeholder="All months" />
                      </span>
                    </div>
                  </SelectTrigger>
                  <SelectContent align="end">
                    <SelectItem value="all">All months</SelectItem>
                    {monthOptions.map((month) => (
                      <SelectItem key={month.key} value={month.key}>
                        {month.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            {(tagGroups.length > 0 || hasBookFilters) && (
              <div
                role="radiogroup"
                aria-label="Filter by topic"
                className="-mx-3 mb-5 flex items-center gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden"
              >
                {tagGroups.length > 0 && (
                  <>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectedTag === null}
                      onClick={() => setSelectedTag(null)}
                      className={cn(
                        BOOK_FILTER_CHIP,
                        selectedTag === null
                          ? BOOK_FILTER_CHIP_ON
                          : BOOK_FILTER_CHIP_OFF
                      )}
                    >
                      All
                      <span className="ml-1 tabular-nums opacity-70">
                        {books.length}
                      </span>
                    </button>
                    {tagGroups.map((group) => (
                      <button
                        key={group.key}
                        type="button"
                        role="radio"
                        aria-checked={selectedTag === group.key}
                        title={`${group.read} of ${group.total} finished`}
                        onClick={() =>
                          setSelectedTag((current) =>
                            current === group.key ? null : group.key
                          )
                        }
                        className={cn(
                          BOOK_FILTER_CHIP,
                          selectedTag === group.key
                            ? BOOK_FILTER_CHIP_ON
                            : BOOK_FILTER_CHIP_OFF
                        )}
                      >
                        {group.label}
                        <span className="ml-1 tabular-nums opacity-70">
                          {group.read}/{group.total}
                        </span>
                      </button>
                    ))}
                  </>
                )}
                {hasBookFilters && (
                  <button
                    type="button"
                    onClick={clearBookFilters}
                    className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                    Clear
                  </button>
                )}
              </div>
            )}

            {booksGridPending ? (
              <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, index) => (
                  <BookCardSkeleton key={index} />
                ))}
              </div>
            ) : visibleBooks.length === 0 && !hasBookFilters ? (
              <Card className="p-8 text-center">
                <p className="text-muted-foreground">
                  {isOwnProfile ? "No books yet." : "No public books yet."}
                </p>
              </Card>
            ) : visibleBooks.length === 0 ? (
              <Card className="p-8 text-center">
                <p className="text-muted-foreground">
                  {bookSearchTerm
                    ? "No books match your search."
                    : "No books match the selected filters."}
                </p>
                {hasBookFilters && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={clearBookFilters}
                  >
                    Clear filters
                  </Button>
                )}
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
                {visibleBooks.map((book) => (
                  <PublicBookCard
                    key={book._id}
                    book={book}
                    progress={book.progress ?? 0}
                    showVisibilityBadge={isOwnProfile}
                  />
                ))}
              </div>
            )}
            <LoadMoreOnScroll
              status={booksPageStatus}
              loadMore={loadMoreBooks}
              pageSize={BOOKS_PAGE_SIZE}
              loadedCount={visibleBooks.length}
            />
          </TabsContent>

          {/* Plan */}
          {showPlanTab && (
            <TabsContent value="plan" className="mt-5 sm:mt-6">
              <ReadingPlan
                profileUserId={profileUser.clerkId}
                isOwnProfile={isOwnProfile}
              />
            </TabsContent>
          )}

          {/* Wishlist (visitors see only public books) */}
          {showWishlistTab && (
            <TabsContent value="wishlist" className="mt-5 sm:mt-6">
              <Wishlist
                profileUserId={profileUser.clerkId}
                isOwnProfile={isOwnProfile}
              />
            </TabsContent>
          )}

          {/* Words (visitors see only words on public books) */}
          {showWordsTab && (
            <TabsContent value="words" className="mt-5 sm:mt-6">
              <SavedWords
                profileUserId={profileUser.clerkId}
                isOwnProfile={isOwnProfile}
              />
            </TabsContent>
          )}
        </Tabs>
      </div>
      {isOwnProfile && (
        <EditProfileDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          currentSlug={profileUser.slug}
          socialLinks={socialLinks}
          onRenameStart={() => setRenameSnapshot(profileUser)}
          onSaved={handleProfileSaved}
        />
      )}
    </>
  );
}
