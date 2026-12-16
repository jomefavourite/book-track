import { describe, it, expect } from "vitest";
import {
  nextResetGeneration,
  planUndoReset,
  snapshotForReset,
} from "./resetUndo";

type Book = Parameters<typeof planUndoReset>[0];

const original: Book = {
  readingMode: "calendar",
  startDate: "2026-12-01",
  endDate: "2026-12-16",
  startMonth: "December",
  endMonth: "December",
  startYear: 2026,
  endYear: 2026,
  daysToRead: 16,
};

/** Mirrors what the resetBook mutation patches. */
function reset(book: Book, sessions: { resetGeneration?: number; date: string }[], today: string, now: number): Book {
  return {
    ...book,
    resetGeneration: nextResetGeneration(book, sessions),
    resetSnapshots: [...(book.resetSnapshots ?? []), snapshotForReset(book)],
    lastResetAt: now,
    markedCompleteAt: undefined,
    startDate: today,
    endDate: today,
  };
}

function apply(book: Book, sessions: { resetGeneration?: number; date: string }[]): Book {
  const plan = planUndoReset(book, sessions);
  if (!plan) throw new Error("expected a plan");
  return { ...book, ...plan.patch };
}

const firstCycle = [
  { date: "2026-12-01" },
  { date: "2026-12-02" },
  { date: "2026-12-16" },
];

describe("planUndoReset", () => {
  it("returns null when the book was never reset", () => {
    expect(planUndoReset(original, firstCycle)).toBeNull();
    expect(planUndoReset({ ...original, resetGeneration: 0 }, firstCycle)).toBeNull();
  });

  it("restores the snapshot's dates and clears reset markers", () => {
    const marked = { ...original, markedCompleteAt: 123 };
    const afterReset = reset(marked, firstCycle, "2026-12-17", 999);
    const undone = apply(afterReset, firstCycle);

    expect(undone.resetGeneration).toBe(0);
    expect(undone.startDate).toBe("2026-12-01");
    expect(undone.endDate).toBe("2026-12-16");
    expect(undone.daysToRead).toBe(16);
    expect(undone.markedCompleteAt).toBe(123);
    expect(undone.lastResetAt).toBeUndefined();
    expect(undone.resetSnapshots).toBeUndefined();
  });

  it("skips empty cycles from back-to-back resets in one undo", () => {
    let book = reset(original, firstCycle, "2026-12-16", 1);
    const sessions = [...firstCycle, { date: "2026-12-16", resetGeneration: 1 }];
    book = reset(book, sessions, "2026-12-16", 2);
    book = reset(book, sessions, "2026-12-16", 3);
    expect(book.resetGeneration).toBe(3);

    // Cycle 2 is empty, cycle 1 has a day: first undo lands on cycle 1.
    book = apply(book, sessions);
    expect(book.resetGeneration).toBe(1);
    expect(book.lastResetAt).toBe(1);
    expect(book.resetSnapshots?.map((s) => s.generation)).toEqual([0]);

    // Second undo lands on the original cycle.
    book = apply(book, sessions);
    expect(book.resetGeneration).toBe(0);
    expect(book.startDate).toBe("2026-12-01");
    expect(book.resetSnapshots).toBeUndefined();
  });

  it("never reuses an undone cycle's generation on the next reset", () => {
    let book = reset(original, firstCycle, "2026-12-17", 1);
    const sessions = [...firstCycle, { date: "2026-12-17", resetGeneration: 1 }];
    book = apply(book, sessions);
    expect(book.resetGeneration).toBe(0);

    book = reset(book, sessions, "2026-12-18", 2);
    expect(book.resetGeneration).toBe(2);

    // Undo goes back to cycle 0, not the discarded cycle 1.
    book = apply(book, sessions);
    expect(book.resetGeneration).toBe(0);
    expect(book.endDate).toBe("2026-12-16");
  });

  it("infers dates from logged days when a legacy reset has no snapshot", () => {
    const legacy: Book = {
      ...original,
      resetGeneration: 3,
      lastResetAt: 5,
      startDate: "2026-12-16",
      endDate: "2026-12-16",
      startMonth: "November",
      startYear: 2025,
    };
    const sessions = [
      { date: "2026-11-30" },
      { date: "2026-12-16" },
      { date: "2026-12-16", resetGeneration: 1 },
    ];
    const undone = apply(legacy, sessions);
    expect(undone.resetGeneration).toBe(1);
    expect(undone.startDate).toBe("2026-12-16");
    expect(undone.lastResetAt).toBe(5);

    const undoneAgain = apply(undone, sessions);
    expect(undoneAgain.resetGeneration).toBe(0);
    expect(undoneAgain.startDate).toBe("2026-11-30");
    expect(undoneAgain.endDate).toBe("2026-12-16");
    expect(undoneAgain.startMonth).toBe("November");
    expect(undoneAgain.startYear).toBe(2026);
    expect(undoneAgain.daysToRead).toBe(17);
    expect(undoneAgain.lastResetAt).toBeUndefined();
  });

  it("skips a legacy undone cycle after a new reset", () => {
    // Legacy book on cycle 3 with no snapshots; cycle 3 has its own day.
    let book: Book = { ...original, resetGeneration: 3, startDate: "2026-12-20", endDate: "2026-12-20" };
    const sessions = [
      { date: "2026-12-01" },
      { date: "2026-12-10", resetGeneration: 1 },
      { date: "2026-12-20", resetGeneration: 3 },
    ];
    book = apply(book, sessions); // back to cycle 1; cycle 3 is now undone
    expect(book.resetGeneration).toBe(1);

    book = reset(book, sessions, "2026-12-21", 7);
    expect(book.resetGeneration).toBe(4);

    book = apply(book, sessions); // must return to 1, not the undone 3
    expect(book.resetGeneration).toBe(1);
    expect(book.startDate).toBe("2026-12-10");
  });

  it("steps back one cycle when no earlier cycle has days or a snapshot", () => {
    const undone = apply({ ...original, resetGeneration: 2 }, []);
    expect(undone.resetGeneration).toBe(1);
    expect(undone.startDate).toBe("2026-12-01");
  });
});
