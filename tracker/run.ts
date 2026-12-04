/** One collection of every source for every project, shared by the hourly Worker and the local script */

import { PROJECTS, type Project } from './projects.ts'
import { readResolved, type ResolvedSnapshot } from './sources/resolved.ts'
import { readAccount, type Post } from './sources/x.ts'

const DAY = 86_400_000

export type Keys = { resolved: string; x: string }
export type Collected = Project & { finance: ResolvedSnapshot; posts: (Post & { team: boolean })[] }

/**
 * Projects run one after the other: a Worker run allows about 50 outgoing requests on the free plan,
 * and a project takes 7 (6 from 01Resolved, 1 per X account), plus retries when 01Resolved says 429.
 */
export async function collect(keys: Keys, now = Date.now(), lookbackDays = 7): Promise<Collected[]> {
  const since = now - lookbackDays * DAY
  const out: Collected[] = []
  for (const p of PROJECTS) {
    const [finance, own, ...team] = await Promise.all([
      readResolved(keys.resolved, p.slug, now),
      readAccount(keys.x, p.x, since),
      ...p.team.map((a) => readAccount(keys.x, a, since)),
    ])
    const posts = [...own.map((x) => ({ ...x, team: false })), ...team.flat().map((x) => ({ ...x, team: true }))]
    out.push({ ...p, finance, posts: posts.sort((a, b) => b.at.localeCompare(a.at)) })
  }
  return out
}
