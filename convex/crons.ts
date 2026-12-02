import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Safety net for leaderboard stats: recompute every reader once a day in case
// a change to their reading didn't schedule a refresh.
crons.daily(
  "refresh leaderboard stats",
  { hourUTC: 3, minuteUTC: 0 },
  internal.readerStats.refreshAllReaderStats,
  {}
);

export default crons;
