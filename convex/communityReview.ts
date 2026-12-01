import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";

/**
 * Community review: every new community starts "pending" (visible only to its
 * owner) until a BookTrackr admin approves it.
 *
 * The admin is told by email (Resend). Each email links to a one-click review
 * page served by convex/http.ts, guarded by a per-community secret token.
 * Admins can also review from the Convex dashboard with `setReviewStatus`.
 *
 * Environment variables (Convex dashboard → Settings → Environment Variables):
 * - RESEND_API_KEY          required to send email; without it the review link is only logged
 * - COMMUNITY_REVIEW_EMAIL  who reviews new communities (default hello@booktrackr.app)
 * - EMAIL_FROM              sender on a Resend-verified domain (default "BookTrackr <hello@booktrackr.app>")
 * - SITE_URL                public app URL used in links (default https://www.booktrackr.app)
 */

const DEFAULT_REVIEW_EMAIL = "hello@booktrackr.app";

function reviewerEmail() {
  return process.env.COMMUNITY_REVIEW_EMAIL || DEFAULT_REVIEW_EMAIL;
}
const DEFAULT_EMAIL_FROM = "BookTrackr <hello@booktrackr.app>";
const DEFAULT_SITE_URL = "https://www.booktrackr.app";

export {
  MAX_CREATION_REASON_LENGTH,
  MIN_CREATION_REASON_LENGTH,
} from "../lib/communityLimits";
/** Caps how many communities one person can have waiting, so the inbox can't be flooded */
export const MAX_PENDING_COMMUNITIES_PER_OWNER = 3;

export function siteUrl() {
  return (process.env.SITE_URL || DEFAULT_SITE_URL).replace(/\/$/, "");
}

export function generateReviewToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendEmail(options: {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn(
      `[email] RESEND_API_KEY is not set; skipped "${options.subject}" to ${options.to}.\n${options.text}`
    );
    return false;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || DEFAULT_EMAIL_FROM,
      to: [options.to],
      subject: options.subject,
      html: options.html,
      text: options.text,
      ...(options.replyTo ? { reply_to: options.replyTo } : {}),
    }),
  });
  if (!response.ok) {
    console.error(
      `[email] Resend rejected "${options.subject}": ${response.status} ${await response.text()}`
    );
    return false;
  }
  return true;
}

function reviewPageUrl(token: string) {
  const convexSiteUrl = process.env.CONVEX_SITE_URL;
  return `${convexSiteUrl}/community-review?token=${encodeURIComponent(token)}`;
}

export const getCommunityForEmail = internalQuery({
  args: { communityId: v.id("communities") },
  handler: async (ctx, args) => {
    const community = await ctx.db.get(args.communityId);
    if (!community) return null;
    const owner = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", community.ownerClerkId))
      .unique();
    return {
      community,
      ownerEmail: owner?.email,
      ownerSlug: owner?.slug,
    };
  },
});

/** Emails the reviewer that a community was created. Scheduled from createCommunity. */
export const notifyReviewerOfNewCommunity = internalAction({
  args: { communityId: v.id("communities") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const data = await ctx.runQuery(
      internal.communityReview.getCommunityForEmail,
      { communityId: args.communityId }
    );
    if (!data) return null;
    const { community, ownerEmail, ownerSlug } = data;
    // Already reviewed (e.g. from the dashboard) before this ran: nothing to ask.
    if (community.reviewStatus !== "pending" || !community.reviewToken) {
      return null;
    }
    const to = reviewerEmail();
    const reviewUrl = reviewPageUrl(community.reviewToken);
    const ownerProfileUrl = ownerSlug ? `${siteUrl()}/user/${ownerSlug}` : undefined;

    const rows: Array<[string, string | undefined]> = [
      ["Name", community.name],
      ["Why", community.creationReason],
      ["Description", community.description],
      ["Visibility", community.visibility],
      ["Created by", community.ownerName],
      ["Creator email", ownerEmail],
      ["Creator profile", ownerProfileUrl],
      ["Website", community.websiteUrl],
      ["Instagram", community.instagramUrl],
      ["TikTok", community.tiktokUrl],
    ];
    const filled = rows.filter((row): row is [string, string] => !!row[1]);

    const subject = `Review new community: ${community.name}`;
    const intro =
      "A new community is waiting for your review. Only its creator can see it until you approve it.";

    const html = `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;color:#111827">
  <h2 style="margin:0 0 8px">${escapeHtml(subject)}</h2>
  <p style="margin:0 0 16px;color:#4b5563">${escapeHtml(intro)}</p>
  <table style="border-collapse:collapse;width:100%">
    ${filled
      .map(
        ([label, value]) => `<tr>
      <td style="padding:6px 12px 6px 0;vertical-align:top;color:#6b7280;white-space:nowrap">${escapeHtml(label)}</td>
      <td style="padding:6px 0;white-space:pre-wrap">${escapeHtml(value)}</td>
    </tr>`
      )
      .join("")}
  </table>
  ${
    reviewUrl
      ? `<p style="margin:24px 0"><a href="${escapeHtml(reviewUrl)}" style="background:#111827;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">Review community</a></p>
  <p style="margin:0;color:#6b7280;font-size:12px">The link opens a page where you approve or decline. Opening it alone changes nothing.</p>`
      : ""
  }
</div>`;
    const text = [
      subject,
      "",
      intro,
      "",
      ...filled.map(([label, value]) => `${label}: ${value}`),
      ...(reviewUrl ? ["", `Review: ${reviewUrl}`] : []),
    ].join("\n");

    await sendEmail({ to, subject, html, text, replyTo: ownerEmail });
    return null;
  },
});

