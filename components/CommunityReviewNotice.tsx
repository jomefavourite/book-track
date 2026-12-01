import { Clock, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type CommunityReviewStatus = "pending" | "approved" | "rejected";

export const COMMUNITY_REVIEW_EMAIL = "hello@booktrackr.app";

/**
 * Tells a community's owner/admins that it's awaiting review or was declined.
 * Renders nothing for approved communities.
 */
export function CommunityReviewNotice({
  reviewStatus,
  reviewNote,
  className,
}: {
  reviewStatus?: CommunityReviewStatus;
  reviewNote?: string;
  className?: string;
}) {
  if (!reviewStatus || reviewStatus === "approved") return null;

  if (reviewStatus === "rejected") {
    return (
      <div
        role="status"
        className={cn(
          "flex gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm",
          className
        )}
      >
        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold text-foreground">
            This community wasn&apos;t approved
          </p>
          {reviewNote && (
            <p className="whitespace-pre-wrap text-foreground/90">
              &ldquo;{reviewNote}&rdquo;
            </p>
          )}
          <p className="text-muted-foreground">
            Only you can see it. Questions? Write to{" "}
            <a
              href={`mailto:${COMMUNITY_REVIEW_EMAIL}`}
              className="font-medium text-foreground underline underline-offset-2"
            >
              {COMMUNITY_REVIEW_EMAIL}
            </a>
            .
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      className={cn(
        "flex gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm",
        className
      )}
    >
      <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="min-w-0 space-y-1">
        <p className="font-semibold text-foreground">
          Your community is under review
        </p>
        <p className="text-muted-foreground">
          Only you can see it for now. Keep setting it up: add books, a logo and
          a schedule. Once it&apos;s approved it shows on the Communities page
          and your invite links start working. We&apos;ll email you when
          it&apos;s reviewed.
        </p>
      </div>
    </div>
  );
}

/** Small pill for community cards. */
export function CommunityReviewBadge({
  reviewStatus,
}: {
  reviewStatus?: CommunityReviewStatus;
}) {
  if (!reviewStatus || reviewStatus === "approved") return null;
  return reviewStatus === "pending" ? (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
      <Clock className="h-3 w-3" />
      In review
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
      <XCircle className="h-3 w-3" />
      Not approved
    </span>
  );
}
