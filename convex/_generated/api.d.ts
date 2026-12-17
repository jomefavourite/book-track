/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as authHelpers from "../authHelpers.js";
import type * as bookNotes from "../bookNotes.js";
import type * as bookProgress from "../bookProgress.js";
import type * as bookStatsCache from "../bookStatsCache.js";
import type * as bookWords from "../bookWords.js";
import type * as books from "../books.js";
import type * as communities from "../communities.js";
import type * as communityBookRules from "../communityBookRules.js";
import type * as communityDayLabels from "../communityDayLabels.js";
import type * as communityNotifications from "../communityNotifications.js";
import type * as communityReview from "../communityReview.js";
import type * as communityRules from "../communityRules.js";
import type * as communitySchedule from "../communitySchedule.js";
import type * as crons from "../crons.js";
import type * as dateUtils from "../dateUtils.js";
import type * as dayBehavior from "../dayBehavior.js";
import type * as http from "../http.js";
import type * as leaderboard from "../leaderboard.js";
import type * as publicLibrary from "../publicLibrary.js";
import type * as readerStats from "../readerStats.js";
import type * as readingPlans from "../readingPlans.js";
import type * as readingSessions from "../readingSessions.js";
import type * as reminders from "../reminders.js";
import type * as remindersSend from "../remindersSend.js";
import type * as resetUndo from "../resetUndo.js";
import type * as userTags from "../userTags.js";
import type * as users from "../users.js";
import type * as wishlist from "../wishlist.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  authHelpers: typeof authHelpers;
  bookNotes: typeof bookNotes;
  bookProgress: typeof bookProgress;
  bookStatsCache: typeof bookStatsCache;
  bookWords: typeof bookWords;
  books: typeof books;
  communities: typeof communities;
  communityBookRules: typeof communityBookRules;
  communityDayLabels: typeof communityDayLabels;
  communityNotifications: typeof communityNotifications;
  communityReview: typeof communityReview;
  communityRules: typeof communityRules;
  communitySchedule: typeof communitySchedule;
  crons: typeof crons;
  dateUtils: typeof dateUtils;
  dayBehavior: typeof dayBehavior;
  http: typeof http;
  leaderboard: typeof leaderboard;
  publicLibrary: typeof publicLibrary;
  readerStats: typeof readerStats;
  readingPlans: typeof readingPlans;
  readingSessions: typeof readingSessions;
  reminders: typeof reminders;
  remindersSend: typeof remindersSend;
  resetUndo: typeof resetUndo;
  userTags: typeof userTags;
  users: typeof users;
  wishlist: typeof wishlist;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
