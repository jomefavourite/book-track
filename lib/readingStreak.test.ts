import { describe, expect, it } from "vitest";
import {
  summarizeRecentReading,
  isDateKey,
  previousDateKey,
  type StreakSession,
} from "./readingStreak";

const read = (date: string): StreakSession => ({ date, counts: true });
const unread = (date: string): StreakSession => ({ date, counts: false });
const TODAY = "2026-12-02";

describe("previousDateKey", () => {
  it("crosses month and year boundaries", () => {
    expect(previousDateKey("2026-03-01")).toBe("2026-02-28");
    expect(previousDateKey("2026-01-01")).toBe("2025-12-31");
  });
});

describe("isDateKey", () => {
  it("rejects malformed or impossible dates", () => {
    expect(isDateKey("2026-12-02")).toBe(true);
    expect(isDateKey("2026-2-02")).toBe(false);
    expect(isDateKey("2026-02-30")).toBe(false);
  });
});

describe("summarizeRecentReading", () => {
  it("counts consecutive read days ending today", async () => {
    const streak = await summarizeRecentReading(
      [read("2026-12-02"), read("2026-12-01"), read("2026-11-30"), read("2026-11-28")],
      TODAY
    );
    expect(streak).toEqual({ days: 3, readToday: true, lastReadDate: "2026-12-02" });
  });

  it("keeps the streak alive when today isn't logged yet", async () => {
    const streak = await summarizeRecentReading(
      [unread("2026-12-02"), read("2026-12-01"), read("2026-11-30")],
      TODAY
    );
    expect(streak).toEqual({ days: 2, readToday: false, lastReadDate: "2026-12-01" });
  });

  it("is zero after a missed day, keeping the last read day", async () => {
    const streak = await summarizeRecentReading(
      [unread("2026-12-01"), read("2026-11-30"), read("2026-11-29")],
      TODAY
    );
    expect(streak).toEqual({ days: 0, readToday: false, lastReadDate: "2026-11-30" });
  });

  it("gives up looking for the last read day after maxLookback sessions", async () => {
    const streak = await summarizeRecentReading(
      [unread("2026-12-01"), unread("2026-11-30"), unread("2026-11-29"), read("2026-11-28")],
      TODAY,
      { maxLookback: 2 }
    );
    expect(streak).toEqual({ days: 0, readToday: false, lastReadDate: null });
  });

  it("has no last read day when nothing was ever read", async () => {
    const streak = await summarizeRecentReading([], TODAY);
    expect(streak).toEqual({ days: 0, readToday: false, lastReadDate: null });
  });

  it("counts a day once however many books were read", async () => {
    const streak = await summarizeRecentReading(
      [unread("2026-12-02"), read("2026-12-02"), read("2026-12-02"), read("2026-12-01")],
      TODAY
    );
    expect(streak).toMatchObject({ days: 2, readToday: true });
  });

  it("ends at a day with only unread sessions", async () => {
    const streak = await summarizeRecentReading(
      [read("2026-12-02"), unread("2026-12-01"), read("2026-11-30")],
      TODAY
    );
    expect(streak.days).toBe(1);
  });

  it("stops reading the stream once the streak ends", async () => {
    let pulled = 0;
    async function* sessions() {
      for (const session of [
        read("2026-12-02"),
        read("2026-11-29"),
        read("2026-11-28"),
        read("2026-11-27"),
      ]) {
        pulled++;
        yield session;
      }
    }
    await summarizeRecentReading(sessions(), TODAY);
    expect(pulled).toBe(2);
  });
});
