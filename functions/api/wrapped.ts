/**
 * Cloudflare Pages Function: a wallet's Solana year, for the /wrapped page.
 * POST /api/wrapped  { "wallet": "<base58 address>" }
 *
 * Sources:
 * - Helius getTransactionsForAddress: every transaction of the year as signatures (activity calendar), then the
 *   most recent ones in full (fees, apps used, tokens moved). Both are capped so one wallet costs a bounded number
 *   of Helius calls; the answer says when the cap was reached.
 * - 01Resolved wallet analytics (secret RESOLVED_API_KEY, optional): ICOs joined, decision-market trading and
 *   ownership coins held. Without the key, or for a wallet with none of it, `ownership` is null.
 *
 * Each wallet's answer is kept in the edge cache for a few hours, so reloading or sharing it costs nothing.
 */

interface Env {
  HELIUS_RPC_URL: string
  RESOLVED_API_KEY?: string
  ALLOWED_ORIGINS?: string
}

export const YEAR = 2026
const FROM = Date.UTC(YEAR, 0, 1) / 1000
const TO = Date.UTC(YEAR + 1, 0, 1) / 1000 - 1

/** Signature pages of 1,000: the calendar covers up to 10,000 transactions */
const MAX_SIGNATURE_PAGES = 10
/** Full transaction pages of 100: apps, tokens and fees come from the 1,500 most recent transactions */
const MAX_FULL_PAGES = 15
const CACHE_SECONDS = 6 * 3600

/** Programs worth naming. Infrastructure (compute budget, token, system, memo) is not an app. */
const APPS: Record<string, string> = {
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: 'Jupiter',
  jupoNjAxXgZ4rjzxzPMP4oxduvQsQtZzyknqvzYNrNu: 'Jupiter',
  j1o2qRpjcyUwEvwtcfhEQefh773ZgjxcVRry7LDqg5X: 'Jupiter',
  DCA265Vj8a9CEuX1eb1LWRnDT7uK6q1xMipnNyatn23M: 'Jupiter',
  PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu: 'Jupiter Perps',
  '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8': 'Raydium',
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: 'Raydium',
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: 'Raydium',
  LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj: 'LaunchLab',
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: 'Orca',
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: 'Meteora',
  Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB: 'Meteora',
  cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG: 'Meteora',
  dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN: 'Meteora',
  '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P': 'Pump.fun',
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: 'PumpSwap',
  TSWAPaqyCSx2KABk68Shruf4rp7CxcNi8hAsbdwmHbN: 'Tensor',
  TCMPhJdwDryooaGtiocG1u3xcYbRpiJzb283XfCZsDp: 'Tensor',
  M2mx93ekt1fmXSVkTrUL9xVFHkmME8HTUi5Cyc5aF7K: 'Magic Eden',
  mmm3XBJg5gk8XJxEKBvdgptZz6SgK4tXvn36sodowMc: 'Magic Eden',
  dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH: 'Drift',
  KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD: 'Kamino',
  '6LtLpnUFNByNXLyCoK9wA2MykKAmQNZKBdY8s47dehDc': 'Kamino',
  MFv2hWf31Z9kbCa1snEPYctwafyhdvnV7FZnsebVacA: 'marginfi',
  SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy: 'Liquid staking',
  Stake11111111111111111111111111111111111111: 'Native staking',
  SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf: 'Squads',
  moontUzsdepotRGe5xsfip7vLPTJnVuafqdUWexVnPM: 'MetaDAO',
  FUTARELBfJfQ8RDGhg1wdhddq1odMAJUePHFuBYfUxKq: 'MetaDAO',
  wormDTUJ6AWPNvk59vGQbDvGJmqbDTdgWgAqcLBCgUb: 'Wormhole',
  DEbrdGj3HsRsAzx6uH4MKyREKxVAfBydijLUF3ygsFfh: 'deBridge',
}

/** Swap venues: a transaction through one of them counts as a swap */
const SWAP_APPS = new Set(['Jupiter', 'Raydium', 'LaunchLab', 'Orca', 'Meteora', 'Pump.fun', 'PumpSwap'])

/** Stablecoins and wrapped SOL move in most swaps: left out of the "favorite token" ranking */
const BORING_MINTS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  'So11111111111111111111111111111111111111112', // wSOL
])

type TokenBalance = {
  mint: string
  owner?: string
  uiTokenAmount: { amount: string; decimals: number }
}
type FullTransaction = {
  blockTime: number | null
  transaction: {
    message: {
      accountKeys: string[]
      instructions: { programIdIndex: number }[]
    }
  }
  meta: {
    err: unknown
    fee: number
    loadedAddresses?: { writable: string[]; readonly: string[] }
    preTokenBalances?: TokenBalance[]
    postTokenBalances?: TokenBalance[]
  } | null
}
type SignatureRow = { blockTime: number | null; err: unknown }
type Page<T> = { data: T[]; paginationToken?: string | null }

