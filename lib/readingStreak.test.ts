import { describe, expect, it } from "vitest";
import {
  currentStreakFor,
  isDateKey,
  leaderboardPoints,
  nextDateKey,
  previousDateKey,
  summarizeReadDays,
} from "./readingStreak";

const TODAY = "2026-12-02";

describe("date keys", () => {
  it("cross month and year boundaries", () => {
    expect(previousDateKey("2026-03-01")).toBe("2026-02-28");
    expect(previousDateKey("2026-01-01")).toBe("2025-12-31");
    expect(nextDateKey("2025-12-31")).toBe("2026-01-01");
  });

  it("reject malformed or impossible dates", () => {
    expect(isDateKey("2026-12-02")).toBe(true);
    expect(isDateKey("2026-2-02")).toBe(false);
    expect(isDateKey("2026-02-30")).toBe(false);
  });
});

describe("summarizeReadDays", () => {
  it("finds the longest run and the run ending on the last read day", () => {
    const summary = summarizeReadDays(
      [
        "2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04",
        "2026-11-20",
        "2026-11-30", "2026-12-01",
      ],
      TODAY
    );
    expect(summary).toEqual({
      longestStreak: 4,
      lastReadDate: "2026-12-01",
      lastRunLength: 2,
    });
  });

  it("counts a day once however many books were read", () => {
    const summary = summarizeReadDays(
      ["2026-12-01", "2026-12-01", "2026-12-02", "2026-12-02"],
      TODAY
    );
    expect(summary).toEqual({
      longestStreak: 2,
      lastReadDate: "2026-12-02",
      lastRunLength: 2,
    });
  });

  it("ignores days after the latest date", () => {
    const summary = summarizeReadDays(["2026-12-02", "2026-12-05"], TODAY);
    expect(summary.lastReadDate).toBe("2026-12-02");
  });

  it("handles a reader who never read", () => {
    expect(summarizeReadDays([], TODAY)).toEqual({
      longestStreak: 0,
      lastReadDate: null,
      lastRunLength: 0,
    });
  });

  it("matches across a year boundary", () => {
    const summary = summarizeReadDays(
      ["2025-12-30", "2025-12-31", "2026-01-01"],
      TODAY
    );
    expect(summary.longestStreak).toBe(3);
  });
});

describe("currentStreakFor", () => {
  it("counts the run when the last read day is today", () => {
    expect(
      currentStreakFor({ lastReadDate: TODAY, lastRunLength: 5 }, TODAY)
    ).toEqual({ days: 5, readToday: true });
  });

  it("keeps the streak alive when today isn't logged yet", () => {
    expect(
      currentStreakFor({ lastReadDate: "2026-12-01", lastRunLength: 5 }, TODAY)
    ).toEqual({ days: 5, readToday: false });
  });

  it("is zero after a missed day", () => {
    expect(
      currentStreakFor({ lastReadDate: "2026-11-30", lastRunLength: 5 }, TODAY)
    ).toEqual({ days: 0, readToday: false });
  });

  it("treats a reader ahead in time zone as having read today", () => {
    expect(
      currentStreakFor({ lastReadDate: "2026-12-03", lastRunLength: 3 }, TODAY)
    ).toEqual({ days: 3, readToday: true });
  });

  it("is zero for a reader who never read", () => {
    expect(
      currentStreakFor({ lastReadDate: null, lastRunLength: 0 }, TODAY).days
    ).toBe(0);
  });
});

describe("leaderboardPoints", () => {
  it("weights current streak days most, then longest streak, then pages", () => {
    expect(
      leaderboardPoints({ currentStreak: 109, longestStreak: 115, pagesRead: 5614 })
    ).toEqual({ currentStreak: 1090, longestStreak: 575, pages: 280, total: 1945 });
  });

  it("keeps credit for a lost streak", () => {
    expect(
      leaderboardPoints({ currentStreak: 0, longestStreak: 35, pagesRead: 553 }).total
    ).toBe(175 + 27);
  });

  it("only counts whole points for pages", () => {
    expect(
      leaderboardPoints({ currentStreak: 0, longestStreak: 0, pagesRead: 19 }).total
    ).toBe(0);
  });
});
