# Spark tracker (V3)

Follows the projects an investor holds and sums up their week: a rich app, rare notifications.
Kept apart from the site: nothing here is built or deployed with it. Everything runs on Cloudflare, on the same account as the site.

## Where it stands

| Step | State |
|---|---|
| 1. Database and secrets | D1 database `spark-tracker`, schema in `db/schema.sql`; secrets set on the Worker |
| 2. Collection of 01Resolved and X on the 4 projects | Worker `spark-tracker`, every hour |
| 3. A first weekly report, read by Mathis | `reports/2026-12-04.md`, written by hand from the collection |
| 4. Telegram, Grok, Helius | Later. Telegram needs an always-on client, so it runs outside Cloudflare |
| 5. Web interface, then notifications | Later |

## Commands

From the repo root:

```bash
npx wrangler deploy -c tracker/wrangler.toml
```

```bash
npx wrangler d1 execute spark-tracker --remote -c tracker/wrangler.toml --command "select project, taken_at, price_usd, nav_usd from finance_snapshots order by id desc limit 8"
```

```bash
npx wrangler tail spark-tracker
```

To try the Worker locally, put the keys in `tracker/.dev.vars` (git-ignored), then run `npx wrangler dev -c tracker/wrangler.toml --test-scheduled` and open `/__scheduled`.

To look at one collection without the database, put the keys in `tracker/.env.local` (git-ignored) and run `node --env-file=tracker/.env.local tracker/collect.ts`. It writes `tracker/data/snapshot-<date>.json`.

## Files

- `projects.ts`: the projects followed (slug, mint, X and Telegram accounts, team accounts to fill in).
- `sources/resolved.ts`: treasury, NAV, votes, holders, revenue and unlocks from 01Resolved.
- `sources/x.ts`: the last week of posts from each account, through twitterapi.io.
- `run.ts`: one collection of every source for every project.
- `worker.ts`: the hourly run, writing to D1 (`finance_snapshots`, `raw_items`).
- `collect.ts`: the same collection run locally, saved to a file.

## Known limits

- A Worker run on the free plan allows about 50 outgoing requests; the 4 projects use about 28. Following the 21 projects needs the paid plan or a split run.
- `/v1/dao/movements` is not in our 01Resolved plan (403), so a treasury change shows without its cause.
- 01Resolved has no price history: 7-day price trends come from the hourly snapshots, so they appear after a week of runs.
- The 01Resolved key expires on 31/12/2026.
