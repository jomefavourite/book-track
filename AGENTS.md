<!-- BEGIN:nextjs-agent-rules -->
 
# Next.js: ALWAYS read docs before coding
 
Before any Next.js work, find and read the relevant doc in `node_modules/next/dist/docs/`. Your training data is outdated — the docs are the source of truth.
 
<!-- END:nextjs-agent-rules -->

## Sitemap

Whenever you add, rename or remove a page route, update `lib/siteMap.ts`. It feeds both the human-readable `/sitemap` page and `sitemap.xml`. Mark pages that need sign-in with `requiresSignIn` so they stay out of `sitemap.xml`.

## UI verification

When making UI changes, check both light mode and dark mode before considering the work complete.

## Keep hosting costs down

Convex bills Database I/O and storage past the plan's included amounts, so treat every change as a cost decision. Prefer the cheaper design whenever it gives the same result, and say what a change does to reads and writes.

- **Read only what you use.** Query by an index that narrows to the rows you need (for example `readingSessions.by_user_and_read` for logged days only). Never `.collect()` a whole table or every session of every book to compute a number.
- **Every row a query reads can re-run it.** Convex re-runs a query whenever any row in its read set changes, for everyone watching it. Keep public and shared queries (Discover, landing, leaderboard) off fast-changing tables like `readingSessions`.
- **Use the caches instead of recomputing.** Per-book progress lives in `bookStats` and per-reader totals in `readerStats`, both kept fresh by `convex/readerStats.ts`. If you add a way to change reading data or a book's totals, call `scheduleReaderStatsRefresh`, but only when something that counts toward stats changed.
- **Batch writes.** One mutation for many rows (like `replanDays` or `setDaysStatus`), not one mutation per row from the client. Don't schedule work per row.
- **Don't write unchanged rows.** Compare before you patch; a no-op write still re-runs every query that read the row.
- **Paginate or `take()` lists**, and pass a limit when a page only shows a few items.
- **Check the cost when verifying.** For Convex changes, compare query results before and after on the dev deployment, and count which functions one user action runs (`npx convex logs --success`).
- New caches or counts need a backfill after deploy; say so in the PR and run it.
