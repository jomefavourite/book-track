"use client";

import { useEffect, useState } from "react";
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
  return {
    /**
     * Convex knows whether the caller is signed in, either way. Use for
     * queries that also work signed out but answer differently for the
     * owner or a member (public books, profiles, communities).
     */
    authResolved: !isLoading || clerkFailed,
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
