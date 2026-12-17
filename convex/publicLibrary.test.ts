import { describe, expect, it } from "vitest";
import {
  EMPTY_PUBLIC_LIBRARY,
  applyPublicLibraryChange,
  countPublicLibrary,
  samePublicLibrary,
  sumPublicLibrary,
  toPublicBooksStats,
} from "./publicLibrary";

describe("countPublicLibrary", () => {
  it("counts only public books, by status, with their pages", () => {
    const counts = countPublicLibrary([
      { isPublic: true, progress: 100, pagesRead: 300 },
      { isPublic: true, progress: 40, pagesRead: 120 },
      { isPublic: true, progress: 0, pagesRead: 0 },
      { isPublic: true, isArchived: true, progress: 10, pagesRead: 20 },
      { isPublic: true, isArchived: true, progress: 100, pagesRead: 50 },
      { isPublic: false, progress: 100, pagesRead: 999 },
      { progress: 50, pagesRead: 999 },
    ]);
    expect(counts).toEqual({
      totalBooks: 5,
      completed: 2,
      inProgress: 1,
      notStarted: 1,
      stopped: 1,
      pagesRead: 490,
    });
  });
});

describe("applyPublicLibraryChange", () => {
  it("moves the total by one reader's change", () => {
    const total = { ...EMPTY_PUBLIC_LIBRARY, totalBooks: 10, inProgress: 4, completed: 6, pagesRead: 1000 };
    const before = { ...EMPTY_PUBLIC_LIBRARY, totalBooks: 2, inProgress: 2, pagesRead: 100 };
    const after = { ...EMPTY_PUBLIC_LIBRARY, totalBooks: 2, inProgress: 1, completed: 1, pagesRead: 180 };
    expect(applyPublicLibraryChange(total, before, after)).toEqual({
      ...EMPTY_PUBLIC_LIBRARY,
      totalBooks: 10,
      inProgress: 3,
      completed: 7,
      pagesRead: 1080,
    });
  });

  it("matches rebuilding from every reader's share", () => {
    const a = countPublicLibrary([{ isPublic: true, progress: 30, pagesRead: 30 }]);
    const b = countPublicLibrary([{ isPublic: true, progress: 0, pagesRead: 0 }]);
    const bLater = countPublicLibrary([{ isPublic: true, progress: 100, pagesRead: 90 }]);
    const updated = applyPublicLibraryChange(sumPublicLibrary([a, b]), b, bLater);
    expect(updated).toEqual(sumPublicLibrary([a, bLater, undefined]));
  });
});

describe("samePublicLibrary", () => {
  it("treats a missing share as different from an empty one", () => {
    expect(samePublicLibrary(undefined, EMPTY_PUBLIC_LIBRARY)).toBe(false);
    expect(samePublicLibrary({ ...EMPTY_PUBLIC_LIBRARY }, EMPTY_PUBLIC_LIBRARY)).toBe(true);
  });
});

describe("toPublicBooksStats", () => {
  it("keeps getPublicBooksStats' field names", () => {
    expect(toPublicBooksStats({ ...EMPTY_PUBLIC_LIBRARY, pagesRead: 7 })).toEqual({
      totalBooks: 0,
      completed: 0,
      inProgress: 0,
      notStarted: 0,
      stopped: 0,
      totalPagesRead: 7,
    });
  });
});
