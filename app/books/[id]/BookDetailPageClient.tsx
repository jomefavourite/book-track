"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { api } from "@/convex/_generated/api";
import { useConvexAuthGate } from "@/lib/useConvexAuthGate";
import { Id } from "@/convex/_generated/dataModel";
import { useUser, SignInButton } from "@clerk/nextjs";
import { format, differenceInCalendarDays } from "date-fns";
import { parseDateFromStorage, formatDateForStorage } from "@/lib/dateUtils";
import {
  filterActiveSessions,
  filterStaleSessions,
} from "@/lib/resetGeneration";
import { computeReadingProgressSummary } from "@/lib/readingProgressSummary";
import { trackEvent } from "@/lib/analytics";
import {
  buildDayBehaviorMap,
  scheduleChapterTargets,
} from "@/lib/scheduleDayType";
import {
  getHighestChapterRead,
  isChapterOnlyBook,
} from "@/lib/chapterTracking";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import CalendarView from "@/components/CalendarView";
import DaysView from "@/components/DaysView";
import BookGeneralNote from "@/components/BookGeneralNote";
import BookWords from "@/components/BookWords";
import Navigation from "@/components/Navigation";
import { BookDetailSkeleton } from "@/components/CommunityCardSkeleton";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BookA,
  BookOpenText,
  CalendarDays,
  Check,
  ExternalLink,
  FileText,
  Globe,
  Lock,
  ListChecks,
  Timer,
  UserRound,
  CheckCircle2,
  ChevronDown,
  Copy,
  MessageSquareText,
  MoreVertical,
  Pencil,
  RotateCcw,
  CircleStop,
  Share2,
  TrendingUp,
  Undo2,
  Users,
} from "lucide-react";
import { getBookStatus } from "@/lib/bookStatus";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function SummaryStat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate text-lg font-bold tabular-nums leading-tight text-foreground sm:text-xl">
        {value}
      </p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

type BookView = "schedule" | "reflections" | "words";

const META_CHIP =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-1";

