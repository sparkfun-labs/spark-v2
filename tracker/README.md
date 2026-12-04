# Spark tracker (V3)

Follows the projects an investor holds and sums up their week: a rich app, rare notifications.
Kept apart from the site: nothing here is built or deployed with it.

## Where it stands

| Step | State |
|---|---|
| 1. Supabase and environment variables | Schema ready in `supabase/schema.sql`; project to create |
| 2. Collection of 01Resolved and X on the 4 projects | Done, writes to `data/` until Supabase exists |
| 3. A first weekly report, read by Mathis | `reports/2026-12-04.md`, written by hand from the collection |
| 4. Telegram, Grok, Helius | Later |
| 5. Web interface, then notifications | Later |

## Run a collection

Put the keys in `tracker/.env.local` (git-ignored): `RESOLVED_API_KEY`, `TWITTERAPI_KEY`, `HELIUS_RPC_URL`. Then:

```bash
node --env-file=tracker/.env.local tracker/collect.ts
```

The snapshot lands in `tracker/data/snapshot-<date>.json`.

## Files

- `projects.ts`: the projects followed (slug, mint, X and Telegram accounts, team accounts to fill in).
- `sources/resolved.ts`: treasury, NAV, votes, holders, revenue and unlocks from 01Resolved.
- `sources/x.ts`: the last week of posts from each account, through twitterapi.io.
- `collect.ts`: runs every source for every project and saves the snapshot.

## Known limits

- `/v1/dao/movements` is not in our 01Resolved plan (403), so a treasury change shows without its cause.
- 01Resolved has no price history: 7-day price trends need the hourly snapshots in Supabase.
- The 01Resolved key expires on 31/12/2026.