export type WrappedToken = {
  mint: string
  symbol?: string
  name?: string
  image?: string
  count: number
}
export type WrappedIco = {
  symbol: string
  name: string
  invested: number
  value: number
}
export type Wrapped = {
  wallet: string
  year: number
  generatedAt: number
  solana: {
    /** Transactions of the year, failed ones included */
    transactions: number
    failed: number
    /** The calendar stopped at the cap: the wallet has more transactions than counted */
    capped: boolean
    /** Transactions per UTC day, 'YYYY-MM-DD' */
    days: Record<string, number>
    /** Unix seconds of the wallet's very first transaction */
    firstSeen: number | null
    /** Full transactions read for the stats below, and whether that is all of the year */
    analysed: number
    complete: boolean
    feesSol: number
    swaps: number
    apps: { name: string; count: number }[]
    tokens: WrappedToken[]
    tokensTouched: number
    pumpTokens: number
    nfts: number
  }
  ownership: {
    icos: WrappedIco[]
    invested: number
    value: number
    trades: number
    proposals: number
    volume: number
    passVolume: number
    failVolume: number
    holdings: {
      symbol: string
      name: string
      rank: number | null
      value: number
    }[]
  } | null
}

async function rpc<T>(url: string, method: string, params: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  if (!res.ok) throw new Error(`${method} ${res.status}`)
  const body = (await res.json()) as {
    result?: T
    error?: { message: string }
  }
  if (body.result === undefined) throw new Error(body.error?.message ?? `${method} failed`)
  return body.result
}

const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10)

/** Every transaction of the year, cheap: signature, time and status only */
async function readCalendar(url: string, wallet: string) {
  const days: Record<string, number> = {}
  let transactions = 0
  let failed = 0
  let paginationToken: string | undefined
  for (let page = 0; page < MAX_SIGNATURE_PAGES; page++) {
    const res = await rpc<Page<SignatureRow>>(url, 'getTransactionsForAddress', [
      wallet,
      {
        transactionDetails: 'signatures',
        sortOrder: 'asc',
        limit: 1000,
        paginationToken,
        filters: { blockTime: { gte: FROM, lte: TO } },
      },
    ])
    for (const row of res.data) {
      if (!row.blockTime) continue
      transactions++
      if (row.err) failed++
      const d = day(row.blockTime)
      days[d] = (days[d] ?? 0) + 1
    }
    paginationToken = res.paginationToken ?? undefined
    if (!paginationToken || res.data.length < 1000) return { days, transactions, failed, capped: false }
  }
  return { days, transactions, failed, capped: true }
}

async function readFirstSeen(url: string, wallet: string) {
  const res = await rpc<Page<SignatureRow>>(url, 'getTransactionsForAddress', [
    wallet,
    { transactionDetails: 'signatures', sortOrder: 'asc', limit: 1 },
  ])
  return res.data[0]?.blockTime ?? null
}

