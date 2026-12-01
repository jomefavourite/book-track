import { describe, expect, it } from "vitest";
import {
  applyRangeToSelection,
  eligibleKeysInRange,
  canBulkMarkMissed,
  isBulkSelectable,
  planBulkRead,
  replanAfterBulkChange,
  type BulkDaySessionLike,
} from "./bulkDays";

describe("isBulkSelectable", () => {
  it("allows any unlogged day that can be logged, past or ahead", () => {
    expect(isBulkSelectable({ behavior: "reading" })).toBe(true);
    expect(
      isBulkSelectable({
        behavior: "reading",
        session: { plannedPages: 5, isRead: false },
      })
    ).toBe(true);
  });

  it("rejects logged and off days", () => {
    expect(
      isBulkSelectable({
        behavior: "reading",
        session: { plannedPages: 5, isRead: true },
      })
    ).toBe(false);
    expect(
      isBulkSelectable({
        behavior: "reading",
        session: { plannedPages: 5, isRead: false, isMissed: true },
      })
    ).toBe(false);
    expect(isBulkSelectable({ behavior: "off" })).toBe(false);
  });

  it("lets flexible days be selected, but only read", () => {
    expect(isBulkSelectable({ behavior: "flex" })).toBe(true);
    expect(canBulkMarkMissed("flex")).toBe(false);
    expect(canBulkMarkMissed("reading")).toBe(true);
  });
});

describe("range selection", () => {
  const eligible = ["2026-11-01", "2026-11-02", "2026-11-04", "2026-11-05"];

  it("collects eligible keys in either direction, skipping gaps", () => {
    expect(eligibleKeysInRange(eligible, "2026-11-05", "2026-11-02")).toEqual([
      "2026-11-02",
      "2026-11-04",
      "2026-11-05",
    ]);
  });

  it("adds and removes ranges without mutating the base", () => {
    const base = new Set(["2026-11-01"]);
    const added = applyRangeToSelection(
      base,
      ["2026-11-02", "2026-11-04"],
      "add"
    );
    expect([...added].sort()).toEqual([
      "2026-11-01",
      "2026-11-02",
      "2026-11-04",
    ]);
    expect(base.size).toBe(1);
    const removed = applyRangeToSelection(added, ["2026-11-01"], "remove");
    expect([...removed].sort()).toEqual(["2026-11-02", "2026-11-04"]);
  });
});

describe("planBulkRead", () => {
  it("chains stop pages through the selected days in date order", () => {
    const plan = planBulkRead({
      sessions: [
        { date: "d1", plannedPages: 10, actualPages: 12, isRead: true },
        { date: "d3", plannedPages: 10, isRead: false },
      ],
      dateKeys: ["d4", "d2", "d3"],
      getPlannedPages: () => 10,
      totalPages: 35,
    });
    expect(plan.get("d2")).toEqual({
      plannedPages: 10,
      stopPage: 22,
      actualPages: 10,
    });
    expect(plan.get("d3")).toEqual({
      plannedPages: 10,
      stopPage: 32,
      actualPages: 10,
    });
    // Capped at the last page of the book.
    expect(plan.get("d4")).toEqual({
      plannedPages: 10,
      stopPage: 35,
      actualPages: 3,
    });
  });
});

describe("replanAfterBulkChange", () => {
  const days = ["d1", "d2", "d3", "d4", "d5"];
  const missed = { plannedPages: 20, isRead: false, isMissed: true };

  it("spreads the remaining pages over the days not marked missed", () => {
    const sessions = new Map<string, BulkDaySessionLike>([
      ["d1", { plannedPages: 20, actualPages: 20, isRead: true }],
    ]);
    const plan = replanAfterBulkChange({
      totalPages: 100,
      orderedDateKeys: days,
      sessionsByDate: sessions,
      changes: new Map([
        ["d2", missed],
        ["d3", missed],
      ]),
    });
    expect([...plan.keys()]).toEqual(["d4", "d5"]);
    expect(plan.get("d4")! + plan.get("d5")!).toBe(80);
  });

  it("counts pages from days marked read", () => {
    const read = { plannedPages: 20, actualPages: 30, isRead: true };
    const plan = replanAfterBulkChange({
      totalPages: 100,
      orderedDateKeys: days,
      sessionsByDate: new Map(),
      changes: new Map([
        ["d1", read],
        ["d2", read],
      ]),
    });
    expect([...plan.keys()]).toEqual(["d3", "d4", "d5"]);
    expect([...plan.values()].reduce((a, b) => a + b, 0)).toBe(40);
  });

  it("gives days back to the plan when they are cleared", () => {
    const sessions = new Map<string, BulkDaySessionLike>([
      ["d2", missed],
      ["d3", missed],
    ]);
    const cleared = { plannedPages: 20, isRead: false, isMissed: false };
    const plan = replanAfterBulkChange({
      totalPages: 100,
      orderedDateKeys: days,
      sessionsByDate: sessions,
      changes: new Map([
        ["d2", cleared],
        ["d3", cleared],
      ]),
    });
    expect(plan.size).toBe(5);
    expect([...plan.values()].reduce((a, b) => a + b, 0)).toBe(100);
  });
});
