"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useConvexMutation, convexQuery } from "@convex-dev/react-query";
import { api } from "@/convex/_generated/api";
import {
  format,
  differenceInCalendarDays,
  startOfDay,
} from "date-fns";
import {
  MONTHS,
  formatDateForStorage,
  parseDateFromStorage,
} from "@/lib/dateUtils";
import {
  calculateDailyPages,
} from "@/lib/readingCalculator";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Navigation from "@/components/Navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Id } from "@/convex/_generated/dataModel";
import { useEffect } from "react";
import DatePicker from "@/components/DatePicker";
import CategoryPicker from "@/components/CategoryPicker";
import { sanitizeTags } from "@/lib/bookTags";
import { trackActionFailed, trackEvent } from "@/lib/analytics";
import { useConvexAuthGate } from "@/lib/useConvexAuthGate";

interface BookFormProps {
  book?: {
    _id: Id<"books">;
    name: string;
    author?: string;
    totalPages?: number;
    totalChapters?: number;
    readingMode: "calendar" | "fixed-days";
    startDate: string;
    endDate: string;
    startMonth?: string;
    endMonth?: string;
    startYear?: number;
    endYear?: number;
    daysToRead?: number;
    isPublic?: boolean;
    showCreatorName?: boolean;
    showCreatorEmail?: boolean;
    creatorName?: string;
    creatorEmail?: string;
    buyLink?: string;
    tags?: string[];
    progressStyle?: "pages" | "chapters";
    ignorePages?: boolean;
  };
  /** When true, the form was reached via "Reset": start date is locked and only the end date can move forward. */
  resetMode?: boolean;
  /** Creating from a reading-plan entry: prefill from it and link the new book back. */
  plannedBookId?: string;
}