/** The most recent transactions in full: fees, apps and tokens */
async function readActivity(url: string, wallet: string) {
  let analysed = 0
  let feesLamports = 0
  let swaps = 0
  const apps = new Map<string, number>()
  const tokens = new Map<string, number>()
  const nfts = new Set<string>()
  let paginationToken: string | undefined
  let complete = false

  for (let page = 0; page < MAX_FULL_PAGES; page++) {
    const res = await rpc<Page<FullTransaction>>(url, 'getTransactionsForAddress', [
      wallet,
      {
        transactionDetails: 'full',
        encoding: 'json',
        maxSupportedTransactionVersion: 1,
        sortOrder: 'desc',
        limit: 100,
        paginationToken,
        filters: { blockTime: { gte: FROM, lte: TO } },
      },
    ])
    for (const tx of res.data) {
      if (!tx.meta || !tx.blockTime) continue
      analysed++
      const keys = tx.transaction.message.accountKeys
      if (keys[0] === wallet) feesLamports += tx.meta.fee
      if (tx.meta.err) continue

      const used = new Set<string>()
      for (const ix of tx.transaction.message.instructions) {
        const app = APPS[keys[ix.programIdIndex]]
        if (app) used.add(app)
      }
      for (const app of used) apps.set(app, (apps.get(app) ?? 0) + 1)
      if ([...used].some((a) => SWAP_APPS.has(a))) swaps++

      // Tokens whose balance in this wallet changed
      const before = new Map<string, bigint>()
      const decimals = new Map<string, number>()
      for (const b of tx.meta.preTokenBalances ?? []) {
        if (b.owner !== wallet) continue
        before.set(b.mint, (before.get(b.mint) ?? 0n) + BigInt(b.uiTokenAmount.amount))
        decimals.set(b.mint, b.uiTokenAmount.decimals)
      }
      const after = new Map<string, bigint>()
      for (const b of tx.meta.postTokenBalances ?? []) {
        if (b.owner !== wallet) continue
        after.set(b.mint, (after.get(b.mint) ?? 0n) + BigInt(b.uiTokenAmount.amount))
        decimals.set(b.mint, b.uiTokenAmount.decimals)
      }
      for (const mint of new Set([...before.keys(), ...after.keys()])) {
        const delta = (after.get(mint) ?? 0n) - (before.get(mint) ?? 0n)
        if (delta === 0n) continue
        tokens.set(mint, (tokens.get(mint) ?? 0) + 1)
        if (delta > 0n && decimals.get(mint) === 0) nfts.add(mint)
      }
    }
    paginationToken = res.paginationToken ?? undefined
    if (!paginationToken || res.data.length < 100) {
      complete = true
      break
    }
  }

  const fungible = [...tokens].filter(([mint]) => !nfts.has(mint))
  return {
    analysed,
    complete,
    feesSol: feesLamports / 1e9,
    swaps,
    apps: [...apps]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    topMints: fungible
      .filter(([mint]) => !BORING_MINTS.has(mint))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12),
    tokensTouched: fungible.length,
    pumpTokens: fungible.filter(([mint]) => mint.endsWith('pump')).length,
    nfts: nfts.size,
  }
}

type Asset = {
  id: string
  content?: {
    metadata?: { symbol?: string; name?: string }
    links?: { image?: string }
    files?: { cdn_uri?: string; uri?: string }[]
  }
}

/** Dollar and SOL wrappers don't make a favorite token */
const BORING_SYMBOL = /^(w?SOL|USD.*|.*USD|EURC|PYUSD|USDG|USD1|FDUSD)$/i

async function describeTokens(url: string, top: [string, number][]): Promise<WrappedToken[]> {
  if (!top.length) return []
  const assets = await rpc<(Asset | null)[]>(url, 'getAssetBatch', {
    ids: top.map(([mint]) => mint),
  }).catch((): (Asset | null)[] => [])
  const byId = new Map(assets.filter((a): a is Asset => !!a).map((a) => [a.id, a]))
  return top
    .map(([mint, count]) => {
      const a = byId.get(mint)
      return {
        mint,
        count,
        symbol: a?.content?.metadata?.symbol?.trim() || undefined,
        name: a?.content?.metadata?.name?.trim() || undefined,
        image: a?.content?.files?.[0]?.cdn_uri || a?.content?.links?.image || undefined,
      }
    })
    .filter((t) => !t.symbol || !BORING_SYMBOL.test(t.symbol))
    .slice(0, 5)
}

/* ---------- 01Resolved ---------- */

const RESOLVED = 'https://api.01resolved.com/v1/trading-activity/special-wallet'
const LAUNCHES = 'https://api.01resolved.com/v1/global-dashboard/completed-launches/info?limit=100'
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

async function resolved<T>(key: string, path: string, wallet: string, extra = ''): Promise<T | null> {
  try {
    const res = await fetch(`${RESOLVED}${path}?walletPublicKey=${wallet}${extra}`, { headers: { 'x-api-key': key } })
    if (!res.ok) return null
    return ((await res.json()) as { data: T }).data
  } catch {
    return null
  }
}

/**
 * Return of each completed ICO since launch, in % (`icoReturn`), by token symbol. The ICO rows of a wallet value the
 * allocation at the ICO price, so today's value is the net amount invested times this return.
 */
async function icoReturns(key: string) {
  try {
    const res = await fetch(LAUNCHES, { headers: { 'x-api-key': key } })
    if (!res.ok) return new Map<string, number>()
    const rows = (
      (await res.json()) as {
        data: { tokenSymbol: string; icoReturn: string | number | null }[]
      }
    ).data
    return new Map(rows.filter((r) => r.icoReturn != null).map((r) => [r.tokenSymbol, num(r.icoReturn)]))
  } catch {
    return new Map<string, number>()
  }
}

type IcoRow = {
  projectName: string
  tokenSymbol: string
  contribution: string
  refunded: string
  allocationValue: string
}
type MarketsOverview = {
  totalVolume: number
  totalTrades: number
  totalUniqueProposals: number
}
type MarketRow = { passAlignedVolume: number; failAlignedVolume: number }
type HoldingRow = {
  tokenSymbol: string
  projectName: string
  holderRank: number | null
  value: number
}

