"use client";

import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";

/**
 * Saves new page targets for a book's unread days in one mutation, instead
 * of one updateSession per day. The cached sessions update right away so the
 * plan doesn't flicker while the mutation runs.
 */
export function useReplanDays(bookId: Id<"books">) {
  const queryClient = useQueryClient();
  const replanDaysMutation = useConvexMutation(api.readingSessions.replanDays);

  return useCallback(
    async (plannedPagesByDate: Map<string, number>) => {
      if (plannedPagesByDate.size === 0) return;

      queryClient.setQueryData<Doc<"readingSessions">[] | undefined>(
        convexQuery(api.readingSessions.getSessionsForBook, { bookId })
          .queryKey,
        (old) =>
          old?.map((session) => {
            const plannedPages = plannedPagesByDate.get(session.date);
            if (plannedPages === undefined || session.isRead || session.isMissed) {
              return session;
            }
            return { ...session, plannedPages };
          })
      );

      await replanDaysMutation({
        bookId,
        days: Array.from(plannedPagesByDate, ([date, plannedPages]) => ({
          date,
          plannedPages,
        })),
      });
    },
    [bookId, queryClient, replanDaysMutation]
  );
}
