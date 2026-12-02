/**
 * Current-streak counting that reads sessions newest-first and stops at the
 * first gap, so the leaderboard only touches the days a streak covers instead
 * of a reader's whole history.
 *
 * Same rules as getStreaks() in lib/readingActivity.ts, which the profile and
 * dashboard use: a day counts when any book was marked read (and not missed),
 * and a streak stays alive through today when today hasn't been logged yet.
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

/** The calendar day before a yyyy-MM-dd key. */
export function previousDateKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

export type StreakSession = {
  date: string;
  /** True when this session marks a day the reader actually read. */
  counts: boolean;
};

export type RecentReading = {
  /** Current streak length; 0 when the reader isn't on one. */
  days: number;
  /** Whether today is already logged (otherwise the streak runs to yesterday). */
  readToday: boolean;
  /**
   * Most recent day with reading, or null when none was found. For readers
   * off a streak the search gives up after `maxLookback` sessions, since
   * every planned day has a session whether or not it was read.
   */
  lastReadDate: string | null;
};

/**
 * `sessions` must be ordered by date, newest first, and hold no dates after
 * `today`. Accepts any iterable (sync or async) so a Convex index query can be
 * streamed in and abandoned as soon as the answer is known.
 */
export async function summarizeRecentReading(
  sessions: Iterable<StreakSession> | AsyncIterable<StreakSession>,
  today: string,
  { maxLookback = 60 }: { maxLookback?: number } = {}
): Promise<RecentReading> {
  const yesterday = previousDateKey(today);
  let expected = today;
  let days = 0;
  let readToday = false;
  let lastReadDate: string | null = null;
  let onStreak = true;
  let lookedBack = 0;

  for await (const session of sessions) {
    if (onStreak) {
      // Another session on a day already counted.
      if (session.date > expected) continue;
      if (session.date < expected) {
        // Nothing read today yet: the streak may still run up to yesterday.
        if (days === 0 && expected === today) expected = yesterday;
        // Every session for the expected day has passed without a read day.
        if (session.date < expected) {
          if (days > 0) break;
          onStreak = false;
        }
      }
      if (onStreak) {
        if (!session.counts) continue;
        if (days === 0) lastReadDate = session.date;
        days++;
        if (expected === today) readToday = true;
        expected = previousDateKey(expected);
        continue;
      }
    }

    // Off a streak: the first read session is the last day they read.
    if (session.counts) {
      lastReadDate = session.date;
      break;
    }
    if (++lookedBack >= maxLookback) break;
  }

  return { days, readToday, lastReadDate };
}
