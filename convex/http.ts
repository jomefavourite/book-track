import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { escapeHtml, siteUrl } from "./communityReview";

const http = httpRouter();

function page(title: string, body: string, status = 200) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; max-width: 560px; margin: 40px auto; padding: 0 16px; line-height: 1.5; }
  dt { font-size: 12px; text-transform: uppercase; letter-spacing: .04em; opacity: .6; margin-top: 14px; }
  dd { margin: 2px 0 0; white-space: pre-wrap; }
  textarea { width: 100%; min-height: 80px; box-sizing: border-box; font: inherit; padding: 8px; border-radius: 6px; border: 1px solid #9ca3af; }
  .actions { display: flex; gap: 12px; margin-top: 24px; flex-wrap: wrap; }
  button { font: inherit; font-weight: 600; padding: 10px 18px; border-radius: 6px; border: 0; cursor: pointer; }
  .approve { background: #15803d; color: #fff; }
  .reject { background: transparent; color: #b91c1c; border: 1px solid #b91c1c; }
  details { margin-top: 16px; }
</style>
</head>
<body>${body}</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

const notFound = () =>
  page(
    "Nothing to review",
    `<h1>Nothing to review</h1><p>This link has already been used, or the community no longer exists.</p>`,
    404
  );

/**
 * One-click review page linked from the admin email. GET only shows the
 * community (so link scanners in mail clients can't approve anything);
 * the buttons POST the decision.
 */
http.route({
  path: "/community-review",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const token = new URL(request.url).searchParams.get("token") ?? "";
    const community = await ctx.runQuery(
      internal.communityReview.getByReviewToken,
      { token }
    );
    if (!community) return notFound();

    const fields: Array<[string, string | undefined]> = [
      ["Why they're creating it", community.creationReason],
      ["Description", community.description],
      ["Visibility", community.visibility],
      ["Created by", community.ownerName],
      ["Website", community.websiteUrl],
      ["Instagram", community.instagramUrl],
      ["TikTok", community.tiktokUrl],
      ["Created", new Date(community.createdAt).toUTCString()],
    ];
    const list = fields
      .filter((field): field is [string, string] => !!field[1])
      .map(
        ([label, value]) =>
          `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`
      )
      .join("");
    const tokenInput = `<input type="hidden" name="token" value="${escapeHtml(token)}">`;

    return page(
      `Review ${community.name}`,
      `<h1>Review: ${escapeHtml(community.name)}</h1>
<dl>${list}</dl>
<form method="post" class="actions">
  ${tokenInput}
  <button class="approve" name="decision" value="approve">Approve</button>
</form>
<details>
  <summary>Decline…</summary>
  <form method="post">
    ${tokenInput}
    <p><label for="note">Note to the creator (optional, they will see it)</label></p>
    <textarea id="note" name="note" maxlength="500"></textarea>
    <div class="actions"><button class="reject" name="decision" value="reject">Decline community</button></div>
  </form>
</details>`
    );
  }),
});

http.route({
  path: "/community-review",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const form = await request.formData();
    const token = String(form.get("token") ?? "");
    const decision = form.get("decision");
    if (decision !== "approve" && decision !== "reject") {
      return page("Invalid request", "<h1>Invalid request</h1>", 400);
    }
    const note = String(form.get("note") ?? "").slice(0, 500);
    const result = await ctx.runMutation(
      internal.communityReview.reviewByToken,
      { token, decision, note: note || undefined }
    );
    if (!result) return notFound();

    const url = `${siteUrl()}/communities/${result.slug}`;
    return page(
      decision === "approve" ? "Community approved" : "Community declined",
      `<h1>${escapeHtml(result.name)} ${decision === "approve" ? "is approved" : "was declined"}</h1>
<p>The creator has been notified.</p>
<p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>`
    );
  }),
});

export default http;