async function readOwnership(key: string, wallet: string): Promise<Wrapped['ownership']> {
  const [icos, overview, markets, holdings, returns] = await Promise.all([
    resolved<IcoRow[]>(key, '/ico-participation', wallet, '&limit=100'),
    resolved<MarketsOverview>(key, '/overview', wallet),
    resolved<MarketRow[]>(key, '/decision-markets', wallet, '&limit=100'),
    resolved<HoldingRow[]>(key, '/holdings', wallet, '&limit=20&sort=value&order=DESC'),
    icoReturns(key),
  ])
  const icoList = (icos ?? [])
    .map((r) => {
      const invested = num(r.contribution) - num(r.refunded)
      const ret = returns.get(r.tokenSymbol)
      // A raise still open or refunding has no return yet: valued at what went in
      return {
        symbol: r.tokenSymbol,
        name: r.projectName,
        invested,
        value: ret == null ? invested : invested * (1 + ret / 100),
      }
    })
    .filter((r) => r.invested >= 1)
    .sort((a, b) => b.value / b.invested - a.value / a.invested)
  const held = (holdings ?? [])
    .map((h) => ({
      symbol: h.tokenSymbol,
      name: h.projectName,
      rank: h.holderRank ?? null,
      value: num(h.value),
    }))
    .filter((h) => h.value >= 1)
  const trades = num(overview?.totalTrades)
  if (!icoList.length && !held.length && !trades) return null
  return {
    icos: icoList,
    invested: icoList.reduce((s, r) => s + r.invested, 0),
    value: icoList.reduce((s, r) => s + r.value, 0),
    trades,
    proposals: num(overview?.totalUniqueProposals),
    volume: num(overview?.totalVolume),
    passVolume: (markets ?? []).reduce((s, m) => s + num(m.passAlignedVolume), 0),
    failVolume: (markets ?? []).reduce((s, m) => s + num(m.failAlignedVolume), 0),
    holdings: held,
  }
}

/* ---------- Handler ---------- */

export async function computeWrapped(env: Env, wallet: string): Promise<Wrapped> {
  const url = env.HELIUS_RPC_URL
  const [calendar, firstSeen, activity, ownership] = await Promise.all([
    readCalendar(url, wallet),
    readFirstSeen(url, wallet).catch(() => null),
    readActivity(url, wallet),
    env.RESOLVED_API_KEY ? readOwnership(env.RESOLVED_API_KEY, wallet) : Promise.resolve(null),
  ])
  const { topMints, ...rest } = activity
  return {
    wallet,
    year: YEAR,
    generatedAt: Math.floor(Date.now() / 1000),
    solana: {
      ...calendar,
      firstSeen,
      ...rest,
      tokens: await describeTokens(url, topMints),
    },
    ownership,
  }
}

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...extra,
    },
  })

function isAllowedOrigin(request: Request, env: Env) {
  const origin = request.headers.get('Origin')
  if (!origin) return false
  const extra = (env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim())
  return origin === new URL(request.url).origin || extra.includes(origin)
}

export const onRequestPost = async ({ request, env, waitUntil }: { request: Request; env: Env; waitUntil: (p: Promise<unknown>) => void }) => {
  if (!env.HELIUS_RPC_URL) return json({ error: 'Not configured' }, 500)
  if (!isAllowedOrigin(request, env)) return json({ error: 'Forbidden origin' }, 403)

  let wallet: unknown
  try {
    wallet = ((await request.json()) as { wallet?: unknown }).wallet
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }
  if (typeof wallet !== 'string' || !ADDRESS.test(wallet)) return json({ error: 'Enter a valid Solana address' }, 400)

  const edge = (caches as unknown as { default: Cache }).default
  // Bump the version when the result changes shape or gains data, so cached results are not served
  const key = new Request(`${new URL(request.url).origin}/api/wrapped/cache/v2/${YEAR}/${wallet}`)
  const hit = await edge.match(key)
  if (hit)
    return new Response(hit.body, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Cache': 'HIT',
      },
    })

  try {
    const body = JSON.stringify(await computeWrapped(env, wallet))
    waitUntil(
      edge.put(
        key,
        new Response(body, {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': `public, max-age=${CACHE_SECONDS}`,
          },
        }),
      ),
    )
    return new Response(body, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Cache': 'MISS',
      },
    })
  } catch (e) {
    return json(
      {
        error: 'Could not read this wallet right now. Try again in a minute.',
        detail: (e as Error).message,
      },
      502,
    )
  }
}
