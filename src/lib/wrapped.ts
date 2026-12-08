import type { Wrapped, WrappedMove, WrappedTrade } from '../../functions/api/wrapped'

export type { Wrapped, WrappedMove, WrappedTrade }

export const WRAPPED_YEAR = 2026

export const isSolanaAddress = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s.trim())

const memo = new Map<string, Promise<Wrapped>>()

/** One request per wallet per visit: going back and forth between slides or pages never refetches */
export function fetchWrapped(wallet: string): Promise<Wrapped> {
  const running = memo.get(wallet)
  if (running) return running
  const promise = fetch('/api/wrapped', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ wallet }),
  }).then(async (res) => {
    const body = await res.json().catch(() => null)
    if (!res.ok || !body?.solana) throw new Error(body?.error ?? 'Could not read this wallet right now. Try again in a minute.')
    return body as Wrapped
  })
  promise.catch(() => memo.delete(wallet))
  memo.set(wallet, promise)
  return promise
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const formatDay = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })

/** Figures read from the activity calendar */
export function calendarStats(days: Record<string, number>) {
  const entries = Object.entries(days).sort(([a], [b]) => a.localeCompare(b))
  const months = Array(12).fill(0) as number[]
  for (const [d, n] of entries) months[Number(d.slice(5, 7)) - 1] += n

  let busiest: { day: string; count: number } | null = null
  for (const [d, n] of entries) if (!busiest || n > busiest.count) busiest = { day: d, count: n }

  // Longest run of consecutive active days, and when it started and ended
  let streak = 0
  let streakFrom: string | null = null
  let streakTo: string | null = null
  let run = 0
  let runFrom = ''
  let prev = 0
  for (const [d] of entries) {
    const t = Date.parse(`${d}T00:00:00Z`)
    if (t - prev === 86_400_000) run++
    else {
      run = 1
      runFrom = d
    }
    if (run > streak) {
      streak = run
      streakFrom = runFrom
      streakTo = d
    }
    prev = t
  }

  const top = months.indexOf(Math.max(...months))
  return {
    activeDays: entries.length,
    busiest,
    streak,
    streakFrom,
    streakTo,
    months,
    topMonth: months[top] > 0 ? { name: MONTHS[top], count: months[top] } : null,
  }
}

export type Persona = { title: string; line: string }

/** The title shown on the share card, from the most telling trait of the year */
export function persona(w: Wrapped): Persona {
  const s = w.solana
  const o = w.ownership
  const activeDays = Object.keys(s.days).length
  const defi = s.apps.filter((a) => ['Kamino', 'Drift', 'marginfi', 'Jupiter Perps'].includes(a.name)).reduce((n, a) => n + a.count, 0)

  if (o && o.trades >= 10) return { title: 'The Futarchist', line: 'You traded the decisions, not just the tokens.' }
  if (o && o.icos.length >= 3) return { title: 'The Early Believer', line: 'You backed ideas before they had a chart.' }
  if (s.pumpTokens >= 20) return { title: 'The Trencher', line: 'Fresh coins, every day. No fear.' }
  if (s.swaps >= 300) return { title: 'The Trader', line: 'Jupiter knows you by name.' }
  if (s.nfts >= 10) return { title: 'The Collector', line: 'Your wallet is a gallery.' }
  if (defi >= 20) return { title: 'The Yield Farmer', line: 'Your money worked harder than you.' }
  if (activeDays >= 150) return { title: 'The Daily Driver', line: 'Solana is your daily habit.' }
  if (o) return { title: 'The Owner', line: 'You own a piece of what you use.' }
  if (s.transactions > 0 && s.transactions < 40) return { title: 'The Diamond Hand', line: 'Few moves, all of them on purpose.' }
  return { title: 'The Explorer', line: 'A bit of everything, everywhere on Solana.' }
}

export const multiple = (value: number, invested: number) => (invested > 0 ? value / invested : 0)
