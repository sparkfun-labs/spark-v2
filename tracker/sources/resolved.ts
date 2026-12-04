/*
 * 01Resolved: the financial data of each ownership coin (NAV, treasury, governance, holders, unlocks).
 * Doc: https://01resolved.com/docs. Partner key, 600 requests a minute, expires 31/12/2026.
 * Not in our plan: /v1/dao/movements (403), so large treasury moves are read from the NAV chart instead.
 */

const BASE = 'https://api.01resolved.com'
const DAY = 86_400_000

/** A figure the API did not give stays null, so reports say "not available" rather than 0 */
const num = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v))

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// The API refuses bursts (429) well under its 600 a minute, so requests go a few at a time and retry
let running = 0
async function call(key: string, path: string) {
  while (running >= 4) await sleep(50)
  running++
  try {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(BASE + path, { headers: { 'x-api-key': key } })
      if (res.status !== 429 || attempt === 4) return res
      await sleep(500 * 2 ** attempt)
    }
  } finally {
    running--
  }
}

async function get<T>(key: string, path: string): Promise<T | null> {
  const res = await call(key, path)
  if (!res.ok) {
    console.warn(`01Resolved ${res.status} on ${path.split('?')[0]}`)
    return null
  }
  const body = (await res.json()) as { data: T }
  return body.data
}

type Overview = {
  nav: string
  navPerAdjustedShare: string
  spotPremiumDiscountToNav: string
  monthlyAllowance: string
  monthsOfRunway: { min: string; max: string } | null
  allowance: { drawnUsd: string; remainingUsd: string; nextRenewalAt: string } | null
}
type Point = { timestamp: string; value: string }
type Proposal = {
  title: string
  publicKey: string
  creationDate: string
  endDate: string
  status: string
  result: string | null
  totalTradeVolume: string
  totalUniqueTraders: number
  netPassVolumeTilt: string
}
type Revenue = { period: string; revenue: string }
type Unlocks = {
  pendingUnlocks: unknown[]
  milestoneBands: { label: string; priceTarget: string; tokenAmount: string; status: string }[]
  cliff: { cliffTimestamp: number; cliffPassed: boolean; icoPrice: number; tokenSymbol: string } | null
}

export type ResolvedSnapshot = Awaited<ReturnType<typeof readResolved>>

export async function readResolved(key: string, slug: string, now = Date.now()) {
  const q = `slug=${encodeURIComponent(slug)}`
  const [overview, chart, proposals, holders, revenues, unlocks] = await Promise.all([
    get<Overview>(key, `/v1/dao/treasury/overview?${q}`),
    get<Point[]>(key, `/v1/dao/treasury/chart?${q}`),
    get<Proposal[]>(key, `/v1/proposal?${q}`),
    call(key, `/v1/project-overview/token-holders?${q}&limit=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => b?.meta?.holderView ?? null),
    get<Revenue[]>(key, `/v1/dao/revenues?${q}`),
    get<Unlocks>(key, `/v1/project-overview/unlock-schedule?${q}`),
  ])

  // Treasury (NAV) now and 7 days ago, from the hourly chart
  const navAt = (t: number) => {
    if (!chart?.length) return null
    let best: Point | null = null
    for (const p of chart) if (Date.parse(p.timestamp) <= t) best = p
    return best ? num(best.value) : null
  }
  const nav = num(overview?.nav)
  const nav7d = navAt(now - 7 * DAY)

  const price = num(holders?.priceUsd)
  const navPerShare = num(overview?.navPerAdjustedShare)

  return {
    slug,
    readAt: new Date(now).toISOString(),
    price,
    treasury: {
      nav,
      nav7dAgo: nav7d,
      nav7dChangePct: nav !== null && nav7d ? ((nav - nav7d) / nav7d) * 100 : null,
      navPerShare,
      priceToNavPct: num(overview?.spotPremiumDiscountToNav),
      monthlyAllowance: num(overview?.monthlyAllowance),
      allowanceDrawn: num(overview?.allowance?.drawnUsd),
      allowanceRemaining: num(overview?.allowance?.remainingUsd),
      allowanceRenews: overview?.allowance?.nextRenewalAt ?? null,
      runwayMonths: overview?.monthsOfRunway ? { min: num(overview.monthsOfRunway.min), max: num(overview.monthsOfRunway.max) } : null,
    },
    holders: holders
      ? { total: num(holders.totalHolders), top5Pct: num(holders.top5Percentage), syncedAt: holders.holdersSyncedAt as string }
      : null,
    // Votes still open, and those that ended in the last 14 days. An "initiated" proposal whose end date passed never went live.
    proposals: (proposals ?? [])
      .filter((p) => (p.status === 'resolved' ? Date.parse(p.endDate) > now - 14 * DAY : Date.parse(p.endDate) > now))
      .map((p) => ({
        title: p.title,
        url: `https://solscan.io/account/${p.publicKey}`,
        status: p.status,
        result: p.result,
        opened: p.creationDate,
        ends: p.endDate,
        volume: num(p.totalTradeVolume),
        traders: p.totalUniqueTraders,
        passTiltPct: num(p.netPassVolumeTilt),
      })),
    lastProposal: proposals?.[0] ? { title: proposals[0].title, ended: proposals[0].endDate, result: proposals[0].result } : null,
    // Monthly revenue: an empty list means the project publishes none
    revenue: revenues?.length ? revenues.slice(-3).map((r) => ({ month: r.period.slice(0, 7), usd: num(r.revenue) })) : null,
    unlocks: unlocks
      ? {
          pending: unlocks.pendingUnlocks.length,
          cliff: unlocks.cliff ? new Date(unlocks.cliff.cliffTimestamp * 1000).toISOString().slice(0, 10) : null,
          cliffPassed: unlocks.cliff?.cliffPassed ?? null,
          icoPrice: unlocks.cliff?.icoPrice ?? null,
          nextBand: unlocks.milestoneBands.find((b) => b.status !== 'unlocked') ?? null,
        }
      : null,
  }
}
