import {
  getDefaultStopPageForDate,
  type PageTrackingSessionInput,
} from "./pageTracking";
import {
  distributeRemainingPagesAcrossUnreadDays,
  type PageRedistributionSession,
} from "./readingCalculator";
import { behaviorAllowsLogging, type DayBehavior } from "./scheduleDayType";

/**
 * Helpers for selecting many days at once and marking them read or missed.
 * Date keys are "yyyy-MM-dd", so plain string comparison orders them.
 */

export type BulkDayAction = "read" | "missed";

export type BulkDaySessionLike = PageRedistributionSession;

/**
 * A day can be bulk-selected when it can be logged at all and hasn't been
 * logged yet — past, today or ahead, just like the single Read / Missed ticks.
 */
export function isBulkSelectable({
  session,
  behavior,
}: {
  session?: BulkDaySessionLike;
  behavior: DayBehavior;
}) {
  if (!behaviorAllowsLogging(behavior)) return false;
  return !session?.isRead && !session?.isMissed;
}

/** Only real reading days can be missed; flexible days can only be read. */
export function canBulkMarkMissed(behavior: DayBehavior) {
  return behavior === "reading";
}

/** Every key between `from` and `to` (inclusive, either order) that is eligible. */
export function eligibleKeysInRange(
  orderedEligibleKeys: readonly string[],
  from: string,
  to: string
) {
  const [start, end] = from <= to ? [from, to] : [to, from];
  return orderedEligibleKeys.filter((key) => key >= start && key <= end);
}

/** Adds or removes the whole range from a base selection. */
export function applyRangeToSelection(
  base: ReadonlySet<string>,
  rangeKeys: readonly string[],
  mode: "add" | "remove"
) {
  const next = new Set(base);
  for (const key of rangeKeys) {
    if (mode === "add") next.add(key);
    else next.delete(key);
  }
  return next;
}

export type BulkReadPages = {
  plannedPages: number;
  stopPage: number;
  actualPages: number;
};

/**
 * Works out where each day stopped when several days are marked read at
 * once: every day continues from the one before it, exactly as if they had
 * been ticked one by one in date order.
 */
export function planBulkRead({
  sessions,
  dateKeys,
  getPlannedPages,
  totalPages,
}: {
  sessions: readonly PageTrackingSessionInput[];
  dateKeys: readonly string[];
  getPlannedPages: (dateKey: string) => number;
  totalPages?: number;
}) {
  const projected: PageTrackingSessionInput[] = sessions.filter(
    (session) => !dateKeys.includes(session.date)
  );
  const plan = new Map<string, BulkReadPages>();
  for (const dateKey of [...dateKeys].sort()) {
    const plannedPages = Math.max(0, getPlannedPages(dateKey));
    const { stopPage, actualPages } = getDefaultStopPageForDate({
      sessions: projected,
      dateKey,
      plannedPages,
      totalPages,
    });
    plan.set(dateKey, { plannedPages, stopPage, actualPages });
    projected.push({
      date: dateKey,
      plannedPages,
      actualPages,
      stopPage,
      isRead: true,
      isMissed: false,
    });
  }
  return plan;
}

/**
 * Replans the page targets of every day still left to read once the given
 * days take on their new state. Mirrors the single-day flow.
 */
export function replanAfterBulkChange<T extends BulkDaySessionLike>({
  totalPages,
  orderedDateKeys,
  sessionsByDate,
  changes,
}: {
  totalPages: number;
  orderedDateKeys: string[];
  sessionsByDate: ReadonlyMap<string, T>;
  changes: ReadonlyMap<string, BulkDaySessionLike>;
}) {
  const projected = new Map<string, BulkDaySessionLike>(sessionsByDate);
  for (const [dateKey, next] of changes) {
    projected.set(dateKey, next);
  }
  return distributeRemainingPagesAcrossUnreadDays(
    totalPages,
    orderedDateKeys,
    projected
  );
}

/** "Oct 3 – Nov 28" style summary of a selection, or the single date. */
export function describeDateKeyRange(
  sortedKeys: readonly string[],
  formatKey: (key: string) => string
) {
  if (sortedKeys.length === 0) return "";
  const first = sortedKeys[0];
  const last = sortedKeys[sortedKeys.length - 1];
  return first === last
    ? formatKey(first)
    : `${formatKey(first)} – ${formatKey(last)}`;
}
