/**
 * Reading-streak stats and leaderboard points.
 *
 * Same streak rules as getStreaks() in lib/readingActivity.ts, which the
 * profile and dashboard use: a day counts when any book was marked read (and
 * not missed), and a current streak stays alive through today when today
 * hasn't been logged yet.
 *
 * The leaderboard stores a small summary per reader (see convex/readerStats.ts)
 * instead of reading everyone's history on every visit: the longest streak,
 * the last day read and the length of the run ending on that day. The current
 * streak is worked out from that summary and the viewer's own date.
 */

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export function isDateKey(value: string): boolean {
  if (!DATE_KEY.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

function shiftDateKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The calendar day before a yyyy-MM-dd key. */
export const previousDateKey = (key: string) => shiftDateKey(key, -1);
/** The calendar day after a yyyy-MM-dd key. */
export const nextDateKey = (key: string) => shiftDateKey(key, 1);

export type ReadDaysSummary = {
  longestStreak: number;
  /** Most recent day with reading, or null when nothing was read. */
  lastReadDate: string | null;
  /** Consecutive read days ending on `lastReadDate`. */
  lastRunLength: number;
};

/**
 * Summarizes the days a reader read (yyyy-MM-dd, any order, duplicates fine).
 * Days after `latestDate` are ignored, so days marked ahead of time don't
 * count before they happen.
 */
export function summarizeReadDays(
  dates: Iterable<string>,
  latestDate: string
): ReadDaysSummary {
  const sorted = Array.from(new Set(dates))
    .filter((date) => date <= latestDate)
    .sort();

  let longestStreak = 0;
  let run = 0;
  let previous: string | null = null;
  for (const date of sorted) {
    run = previous !== null && nextDateKey(previous) === date ? run + 1 : 1;
    longestStreak = Math.max(longestStreak, run);
    previous = date;
  }

  return { longestStreak, lastReadDate: previous, lastRunLength: run };
}

export type CurrentStreak = {
  days: number;
  /** Whether the reader has logged reading today (by the viewer's date). */
  readToday: boolean;
};

/**
 * The current streak as of the viewer's `today`: the run ending on the last
 * read day, if that day is today or yesterday. A last read day after `today`
 * means the reader is in a time zone ahead of the viewer's, so it counts as
 * read today.
 */
export function currentStreakFor(
  summary: Pick<ReadDaysSummary, "lastReadDate" | "lastRunLength">,
  today: string
): CurrentStreak {
  const { lastReadDate, lastRunLength } = summary;
  if (!lastReadDate) return { days: 0, readToday: false };
  if (lastReadDate >= today) return { days: lastRunLength, readToday: true };
  if (lastReadDate === previousDateKey(today)) {
    return { days: lastRunLength, readToday: false };
  }
  return { days: 0, readToday: false };
}

/** How leaderboard points are earned. Shown to readers on the leaderboard. */
export const POINTS = {
  perCurrentStreakDay: 10,
  perLongestStreakDay: 5,
  pagesPerPoint: 20,
} as const;

export type PointsBreakdown = {
  currentStreak: number;
  longestStreak: number;
  pages: number;
  total: number;
};

export function leaderboardPoints({
  currentStreak,
  longestStreak,
  pagesRead,
}: {
  currentStreak: number;
  longestStreak: number;
  pagesRead: number;
}): PointsBreakdown {
  const current = currentStreak * POINTS.perCurrentStreakDay;
  const longest = longestStreak * POINTS.perLongestStreakDay;
  const pages = Math.floor(pagesRead / POINTS.pagesPerPoint);
  return {
    currentStreak: current,
    longestStreak: longest,
    pages,
    total: current + longest + pages,
  };
}
