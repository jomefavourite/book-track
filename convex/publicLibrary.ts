import type { Infer } from "convex/values";
import type { publicLibraryCounts } from "./schema";
import { getBookStatus } from "../lib/bookStatus";

/**
 * Totals shown on the /public page: public books by status, and pages read.
 * Each reader's share is stored on their `readerStats` row; the sum lives in
 * the single `publicLibraryStats` row.
 */
export type PublicLibraryCounts = Infer<typeof publicLibraryCounts>;

const FIELDS = [
  "totalBooks",
  "completed",
  "inProgress",
  "notStarted",
  "stopped",
  "pagesRead",
] as const;

export const EMPTY_PUBLIC_LIBRARY: PublicLibraryCounts = {
  totalBooks: 0,
  completed: 0,
  inProgress: 0,
  notStarted: 0,
  stopped: 0,
  pagesRead: 0,
};

/** Counts one reader's public books (archived ones too), as /public does. */
export function countPublicLibrary(
  books: {
    isPublic?: boolean;
    isArchived?: boolean;
    progress: number;
    pagesRead: number;
  }[]
): PublicLibraryCounts {
  const counts = { ...EMPTY_PUBLIC_LIBRARY };
  for (const book of books) {
    if (!book.isPublic) continue;
    counts.totalBooks += 1;
    counts.pagesRead += book.pagesRead;
    const status = getBookStatus(book.progress, book.isArchived);
    if (status === "finished") counts.completed += 1;
    else if (status === "reading") counts.inProgress += 1;
    else if (status === "stopped") counts.stopped += 1;
    else counts.notStarted += 1;
  }
  return counts;
}

export function samePublicLibrary(
  a: PublicLibraryCounts | undefined,
  b: PublicLibraryCounts | undefined
): boolean {
  if (!a || !b) return a === b;
  return FIELDS.every((field) => a[field] === b[field]);
}

/** `total` plus (`next` minus `previous`), field by field. */
export function applyPublicLibraryChange(
  total: PublicLibraryCounts,
  previous: PublicLibraryCounts,
  next: PublicLibraryCounts
): PublicLibraryCounts {
  const result = { ...EMPTY_PUBLIC_LIBRARY };
  for (const field of FIELDS) {
    result[field] = total[field] - previous[field] + next[field];
  }
  return result;
}

export function sumPublicLibrary(
  rows: (PublicLibraryCounts | undefined)[]
): PublicLibraryCounts {
  return rows.reduce<PublicLibraryCounts>(
    (total, row) =>
      row ? applyPublicLibraryChange(total, EMPTY_PUBLIC_LIBRARY, row) : total,
    { ...EMPTY_PUBLIC_LIBRARY }
  );
}

/** The shape getPublicBooksStats has always returned. */
export function toPublicBooksStats(counts: PublicLibraryCounts) {
  return {
    totalBooks: counts.totalBooks,
    completed: counts.completed,
    inProgress: counts.inProgress,
    notStarted: counts.notStarted,
    stopped: counts.stopped,
    totalPagesRead: counts.pagesRead,
  };
}
