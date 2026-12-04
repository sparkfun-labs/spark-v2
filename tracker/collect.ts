/*
 * Reads every source for every project and writes one snapshot.
 * Until Supabase exists, the snapshot goes to tracker/data/ (git-ignored).
 *
 *   node --env-file=tracker/.env.local tracker/collect.ts
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { PROJECTS } from './projects.ts'
import { readResolved } from './sources/resolved.ts'
import { readAccount } from './sources/x.ts'

const DAY = 86_400_000

function need(name: string) {
  const v = process.env[name]
  if (!v) throw new Error(`${name} is missing from tracker/.env.local`)
  return v
}

const resolvedKey = need('RESOLVED_API_KEY')
const xKey = need('TWITTERAPI_KEY')
const now = Date.now()
const since = now - 7 * DAY

const projects = await Promise.all(
  PROJECTS.map(async (p) => {
    const [finance, ...accounts] = await Promise.all([
      readResolved(resolvedKey, p.slug, now),
      readAccount(xKey, p.x, since),
      ...p.team.map((a) => readAccount(xKey, a, since)),
    ])
    return { ...p, finance, posts: accounts.flat().sort((a, b) => b.at.localeCompare(a.at)) }
  }),
)

const day = new Date(now).toISOString().slice(0, 10)
const dir = new URL('./data/', import.meta.url)
await mkdir(dir, { recursive: true })
const file = new URL(`snapshot-${day}.json`, dir)
await writeFile(file, JSON.stringify({ takenAt: new Date(now).toISOString(), since: new Date(since).toISOString(), projects }, null, 2))

for (const p of projects) {
  const f = p.finance
  console.log(
    `${p.ticker.padEnd(6)} price ${f.price?.toFixed(3) ?? 'n/a'}  NAV ${f.treasury.nav ? Math.round(f.treasury.nav).toLocaleString('en-US') : 'n/a'}  ` +
      `votes ${f.proposals.length}  posts ${p.posts.length}`,
  )
}
console.log(`Saved ${file.pathname}`)
