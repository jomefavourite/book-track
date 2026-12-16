/**
 * Pure helpers behind "Reset book" and "Undo reset".
 *
 * Reset moves a book to a new reading cycle (`resetGeneration`) and overwrites
 * its dates. To make undo exact, reset saves a snapshot of the cycle it leaves
 * in `book.resetSnapshots`. Undo returns to the most recent earlier cycle that
 * has logged days, restoring that cycle's snapshot.
 *
 * Nothing is deleted on undo: days logged in the abandoned cycle(s) keep their
 * higher generation and become "discarded" — neither active (=== book gen) nor
 * stale (< book gen), so every progress and calendar view ignores them. Reset
 * never reuses a generation number, so discarded days can't resurface.
 *
 * Books reset before snapshots existed have none; for those, undo infers the
 * dates from the restored cycle's logged days.
 */
import type { Doc } from "./_generated/dataModel";

export type ResetSnapshot = NonNullable<Doc<"books">["resetSnapshots"]>[number];

type BookForReset = Pick<
  Doc<"books">,
  | "resetGeneration"
  | "resetSnapshots"
  | "lastResetAt"
  | "markedCompleteAt"
  | "readingMode"
  | "startDate"
  | "endDate"
  | "startMonth"
  | "endMonth"
  | "startYear"
  | "endYear"
  | "daysToRead"
>;

type SessionForReset = Pick<Doc<"readingSessions">, "resetGeneration" | "date">;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Generation the next reset should use: above every generation ever used. */
export function nextResetGeneration(
  book: Pick<Doc<"books">, "resetGeneration">,
  sessions: SessionForReset[]
): number {
  let highest = book.resetGeneration ?? 0;
  for (const session of sessions) {
    highest = Math.max(highest, session.resetGeneration ?? 0);
  }
  return highest + 1;
}

/** Snapshot of the cycle a reset is about to leave. */
export function snapshotForReset(book: BookForReset): ResetSnapshot {
  return {
    generation: book.resetGeneration ?? 0,
    startDate: book.startDate,
    endDate: book.endDate,
    readingMode: book.readingMode,
    startMonth: book.startMonth,
    endMonth: book.endMonth,
    startYear: book.startYear,
    endYear: book.endYear,
    daysToRead: book.daysToRead,
    markedCompleteAt: book.markedCompleteAt,
    lastResetAt: book.lastResetAt,
  };
}

export type UndoResetPlan = {
  /** Fields to patch onto the book. `undefined` values clear the field. */
  patch: Partial<Doc<"books">>;
  targetGeneration: number;
};

/**
 * Works out how to undo the latest reset, or returns null when the book is on
 * its first cycle and there is nothing to undo.
 */
export function planUndoReset(
  book: BookForReset,
  sessions: SessionForReset[]
): UndoResetPlan | null {
  const current = book.resetGeneration ?? 0;
  if (current <= 0) return null;

  const snapshots = book.resetSnapshots ?? [];

  // Cycles undo may return to: those a reset left (snapshot generations), and
  // anything at or below the oldest snapshot (resets from before snapshots
  // existed). Generations in between belong to undone cycles and are skipped.
  // Undone cycles always sit above the cycle undo returned to, so they can
  // never fall in the legacy region.
  const snapshotGenerations = new Set(snapshots.map((s) => s.generation));
  const oldestSnapshot = snapshots.length
    ? Math.min(...snapshotGenerations)
    : Infinity;
  const isRestorable = (gen: number) =>
    gen < current && (gen <= oldestSnapshot || snapshotGenerations.has(gen));

  // Most recent restorable cycle with logged days. If every one is empty
  // (e.g. reset twice in a row), fall back to the latest snapshot, then to
  // the cycle just before this one.
  let target = -1;
  for (const session of sessions) {
    const gen = session.resetGeneration ?? 0;
    if (isRestorable(gen) && gen > target) target = gen;
  }
  if (target < 0) {
    const earlier = snapshots.filter((s) => s.generation < current);
    target = earlier.length
      ? earlier[earlier.length - 1].generation
      : current - 1;
  }

  const remainingSnapshots = snapshots.filter((s) => s.generation < target);
  const snapshot = [...snapshots]
    .reverse()
    .find((s) => s.generation === target);

  const patch: Partial<Doc<"books">> = {
    resetGeneration: target,
    resetSnapshots: remainingSnapshots.length ? remainingSnapshots : undefined,
  };

  if (snapshot) {
    Object.assign(patch, {
      startDate: snapshot.startDate,
      endDate: snapshot.endDate,
      readingMode: snapshot.readingMode,
      startMonth: snapshot.startMonth,
      endMonth: snapshot.endMonth,
      startYear: snapshot.startYear,
      endYear: snapshot.endYear,
      daysToRead: snapshot.daysToRead,
      markedCompleteAt: snapshot.markedCompleteAt,
      lastResetAt: snapshot.lastResetAt,
    });
    return { patch, targetGeneration: target };
  }

  // No snapshot (reset before snapshots existed): infer the cycle's dates from
  // its logged days. Its earlier resets (if any) are unknown, so drop the
  // reset timestamp only when returning to the very first cycle.
  const dates = sessions
    .filter((s) => (s.resetGeneration ?? 0) === target)
    .map((s) => s.date)
    .sort();
  if (dates.length) {
    const startDate = dates[0];
    const endDate = dates[dates.length - 1];
    const [startY, startM] = startDate.split("-").map(Number);
    const [endY, endM] = endDate.split("-").map(Number);
    Object.assign(patch, {
      startDate,
      endDate,
      daysToRead: inclusiveDayCount(startDate, endDate),
    });
    if (book.readingMode === "calendar") {
      Object.assign(patch, {
        startMonth: MONTH_NAMES[startM - 1],
        startYear: startY,
        endMonth: MONTH_NAMES[endM - 1],
        endYear: endY,
      });
    }
  }
  if (target === 0) {
    patch.lastResetAt = undefined;
  }
  return { patch, targetGeneration: target };
}

function inclusiveDayCount(startDate: string, endDate: string): number {
  const toUtc = (date: string) => {
    const [y, m, d] = date.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(endDate) - toUtc(startDate)) / 86_400_000) + 1;
}
