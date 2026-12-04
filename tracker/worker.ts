/*
 * The hourly collection, as a Cloudflare Worker with a Cron Trigger (see wrangler.toml).
 * Each run saves one finance snapshot per project and the new X posts; posts already stored are skipped.
 */

import { PROJECTS } from './projects.ts'
import { collect } from './run.ts'

// The few D1 types used here, to avoid a dependency on @cloudflare/workers-types
type Statement = { bind(...values: unknown[]): Statement }
type D1 = { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<{ meta: { changes: number } }[]> }
type Env = { DB: D1; RESOLVED_API_KEY: string; TWITTERAPI_KEY: string }

async function run(env: Env) {
  const now = Date.now()
  const projects = await collect({ resolved: env.RESOLVED_API_KEY, x: env.TWITTERAPI_KEY }, now)
  const takenAt = new Date(now).toISOString()

  // Upserts first, then snapshots, then posts: the post results are the tail of the batch
  const upserts: Statement[] = PROJECTS.map((p) =>
    env.DB.prepare(
      `insert into projects (slug, name, ticker, mint, x_account, team_accounts, telegram) values (?, ?, ?, ?, ?, ?, ?)
       on conflict (slug) do update set name = excluded.name, ticker = excluded.ticker, mint = excluded.mint,
         x_account = excluded.x_account, team_accounts = excluded.team_accounts, telegram = excluded.telegram`,
    ).bind(p.slug, p.name, p.ticker, p.mint, p.x, JSON.stringify(p.team), p.telegram),
  )

  const snapshots: Statement[] = []
  const posts: Statement[] = []
  for (const p of projects) {
    const f = p.finance
    snapshots.push(
      env.DB.prepare(
        `insert into finance_snapshots (project, taken_at, price_usd, nav_usd, nav_per_share, price_to_nav_pct, holders, top5_pct,
           runway_min_months, runway_max_months, data) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        p.slug,
        takenAt,
        f.price,
        f.treasury.nav,
        f.treasury.navPerShare,
        f.treasury.priceToNavPct,
        f.holders?.total ?? null,
        f.holders?.top5Pct ?? null,
        f.treasury.runwayMonths?.min ?? null,
        f.treasury.runwayMonths?.max ?? null,
        JSON.stringify(f),
      ),
    )
    for (const post of p.posts) {
      posts.push(
        env.DB.prepare(
          `insert into raw_items (project, source, external_id, url, author, posted_at, text, payload) values (?, ?, ?, ?, ?, ?, ?, ?)
           on conflict (source, external_id) do nothing`,
        ).bind(p.slug, post.team ? 'x_team' : 'x', post.id, post.url, post.account, post.at, post.text, JSON.stringify(post)),
      )
    }
  }

  const results = await env.DB.batch([...upserts, ...snapshots, ...posts])
  const newPosts = results.slice(upserts.length + snapshots.length).reduce((n, r) => n + r.meta.changes, 0)
  console.log(`Collected ${projects.length} projects, ${newPosts} new posts`)
}

export default {
  async scheduled(_controller: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(run(env))
  },
}
