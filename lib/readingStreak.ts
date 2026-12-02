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

export type CurrentStreak = {
  days: number;
  /** Whether today is already logged (otherwise the streak runs to yesterday). */
  readToday: boolean;
};

/**
 * `sessions` must be ordered by date, newest first, and hold no dates after
 * `today`. Accepts any iterable (sync or async) so a Convex index query can be
 * streamed in and abandoned as soon as the streak ends.
 */
export async function countCurrentStreak(
  sessions: Iterable<StreakSession> | AsyncIterable<StreakSession>,
  today: string
): Promise<CurrentStreak> {
  const yesterday = previousDateKey(today);
  let expected = today;
  let days = 0;
  let readToday = false;

  for await (const session of sessions) {
    // Another session on a day already counted.
    if (session.date > expected) continue;
    if (session.date < expected) {
      // Nothing read today yet: the streak may still run up to yesterday.
      if (days === 0 && expected === today) expected = yesterday;
      // Every session for the expected day has passed without a read day.
      if (session.date < expected) break;
    }
    if (!session.counts) continue;
    days++;
    if (expected === today) readToday = true;
    expected = previousDateKey(expected);
  }

  return { days, readToday };
}
