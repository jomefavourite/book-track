export type BookStatus = "reading" | "finished" | "not-started" | "stopped";

/**
 * Where a book stands. Archiving an unfinished book means the reader put it
 * down, so it is "stopped" rather than reading or not started. A finished
 * book stays "finished" when archived.
 */
export function getBookStatus(
  progress: number,
  isArchived: boolean | undefined
): BookStatus {
  if (progress >= 100) return "finished";
  if (isArchived === true) return "stopped";
  if (progress > 0) return "reading";
  return "not-started";
}
