import { describe, it, expect } from "vitest";
import { lastReadDateFromSessions } from "./bookStatsCache";

describe("lastReadDateFromSessions", () => {
  it("returns null when nothing was read", () => {
    expect(lastReadDateFromSessions([])).toBeNull();
    expect(
      lastReadDateFromSessions([{ isRead: false, isMissed: false, date: "2026-12-01" }])
    ).toBeNull();
  });

  it("picks the latest read day, ignoring missed and unread days", () => {
    expect(
      lastReadDateFromSessions([
        { isRead: true, isMissed: false, date: "2026-12-02" },
        { isRead: true, isMissed: true, date: "2026-12-09" },
        { isRead: false, isMissed: false, date: "2026-12-10" },
        { isRead: true, isMissed: undefined, date: "2026-12-05" },
      ])
    ).toBe("2026-12-05");
  });
});
