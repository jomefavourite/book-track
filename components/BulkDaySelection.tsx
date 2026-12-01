"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { differenceInCalendarDays, format } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { useUser } from "@clerk/nextjs";
import {
  BookCheck,
  CalendarX2,
  Check,
  ListChecks,
  Loader2,
  Undo2,
  X,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { formatDateForStorage, parseDateFromStorage } from "@/lib/dateUtils";
import {
  applyRangeToSelection,
  canBulkMarkMissed,
  describeDateKeyRange,
  eligibleKeysInRange,
  isBulkSelectable,
  planBulkRead,
  replanAfterBulkChange,
  type BulkDayAction,
  type BulkDaySessionLike,
} from "@/lib/bulkDays";
import type { DayBehavior } from "@/lib/scheduleDayType";
import { trackEvent } from "@/lib/analytics";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

type ReadingSessionDoc = Doc<"readingSessions">;

const LONG_PRESS_MS = 320;
const TOUCH_SLOP_PX = 10;
const AUTO_SCROLL_EDGE_PX = 72;
const AUTO_SCROLL_MAX_SPEED = 16;
const UNDO_WINDOW_MS = 8000;

type DragState = {
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  lastY: number;
  anchor: string;
  lastKey: string;
  base: Set<string>;
  mode: "add" | "remove";
  started: boolean;
  longPressTimer: ReturnType<typeof setTimeout> | null;
};

export type BulkDaySelection = ReturnType<typeof useBulkDaySelection>;

type ChapterFields = {
  chapterNumber?: number | null;
  targetChapter?: number | null;
};

export function useBulkDaySelection({
  bookId,
  totalPages,
  resetGeneration,
  sessionsMap,
  orderedDateKeys,
  getBehavior,
  getPlannedPages,
  trackPages,
  getChapterFields,
  canEdit,
  replanPages,
  view,
  progressStyle,
  isCommunityBook,
  onEnter,
}: {
  bookId: Id<"books">;
  totalPages: number | undefined;
  resetGeneration: number | undefined;
  sessionsMap: Map<string, ReadingSessionDoc>;
  /** Every day of the reading period, in order. */
  orderedDateKeys: string[];
  getBehavior: (dateKey: string) => DayBehavior;
  getPlannedPages: (dateKey: string) => number;
  /** False for chapter-only books, which don't log pages. */
  trackPages: boolean;
  /** Chapter fields to save when a day is marked read (chapter books). */
  getChapterFields?: (dateKey: string) => ChapterFields;
  canEdit: boolean;
  /** Personal page-based books replan the remaining days; others don't. */
  replanPages: boolean;
  view: "days" | "calendar";
  progressStyle: string;
  isCommunityBook: boolean;
  /** Called with every selectable day (in order) when selection mode opens. */
  onEnter?: (eligibleKeys: string[]) => void;
}) {
  const { user } = useUser();
  const queryClient = useQueryClient();
  const setDaysStatus = useConvexMutation(api.readingSessions.setDaysStatus);
  const sessionsQueryKey = useMemo(
    () =>
      convexQuery(api.readingSessions.getSessionsForBook, { bookId }).queryKey,
    [bookId]
  );

  const [active, setActive] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [pending, setPending] = useState(false);
  const [lastMarked, setLastMarked] = useState<{
    action: BulkDayAction;
    dates: string[];
  } | null>(null);
  const [pendingAction, setPendingAction] = useState<
    BulkDayAction | "undo" | null
  >(null);
  const [isDragging, setIsDragging] = useState(false);

  const todayKey = formatDateForStorage(new Date());

  const eligibleKeys = useMemo(
    () =>
      orderedDateKeys.filter((dateKey) =>
        isBulkSelectable({
          session: sessionsMap.get(dateKey),
          behavior: getBehavior(dateKey),
        })
      ),
    [orderedDateKeys, sessionsMap, getBehavior]
  );
  const eligibleSet = useMemo(() => new Set(eligibleKeys), [eligibleKeys]);
  const pastUnloggedKeys = useMemo(
    () => eligibleKeys.filter((dateKey) => dateKey < todayKey),
    [eligibleKeys, todayKey]
  );

  // Days that stop being eligible (logged elsewhere) fall out of the selection.
  const effectiveSelection = useMemo(
    () => [...selected].filter((dateKey) => eligibleSet.has(dateKey)).sort(),
    [selected, eligibleSet]
  );

  // Flexible days can be read but not missed.
  const missableSelection = useMemo(
    () =>
      effectiveSelection.filter((dateKey) =>
        canBulkMarkMissed(getBehavior(dateKey))
      ),
    [effectiveSelection, getBehavior]
  );

  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const eligibleKeysRef = useRef(eligibleKeys);
  eligibleKeysRef.current = eligibleKeys;
  const eligibleSetRef = useRef(eligibleSet);
  eligibleSetRef.current = eligibleSet;
  const anchorRef = useRef<string | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const autoScrollFrameRef = useRef<number | null>(null);

  const enter = () => {
    setLastMarked(null);
    setSelected(new Set());
    anchorRef.current = null;
    setActive(true);
    onEnter?.(eligibleKeys);
  };

  const exit = useCallback(() => {
    setActive(false);
    setSelected(new Set());
    anchorRef.current = null;
  }, []);

  const clear = useCallback(() => {
    setSelected(new Set());
    anchorRef.current = null;
  }, []);

  const allPastSelected =
    pastUnloggedKeys.length > 0 &&
    pastUnloggedKeys.every((dateKey) => selected.has(dateKey));

  const togglePastUnlogged = useCallback(() => {
    setSelected((current) =>
      applyRangeToSelection(
        current,
        pastUnloggedKeys,
        allPastSelected ? "remove" : "add"
      )
    );
  }, [pastUnloggedKeys, allPastSelected]);

  const selectRangeTo = useCallback((dateKey: string) => {
    const anchor = anchorRef.current ?? dateKey;
    setSelected((current) =>
      applyRangeToSelection(
        current,
        eligibleKeysInRange(eligibleKeysRef.current, anchor, dateKey),
        "add"
      )
    );
    anchorRef.current = dateKey;
  }, []);

  const toggleOne = useCallback((dateKey: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(dateKey)) next.delete(dateKey);
      else next.add(dateKey);
      return next;
    });
    anchorRef.current = dateKey;
  }, []);

  // --- Drag to select -----------------------------------------------------

  const stopAutoScroll = () => {
    if (autoScrollFrameRef.current !== null) {
      cancelAnimationFrame(autoScrollFrameRef.current);
      autoScrollFrameRef.current = null;
    }
  };

  const paintTo = (dateKey: string) => {
    const drag = dragRef.current;
    if (!drag || dateKey === drag.lastKey) return;
    drag.lastKey = dateKey;
    setSelected(
      applyRangeToSelection(
        drag.base,
        eligibleKeysInRange(eligibleKeysRef.current, drag.anchor, dateKey),
        drag.mode
      )
    );
  };

  const keyAtPoint = (x: number, y: number) => {
    const element = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>("[data-bulk-date]");
    return element?.dataset.bulkDate ?? null;
  };

  const startDrag = (drag: DragState) => {
    drag.started = true;
    drag.base = new Set(selectedRef.current);
    drag.mode = drag.base.has(drag.anchor) ? "remove" : "add";
    drag.lastKey = "";
    suppressClickRef.current = true;
    setIsDragging(true);
    paintTo(drag.anchor);
    if (drag.pointerType === "touch") {
      navigator.vibrate?.(8);
    }

    const tick = () => {
      const current = dragRef.current;
      if (!current?.started) return;
      const { lastY } = current;
      let speed = 0;
      if (lastY < AUTO_SCROLL_EDGE_PX) {
        speed = -AUTO_SCROLL_MAX_SPEED * (1 - lastY / AUTO_SCROLL_EDGE_PX);
      } else if (lastY > window.innerHeight - AUTO_SCROLL_EDGE_PX) {
        speed =
          AUTO_SCROLL_MAX_SPEED *
          (1 - (window.innerHeight - lastY) / AUTO_SCROLL_EDGE_PX);
      }
      if (speed !== 0) {
        window.scrollBy(0, speed);
      }
      autoScrollFrameRef.current = requestAnimationFrame(tick);
    };
    stopAutoScroll();
    autoScrollFrameRef.current = requestAnimationFrame(tick);
  };

  const endDrag = () => {
    const drag = dragRef.current;
    if (drag?.longPressTimer) clearTimeout(drag.longPressTimer);
    if (drag?.started) {
      anchorRef.current = drag.anchor;
    }
    dragRef.current = null;
    stopAutoScroll();
    setIsDragging(false);
  };

  useEffect(() => {
    if (!active) return;

    const handleMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      drag.lastY = event.clientY;
      if (!drag.started) {
        // A touch that moves before the long-press fires is a scroll.
        const moved = Math.hypot(
          event.clientX - drag.startX,
          event.clientY - drag.startY
        );
        if (moved > TOUCH_SLOP_PX) endDrag();
        return;
      }
      const dateKey = keyAtPoint(event.clientX, event.clientY);
      if (dateKey && eligibleSetRef.current.has(dateKey)) {
        paintTo(dateKey);
      }
    };
    const handleUp = (event: PointerEvent) => {
      if (dragRef.current?.pointerId === event.pointerId) endDrag();
    };
    // Once a touch drag has started, stop the page from scrolling under it.
    const handleTouchMove = (event: TouchEvent) => {
      if (dragRef.current?.started && event.cancelable) {
        event.preventDefault();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") exit();
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("keydown", handleKeyDown);
      endDrag();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, exit]);

  const handlePointerDown = (
    dateKey: string,
    event: ReactPointerEvent<HTMLElement>
  ) => {
    suppressClickRef.current = false;
    if (!eligibleSet.has(dateKey) || pending) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    const isTouch = event.pointerType === "touch";
    if (!isTouch) {
      // Mouse / pen: act on press so a drag can start right away.
      event.preventDefault();
      suppressClickRef.current = true;
      if (event.shiftKey && anchorRef.current) {
        selectRangeTo(dateKey);
        return;
      }
    }

    endDrag();
    const drag: DragState = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      lastY: event.clientY,
      anchor: dateKey,
      lastKey: "",
      base: new Set(selected),
      mode: "add",
      started: false,
      longPressTimer: null,
    };
    dragRef.current = drag;
    if (isTouch) {
      drag.longPressTimer = setTimeout(() => {
        if (dragRef.current === drag) startDrag(drag);
      }, LONG_PRESS_MS);
    } else {
      startDrag(drag);
    }
  };

  const handleClick = (
    dateKey: string,
    event: ReactMouseEvent<HTMLElement>
  ) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (!eligibleSet.has(dateKey) || pending) return;
    if (event.shiftKey && anchorRef.current) {
      selectRangeTo(dateKey);
    } else {
      toggleOne(dateKey);
    }
  };

  // --- Saving -------------------------------------------------------------

  type DayPayload = {
    date: string;
    plannedPages: number;
    actualPages?: number;
    stopPage?: number;
  } & ChapterFields;

  /** The new state of each day, used for the optimistic cache + replanning. */
  const buildPayload = (
    action: BulkDayAction | "clear",
    dates: string[]
  ): DayPayload[] => {
    if (action !== "read") {
      return dates.map((date) => ({
        date,
        plannedPages:
          sessionsMap.get(date)?.plannedPages ?? getPlannedPages(date),
      }));
    }
    const pages = trackPages
      ? planBulkRead({
          sessions: [...sessionsMap.values()],
          dateKeys: dates,
          getPlannedPages: (date) =>
            getPlannedPages(date) || sessionsMap.get(date)?.plannedPages || 0,
          totalPages,
        })
      : null;
    return dates.map((date) => {
      const page = pages?.get(date);
      return {
        date,
        plannedPages:
          page?.plannedPages ??
          sessionsMap.get(date)?.plannedPages ??
          getPlannedPages(date),
        ...(page
          ? { actualPages: page.actualPages, stopPage: page.stopPage }
          : {}),
        ...(getChapterFields?.(date) ?? {}),
      };
    });
  };

  const nextSessionFields = (
    action: BulkDayAction | "clear",
    clearFrom: BulkDayAction | undefined,
    day: DayPayload
  ): Partial<ReadingSessionDoc> => {
    if (action === "read") {
      const { date: _date, ...fields } = day;
      void _date;
      return { ...fields, isRead: true, isMissed: false };
    }
    if (action === "missed") {
      return {
        isRead: false,
        isMissed: true,
        chapterNumber: null,
        targetChapter: null,
      };
    }
    return clearFrom === "read"
      ? {
          isRead: false,
          isMissed: false,
          actualPages: undefined,
          stopPage: undefined,
          chapterNumber: null,
          targetChapter: null,
        }
      : { isMissed: false };
  };

  const applyOptimistic = (
    action: BulkDayAction | "clear",
    clearFrom: BulkDayAction | undefined,
    payload: DayPayload[]
  ) => {
    const byDate = new Map(payload.map((day) => [day.date, day]));
    queryClient.setQueryData<ReadingSessionDoc[] | undefined>(
      sessionsQueryKey,
      (old) => {
        if (!old) return old;
        const generation = resetGeneration ?? 0;
        const seen = new Set<string>();
        const next = old.map((session) => {
          const day = byDate.get(session.date);
          if (!day || (session.resetGeneration ?? 0) !== generation) {
            return session;
          }
          seen.add(session.date);
          return { ...session, ...nextSessionFields(action, clearFrom, day) };
        });
        if (action === "clear") return next;
        const now = Date.now();
        for (const day of payload) {
          if (seen.has(day.date)) continue;
          next.push({
            _id: `temp-bulk-${day.date}` as Id<"readingSessions">,
            _creationTime: now,
            bookId,
            userId: user?.id ?? "",
            date: day.date,
            plannedPages: day.plannedPages,
            createdAt: now,
            resetGeneration: generation,
            isRead: false,
            isMissed: false,
            ...nextSessionFields(action, clearFrom, day),
          } as ReadingSessionDoc);
        }
        return next;
      }
    );
  };

  const save = async (
    action: BulkDayAction | "clear",
    dates: string[],
    clearFrom?: BulkDayAction
  ) => {
    const payload = buildPayload(action, dates);
    const replannedDays = replanPages
      ? [
          ...replanAfterBulkChange({
            totalPages: totalPages ?? 0,
            orderedDateKeys,
            sessionsByDate: sessionsMap,
            changes: new Map<string, BulkDaySessionLike>(
              payload.map((day) => {
                const fields = nextSessionFields(action, clearFrom, day);
                return [
                  day.date,
                  {
                    plannedPages: day.plannedPages,
                    actualPages:
                      action === "read"
                        ? day.actualPages
                        : action === "clear" && clearFrom === "read"
                          ? undefined
                          : sessionsMap.get(day.date)?.actualPages,
                    isRead: fields.isRead ?? false,
                    isMissed:
                      fields.isMissed ?? sessionsMap.get(day.date)?.isMissed,
                  },
                ];
              })
            ),
          }).entries(),
        ].map(([date, plannedPages]) => ({ date, plannedPages }))
      : undefined;

    await queryClient.cancelQueries({ queryKey: sessionsQueryKey });
    const previous = queryClient.getQueryData(sessionsQueryKey);
    applyOptimistic(action, clearFrom, payload);
    try {
      return await setDaysStatus({
        bookId,
        action,
        clearFrom,
        days: payload,
        replannedDays,
      });
    } catch (error) {
      queryClient.setQueryData(sessionsQueryKey, previous);
      throw error;
    } finally {
      void queryClient.invalidateQueries({ queryKey: sessionsQueryKey });
      void queryClient.invalidateQueries({
        queryKey: convexQuery(api.books.getBooks, {}).queryKey,
      });
    }
  };

  const errorMessage = (error: unknown) =>
    error instanceof Error
      ? error.message.replace(/^[\s\S]*Uncaught Error:\s*/, "").split("\n")[0]
      : "Please try again.";

  const commit = async (action: BulkDayAction) => {
    const dates = action === "missed" ? missableSelection : effectiveSelection;
    if (!canEdit || dates.length === 0 || pending) return;
    setPending(true);
    setPendingAction(action);
    try {
      const result = await save(action, dates);
      trackEvent("reading_days_bulk_logged", {
        status: action,
        count: result.updated.length,
        view,
        progress_style: progressStyle,
        is_community_book: isCommunityBook,
      });
      setActive(false);
      setSelected(new Set());
      anchorRef.current = null;
      setLastMarked({ action, dates: result.updated });
    } catch (error) {
      toast({
        title: `Couldn't mark those days as ${action}`,
        description: errorMessage(error),
        variant: "destructive",
      });
    } finally {
      setPending(false);
      setPendingAction(null);
    }
  };

  const undo = async () => {
    if (!lastMarked || lastMarked.dates.length === 0 || pending) return;
    const { action, dates } = lastMarked;
    setPending(true);
    setPendingAction("undo");
    try {
      await save("clear", dates, action);
      setLastMarked(null);
      toast({
        title: `Restored ${dates.length} ${dates.length === 1 ? "day" : "days"}`,
      });
    } catch (error) {
      toast({
        title: "Couldn't undo",
        description: errorMessage(error),
        variant: "destructive",
      });
    } finally {
      setPending(false);
      setPendingAction(null);
    }
  };

  // The success / undo state dismisses itself after a few seconds.
  useEffect(() => {
    if (!lastMarked || pending) return;
    const id = setTimeout(() => setLastMarked(null), UNDO_WINDOW_MS);
    return () => clearTimeout(id);
  }, [lastMarked, pending]);

  return {
    active,
    enter,
    exit,
    clear,
    pending,
    isDragging,
    canUse: canEdit && Boolean(user?.id),
    eligibleCount: eligibleKeys.length,
    pastUnloggedCount: pastUnloggedKeys.length,
    allPastSelected,
    togglePastUnlogged,
    selectedKeys: effectiveSelection,
    missableCount: missableSelection.length,
    pendingAction,
    isSelected: (dateKey: string) => selected.has(dateKey),
    isEligible: (dateKey: string) => eligibleSet.has(dateKey),
    handlePointerDown,
    handleClick,
    commit,
    lastMarked,
    dismissLastMarked: () => setLastMarked(null),
    undo,
  };
}

