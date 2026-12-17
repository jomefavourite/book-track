import { describe, it, expect } from "vitest";
import { readerStatsKey } from "./readingSessions";

const unread = {
  isRead: false,
  isMissed: false,
  plannedPages: 10,
  actualPages: undefined,
  chapterNumber: undefined,
};

describe("readerStatsKey", () => {
  it("ignores replanned pages on unread days", () => {
    expect(readerStatsKey(unread)).toBe(
      readerStatsKey({ ...unread, plannedPages: 25 })
    );
  });

  it("ignores missed days", () => {
    expect(readerStatsKey(unread)).toBe(
      readerStatsKey({ ...unread, isMissed: true })
    );
  });

  it("changes when a day is marked or unmarked read", () => {
    const read = { ...unread, isRead: true, actualPages: 10 };
    expect(readerStatsKey(read)).not.toBe(readerStatsKey(unread));
  });

  it("changes when pages or chapter on a read day change", () => {
    const read = { ...unread, isRead: true, actualPages: 10, chapterNumber: 2 };
    expect(readerStatsKey(read)).not.toBe(
      readerStatsKey({ ...read, actualPages: 12 })
    );
    expect(readerStatsKey(read)).not.toBe(
      readerStatsKey({ ...read, chapterNumber: 3 })
    );
  });

  it("ignores timer and reflection edits on a read day", () => {
    const read = { ...unread, isRead: true, actualPages: 10 };
    expect(readerStatsKey(read)).toBe(
      readerStatsKey({ ...read, timerDurationSec: 600, reflectionNote: "x" } as typeof read)
    );
  });
});