export default function BookForm({
  book: initialBook,
  resetMode = false,
  plannedBookId,
}: BookFormProps = {}) {
  const isEditMode = !!initialBook;
  const router = useRouter();
  const { user } = useUser();
  const { isAuthenticated } = useConvexAuthGate();
  const { data: savedTags = [] } = useQuery({
    ...convexQuery(
      api.userTags.getUserTags,
      isAuthenticated && user?.id ? {} : "skip"
    ),
  });
  const queryClient = useQueryClient();
  const { mutateAsync: createBook } = useMutation({
    mutationFn: useConvexMutation(api.books.createBook),
    onSuccess: () => {
      // Invalidate and refetch the books list query
      if (user?.id) {
        queryClient.invalidateQueries({
          queryKey: convexQuery(api.books.getBooks, {})
            .queryKey,
        });
        queryClient.invalidateQueries({
          queryKey: convexQuery(api.books.getArchivedBooks, {})
            .queryKey,
        });
      }
    },
  });
  const { mutateAsync: updateBook } = useMutation({
    mutationFn: useConvexMutation(api.books.updateBook),
    onSuccess: () => {
      if (user?.id && initialBook) {
        queryClient.invalidateQueries({
          queryKey: convexQuery(api.books.getBooks, {})
            .queryKey,
        });
        queryClient.invalidateQueries({
          queryKey: convexQuery(api.books.getArchivedBooks, {})
            .queryKey,
        });
        queryClient.invalidateQueries({
          queryKey: convexQuery(api.books.getBook, {
            bookId: initialBook._id,
          }).queryKey,
        });
      }
    },
  });
  const [name, setName] = useState(initialBook?.name || "");
  const [author, setAuthor] = useState(initialBook?.author || "");
  const [buyLink, setBuyLink] = useState(initialBook?.buyLink || "");
  const [tags, setTags] = useState<string[]>(initialBook?.tags ?? []);
  const [totalPages, setTotalPages] = useState(
    initialBook?.totalPages?.toString() || ""
  );
  const [totalChapters, setTotalChapters] = useState(
    initialBook?.totalChapters?.toString() || ""
  );
  const [readingMode, setReadingMode] = useState<"calendar" | "fixed-days">(
    initialBook?.readingMode || "calendar"
  );
  const [progressStyle, setProgressStyle] = useState<"pages" | "chapters">(
    initialBook?.progressStyle ?? "pages"
  );
  const [ignorePages, setIgnorePages] = useState(initialBook?.ignorePages ?? false);
  const { mutateAsync: linkPlannedBook } = useMutation({
    mutationFn: useConvexMutation(api.readingPlans.linkPlannedBook),
  });
  const { data: plannedBook } = useQuery({
    ...convexQuery(
      api.readingPlans.getPlannedBook,
      isAuthenticated && !isEditMode && plannedBookId && user?.id
        ? { id: plannedBookId }
        : "skip"
    ),
  });
  const currentMonthIndex = new Date().getMonth();
  const currentYear = new Date().getFullYear();

  // Initialize start and end dates from initialBook or defaults
  const getInitialStartDate = (): Date => {
    if (initialBook?.startDate) {
      return parseDateFromStorage(initialBook.startDate);
    }
    return startOfDay(new Date());
  };

  const getInitialEndDate = (): Date | null => {
    if (initialBook?.endDate) {
      return parseDateFromStorage(initialBook.endDate);
    }
    // No default end date - user must select it
    return null;
  };

  const [startDate, setStartDate] = useState<Date | null>(
    getInitialStartDate()
  );
  const [endDate, setEndDate] = useState<Date | null>(getInitialEndDate());

  // Keep month/year for backward compatibility and derived values
  const defaultStartMonth =
    initialBook?.startMonth || MONTHS[currentMonthIndex];
  const defaultStartYear = initialBook?.startYear || currentYear;
  const defaultEndMonth = initialBook?.endMonth || defaultStartMonth;
  const defaultEndYear = initialBook?.endYear || defaultStartYear;

  const [, setStartMonth] = useState(defaultStartMonth);
  const [, setStartYear] = useState(defaultStartYear);
  const [, setEndMonth] = useState(defaultEndMonth);
  const [, setEndYear] = useState(defaultEndYear);
  const [daysToRead, setDaysToRead] = useState(
    initialBook?.daysToRead?.toString() || ""
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPublic, setIsPublic] = useState(initialBook ? initialBook.isPublic : true);
  const [showCreatorName, setShowCreatorName] = useState(
    initialBook?.showCreatorName ?? true
  );
  const [showCreatorEmail, setShowCreatorEmail] = useState(
    initialBook?.showCreatorEmail || false
  );

  // Calculate total days from selected dates
  const calculateTotalDays = (): number | null => {
    if (!startDate || !endDate) return null;
    if (endDate < startDate) return null;
    return differenceInCalendarDays(endDate, startDate) + 1; // +1 to include both start and end days
  };

  const totalDays = calculateTotalDays();

  // Update month/year when dates change (for backward compatibility)
  useEffect(() => {
    if (startDate) {
      const monthIndex = startDate.getMonth();
      setStartMonth(MONTHS[monthIndex]);
      setStartYear(startDate.getFullYear());
    }
  }, [startDate]);

  useEffect(() => {
    if (endDate) {
      const monthIndex = endDate.getMonth();
      setEndMonth(MONTHS[monthIndex]);
      setEndYear(endDate.getFullYear());
    }
  }, [endDate]);

  // Prefill once from the reading-plan entry when it arrives (adjusting state
  // during render, React's recommended alternative to a syncing effect).
  const [prefilledPlanId, setPrefilledPlanId] = useState<string | null>(null);
  if (plannedBook && prefilledPlanId !== plannedBook._id) {
    setPrefilledPlanId(plannedBook._id);
    if (!name) setName(plannedBook.title);
    if (!author && plannedBook.author) setAuthor(plannedBook.author);
    if (tags.length === 0 && plannedBook.tags?.length) {
      setTags(plannedBook.tags);
    }
    if (!totalPages && plannedBook.totalPages) {
      setTotalPages(plannedBook.totalPages.toString());
    }
    // A book planned for a future month starts on the 1st of that month.
    if (plannedBook.month) {
      const plannedStart = new Date(plannedBook.year, plannedBook.month - 1, 1);
      if (plannedStart > startOfDay(new Date())) setStartDate(plannedStart);
    }
  }

  // Fixed Days mode has no date pickers, so a book started from a plan entry
  // for a future month would otherwise begin today. Begin on the 1st of the
  // planned month instead (new books only; edits keep their own dates).
  const plannedStart =
    plannedBook?.month != null
      ? new Date(plannedBook.year, plannedBook.month - 1, 1)
      : null;
  const fixedDaysStart =
    !isEditMode && plannedStart && plannedStart > startOfDay(new Date())
      ? plannedStart
      : null;

  const chapterOnlyMode = progressStyle === "chapters" && ignorePages;

  // Calculate pages per day based on current form state
  const calculateCurrentPagesPerDay = () => {
    if (chapterOnlyMode) {
      return null;
    }
    if (!totalPages || isNaN(Number(totalPages))) {
      return null;
    }

    let days: number | undefined;
    if (
      readingMode === "fixed-days" &&
      daysToRead &&
      !isNaN(Number(daysToRead))
    ) {
      days = Number(daysToRead);
    } else if (readingMode === "calendar" && totalDays !== null) {
      days = totalDays;
    }

    if (days && days > 0) {
      const pagesPerDay = calculateDailyPages(Number(totalPages), days);
      return { days, pagesPerDay };
    }
    return null;
  };

  const currentPagesInfo = calculateCurrentPagesPerDay();

  const handleModeChange = (mode: "calendar" | "fixed-days") => {
    setReadingMode(mode);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) {
      return;
    }

    setIsSubmitting(true);

    try {
      if (!user?.id) {
        alert("Please sign in to create a book");
        setIsSubmitting(false);
        return;
      }

      // Calculate dates and related values
      let startDateValue: string;
      let endDateValue: string;
      let daysToReadValue: number | undefined;
      let startMonthValue: string | undefined;
      let endMonthValue: string | undefined;
      let startYearValue: number | undefined;
      let endYearValue: number | undefined;

      if (readingMode === "calendar") {
        // Validate dates are selected
        if (!startDate || !endDate) {
          alert("Please select both start and end dates");
          setIsSubmitting(false);
          return;
        }

        // Validate end date is after or equal to start date
        if (endDate < startDate) {
          alert("End date must be after or equal to start date");
          setIsSubmitting(false);
          return;
        }

        startDateValue = formatDateForStorage(startDate);
        endDateValue = formatDateForStorage(endDate);

        // Calculate total days
        const days = differenceInCalendarDays(endDate, startDate) + 1;
        daysToReadValue = days;

        // Derive month/year values for backward compatibility
        startMonthValue = MONTHS[startDate.getMonth()];
        startYearValue = startDate.getFullYear();
        endMonthValue = MONTHS[endDate.getMonth()];
        endYearValue = endDate.getFullYear();
      } else {
        // Fixed days mode
        if (!daysToRead || isNaN(Number(daysToRead))) {
          alert("Please enter number of days");
          setIsSubmitting(false);
          return;
        }

        const days = Number(daysToRead);

        // Warn user if days exceed 365, but allow them to proceed
        if (days > 365) {
          const warningMessage = chapterOnlyMode
            ? `You've entered ${days} days, which exceeds the recommended maximum of 365 days.\n\nDo you want to continue?`
            : `You've entered ${days} days, which exceeds the recommended maximum of 365 days. This may result in very low daily page targets (${calculateDailyPages(Number(totalPages), days).toFixed(1)} pages/day).\n\nDo you want to continue?`;
          const proceed = confirm(warningMessage);
          if (!proceed) {
            setIsSubmitting(false);
            return;
          }
        }

        // In edit mode, preserve existing dates unless daysToRead has changed
        if (
          isEditMode &&
          initialBook &&
          initialBook.readingMode === "fixed-days" &&
          initialBook.daysToRead === days
        ) {
          // Preserve existing dates
          startDateValue = initialBook.startDate;
          endDateValue = initialBook.endDate;
          daysToReadValue = days;

          // Preserve existing month/year values
          startMonthValue = initialBook.startMonth;
          endMonthValue = initialBook.endMonth;
          startYearValue = initialBook.startYear;
          endYearValue = initialBook.endYear;
        } else {
          // New book or daysToRead changed - recalculate from today (or from
          // the planned month when started from the reading plan).
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const start = fixedDaysStart ?? today;
          startDateValue = formatDateForStorage(start);
          const end = new Date(start);
          end.setDate(end.getDate() + days - 1);
          endDateValue = formatDateForStorage(end);
          daysToReadValue = days;

          // Derive month/year values
          startMonthValue = MONTHS[start.getMonth()];
          startYearValue = start.getFullYear();
          endMonthValue = MONTHS[end.getMonth()];
          endYearValue = end.getFullYear();
        }
      }

      const authorValue = author.trim() || undefined;
      const buyLinkValue = buyLink.trim() || undefined;
      const tagsValue = sanitizeTags(tags);
      const parsedTotalPages = Number(totalPages);
      const parsedTotalChapters = Number(totalChapters);
      const totalChaptersValue =
        progressStyle === "chapters" ? parsedTotalChapters : undefined;
      const totalPagesValue =
        !chapterOnlyMode && totalPages && !isNaN(parsedTotalPages)
          ? parsedTotalPages
          : undefined;

      if (
        !chapterOnlyMode &&
        (!totalPages ||
          isNaN(parsedTotalPages) ||
          !Number.isFinite(parsedTotalPages) ||
          parsedTotalPages < 1)
      ) {
        alert("Please enter a valid total pages count");
        setIsSubmitting(false);
        return;
      }

      if (
        progressStyle === "chapters" &&
        (!totalChapters ||
          isNaN(parsedTotalChapters) ||
          !Number.isInteger(parsedTotalChapters) ||
          parsedTotalChapters < 1)
      ) {
        alert("Please enter a valid total chapters count");
        setIsSubmitting(false);
        return;
      }

      if (isEditMode && initialBook) {
        // Update existing book with all fields
        await updateBook({
          bookId: initialBook._id,
          name,
          author: authorValue,
          buyLink: buyLinkValue,
          tags: tagsValue,
          totalPages: totalPagesValue,
          readingMode,
          startDate: startDateValue,
          endDate: endDateValue,
          startMonth: startMonthValue,
          endMonth: endMonthValue,
          startYear: startYearValue,
          endYear: endYearValue,
          daysToRead: daysToReadValue,
          isPublic,
          showCreatorName: isPublic ? showCreatorName : false,
          showCreatorEmail: isPublic ? showCreatorEmail : false,
          creatorName:
            isPublic && showCreatorName
              ? user.fullName || undefined
              : undefined,
          creatorEmail:
            isPublic && showCreatorEmail
              ? user.primaryEmailAddress?.emailAddress || undefined
              : undefined,
          progressStyle,
          ignorePages: progressStyle === "chapters" ? ignorePages : false,
          totalChapters: totalChaptersValue,
        });

        router.push(`/books/${initialBook._id}`);
      } else {
        // Create new book
        const bookId = await createBook({
          name,
          author: authorValue,
          buyLink: buyLinkValue,
          tags: tagsValue,
          totalPages: totalPagesValue,
          readingMode,
          startMonth: startMonthValue,
          endMonth: endMonthValue,
          startYear: startYearValue,
          endYear: endYearValue,
          daysToRead: daysToReadValue,
          startDate: startDateValue,
          endDate: endDateValue,
          isPublic,
          showCreatorName: isPublic ? showCreatorName : false,
          showCreatorEmail: isPublic ? showCreatorEmail : false,
          creatorName:
            isPublic && showCreatorName
              ? user.fullName || undefined
              : undefined,
          creatorEmail:
            isPublic && showCreatorEmail
              ? user.primaryEmailAddress?.emailAddress || undefined
              : undefined,
          progressStyle,
          ignorePages: progressStyle === "chapters" ? ignorePages : false,
          totalChapters: totalChaptersValue,
        });

        trackEvent("book_created", {
          from_plan: Boolean(plannedBook),
          reading_mode: readingMode,
          progress_style: progressStyle,
          is_public: Boolean(isPublic),
          total_days: daysToReadValue ?? totalDays ?? null,
          tag_count: tagsValue?.length ?? 0,
        });
        if (plannedBook) {
          try {
            await linkPlannedBook({ id: plannedBook._id, bookId });
            trackEvent("plan_book_tracked", { year: plannedBook.year });
          } catch (linkError) {
            // The book exists either way; a missing link only hides its status
            // on the reading plan, so don't block the reader on it.
            console.error("Error linking planned book:", linkError);
          }
        }
        router.push(`/books/${bookId}`);
      }
    } catch (error) {
      trackActionFailed(isEditMode ? "book_update" : "book_create", error);
      console.error(
        `Error ${isEditMode ? "updating" : "creating"} book:`,
        error
      );
      alert(
        `Failed to ${isEditMode ? "update" : "create"} book. Please try again.`
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const backHref = initialBook ? `/books/${initialBook._id}` : "/dashboard";

  return (
    <>
    <Navigation />
    <div className="mx-auto max-w-2xl px-3 pb-8 pt-4 sm:px-6 sm:pt-6">
      <Link
        href={backHref}
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        {initialBook ? "Back to book" : "Back to my books"}
      </Link>
      <div className="mb-5 sm:mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          {resetMode ? "Restart Book" : isEditMode ? "Edit Book" : "Add New Book"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isEditMode
            ? "Update the details and reading schedule for this book."
            : plannedBook
              ? "Prefilled from your reading plan. Pick your dates to start tracking."
              : "Tell us about the book and when you want to read it. We'll plan your daily pages."}
        </p>
      </div>
      <Card className="p-4 sm:p-6">
      <form
        onSubmit={handleSubmit}
        className="space-y-6"
      >
        <div>
          <label className="block text-sm font-medium text-foreground">
            Book Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 shadow-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-foreground">
            Author <span className="text-muted-foreground">(optional)</span>
          </label>
          <input
            type="text"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 shadow-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
            placeholder="e.g., J.K. Rowling"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-foreground">
            Buy Link <span className="text-muted-foreground">(optional)</span>
          </label>
          <p className="mt-1 text-xs text-muted-foreground">
            A link where others can buy this book
          </p>
          <input
            type="url"
            value={buyLink}
            onChange={(e) => setBuyLink(e.target.value)}
            className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 shadow-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
            placeholder="https://example.com/book"
          />
        </div>

        <div>
          <label
            htmlFor="book-tags"
            className="block text-sm font-medium text-foreground"
          >
            Tags <span className="text-muted-foreground">(optional)</span>
          </label>
          <p className="mt-1 text-xs text-muted-foreground">
            Add topics like Finance or Relationships to group books on your profile
          </p>
          <div className="mt-2">
            <CategoryPicker
              id="book-tags"
              value={tags}
              onChange={setTags}
              savedCategories={savedTags.map((t) => t.label)}
              kind="tag"
            />
          </div>
        </div>

        {!chapterOnlyMode && (
          <div>
          <label className="block text-sm font-medium text-foreground">
            Total Pages
          </label>
          <input
            type="number"
            value={totalPages}
            onChange={(e) => setTotalPages(e.target.value)}
            required
            min="1"
            className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 shadow-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          />
          {currentPagesInfo && (
            <p className="mt-2 text-sm text-muted-foreground">
              With {currentPagesInfo.days} day
              {currentPagesInfo.days !== 1 ? "s" : ""} to read:{" "}
              <span className="font-medium text-foreground">
                {currentPagesInfo.pagesPerDay.toFixed(1)} pages per day
              </span>
            </p>
          )}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-foreground">
            How you log reading
          </label>
          <p className="mt-1 text-xs text-muted-foreground">
            Page-based books track reading with pages. Chapter-based books can
            either keep page scheduling or ignore pages completely and track by
            chapter only.
          </p>
          <div className="mt-2 flex flex-wrap gap-4">
            <label className="flex items-center">
              <input
                type="radio"
                name="progressStyle"
                value="pages"
                checked={progressStyle === "pages"}
                onChange={() => setProgressStyle("pages")}
                className="mr-2"
              />
              Page-based
            </label>
            <label className="flex items-center">
              <input
                type="radio"
                name="progressStyle"
                value="chapters"
                checked={progressStyle === "chapters"}
                onChange={() => setProgressStyle("chapters")}
                className="mr-2"
              />
              Chapter-based
            </label>
          </div>
        </div>

        {progressStyle === "chapters" && (
          <div className="space-y-4">
            <div>
              <label className="flex items-center">
                <input
                  type="checkbox"
                  checked={ignorePages}
                  onChange={(e) => setIgnorePages(e.target.checked)}
                  className="mr-2 rounded border-input text-foreground focus:ring-ring"
                />
                <span className="text-sm text-foreground">
                  Ignore pages completely
                </span>
              </label>
              <p className="mt-1 text-xs text-muted-foreground">
                Books that ignore pages don&apos;t count toward &ldquo;Pages
                read&rdquo; on your profile. Keep pages to include them.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-foreground">
                Total Chapters
              </label>
              <input
                type="number"
                value={totalChapters}
                onChange={(e) => setTotalChapters(e.target.value)}
                required={progressStyle === "chapters"}
                min="1"
                step="1"
                className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 shadow-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
              />
              <p className="mt-2 text-sm text-muted-foreground">
                {chapterOnlyMode
                  ? "Your schedule and progress will be chapter-based."
                  : "This powers chapter selection while logging. Your schedule still comes from total pages and dates."}
              </p>
            </div>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-foreground">
            Reading Mode
          </label>
          <div className="mt-2 flex gap-4">
            <label className="flex items-center">
              <input
                type="radio"
                value="calendar"
                checked={readingMode === "calendar"}
                onChange={() => handleModeChange("calendar")}
                className="mr-2"
              />
              Calendar
            </label>
            <label className="flex items-center">
              <input
                type="radio"
                value="fixed-days"
                checked={readingMode === "fixed-days"}
                onChange={() => handleModeChange("fixed-days")}
                className="mr-2"
              />
              Fixed Days
            </label>
          </div>
        </div>

        {resetMode && (
          <div className="rounded-lg border border-primary/30 bg-primary/10 p-4">
            <p className="text-sm font-medium text-foreground">
              This book has been reset.
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Your previous progress has been archived (kept but read-only).
              Choose a new end date to start fresh from page 1. The start date is
              locked to today.
            </p>
          </div>
        )}

        {readingMode === "calendar" && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <DatePicker
                // Remount once a reading-plan prefill lands so the calendar
                // opens on the planned month (it only reads the date on mount).
                key={prefilledPlanId ?? "start"}
                selectedDate={startDate}
                onDateSelect={(date) => {
                  setStartDate(date);
                  // If end date is before new start date, update end date
                  if (endDate && date > endDate) {
                    setEndDate(date);
                  }
                }}
                allowPastDates={true}
                maxDate={endDate || undefined}
                label="Start Date"
                disabled={resetMode}
              />
              <DatePicker
                selectedDate={endDate}
                onDateSelect={(date) => {
                  setEndDate(date);
                  // If start date is after new end date, update start date
                  if (startDate && date < startDate) {
                    setStartDate(date);
                  }
                }}
                allowPastDates={true}
                minDate={startDate || undefined}
                label="End Date"
              />
            </div>

            {startDate && endDate && (
              <div className="space-y-2 rounded-lg border border-border bg-muted p-4">
                {endDate < startDate ? (
                  <p className="text-sm font-medium text-destructive">
                    ⚠️ End date must be after or equal to start date
                  </p>
                ) : (
                  <>
                    <p className="text-sm font-medium text-foreground">
                      Reading Period: {format(startDate, "MMMM d, yyyy")} -{" "}
                      {format(endDate, "MMMM d, yyyy")}
                    </p>
                    {totalDays !== null && (
                      <>
                        <p className="text-sm text-muted-foreground">
                          Total days:{" "}
                          <span className="font-medium text-foreground">
                            {totalDays}
                          </span>
                        </p>
                        {!chapterOnlyMode &&
                          totalPages &&
                          !isNaN(Number(totalPages)) &&
                          totalDays > 0 && (
                            <p className="text-sm text-muted-foreground">
                              Pages per day:{" "}
                              <span className="font-medium text-foreground">
                                {calculateDailyPages(
                                  Number(totalPages),
                                  totalDays
                                ).toFixed(1)}
                              </span>
                            </p>
                          )}
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}

        {readingMode === "fixed-days" && (
          <div>
            <label className="block text-sm font-medium text-foreground">
              Number of Days
            </label>
            <input
              type="number"
              value={daysToRead}
              onChange={(e) => setDaysToRead(e.target.value)}
              required
              min="1"
              className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 shadow-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
            />
            {fixedDaysStart && (
              <p className="mt-2 text-sm text-muted-foreground">
                Starts {format(fixedDaysStart, "MMM d, yyyy")}, the month you
                planned it for.
              </p>
            )}
            {daysToRead &&
              !isNaN(Number(daysToRead)) &&
              Number(daysToRead) > 365 && !chapterOnlyMode && (
                <p className="mt-2 text-sm font-medium text-amber-600 dark:text-amber-500">
                  ⚠️ The recommended maximum is 365 days. You&apos;ve entered{" "}
                  {daysToRead} days. This may result in very low daily page
                  targets.
                </p>
              )}
            {daysToRead &&
              !isNaN(Number(daysToRead)) &&
              !chapterOnlyMode &&
              totalPages &&
              !isNaN(Number(totalPages)) && (
                <p className="mt-2 text-sm text-muted-foreground">
                  {calculateDailyPages(Number(totalPages), Number(daysToRead))}{" "}
                  pages per day
                </p>
              )}
          </div>
        )}

        <div className="rounded-lg border border-border bg-muted p-4">
          <h3 className="mb-4 text-lg font-semibold text-foreground">
            Visibility Settings
          </h3>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-sm font-medium text-foreground">
                  Make this book public
                </label>
                <p className="text-xs text-muted-foreground">
                  Allow others to view your reading progress
                </p>
              </div>
              <label className="relative inline-flex cursor-pointer items-center">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => {
                    setIsPublic(e.target.checked);
                    if (e.target.checked) {
                      setShowCreatorName(true);
                    } else {
                      setShowCreatorName(false);
                      setShowCreatorEmail(false);
                    }
                  }}
                  className="peer sr-only"
                />
                <div className="peer h-6 w-11 rounded-full bg-input after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-border after:bg-background after:transition-all after:content-[''] peer-checked:bg-primary peer-checked:after:translate-x-full peer-checked:after:border-primary"></div>
              </label>
            </div>

            {isPublic && (
              <div className="space-y-3 border-t border-border pt-3">
                <p className="text-sm font-medium text-foreground">
                  Creator Information (optional)
                </p>
                <div className="space-y-2">
                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={showCreatorName}
                      onChange={(e) => setShowCreatorName(e.target.checked)}
                      className="mr-2 rounded border-input text-foreground focus:ring-ring"
                    />
                    <span className="text-sm text-foreground">
                      Show my name on public book
                    </span>
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Stays in reach while scrolling the long form; sits above the
            mobile tab bar via --mobile-tabbar-offset. */}
        <div className="sticky bottom-[var(--mobile-tabbar-offset,0px)] z-10 -mx-4 -mb-4 border-t border-border bg-card/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-card/80 sm:-mx-6 sm:-mb-6 sm:rounded-b-lg sm:px-6">
          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full"
          >
            {isSubmitting
              ? isEditMode
                ? "Updating..."
                : "Creating..."
              : isEditMode
                ? "Update Book"
                : "Create Book"}
          </Button>
        </div>
      </form>
      </Card>
    </div>
    </>
  );
}
