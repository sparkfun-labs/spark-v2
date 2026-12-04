/*
 * Runs one collection on this computer and saves it to tracker/data/ (git-ignored), to look at the data
 * without touching the database. The hourly collection itself runs in the Worker (worker.ts).
 *
 *   node --env-file=tracker/.env.local tracker/collect.ts
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { collect } from './run.ts'

function need(name: string) {
  const v = process.env[name]
  if (!v) throw new Error(`${name} is missing from tracker/.env.local`)
  return v
}

const now = Date.now()
const projects = await collect({ resolved: need('RESOLVED_API_KEY'), x: need('TWITTERAPI_KEY') }, now)

const dir = new URL('./data/', import.meta.url)
await mkdir(dir, { recursive: true })
const file = new URL(`snapshot-${new Date(now).toISOString().slice(0, 10)}.json`, dir)
await writeFile(file, JSON.stringify({ takenAt: new Date(now).toISOString(), projects }, null, 2))

for (const p of projects) {
  const f = p.finance
  console.log(
    `${p.ticker.padEnd(6)} price ${f.price?.toFixed(3) ?? 'n/a'}  NAV ${f.treasury.nav ? Math.round(f.treasury.nav).toLocaleString('en-US') : 'n/a'}  ` +
      `votes ${f.proposals.length}  posts ${p.posts.length}`,
  )
}
console.log(`Saved ${file.pathname}`)