export default function BookDetailPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useUser();
  const { authResolved } = useConvexAuthGate();
  const bookId = params.id as Id<"books">;
  const [copied, setCopied] = useState(false);
  const [copiedReflections, setCopiedReflections] = useState(false);
  // ?view=words / ?view=reflections opens that tab (e.g. from the profile's
  // Words list). Only the initial tab; switching tabs doesn't touch the URL.
  const searchParams = useSearchParams();
  const initialView = searchParams.get("view");
  const [bookView, setBookView] = useState<BookView>(
    initialView === "words" || initialView === "reflections"
      ? initialView
      : "schedule"
  );
  const [markCompleteOpen, setMarkCompleteOpen] = useState(false);
  const [clearMarkCompleteOpen, setClearMarkCompleteOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [undoResetOpen, setUndoResetOpen] = useState(false);
  const [staleReflectionsOpen, setStaleReflectionsOpen] = useState(false);
  const {
    data: book,
    isPending,
    error,
  } = useQuery({
    // Works signed out (public books), but wait until Convex knows who is
    // asking: run signed out first, an owner's private book comes back null
    // and the "private book" message flashes before the book loads.
    ...convexQuery(api.books.getBook, authResolved ? { bookId } : "skip"),
    retry: false, // Don't retry on error to show private book message
  });

  // Get reading sessions for progress calculation
  // "skip" rather than `enabled`: the Convex bridge subscribes to every query
  // it sees, enabled or not.
  const { data: sessions = [], isSuccess: sessionsLoaded } = useQuery(
    convexQuery(
      api.readingSessions.getSessionsForBook,
      book && (book.isPublic || (user?.id && book.userId === user.id))
        ? { bookId }
        : "skip"
    )
  );

  const isOwner = user?.id && book?.userId === user.id;
  const isPublicBook = book?.isPublic;
  const canEdit = Boolean(isOwner);

  const { data: communityInfo } = useQuery(
    convexQuery(
      api.communities.getCommunityForBook,
      book?.communityBookId ? { communityBookId: book.communityBookId } : "skip"
    )
  );

  // Community books follow their community's schedule; personal books have
  // neither query enabled and keep the original even-split behavior.
  const { data: scheduleQuery } = useQuery(
    convexQuery(
      api.communitySchedule.getScheduleForBook,
      book?.communityBookId ? { communityBookId: book.communityBookId } : "skip"
    )
  );
  const { data: dayLabelsQuery } = useQuery(
    convexQuery(
      api.communityDayLabels.listForCommunityBook,
      book?.communityBookId ? { communityBookId: book.communityBookId } : "skip"
    )
  );

  const { data: reflections = [] } = useQuery({
    ...convexQuery(
      api.readingSessions.getReflectionsForBook,
      book && (isOwner || (book.isPublic && book.shareMergedReflection))
        ? { bookId }
        : "skip"
    ),
    retry: false,
  });

  // Check if this is a private book access error
  // Handle both Error objects and Convex error responses
  const errorMessage =
    error instanceof Error ? error.message : String(error || "");
  const isPrivateBookError =
    error &&
    (errorMessage === "Unauthorized" ||
      errorMessage === "Not authenticated" ||
      errorMessage.includes("Unauthorized") ||
      errorMessage.includes("Not authenticated"));

  const handleShare = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      trackEvent("book_link_copied");
    } catch {
      // Fallback for browsers that don't support clipboard API
      const textArea = document.createElement("textarea");
      textArea.value = url;
      textArea.style.position = "fixed";
      textArea.style.left = "-999999px";
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand("copy");
        trackEvent("book_link_copied");
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        alert("Failed to copy link. Please copy manually: " + url);
      }
      document.body.removeChild(textArea);
    }
  };

  // Only the current reading cycle counts toward progress; stale (pre-reset)
  // sessions are preserved but excluded here.
  const activeSessions = useMemo(
    () => (book ? filterActiveSessions(sessions, book) : sessions),
    [book, sessions]
  );

  // Reflection notes from previous (reset) reading cycles — read-only. Only the owner
  // receives un-redacted notes from getSessionsForBook, so this stays empty for viewers.
  const staleReflections = useMemo(() => {
    if (!book) return [];
    return filterStaleSessions(sessions, book)
      .filter(
        (session) =>
          session.isRead &&
          !session.isMissed &&
          typeof session.reflectionNote === "string" &&
          session.reflectionNote.trim().length > 0
      )
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [book, sessions]);

  const progressSchedule = useMemo(() => {
    if (!book?.communityBookId || !scheduleQuery || scheduleQuery.length === 0) {
      return undefined;
    }
    return {
      behaviorByDate: buildDayBehaviorMap(scheduleQuery, dayLabelsQuery),
      chapterTargetByDate: scheduleChapterTargets(
        scheduleQuery,
        dayLabelsQuery
      ),
    };
  }, [book?.communityBookId, scheduleQuery, dayLabelsQuery]);

  const progressSummary = useMemo(
    () =>
      book
        ? computeReadingProgressSummary(book, activeSessions, progressSchedule)
        : null,
    [book, activeSessions, progressSchedule]
  );
  const chapterMode = book?.progressStyle === "chapters";
  const chapterOnlyMode = book ? isChapterOnlyBook(book) : false;

  const sessionProgressPercent = useMemo(() => {
    if (!book) return 0;
    if (chapterOnlyMode) {
      if (!book.totalChapters || book.totalChapters <= 0) return 0;
      return (
        (getHighestChapterRead(activeSessions, book.totalChapters) /
          book.totalChapters) *
        100
      );
    }
    if (!book.totalPages || book.totalPages <= 0) return 0;
    const totalPagesRead = activeSessions.reduce((sum, session) => {
      if (session.isRead && !session.isMissed) {
        return sum + (session.actualPages ?? session.plannedPages ?? 0);
      }
      return sum;
    }, 0);
    return (totalPagesRead / book.totalPages) * 100;
  }, [book, activeSessions, chapterOnlyMode]);

  // An unfinished book that was archived is "stopped": schedule hints like
  // "behind" or "expected by today" no longer apply. Same rule as the cards.
  const isStopped =
    book != null &&
    getBookStatus(
      book.markedCompleteAt != null ? 100 : sessionProgressPercent,
      book.isArchived
    ) === "stopped";

  // Fire book_completed once when logged progress crosses 100% during this visit,
  // not when opening a book that was already finished.
  const previousProgressRef = useRef<number | null>(null);
  useEffect(() => {
    if (!book || !sessionsLoaded || !canEdit) return;
    const previous = previousProgressRef.current;
    previousProgressRef.current = sessionProgressPercent;
    if (previous !== null && previous < 100 && sessionProgressPercent >= 100) {
      trackEvent("book_completed", { method: "progress" });
    }
  }, [book, sessionsLoaded, canEdit, sessionProgressPercent]);

  const invalidateBookProgressQueries = async () => {
    await queryClient.invalidateQueries({
      queryKey: convexQuery(api.books.getBook, {
        bookId,
      }).queryKey,
    });
    await queryClient.invalidateQueries({
      queryKey: convexQuery(api.readingSessions.getSessionsForBook, {
        bookId,
      }).queryKey,
    });
    if (user?.id) {
      await queryClient.invalidateQueries({
        queryKey: convexQuery(api.books.getBooks, {}).queryKey,
      });
    }
  };

  const markBookCompletedMutation = useConvexMutation(
    api.books.markBookCompleted
  );
  const { mutateAsync: markBookCompleted, isPending: markCompletePending } =
    useMutation({
      mutationFn: markBookCompletedMutation,
      onSuccess: invalidateBookProgressQueries,
    });

  const clearMarkedCompleteMutation = useConvexMutation(
    api.books.clearMarkedComplete
  );
  const {
    mutateAsync: clearMarkedComplete,
    isPending: clearMarkCompletePending,
  } = useMutation({
    mutationFn: clearMarkedCompleteMutation,
    onSuccess: invalidateBookProgressQueries,
  });

  const resetBookMutation = useConvexMutation(api.books.resetBook);
  const { mutateAsync: resetBook, isPending: resetPending } = useMutation({
    mutationFn: resetBookMutation,
    onSuccess: invalidateBookProgressQueries,
  });

  const undoResetBookMutation = useConvexMutation(api.books.undoResetBook);
  const { mutateAsync: undoResetBook, isPending: undoResetPending } =
    useMutation({
      mutationFn: undoResetBookMutation,
      onSuccess: invalidateBookProgressQueries,
    });

  const setMergedReflectionSharingMutation = useConvexMutation(
    api.books.setMergedReflectionSharing
  );
  const {
    mutateAsync: setMergedReflectionSharing,
    isPending: shareReflectionPending,
  } = useMutation({
    mutationFn: setMergedReflectionSharingMutation,
    onSuccess: invalidateBookProgressQueries,
  });

  const mergedReflectionText = useMemo(
    () =>
      reflections
        .map((reflection) => {
          const dateLabel = format(
            parseDateFromStorage(reflection.date),
            "MMMM d, yyyy"
          );
          return `${dateLabel}\n${reflection.reflectionNote}`;
        })
        .join("\n\n"),
    [reflections]
  );

  const handleCopyReflections = async () => {
    if (!mergedReflectionText) return;
    await navigator.clipboard.writeText(mergedReflectionText);
    setCopiedReflections(true);
    setTimeout(() => setCopiedReflections(false), 2000);
  };

  const isCommunityBook = !!book?.communityBookId;
  const canSeeReflections = canEdit || isPublicBook;

  // Saved words share the book's visibility. Visitors only get the tab when
  // there is something to read.
  const { data: savedWords = [] } = useQuery(
    convexQuery(
      api.bookWords.getWordsForBook,
      canSeeReflections ? { bookId } : "skip"
    )
  );
  const showWordsTab = canEdit || (isPublicBook && savedWords.length > 0);
  const dailyNotesVisibility: "public" | "community" | "private" =
    book?.shareMergedReflection
      ? "public"
      : isCommunityBook
        ? "community"
        : "private";

  const showMarkCompleteButton = Boolean(
    canEdit &&
    !isCommunityBook &&
    book &&
    !book.markedCompleteAt &&
    sessionProgressPercent < 100
  );

  const showClearMarkedCompleteButton = Boolean(
    canEdit && !isCommunityBook && book && book.markedCompleteAt != null
  );

  // Show private book message first (even if still pending, if we have the error)
  if (isPrivateBookError) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="mb-4 text-lg text-foreground">
            This book is private
          </div>
          <p className="mb-4 text-sm text-muted-foreground">
            You don&apos;t have permission to view this book.
          </p>
          <Link
            href={user ? "/dashboard" : "/"}
            className="text-primary hover:underline"
          >
            Go back
          </Link>
        </div>
      </div>
    );
  }

  // Show loading only if we don't have an error and don't have data yet
  if (isPending && !error && book === undefined) {
    return (
      <>
        <Navigation />
        <div className="mx-auto max-w-6xl p-3 sm:p-6">
          <BookDetailSkeleton />
        </div>
      </>
    );
  }

  // Show book not found if book is null and no error
  if (book === null && !error) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="mb-4 text-lg text-foreground">Book not found</div>
          <Link
            href={user ? "/dashboard" : "/"}
            className="text-primary hover:underline"
          >
            Go back
          </Link>
        </div>
      </div>
    );
  }

  // If we have an error that's not a private book error, show generic error
  if (error && !isPrivateBookError) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="mb-4 text-lg text-foreground">Error loading book</div>
          <p className="mb-4 text-sm text-muted-foreground">
            {errorMessage || "An error occurred"}
          </p>
          <Link
            href={user ? "/dashboard" : "/"}
            className="text-primary hover:underline"
          >
            Go back
          </Link>
        </div>
      </div>
    );
  }

  // Ensure book exists before rendering
  if (!book) {
    return (
      <>
        <Navigation />
        <div className="mx-auto max-w-6xl p-3 sm:p-6">
          <BookDetailSkeleton />
        </div>
      </>
    );
  }

  return (
    <>
      {/* Another reader's book belongs under Discover, not your Home. */}
      <Navigation activeNav={isOwner ? undefined : "discover"} />
      <div className="mx-auto max-w-6xl p-3 sm:p-6">
        <div className="mb-4 sm:mb-6">
          <div className="mb-3 flex items-center justify-between sm:mb-4">
            <Link
              href={user ? "/dashboard" : "/"}
              className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              {user ? "My books" : "Back"}
            </Link>
            <div className="flex items-center gap-3">
              {isPublicBook && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleShare}
                  className="h-9 min-h-9 gap-2"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span className="hidden sm:inline">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4" />
                      <span className="hidden sm:inline">Share</span>
                    </>
                  )}
                </Button>
              )}
              {(isPublicBook ||
                showMarkCompleteButton ||
                showClearMarkedCompleteButton ||
                (canEdit && !isCommunityBook)) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 min-h-9 w-9 px-0"
                      aria-label="More actions"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {isPublicBook && (
                      <DropdownMenuItem onClick={handleShare}>
                        <Share2 className="mr-2 h-4 w-4" />
                        Share
                      </DropdownMenuItem>
                    )}
                    {canEdit && !isCommunityBook && (
                      <DropdownMenuItem asChild>
                        <Link href={`/books/${bookId}/edit`}>
                          <Pencil className="mr-2 h-4 w-4" />
                          Edit
                        </Link>
                      </DropdownMenuItem>
                    )}
                    {showMarkCompleteButton && (
                      <DropdownMenuItem
                        onClick={() => setMarkCompleteOpen(true)}
                      >
                        <CheckCircle2 className="mr-2 h-4 w-4" />
                        Mark completed
                      </DropdownMenuItem>
                    )}
                    {showClearMarkedCompleteButton && (
                      <DropdownMenuItem
                        onClick={() => setClearMarkCompleteOpen(true)}
                      >
                        Remove marked complete
                      </DropdownMenuItem>
                    )}
                    {canEdit && !isCommunityBook && (
                      <DropdownMenuItem onClick={() => setResetOpen(true)}>
                        <RotateCcw className="mr-2 h-4 w-4" />
                        Reset
                      </DropdownMenuItem>
                    )}
                    {canEdit &&
                      !isCommunityBook &&
                      (book.resetGeneration ?? 0) > 0 && (
                        <DropdownMenuItem
                          onClick={() => setUndoResetOpen(true)}
                        >
                          <Undo2 className="mr-2 h-4 w-4" />
                          Undo reset
                        </DropdownMenuItem>
                      )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>
          {/* Status pills sit above the title, so a long title gets the full
              width instead of being squeezed into a narrow column beside them. */}
          {(isPublicBook ||
            (isOwner && book.isArchived) ||
            isStopped ||
            book.markedCompleteAt != null ||
            (book.communityBookId && communityInfo)) && (
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {isPublicBook && (
                <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800 dark:bg-green-900 dark:text-green-200">
                  Public
                </span>
              )}
              {isOwner && book.isArchived && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                  Archived
                </span>
              )}
              {!canEdit && isPublicBook && (
                <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                  Read Only
                </span>
              )}
              {book.markedCompleteAt != null && (
                <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
                  Marked complete
                </span>
              )}
              {book.communityBookId && communityInfo && (
                <Link
                  href={`/communities/${communityInfo.slug}`}
                  className="inline-flex min-w-0 items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground transition-colors hover:bg-secondary/80"
                >
                  <Users className="h-3 w-3 shrink-0" />
                  <span className="truncate">{communityInfo.name}</span>
                </Link>
              )}
            </div>
          )}
          <div className="mb-2">
            <h1 className="text-pretty break-words text-2xl font-bold leading-tight tracking-tight text-foreground sm:text-3xl">
              {book.name}
            </h1>
            {book.author && (
              <p className="mt-1 text-base text-muted-foreground sm:text-lg">
                by {book.author}
              </p>
            )}
            {book.communityBookId && communityInfo && (
              <Button asChild size="sm" variant="outline" className="mt-3">
                <Link
                  href={`/communities/${communityInfo.slug}/books/${book.communityBookId}`}
                >
                  <MessageSquareText className="h-4 w-4" />
                  Community reflections
                </Link>
              </Button>
            )}
          </div>
          {/* Book facts as compact chips instead of "Label: value" lines. */}
          <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground sm:text-sm">
            {!chapterOnlyMode && typeof book.totalPages === "number" && (
              <span className={META_CHIP}>
                <FileText className="h-3.5 w-3.5" />
                {book.totalPages.toLocaleString()} pages
              </span>
            )}
            {book.progressStyle === "chapters" &&
              typeof book.totalChapters === "number" && (
                <span className={META_CHIP}>
                  <BookOpenText className="h-3.5 w-3.5" />
                  {book.totalChapters} chapters
                </span>
              )}
            <span className={META_CHIP}>
              <ListChecks className="h-3.5 w-3.5" />
              {chapterOnlyMode
                ? "Chapter-only"
                : book.progressStyle === "chapters"
                  ? "Chapter-based"
                  : "Page-based"}
            </span>
            {book.readingMode === "calendar" &&
              (() => {
                const start = parseDateFromStorage(book.startDate);
                const end = parseDateFromStorage(book.endDate);
                const days = differenceInCalendarDays(end, start) + 1; // +1 to include both start and end days
                const sameYear = start.getFullYear() === end.getFullYear();
                return (
                  <span className={META_CHIP}>
                    <CalendarDays className="h-3.5 w-3.5" />
                    {format(start, sameYear ? "MMM d" : "MMM d, yyyy")} –{" "}
                    {format(end, "MMM d, yyyy")} · {days} day
                    {days !== 1 ? "s" : ""}
                  </span>
                );
              })()}
            {book.readingMode === "fixed-days" && book.daysToRead && (
              <span className={META_CHIP}>
                <Timer className="h-3.5 w-3.5" />
                {book.daysToRead} days to read
              </span>
            )}
            {isPublicBook && (book.creatorName || book.creatorEmail) && (
              <Link
                href={`/user/${book.creatorSlug ?? book.userId}`}
                className={`${META_CHIP} transition-colors hover:text-foreground`}
              >
                <UserRound className="h-3.5 w-3.5" />
                {book.creatorName ||
                  book.creatorEmail?.split("@")[0] ||
                  "Anonymous"}
              </Link>
            )}
            {book.buyLink && (
              <a
                href={book.buyLink}
                target="_blank"
                rel="noopener noreferrer"
                className={`${META_CHIP} transition-colors hover:text-foreground`}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buy the book
              </a>
            )}
          </div>
          {canEdit &&
            book.progressStyle === "chapters" &&
            book.totalChapters === undefined && (
              <p className="mt-2 text-sm text-muted-foreground">
                This is a legacy chapter-based book. Edit it to add total
                chapters and enable chapter dropdowns while logging.
              </p>
            )}
          {!user && isPublicBook && (
            <Card className="mt-4 p-4">
              <p className="mb-2 text-sm text-card-foreground">
                Want to track your own reading? Sign in to create your own book
                tracker!
              </p>
              <SignInButton mode="modal">
                <Button
                  variant="default"
                  size="sm"
                >
                  Sign In
                </Button>
              </SignInButton>
            </Card>
          )}

          {/* Progress at a glance: always visible, no accordion. */}
          {progressSummary && (
            <Card className="mt-4 p-4 sm:p-5">
              <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-[repeat(auto-fit,minmax(130px,1fr))]">
                <SummaryStat
                  label="Progress"
                  value={`${progressSummary.progressPercentage.toFixed(
                    progressSummary.progressPercentage % 1 === 0 ? 0 : 1
                  )}%`}
                />
                {chapterMode && (
                  <SummaryStat
                    label="Current chapter"
                    value={
                      progressSummary.currentChapter
                        ? `${progressSummary.currentChapter}${
                            typeof book.totalChapters === "number"
                              ? ` / ${book.totalChapters}`
                              : ""
                          }`
                        : "—"
                    }
                  />
                )}
                {!progressSummary.isChapterOnly && (
                  <SummaryStat
                    label="Pages read"
                    value={`${progressSummary.totalPagesRead} / ${progressSummary.totalPages}`}
                  />
                )}
                {!isCommunityBook && !isStopped && (
                  <SummaryStat
                    label="Expected by today"
                    value={
                      progressSummary.isChapterOnly
                        ? progressSummary.expectedChapterByToday !== undefined
                          ? `Ch. ${progressSummary.expectedChapterByToday}`
                          : "Not started"
                        : `Page ${progressSummary.expectedPageByToday}`
                    }
                    hint={
                      !progressSummary.isChapterOnly &&
                      chapterMode &&
                      progressSummary.expectedChapterByToday !== undefined
                        ? `Chapter ${progressSummary.expectedChapterByToday}`
                        : undefined
                    }
                  />
                )}
                {(isStopped || progressSummary.showStatusBanner) && (
                  <div>
                    <p className="text-xs text-muted-foreground">Status</p>
                    <div className="mt-1">
                      {isStopped ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                          <CircleStop className="h-3.5 w-3.5" />
                          Stopped
                        </span>
                      ) : progressSummary.isBehind && progressSummary.difference > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {progressSummary.difference}{" "}
                          {progressSummary.differenceUnit}
                          {progressSummary.difference !== 1 ? "s" : ""} behind
                        </span>
                      ) : progressSummary.isAhead ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                          <TrendingUp className="h-3.5 w-3.5" />
                          Ahead
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          On track
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {!isCommunityBook &&
                !isStopped &&
                progressSummary.showExpectedDropdown && (
                <div className="mt-3 border-t border-border pt-2">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="-ml-2 h-auto max-w-full whitespace-normal py-1.5 text-left text-xs text-muted-foreground hover:text-foreground"
                      >
                        Expected for unlogged days
                        <ChevronDown className="ml-1 h-3.5 w-3.5 shrink-0" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className="max-h-48 min-w-48 overflow-y-auto"
                    >
                      {progressSummary.expectedPerUnaccountedDay.map((item) => (
                        <DropdownMenuItem
                          key={item.key}
                          className="cursor-default"
                        >
                          {item.label}:{" "}
                          {progressSummary.isChapterOnly
                            ? `Chapter ${item.expectedChapter}`
                            : `Page ${item.expectedPage}${
                                chapterMode &&
                                item.expectedChapter !== undefined
                                  ? ` • Chapter ${item.expectedChapter}`
                                  : ""
                              }`}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )}
            </Card>
          )}
        </div>

        {canSeeReflections && (
          <div
            role="tablist"
            aria-label="Book view"
            className="mb-3 inline-flex max-w-full overflow-x-auto rounded-full bg-muted p-1"
          >
            {(
              [
                { value: "schedule", label: "Schedule", Icon: CalendarDays },
                { value: "reflections", label: "Reflections", Icon: BookOpenText },
                ...(showWordsTab
                  ? [{ value: "words", label: "Words", Icon: BookA }]
                  : []),
              ] as { value: BookView; label: string; Icon: typeof BookA }[]
            ).map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={bookView === tab.value}
                onClick={() => setBookView(tab.value)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors sm:px-3.5 ${
                  bookView === tab.value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <tab.Icon className="hidden h-4 w-4 sm:block" />
                {tab.label}
                {tab.value === "reflections" && reflections.length > 0 && (
                  <span className="rounded-full bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">
                    {reflections.length}
                  </span>
                )}
                {tab.value === "words" && savedWords.length > 0 && (
                  <span className="rounded-full bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">
                    {savedWords.length}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        {showWordsTab && bookView === "words" ? (
          <Card className="p-0">
            <BookWords
              bookId={bookId}
              canEdit={canEdit}
              bookIsPublic={Boolean(book.isPublic)}
            />
          </Card>
        ) : canSeeReflections && bookView === "reflections" ? (
          <Card className="divide-y divide-border p-0">
            <BookGeneralNote
              bookId={bookId}
              canEdit={canEdit}
              bookIsPublic={Boolean(book.isPublic)}
            />

            <section className="p-4 sm:p-5">
              <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 sm:flex-1">
                  <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-foreground">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <BookOpenText className="h-4 w-4 shrink-0" />
                      Daily notes
                    </span>
                    {reflections.length > 0 && (
                      <span className="rounded-full bg-muted px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                        {reflections.length}
                      </span>
                    )}
                    {canEdit && (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          dailyNotesVisibility === "public"
                            ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "border-border bg-muted text-muted-foreground"
                        }`}
                      >
                        {dailyNotesVisibility === "public" ? (
                          <Globe className="h-3 w-3" />
                        ) : dailyNotesVisibility === "community" ? (
                          <Users className="h-3 w-3" />
                        ) : (
                          <Lock className="h-3 w-3" />
                        )}
                        {dailyNotesVisibility === "public"
                          ? "Public"
                          : dailyNotesVisibility === "community"
                            ? "Community"
                            : "Private"}
                      </span>
                    )}
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {!canEdit
                      ? "What the reader wrote after each reading day."
                      : dailyNotesVisibility === "public"
                        ? book.isPublic
                          ? "Public: anyone who views this book can read them."
                          : `Public: visitors will see them when this book is public. The book is private now, so only you${
                              isCommunityBook ? " and community members" : ""
                            } can see them.`
                        : dailyNotesVisibility === "community"
                          ? "Private: only you and members of this community can see these."
                          : "Private: only you can see these."}
                  </p>
                </div>

                {(canEdit || reflections.length > 0) && (
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {canEdit && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        disabled={shareReflectionPending}
                        onClick={() => {
                          const shareMergedReflection =
                            !book.shareMergedReflection;
                          void setMergedReflectionSharing({
                            bookId,
                            shareMergedReflection,
                          }).then(() => {
                            if (shareMergedReflection) {
                              trackEvent("reflections_shared");
                            }
                          });
                        }}
                      >
                        {book.shareMergedReflection ? (
                          <Lock className="h-3.5 w-3.5" />
                        ) : (
                          <Globe className="h-3.5 w-3.5" />
                        )}
                        {book.shareMergedReflection
                          ? "Make private"
                          : "Make public"}
                      </Button>
                    )}
                    {reflections.length > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleCopyReflections}
                        className="gap-1.5"
                      >
                        {copiedReflections ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedReflections ? "Copied" : "Copy all"}
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {reflections.length > 0 ? (
                <ol className="divide-y divide-border">
                  {reflections.map((reflection) => (
                    <li key={reflection._id} className="py-3 first:pt-1 last:pb-0">
                      <time
                        dateTime={reflection.date}
                        className="text-xs font-medium text-muted-foreground"
                      >
                        {format(
                          parseDateFromStorage(reflection.date),
                          "EEE, MMMM d, yyyy"
                        )}
                      </time>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-foreground">
                        {reflection.reflectionNote}
                      </p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">
                  {canEdit
                    ? "No daily notes yet. Mark a day as read on the Schedule tab, then add a note to it."
                    : "The reader hasn't shared any daily notes."}
                </p>
              )}

              {canEdit && staleReflections.length > 0 && (
                <div className="mt-4 border-t border-border pt-3">
                  <button
                    type="button"
                    onClick={() => setStaleReflectionsOpen((open) => !open)}
                    className="flex w-full items-center justify-between gap-3 text-left text-sm font-medium text-muted-foreground hover:text-foreground"
                    aria-expanded={staleReflectionsOpen}
                  >
                    Notes from previous attempts ({staleReflections.length})
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 transition-transform ${
                        staleReflectionsOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {staleReflectionsOpen && (
                    <div className="mt-2">
                      <p className="mb-1 text-xs text-muted-foreground">
                        Written before this book was reset. Read-only.
                      </p>
                      <ol className="divide-y divide-border opacity-80">
                        {staleReflections.map((reflection) => (
                          <li key={reflection._id} className="py-3 last:pb-0">
                            <time
                              dateTime={reflection.date}
                              className="text-xs font-medium text-muted-foreground"
                            >
                              {format(
                                parseDateFromStorage(reflection.date),
                                "EEE, MMMM d, yyyy"
                              )}
                            </time>
                            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-foreground">
                              {reflection.reflectionNote}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}
            </section>
          </Card>
        ) : (
          <>
          {book.readingMode === "calendar" ? (
            <CalendarView
              bookId={bookId}
              book={book}
              canEdit={canEdit}
            />
          ) : (
            <DaysView
              bookId={bookId}
              book={book}
              canEdit={canEdit}
            />
          )}
          </>
        )}
      </div>

      <Dialog
        open={markCompleteOpen}
        onOpenChange={setMarkCompleteOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark this book as completed?</DialogTitle>
            <DialogDescription>
              This records the book as fully read without updating each day you
              tracked. Your existing session data is kept, but progress will
              show as 100% everywhere. You can still edit the book or log days
              below if you want.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setMarkCompleteOpen(false)}
              disabled={markCompletePending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={markCompletePending || !user?.id}
              onClick={async () => {
                if (!user?.id) return;
                try {
                  await markBookCompleted({ bookId });
                  trackEvent("book_completed", { method: "manual" });
                  setMarkCompleteOpen(false);
                } catch (e) {
                  console.error(e);
                }
              }}
            >
              {markCompletePending ? "Saving…" : "Mark completed"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={clearMarkCompleteOpen}
        onOpenChange={setClearMarkCompleteOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove marked complete?</DialogTitle>
            <DialogDescription>
              Progress will go back to what your daily sessions show. You can
              mark the book completed again anytime.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setClearMarkCompleteOpen(false)}
              disabled={clearMarkCompletePending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={clearMarkCompletePending || !user?.id}
              onClick={async () => {
                if (!user?.id) return;
                try {
                  await clearMarkedComplete({ bookId });
                  setClearMarkCompleteOpen(false);
                } catch (e) {
                  console.error(e);
                }
              }}
            >
              {clearMarkCompletePending ? "Removing…" : "Remove"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={resetOpen}
        onOpenChange={setResetOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset this book?</DialogTitle>
            <DialogDescription>
              Start reading this book over from scratch. Everything you&apos;ve
              tracked so far — read days, missed days, and reflections — is kept
              but archived: it turns read-only and appears greyed out in the
              calendar. Your progress resets to 0%. Next, you&apos;ll pick a new
              end date; the start date will be set to today.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setResetOpen(false)}
              disabled={resetPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={resetPending || !user?.id}
              onClick={async () => {
                if (!user?.id) return;
                try {
                  await resetBook({
                    bookId,
                    startDate: formatDateForStorage(new Date()),
                  });
                  trackEvent("book_restarted");
                  setResetOpen(false);
                  router.push(`/books/${bookId}/edit?reset=1`);
                } catch (e) {
                  console.error(e);
                }
              }}
            >
              {resetPending ? "Resetting…" : "Reset book"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={undoResetOpen} onOpenChange={setUndoResetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Undo the last reset?</DialogTitle>
            <DialogDescription>
              This brings back your previous reading: its dates, read and missed
              days, and reflections count toward progress again. Anything
              you&apos;ve logged since the reset is hidden, not deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setUndoResetOpen(false)}
              disabled={undoResetPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={undoResetPending || !user?.id}
              onClick={async () => {
                if (!user?.id) return;
                try {
                  await undoResetBook({ bookId });
                  trackEvent("book_reset_undone");
                  setUndoResetOpen(false);
                } catch (e) {
                  console.error(e);
                }
              }}
            >
              {undoResetPending ? "Undoing…" : "Undo reset"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