const formatShortDate = (dateKey: string) =>
  format(parseDateFromStorage(dateKey), "MMM d");

/** Entry button (idle) or the instructions panel (selecting). */
export function BulkDayToolbar({
  selection,
  className,
}: {
  selection: BulkDaySelection;
  className?: string;
}) {
  if (!selection.canUse) return null;

  if (!selection.active) {
    if (selection.eligibleCount === 0) return null;
    return (
      <div className={cn("flex justify-end", className)}>
        <button
          type="button"
          onClick={selection.enter}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
          Select days
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-muted/50 p-3 text-foreground",
        className
      )}
      role="region"
      aria-label="Select days"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            Select days to mark read or missed
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            <span className="pointer-coarse:hidden">
              Click days, or drag across them to select a range. Shift-click
              selects everything in between.
            </span>
            <span className="hidden pointer-coarse:inline">
              Tap days to select them. Press and hold, then drag, to select a
              range.
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={selection.exit}
          className="-m-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Stop selecting"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {selection.pastUnloggedCount > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={selection.togglePastUnlogged}
            aria-pressed={selection.allPastSelected}
            className={cn(
              "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selection.allPastSelected
                ? "border-foreground bg-foreground text-background hover:bg-foreground/90"
                : "border-border bg-background text-foreground hover:bg-muted"
            )}
          >
            {selection.allPastSelected ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : null}
            All {selection.pastUnloggedCount} unlogged{" "}
            {selection.pastUnloggedCount === 1 ? "day" : "days"} before today
          </button>
          {selection.selectedKeys.length > 0 && (
            <button
              type="button"
              onClick={selection.clear}
              className="inline-flex min-h-8 items-center rounded-full px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Clear selection
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Laid over a day card / calendar cell while selecting. Swallows the card's
 * own controls and turns the whole surface into one selectable target.
 *
 * `dayNumber` turns on the phone calendar style: below `sm` the cell shows
 * just its date, like a date picker, and selected days fill solid.
 */
export function BulkSelectOverlay({
  selection,
  dateKey,
  label,
  dayNumber,
  isToday = false,
}: {
  selection: BulkDaySelection;
  dateKey: string;
  label: string;
  /** Calendar cells: the day of the month, shown on phones. */
  dayNumber?: number;
  isToday?: boolean;
}) {
  if (!selection.active) return null;
  const eligible = selection.isEligible(dateKey);
  const isSelected = eligible && selection.isSelected(dateKey);
  const pickerStyle = dayNumber !== undefined;

  return (
    <button
      type="button"
      data-bulk-date={eligible ? dateKey : undefined}
      aria-pressed={eligible ? isSelected : undefined}
      aria-label={
        eligible
          ? `${label}${isToday ? ", today" : ""}${isSelected ? ", selected" : ""}`
          : `${label}, can't be selected`
      }
      disabled={!eligible || selection.pending}
      onPointerDown={(event) => selection.handlePointerDown(dateKey, event)}
      onClick={(event) => selection.handleClick(dateKey, event)}
      onContextMenu={(event) => event.preventDefault()}
      className={cn(
        "group/bulk absolute inset-0 z-10 select-none rounded-[inherit] outline-none transition-[background-color,box-shadow] duration-100 [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        !eligible
          ? pickerStyle
            ? "cursor-not-allowed bg-background/80 sm:bg-background/55 sm:dark:bg-background/60"
            : "cursor-not-allowed bg-background/55 dark:bg-background/60"
          : pickerStyle
            ? isSelected
              ? "cursor-pointer bg-foreground sm:bg-foreground/[0.07] sm:shadow-[inset_0_0_0_2px_var(--color-foreground)] sm:dark:bg-foreground/10"
              : "cursor-pointer bg-card shadow-[inset_0_0_0_1px_var(--color-border)] active:bg-muted sm:bg-transparent sm:shadow-none sm:hover:bg-foreground/[0.04] sm:hover:shadow-[inset_0_0_0_1.5px_var(--color-ring)]"
            : isSelected
              ? "cursor-pointer bg-foreground/[0.07] shadow-[inset_0_0_0_2px_var(--color-foreground)] dark:bg-foreground/10"
              : "cursor-pointer bg-transparent hover:bg-foreground/[0.04] hover:shadow-[inset_0_0_0_1.5px_var(--color-ring)]"
      )}
    >
      {pickerStyle && eligible && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-0 flex flex-col items-center justify-center gap-1 sm:hidden",
            isSelected ? "text-background" : "text-foreground"
          )}
        >
          <span className="text-sm font-semibold tabular-nums leading-none">
            {dayNumber}
          </span>
          <span
            className={cn(
              "h-1 w-1 rounded-full",
              isToday
                ? isSelected
                  ? "bg-background"
                  : "bg-foreground"
                : "bg-transparent"
            )}
          />
        </span>
      )}
      {eligible && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute flex items-center justify-center rounded-full border transition-colors",
            pickerStyle
              ? "right-1.5 top-1.5 hidden h-5 w-5 sm:flex"
              : "right-2.5 top-2.5 h-6 w-6",
            isSelected
              ? "border-foreground bg-foreground text-background"
              : "border-ring/70 bg-background/90 text-transparent group-hover/bulk:border-foreground/60"
          )}
        >
          <Check
            className={pickerStyle ? "h-3 w-3" : "h-3.5 w-3.5"}
            strokeWidth={3}
          />
        </span>
      )}
    </button>
  );
}