/** Tells the owner their community was approved or declined (email + push). */
export const notifyOwnerOfReview = internalAction({
  args: { communityId: v.id("communities") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const data = await ctx.runQuery(
      internal.communityReview.getCommunityForEmail,
      { communityId: args.communityId }
    );
    if (!data?.ownerEmail) return null;
    const { community, ownerEmail } = data;
    const approved = community.reviewStatus === "approved";
    const communityUrl = `${siteUrl()}/communities/${community.slug}`;
    const subject = approved
      ? `${community.name} is live on BookTrackr`
      : `Update on ${community.name}`;
    const lines = approved
      ? [
          `Good news: ${community.name} has been approved.`,
          "It now shows on the Communities page and your invite links work.",
        ]
      : [
          `We couldn't approve ${community.name} this time.`,
          ...(community.reviewNote ? [`Note from the team: ${community.reviewNote}`] : []),
          `Reply to this email or write to ${reviewerEmail()} if you have questions.`,
        ];
    const html = `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;color:#111827">
  ${lines.map((line) => `<p style="white-space:pre-wrap">${escapeHtml(line)}</p>`).join("")}
  <p><a href="${escapeHtml(communityUrl)}">Open ${escapeHtml(community.name)}</a></p>
</div>`;
    await sendEmail({
      to: ownerEmail,
      subject,
      html,
      text: [...lines, "", communityUrl].join("\n"),
      replyTo: reviewerEmail(),
    });
    return null;
  },
});

async function applyReview(
  ctx: MutationCtx,
  community: Doc<"communities">,
  decision: "approve" | "reject",
  note: string | undefined
) {
  const now = Date.now();
  const trimmedNote = note?.trim() || undefined;
  await ctx.db.patch(community._id, {
    reviewStatus: decision === "approve" ? "approved" : "rejected",
    reviewNote: decision === "reject" ? trimmedNote : undefined,
    reviewToken: undefined,
    reviewedAt: now,
    updatedAt: now,
  });

  await ctx.scheduler.runAfter(0, internal.communityReview.notifyOwnerOfReview, {
    communityId: community._id,
  });

  const owner = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", community.ownerClerkId))
    .unique();
  if (owner) {
    const subscriptions = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_user", (q) => q.eq("userId", owner._id))
      .collect();
    for (const subscription of subscriptions) {
      await ctx.scheduler.runAfter(0, internal.remindersSend.sendPushPayload, {
        endpoint: subscription.endpoint,
        p256dh: subscription.p256dh,
        auth: subscription.auth,
        title:
          decision === "approve" ? "Community approved" : "Community not approved",
        body:
          decision === "approve"
            ? `${community.name} is now live. Invite your readers!`
            : `${community.name} wasn't approved. Open it for details.`,
        url: `/communities/${community.slug}`,
        tag: `community-review-${community._id}`,
      });
    }
  }
}

/** Loads the community a review link points at. Used by the HTTP review page. */
export const getByReviewToken = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    if (!args.token) return null;
    const community = await ctx.db
      .query("communities")
      .withIndex("by_review_token", (q) => q.eq("reviewToken", args.token))
      .unique();
    if (!community || community.reviewStatus !== "pending") return null;
    return community;
  },
});

/** Approves or declines via the emailed review link. */
export const reviewByToken = internalMutation({
  args: {
    token: v.string(),
    decision: v.union(v.literal("approve"), v.literal("reject")),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (!args.token) return null;
    const community = await ctx.db
      .query("communities")
      .withIndex("by_review_token", (q) => q.eq("reviewToken", args.token))
      .unique();
    if (!community || community.reviewStatus !== "pending") return null;
    await applyReview(ctx, community, args.decision, args.note);
    return { name: community.name, slug: community.slug };
  },
});

/**
 * Review from the Convex dashboard or CLI, e.g.
 * npx convex run communityReview:setReviewStatus '{"slug":"my-club","decision":"approve"}'
 */
export const setReviewStatus = internalMutation({
  args: {
    slug: v.string(),
    decision: v.union(v.literal("approve"), v.literal("reject")),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const community = await ctx.db
      .query("communities")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();
    if (!community) throw new Error(`No community with slug "${args.slug}"`);
    await applyReview(ctx, community, args.decision, args.note);
    return { slug: community.slug, decision: args.decision };
  },
});

/** Lists communities waiting for review (dashboard/CLI helper). */
export const listPending = internalQuery({
  args: {},
  handler: async (ctx) => {
    const communities = await ctx.db.query("communities").collect();
    return communities
      .filter((c) => c.reviewStatus === "pending" && c.isArchived !== true)
      .map((c) => ({
        slug: c.slug,
        name: c.name,
        ownerName: c.ownerName,
        creationReason: c.creationReason,
        createdAt: new Date(c.createdAt).toISOString(),
      }));
  },
});

/**
 * Puts a community (back) into review and re-sends the reviewer email, e.g.
 * after a declined creator follows up. Members-only until reviewed again.
 * npx convex run communityReview:reopenReview '{"slug":"my-club"}'
 */
export const reopenReview = internalMutation({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const community = await ctx.db
      .query("communities")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();
    if (!community) throw new Error(`No community with slug "${args.slug}"`);
    await ctx.db.patch(community._id, {
      reviewStatus: "pending",
      reviewToken: generateReviewToken(),
      reviewNote: undefined,
      reviewedAt: undefined,
      updatedAt: Date.now(),
    });
    await ctx.scheduler.runAfter(
      0,
      internal.communityReview.notifyReviewerOfNewCommunity,
      { communityId: community._id }
    );
    return { slug: community.slug, reviewStatus: "pending" as const };
  },
});
