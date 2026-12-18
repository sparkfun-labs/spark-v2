/**
 * Wrapped usage, kept in the D1 database bound as WRAPPED_DB: one row per wallet that asked for its Wrapped, and one
 * row per tracked click. Without the binding (local dev, a preview without it) nothing is recorded and nothing fails.
 * No route here: this module exports no request handler.
 */

/** The part of D1 used here (the project carries no Workers types) */
interface D1Statement {
  bind(...values: unknown[]): D1Statement
  run(): Promise<unknown>
}
export interface D1 {
  prepare(sql: string): D1Statement
  batch(statements: D1Statement[]): Promise<unknown>
}
export interface StatsEnv {
  WRAPPED_DB?: D1
}

/** Created on first use, so binding an empty database is the whole setup */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS wrapped_wallets (
    wallet TEXT PRIMARY KEY,
    first_seen INTEGER NOT NULL,
    last_seen INTEGER NOT NULL,
    views INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS wrapped_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event TEXT NOT NULL,
    wallet TEXT,
    at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS wrapped_events_event_at ON wrapped_events (event, at)',
  'CREATE INDEX IF NOT EXISTS wrapped_wallets_first_seen ON wrapped_wallets (first_seen)',
]

/** Clicks worth counting; anything else sent to /api/track is refused. Keep in step with src/lib/track.ts */
export const EVENTS = new Set([
  'story_end', // reached the last slide
  'slide_copy', // "Copy image" on a slide
  'card_share', // "Share on X" on the card
  'card_copy',
  'card_download',
  'surprise_open',
  'surprise_end', // watched the surprise to its last scene
  'surprise_telegram',
  'surprise_x',
])

let ready: Promise<unknown> | null = null
const ensure = (db: D1) =>
  (ready ??= db.batch(SCHEMA.map((sql) => db.prepare(sql))).catch((e) => {
    ready = null
    throw e
  }))

const now = () => Math.floor(Date.now() / 1000)

/** A wallet asked for its Wrapped: first time, or one more view */
export async function recordWallet(env: StatsEnv, wallet: string) {
  const db = env.WRAPPED_DB
  if (!db) return
  await ensure(db)
  await db
    .prepare(
      `INSERT INTO wrapped_wallets (wallet, first_seen, last_seen, views) VALUES (?1, ?2, ?2, 1)
       ON CONFLICT (wallet) DO UPDATE SET last_seen = excluded.last_seen, views = views + 1`,
    )
    .bind(wallet, now())
    .run()
}

export async function recordEvent(env: StatsEnv, event: string, wallet: string | null) {
  const db = env.WRAPPED_DB
  if (!db) return
  await ensure(db)
  await db.prepare('INSERT INTO wrapped_events (event, wallet, at) VALUES (?1, ?2, ?3)').bind(event, wallet, now()).run()
}