/**
 * "Dec 1–3" within a month, "Nov 28 – Dec 3" across months. When the
 * selection skips days it reads "Across Dec 1–4" so the count isn't misread.
 */
const formatSelectionRange = (sortedKeys: readonly string[]) => {
  if (sortedKeys.length === 0) return "";
  const first = parseDateFromStorage(sortedKeys[0]);
  const last = parseDateFromStorage(sortedKeys[sortedKeys.length - 1]);
  if (sortedKeys.length === 1) return format(first, "MMM d");
  const range =
    format(first, "yyyy-MM") === format(last, "yyyy-MM")
      ? `${format(first, "MMM d")}–${format(last, "d")}`
      : describeDateKeyRange(sortedKeys, formatShortDate);
  const spanDays = differenceInCalendarDays(last, first) + 1;
  return spanDays === sortedKeys.length ? range : `Across ${range}`;
};

const pluralDays = (count: number) =>
  `${count} ${count === 1 ? "day" : "days"}`;

/** Floating bar with the selection count + actions, then the undo receipt. */
export function BulkDayActionBar({
  selection,
}: {
  selection: BulkDaySelection;
}) {
  const count = selection.selectedKeys.length;
  const missable = selection.missableCount;
  const showSelecting = selection.active;
  const receipt = !selection.active ? selection.lastMarked : null;
  if (!showSelecting && !receipt) return null;

  const spinner = (
    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
  );

  return (
    <>
      {/* Room to scroll the last days out from under the floating bar. */}
      <div aria-hidden="true" className="h-16" />
      <div
        className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-3"
        style={{ bottom: "calc(var(--mobile-tabbar-offset) + 0.875rem)" }}
      >
        <div
          role={receipt ? "status" : "toolbar"}
          aria-label={receipt ? undefined : "Selected days"}
          className="pointer-events-auto flex w-full max-w-lg items-center gap-1.5 rounded-2xl border border-border bg-background/95 p-2 pl-3 min-[400px]:pl-4 text-foreground shadow-lg shadow-black/10 backdrop-blur-md motion-safe:animate-[bulk-bar-in_180ms_ease-out] supports-[backdrop-filter]:bg-background/85 sm:gap-2 dark:shadow-black/40"
        >
          {showSelecting ? (
            <>
              <div className="min-w-0 flex-1" aria-live="polite">
                <p className="truncate whitespace-nowrap text-sm font-semibold tabular-nums">
                  {count === 0 ? "0 selected" : pluralDays(count)}
                </p>
                <p
                  className={cn(
                    "truncate text-xs text-muted-foreground",
                    count === 0 && "hidden sm:block"
                  )}
                >
                  {count === 0
                    ? "Pick the days to log"
                    : formatSelectionRange(selection.selectedKeys)}
                </p>
              </div>
              <button
                type="button"
                onClick={selection.exit}
                disabled={selection.pending}
                aria-label="Cancel"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:w-auto sm:px-2.5"
              >
                <X className="h-4 w-4 sm:hidden" aria-hidden="true" />
                <span className="hidden sm:inline">Cancel</span>
              </button>
              <button
                type="button"
                onClick={() => void selection.commit("missed")}
                disabled={missable === 0 || selection.pending}
                title={
                  count > 0 && missable < count
                    ? "Flexible days can only be marked read"
                    : undefined
                }
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-2.5 text-sm min-[400px]:px-3 font-semibold text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-45 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
              >
                {selection.pendingAction === "missed" ? (
                  spinner
                ) : (
                  <CalendarX2
                    className="hidden h-4 w-4 min-[400px]:block"
                    aria-hidden="true"
                  />
                )}
                {count > 0 && missable < count
                  ? `Missed (${missable})`
                  : "Missed"}
              </button>
              <button
                type="button"
                onClick={() => void selection.commit("read")}
                disabled={count === 0 || selection.pending}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-green-600 px-2.5 text-sm min-[400px]:px-3 font-semibold text-white shadow-sm transition-colors hover:bg-green-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:bg-green-600/40 dark:disabled:bg-green-900/60 dark:disabled:text-white/60"
              >
                {selection.pendingAction === "read" ? (
                  spinner
                ) : (
                  <BookCheck
                    className="hidden h-4 w-4 min-[400px]:block"
                    aria-hidden="true"
                  />
                )}
                Read
              </button>
            </>
          ) : (
            <>
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
                  receipt!.action === "read"
                    ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300"
                    : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                )}
              >
                <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
              </span>
              <p className="min-w-0 flex-1 text-sm font-medium">
                Marked {pluralDays(receipt!.dates.length)} as {receipt!.action}
              </p>
              <button
                type="button"
                onClick={() => void selection.undo()}
                disabled={selection.pending}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                {selection.pendingAction === "undo" ? (
                  spinner
                ) : (
                  <Undo2 className="h-4 w-4" aria-hidden="true" />
                )}
                Undo
              </button>
              <button
                type="button"
                onClick={selection.dismissLastMarked}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Dismiss"
              >
                <X className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
