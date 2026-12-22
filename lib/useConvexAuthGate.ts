"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useClerk } from "@clerk/nextjs";
import { useConvexAuth } from "convex/react";

/**
 * When it is safe to start a Convex query that depends on who is signed in.
 *
 * Clerk can finish loading before Convex has the caller's token, and until
 * then Convex runs queries as if nobody is signed in. The Convex/TanStack
 * bridge subscribes as soon as a query is created (it ignores `enabled`), so a
 * query started in that gap first answers for a signed-out visitor: signed-in
 * pages flash "nothing here" (or an error), and pages that show owners or
 * members more flash the visitor's view. Pass "skip" as the query args until
 * the right flag below is true.
 */
export function useConvexAuthGate() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const clerkFailed = useClerkFailed();
  const signedOutCookie = useSignedOutCookie();
  return {
    /**
     * Convex knows whether the caller is signed in, either way. Use for
     * queries that also work signed out but answer differently for the
     * owner or a member (public books, profiles, communities).
     *
     * Visitors whose Clerk cookies say they are signed out don't wait for
     * Clerk to load: their answer is already the signed-out one.
     */
    authResolved: !isLoading || clerkFailed || signedOutCookie,
    /** Convex has the caller's token. Use for signed-in-only queries. */
    isAuthenticated,
  };
}

/**
 * True if Clerk failed to load (e.g. its script was blocked). Convex then
 * never leaves its loading state, so public pages would wait forever; treat
 * the visitor as signed out instead.
 */
function useClerkFailed() {
  const clerk = useClerk();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const onStatus = (status: string) => setFailed(status === "error");
    clerk.on("status", onStatus, { notify: true });
    return () => clerk.off("status", onStatus);
  }, [clerk]);
  return failed;
}

/**
 * True when Clerk's cookies show nobody is signed in, before Clerk loads.
 *
 * Same rule as Clerk's own server check: no session token and a client
 * timestamp (`__client_uat`, possibly with a suffix) of 0 or missing means
 * signed out. Any session cookie, or a non-zero timestamp, means the visitor
 * may be signed in, so they keep waiting for Clerk and Convex.
 *
 * False on the server and during hydration, so the first client render
 * matches the server HTML.
 */
function useSignedOutCookie() {
  return useSyncExternalStore(
    subscribeToNothing,
    readSignedOutCookie,
    () => false
  );
}

function subscribeToNothing() {
  // Cookies have no change event. A later sign-in reaches us through Convex
  // auth instead (and re-renders read the cookie again).
  return () => {};
}

function readSignedOutCookie() {
  let clientUat = 0;
  for (const part of document.cookie.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    const name = rawName ?? "";
    if (name === "__session" || name.startsWith("__session_")) return false;
    if (name === "__client_uat" || name.startsWith("__client_uat_")) {
      clientUat = Math.max(clientUat, Number.parseInt(rest.join("="), 10) || 0);
    }
  }
  return clientUat === 0;
}
