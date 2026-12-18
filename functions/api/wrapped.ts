/**
 * Cloudflare Pages Function: a wallet's Solana year, for the /wrapped page.
 * POST /api/wrapped  { "wallet": "<base58 address>" }
 *
 * Sources:
 * - Helius getTransactionsForAddress: every transaction of the year as signatures (activity calendar), then
 *   transactions in full from both ends of the year (fees, apps, tokens, first move, trades, protocols touched).
 *   Both reads are capped so one wallet costs a bounded number of Helius calls; the answer says when a cap was reached.
 * - Helius getTokenAccountsByOwner: what the wallet holds today. The daily SOL price (CoinGecko, or Kraken when
 *   CoinGecko doesn't answer) values each trade's SOL at the price of its day (best and worst trade).
 * - CoinGecko's on-chain API (secret COINGECKO_API_KEY, optional): the price chart of the best and worst trades.
 * - Helius DAS getAssetsByOwner: collectibles held today, and the cards from ripping platforms.
 * - FairScale (secret FAIRSCALE_API_KEY, optional): the wallet's FairScore, its reputation on Solana.
 * - Jupiter's token list (tag "stocks"): tokenized stocks the wallet bought (xStocks, Sunrise/Backpack, Ondo).
 * - A second look at the addresses the wallet sent funds to: SwissBorg sweeps its deposit addresses to its hot wallet.
 * - 01Resolved wallet analytics (secret RESOLVED_API_KEY, optional): ICOs joined, decision-market trading and
 *   ownership coins held. Without the key, or for a wallet with none of it, `ownership` is null.
 *
 * Each wallet's answer is kept in the edge cache for a few hours, so reloading or sharing it costs nothing.
 */

import { recordWallet, type StatsEnv } from '../stats'

interface Env extends StatsEnv {
  HELIUS_RPC_URL: string
  RESOLVED_API_KEY?: string
  /** FairScale portal key (optional): the wallet's FairScore */
  FAIRSCALE_API_KEY?: string
  /** CoinGecko API key (demo or pro, optional): the price chart of the best and worst trades */
  COINGECKO_API_KEY?: string
  ALLOWED_ORIGINS?: string
}

export const YEAR = 2026
const FROM = Date.UTC(YEAR, 0, 1) / 1000
const TO = Date.UTC(YEAR + 1, 0, 1) / 1000 - 1

/** Signature pages of 1,000: the calendar covers up to 10,000 transactions */
const MAX_SIGNATURE_PAGES = 10
/** Full transaction pages of 100, read from each end of the year at once: up to 3,000 transactions */
const MAX_FULL_PAGES = 15
const CACHE_SECONDS = 6 * 3600

const SOL_MINT = 'So11111111111111111111111111111111111111112'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const PUMP_FUN = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
const PUMP_SWAP = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'

/** The currencies swaps are paid in. Stablecoins and wrapped SOL are not a "favorite token" either. */
const QUOTE_MINTS = new Set([USDC, USDT, SOL_MINT])

/** Accounts that give away a protocol with no program of its own */
const STONKFUN_CONFIG = '6BwHHDg3u1854jC8PDLXvR4spTcLNaoBxLJNGC4nTESt' // StonkFun's Raydium LaunchLab platform config
const CC_GACHA = 'GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3' // Collector Crypt's pack sales wallet
// MimiKrew, collective Pokémon packs opened on Collector Crypt: no program of its own, but this account pays the
// fees of every pool deposit and card purchase its users sign (custody-v1, seen on mainnet on 2026-12-18)
const MIMIKREW_FEE_PAYER = 'FEEf7NNvWFgpF8V4edoJGdCjoCdpkfwHSnSsy4sMJg1n'
const MARKERS = new Set([STONKFUN_CONFIG, CC_GACHA, MIMIKREW_FEE_PAYER])

/**
 * Ripping: platforms selling packs of vaulted collectibles (graded cards, toy cars, Lego) as Metaplex Core assets.
 * The wallet pays the platform's treasury for a pack; the cards come in a transaction the platform signs, and a
 * card sold back comes out of the same treasury. Treasuries and collections seen on mainnet on 2026-12-10.
 */
const PHYGITALS_TREASURY = '62Q9eeDY3eM8A5CnprBGYMPShdBjAzdpBdr71QHsS8dS'
const RIP_CARS_TREASURY = '8u9xv8kf1pDcPeKkxJ45xV3rFUahbWtrQHA6vNm1aP9A'
const RIPPING = [
  { name: 'Collector Crypt', treasury: CC_GACHA, collections: ['CCryptUfeFSZ3Fgc9FLeKrhLVAP67FSqi1GuVoj9CRac'], authorities: [] as string[] },
  { name: 'Phygitals', treasury: PHYGITALS_TREASURY, collections: ['phygZDQZJZVHvJGYPGoKPYUtXw7mstSYtTtcuh8LJcC'], authorities: [] as string[] },
  // Rip Cars' update authority signs every collection it vaults (Hot Wheels, Bricks...)
  { name: 'Rip Cars', treasury: RIP_CARS_TREASURY, collections: [] as string[], authorities: ['NgweKrMaBRhvjJLF7kMtnegdPkTmWRZEFBPNq7YTGs3'] },
  // Pools pay out to many wallets: its transactions are told by their fee payer. Its cards are Collector Crypt's.
  { name: 'MimiKrew', treasury: '', marker: MIMIKREW_FEE_PAYER, collections: [] as string[], authorities: [] as string[] },
]
const TREASURIES = new Set(RIPPING.map((r) => r.treasury).filter(Boolean))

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
  omnixgS8fnqHfCcTGKWj6JtKjzpJZ1Y5y9pyFkQDkYE: 'Omnipair',
  [PUMP_FUN]: 'Pump.fun',
  [PUMP_SWAP]: 'PumpSwap',
  PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY: 'Phoenix',
  TSWAPaqyCSx2KABk68Shruf4rp7CxcNi8hAsbdwmHbN: 'Tensor',
  TCMPhJdwDryooaGtiocG1u3xcYbRpiJzb283XfCZsDp: 'Tensor',
  M2mx93ekt1fmXSVkTrUL9xVFHkmME8HTUi5Cyc5aF7K: 'Magic Eden',
  mmm3XBJg5gk8XJxEKBvdgptZz6SgK4tXvn36sodowMc: 'Magic Eden',
  dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH: 'Drift',
  KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD: 'Kamino',
  '6LtLpnUFNByNXLyCoK9wA2MykKAmQNZKBdY8s47dehDc': 'Kamino',
  KvauGMspG5k6rtzrqqn7WNn3oZdyKqLKwK2XWQ8FLjd: 'Kamino',
  MFv2hWf31Z9kbCa1snEPYctwafyhdvnV7FZnsebVacA: 'marginfi',
  SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy: 'Liquid staking',
  '5ocnV1qiCgaQR8Jb8xWnVbApfaygJ8tNoZfgPwsgx9kx': 'Sanctum',
  SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY: 'Sanctum',
  SPMBzsVUuoHA4Jm6KunbsotaahvVikZs1JyTW6iJvbn: 'Sanctum',
  stkitrT1Uoy18Dk1fTrgPw8W6MVzoCfYoAFT4MLsmhq: 'Sanctum',
  unpXTU2Ndrc7WWNyEhQWe4udTzSibLPi25SXv2xbCHQ: 'Sanctum',
  Stake11111111111111111111111111111111111111: 'Native staking',
  oreV3EG1i9BEgiAJ8b177Z2S2rMarzak4NMv1kULvWv: 'ORE',
  oreV2ZymfyeXgNgBdqMkumTqqAprVqgBWQfoYkrtKWQ: 'ORE',
  mineRHF5r6S7HyD9SppBfVMXMavDkJsxwGesEvxZr2A: 'ORE',
  HYEXCHtHkBagdStcJCp3xbbb9B7sdMdWXFNj6mdsG4hn: 'Hylo',
  HysTabVUfmQBFcmzu1ctRd1Y1fxd66RBpboy1bmtDSQQ: 'Hylo',
  hyRouTRDAgn65xyyJ3L5c4k5SFmSdr3NxDV8Euzjy3f: 'Hylo',
  SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf: 'Squads',
  moontUzsdepotRGe5xsfip7vLPTJnVuafqdUWexVnPM: 'MetaDAO',
  FUTARELBfJfQ8RDGhg1wdhddq1odMAJUePHFuBYfUxKq: 'MetaDAO',
  wormDTUJ6AWPNvk59vGQbDvGJmqbDTdgWgAqcLBCgUb: 'Wormhole',
  DEbrdGj3HsRsAzx6uH4MKyREKxVAfBydijLUF3ygsFfh: 'deBridge',
}

/** Swap venues: a transaction through one of them counts as a swap */
const SWAP_APPS = new Set(['Jupiter', 'Raydium', 'LaunchLab', 'Orca', 'Meteora', 'Pump.fun', 'PumpSwap', 'Phoenix'])

/** MetaDAO launchpads v0.6 and v0.7, and the Anchor discriminator of their `fund` instruction (committing to an ICO) */
const LAUNCHPADS = new Set(['MooNyh4CBUYEKyXVnjGYQ8mEiJDpGvJMdvrZx1iGeHV', 'moontUzsdepotRGe5xsfip7vLPTJnVuafqdUWexVnPM'])
const FUND = 'dabc6fdd9871ae07' // sha256("global:fund")[0..8]

/**
 * SwissBorg gives each user a deposit address, then sweeps it to its hot wallet in a transaction co-signed by its
 * sweeper key (seen on mainnet on 2026-12-08). An address the wallet paid that is swept this way is a SwissBorg deposit.
 */
const SWISSBORG_HOT = 'DMe3ddj7awSR3LFC64rjmCPexsrSv33QAxFoJux4vGH3'
const SWISSBORG_SWEEPER = 'EbsUZEFAU23Z2SgAymFtU2hADLiyNLzaPLKiJfvpKnE7'
/**
 * Addresses paid by the wallet that are looked at a second time, the most paid first, and how many at once. A user's
 * own deposit address is reused, so it ranks high; one paid once may be missed, which only lowers the count. Each is
 * one request, and more at once only buy Helius 429s: 120 at 30 at once took ~20 s on a busy wallet, this takes ~6 s.
 */
const MAX_RECIPIENTS = 30
const SWEEP_CONCURRENCY = 6
/** Transactions read after the wallet's first payment to an address, looking for SwissBorg's sweep (address-poisoning dust often lands in between) */
const SWEEP_WINDOW = 10

/** A transaction calling only these is a plain transfer, not an app */
const PLAIN_PROGRAMS = new Set([
  '11111111111111111111111111111111',
  'ComputeBudget111111111111111111111111111111',
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
  'Memo1UhkJRfHyvLMcVucJwxXeuD95EyfpmJmd8o8pxs',
])

type TokenBalance = {
  accountIndex: number
  mint: string
  owner?: string
  uiTokenAmount: { amount: string; decimals: number }
}
type Instruction = { programIdIndex: number; data: string }
type FullTransaction = {
  blockTime: number | null
  transaction: {
    signatures: string[]
    message: {
      header: { numRequiredSignatures: number }
      accountKeys: string[]
      instructions: Instruction[]
    }
  }
  meta: {
    err: unknown
    fee: number
    preBalances?: number[]
    postBalances?: number[]
    loadedAddresses?: { writable: string[]; readonly: string[] }
    innerInstructions?: { instructions: Instruction[] }[] | null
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
  /** Image URLs to try in order: the first one can fail (Helius's image CDN refuses some hosts) */
  images: string[]
  count: number
}
/** A balance change in the wallet's first transaction of the year. Negative: sent; positive: received. */
export type WrappedMove = {
  mint: string
  symbol?: string
  images: string[]
  amount: number
}
/** A buy or a sell of a trade, for the chart: when, which way, the dollars and the price paid per token */
export type WrappedFill = { t: number; side: 'buy' | 'sell'; usd: number; price: number }
export type WrappedTrade = {
  mint: string
  symbol?: string
  name?: string
  images: string[]
  /** What the tokens that were sold had cost, what selling them brought back, and the difference: realized PnL */
  cost: number
  value: number
  pnl: number
  /** Part of the bag is still held: it is not in the PnL */
  open: boolean
  /** First buy and last sell, Unix seconds */
  from: number
  to: number
  fills: WrappedFill[]
  /** The token's price over the trade, [Unix seconds, dollars], from CoinGecko; empty when it could not be read */
  chart: [number, number][]
}
export type WrappedCheck = {
  id: string
  label: string
  /** Actions that matched (see actionCounter); 0 when the wallet never did it in the transactions read */
  count: number
  /** What `count` counts, singular, when it is not transactions (e.g. "coin", "ICO") */
  unit?: string
  /** The wallet holds the protocol's token today, whatever it did this year */
  held: boolean
}
/** A ripping platform (see RIPPING): packs bought this year, cards sold back to it, and its cards held today */
export type WrappedRip = {
  platform: string
  packs: number
  spent: number
  soldBack: number
  recovered: number
  cards: number
}
/** The best card pulled from a pack: worth what the platform paid to buy it back, or its insured value if kept */
export type WrappedHit = { platform: string; name: string; images: string[]; value: number; how: 'sold' | 'insured' }
/**
 * The wallet's FairScore from FairScale: 0-100 when an X account is linked to the wallet (on-chain and social
 * together), 0-800 for the wallet alone. `highlights` are the on-chain lines where the wallet ranks best.
 */
export type WrappedFairScore = {
  score: number
  max: number
  tier?: string
  highlights: { label: string; top: number; raw: string }[]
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
    /** Top apps by actions (`count`): transactions sent together for one click count once. `tx` is the raw count. */
    apps: { name: string; count: number; tx: number }[]
    tokens: WrappedToken[]
    tokensTouched: number
    pumpTokens: number
    /** Collectibles held today, spam left out (see readCollectibles); NFTs received this year when that read fails */
    nfts: number
    ripping: WrappedRip[]
    hit: WrappedHit | null
    fairScore: WrappedFairScore | null
    /** The first transaction the wallet signed this year */
    firstTx: { signature: string; blockTime: number; apps: string[]; moves: WrappedMove[] } | null
    /**
     * Tokens bought then sold this year, scored by realized PnL: what the sold tokens brought back minus what they
     * cost. SOL is valued at the price of the trade's day (`daily`), or at today's price when the history could not
     * be read (`today`). Null when balances or prices could not be read.
     */
    trades: { best: WrappedTrade | null; worst: WrappedTrade | null; positions: number; solPricing: 'daily' | 'today' } | null
    /** Protocols from the Wrapped checklist and how many transactions touched each */
    checks: WrappedCheck[]
    badges: WrappedBadges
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
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    // Rate limited or a hiccup: wait and try again, a few times
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await new Promise((r) => setTimeout(r, 400 * 2 ** attempt))
      continue
    }
    if (!res.ok) throw new Error(`${method} ${res.status}`)
    const body = (await res.json()) as {
      result?: T
      error?: { message: string }
    }
    if (body.result === undefined) throw new Error(body.error?.message ?? `${method} failed`)
    return body.result
  }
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

/* ---------- Transactions ---------- */

/** A token balance change of the wallet, in base units */
type Move = { pre: bigint; post: bigint; decimals: number }

/** What a transaction did to the wallet, kept small: full transactions are dropped once read */
type Tx = {
  signature: string
  blockTime: number
  failed: boolean
  /** The wallet signed it (a trading app may pay the fee for it) */
  signer: boolean
  /** Fee in lamports, when the wallet paid it */
  fee: number
  /** Programs called directly, and every program the transaction ran, inner calls included */
  top: Set<string>
  all: Set<string>
  /** The wallet's SOL change in lamports, fee left out */
  lamports: number
  /** Token balances of the wallet that changed */
  tokens: Map<string, Move>
  /** Marker accounts (see MARKERS) the transaction touched */
  marks: Set<string>
  /** Pool programs (see LP_PROGRAMS) the transaction added liquidity to */
  lp: Set<string>
  /** The wallet committed funds to a MetaDAO ICO */
  funded: boolean
  /** A plain transfer the wallet signed: the addresses it paid in SOL or tokens */
  paid: Set<string>
  /** Ripping treasuries (see RIPPING) whose token balance went up, and down */
  toTreasury: Set<string>
  fromTreasury: Set<string>
  /** Every account of a transaction paid out of a ripping treasury: the card sold back is one of them */
  accounts?: string[]
  /** Every account of a transaction that ran Metaplex Core: a Core card the wallet received is one of them */
  core?: string[]
}

function parse(tx: FullTransaction, wallet: string): Tx | null {
  const meta = tx.meta
  if (!meta || !tx.blockTime) return null
  const message = tx.transaction.message
  // Versioned transactions load accounts from lookup tables: indexes run over static keys, then loaded ones
  const keys = [...message.accountKeys, ...(meta.loadedAddresses?.writable ?? []), ...(meta.loadedAddresses?.readonly ?? [])]
  // Signers come first among the static keys
  const signerAt = message.accountKeys.indexOf(wallet)
  const signer = signerAt >= 0 && signerAt < message.header.numRequiredSignatures
  const payer = message.accountKeys[0] === wallet
  const top = new Set(message.instructions.map((ix) => keys[ix.programIdIndex]))
  const all = new Set(top)
  for (const group of meta.innerInstructions ?? []) for (const ix of group.instructions) all.add(keys[ix.programIdIndex])

  const at = keys.indexOf(wallet)
  const lamports = at < 0 ? 0 : (meta.postBalances?.[at] ?? 0) - (meta.preBalances?.[at] ?? 0) + (payer ? meta.fee : 0)

  const tokens = new Map<string, Move>()
  const add = (b: TokenBalance, side: 'pre' | 'post') => {
    if (b.owner !== wallet) return
    const m = tokens.get(b.mint) ?? { pre: 0n, post: 0n, decimals: b.uiTokenAmount.decimals }
    m[side] += BigInt(b.uiTokenAmount.amount)
    tokens.set(b.mint, m)
  }
  for (const b of meta.preTokenBalances ?? []) add(b, 'pre')
  for (const b of meta.postTokenBalances ?? []) add(b, 'post')
  for (const [mint, m] of tokens) if (m.pre === m.post) tokens.delete(mint)

  const lp = new Set<string>()
  let funded = false
  const scan = (ix: Instruction) => {
    const program = keys[ix.programIdIndex]
    if (LP_PROGRAMS.has(program) && ADD_LIQUIDITY.has(discriminator(ix.data))) lp.add(program)
    if (LAUNCHPADS.has(program) && discriminator(ix.data) === FUND) funded = true
  }
  message.instructions.forEach(scan)
  for (const group of meta.innerInstructions ?? []) group.instructions.forEach(scan)

  const marks = new Set(keys.filter((k) => MARKERS.has(k)))
  for (const b of [...(meta.preTokenBalances ?? []), ...(meta.postTokenBalances ?? [])]) if (b.owner && MARKERS.has(b.owner)) marks.add(b.owner)

  // Who a plain transfer paid: accounts whose SOL went up, and owners whose token balance went up
  const paid = new Set<string>()
  if (signer && !meta.err && [...top].every((p) => PLAIN_PROGRAMS.has(p))) {
    // A token account opened for the recipient also gains SOL (its rent): its owner is counted below instead
    const tokenAccounts = new Set([...(meta.preTokenBalances ?? []), ...(meta.postTokenBalances ?? [])].map((b) => b.accountIndex))
    keys.forEach((k, i) => {
      if (k !== wallet && !tokenAccounts.has(i) && (meta.postBalances?.[i] ?? 0) - (meta.preBalances?.[i] ?? 0) > 0) paid.add(k)
    })
    const pre = new Map((meta.preTokenBalances ?? []).map((b) => [`${b.owner}|${b.mint}`, BigInt(b.uiTokenAmount.amount)]))
    for (const b of meta.postTokenBalances ?? []) {
      if (b.owner && b.owner !== wallet && BigInt(b.uiTokenAmount.amount) > (pre.get(`${b.owner}|${b.mint}`) ?? 0n)) paid.add(b.owner)
    }
  }

  const toTreasury = new Set<string>()
  const fromTreasury = new Set<string>()
  const treasuryPre = new Map<string, bigint>()
  for (const b of meta.preTokenBalances ?? []) if (b.owner && TREASURIES.has(b.owner)) treasuryPre.set(`${b.owner}|${b.mint}`, BigInt(b.uiTokenAmount.amount))
  for (const b of meta.postTokenBalances ?? []) {
    if (!b.owner || !TREASURIES.has(b.owner)) continue
    const d = BigInt(b.uiTokenAmount.amount) - (treasuryPre.get(`${b.owner}|${b.mint}`) ?? 0n)
    if (d > 0n) toTreasury.add(b.owner)
    if (d < 0n) fromTreasury.add(b.owner)
  }

  return {
    signature: tx.transaction.signatures[0],
    blockTime: tx.blockTime,
    failed: !!meta.err,
    signer,
    fee: payer ? meta.fee : 0,
    top,
    all,
    lamports,
    tokens,
    marks,
    lp,
    funded,
    paid,
    toTreasury,
    fromTreasury,
    ...(fromTreasury.size && { accounts: keys }),
    ...(all.has(MPL_CORE) && { core: keys }),
  }
}

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

/** The first 8 bytes of base58 instruction data, in hex: the instruction's Anchor discriminator */
function discriminator(data: string) {
  const bytes: number[] = [] // little-endian while decoding
  for (const ch of data) {
    let carry = B58.indexOf(ch)
    if (carry < 0) return ''
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58
      bytes[i] = carry & 0xff
      carry >>= 8
    }
    while (carry) {
      bytes.push(carry & 0xff)
      carry >>= 8
    }
  }
  // Each leading '1' is a leading zero byte
  for (const ch of data) {
    if (ch !== '1') break
    bytes.push(0)
  }
  return bytes
    .reverse()
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Full transactions of the year, read from both ends at once (oldest first and newest first) until the two reads
 * meet or both reach the cap. For a busy wallet the middle of the year is then left out, but the first
 * transaction of the year and the most recent ones are always there.
 */
async function readTransactions(url: string, wallet: string) {
  const seen = new Map<string, Tx>()
  let oldestRead = Infinity // lowest block time reached by the newest-first read
  let newestRead = -Infinity // highest block time reached by the oldest-first read
  let complete = false

  const read = async (sortOrder: 'asc' | 'desc') => {
    let paginationToken: string | undefined
    for (let page = 0; page < MAX_FULL_PAGES; page++) {
      if (complete || newestRead > oldestRead) {
        complete = true
        return
      }
      const res = await rpc<Page<FullTransaction>>(url, 'getTransactionsForAddress', [
        wallet,
        {
          transactionDetails: 'full',
          encoding: 'json',
          maxSupportedTransactionVersion: 1,
          sortOrder,
          limit: 100,
          paginationToken,
          filters: { blockTime: { gte: FROM, lte: TO } },
        },
      ])
      for (const raw of res.data) {
        const tx = parse(raw, wallet)
        if (!tx) continue
        seen.set(tx.signature, tx)
        if (sortOrder === 'asc') newestRead = Math.max(newestRead, tx.blockTime)
        else oldestRead = Math.min(oldestRead, tx.blockTime)
      }
      paginationToken = res.paginationToken ?? undefined
      if (!paginationToken || res.data.length < 100) {
        complete = true
        return
      }
    }
  }
  await Promise.all([read('desc'), read('asc')])
  return {
    txs: [...seen.values()].sort((a, b) => a.blockTime - b.blockTime),
    complete: complete || newestRead > oldestRead,
  }
}

const units = (n: bigint, decimals: number) => Number(n) / 10 ** decimals
const delta = (m: Move) => m.post - m.pre

function appsIn(programs: Iterable<string>) {
  const out = new Set<string>()
  for (const p of programs) {
    const app = APPS[p]
    if (app) out.add(app)
  }
  return out
}

/** Apps called directly; a transaction sent through a router or a bot shows the apps it reached instead */
function appsUsed(tx: Tx) {
  const direct = appsIn(tx.top)
  return direct.size ? direct : appsIn(tx.all)
}

/** One token went out and another came in (SOL counted, its rent and fee dust left out): a swap */
function isSwap(tx: Tx) {
  let up = 0
  let down = 0
  for (const [mint, m] of tx.tokens) if (mint !== SOL_MINT) delta(m) > 0n ? up++ : down++
  const sol = solChange(tx)
  if (sol > 0.003) up++
  if (sol < -0.003) down++
  return up === 1 && down === 1
}

/** Transactions of one action that land this close together, in seconds, count once */
const ACTION_GAP = 60

/**
 * Counts actions rather than transactions: one click in an app can send several transactions (a Meteora rebalance
 * sends up to 6). Back-to-back transactions of the same kind, less than ACTION_GAP apart, count as one action;
 * swaps always count one by one, so a trader's quick swaps stay separate. `txs` must be sorted by time.
 */
function actionCounter() {
  const last = new Map<string, { at: number; swap: boolean }>()
  const counts = new Map<string, { actions: number; tx: number }>()
  return {
    add(key: string, tx: Tx) {
      const swap = isSwap(tx)
      const prev = last.get(key)
      const c = counts.get(key) ?? { actions: 0, tx: 0 }
      c.tx++
      if (swap || !prev || prev.swap || tx.blockTime - prev.at > ACTION_GAP) c.actions++
      counts.set(key, c)
      last.set(key, { at: tx.blockTime, swap })
    },
    counts,
  }
}

/** Fees, apps, swaps and tokens over the transactions read */
function summarise(txs: Tx[]) {
  let feesLamports = 0
  let swaps = 0
  const apps = actionCounter()
  const tokens = new Map<string, number>()
  const nfts = new Set<string>()
  const pump = new Set<string>()

  for (const tx of txs) {
    feesLamports += tx.fee
    if (tx.failed) continue
    const used = appsUsed(tx)
    for (const app of used) apps.add(app, tx)
    if ([...used].some((a) => SWAP_APPS.has(a))) swaps++

    const viaPump = tx.all.has(PUMP_FUN) || tx.all.has(PUMP_SWAP)
    for (const [mint, m] of tx.tokens) {
      tokens.set(mint, (tokens.get(mint) ?? 0) + 1)
      if (m.decimals === 0) {
        if (delta(m) > 0n) nfts.add(mint)
        continue
      }
      // Pump.fun coins: the launchpad's vanity suffix, or any coin moved through Pump.fun or PumpSwap
      if (!QUOTE_MINTS.has(mint) && (mint.endsWith('pump') || viaPump)) pump.add(mint)
    }
  }

  const fungible = [...tokens].filter(([mint]) => !nfts.has(mint))
  return {
    feesSol: feesLamports / 1e9,
    swaps,
    apps: [...apps.counts]
      .map(([name, c]) => ({ name, count: c.actions, tx: c.tx }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    topMints: fungible
      .filter(([mint]) => !QUOTE_MINTS.has(mint))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12),
    tokensTouched: fungible.length,
    pumpTokens: pump.size,
    nfts: nfts.size,
  }
}

/** The wallet's SOL change in a transaction, native and wrapped together, fee left out */
const solChange = (tx: Tx) => tx.lamports / 1e9 + (tx.tokens.has(SOL_MINT) ? units(delta(tx.tokens.get(SOL_MINT)!), 9) : 0)

function firstTransaction(txs: Tx[]) {
  const tx = txs.find((t) => t.signer && !t.failed)
  if (!tx) return null
  const moves: { mint: string; amount: number }[] = []
  for (const [mint, m] of tx.tokens) if (mint !== SOL_MINT) moves.push({ mint, amount: units(delta(m), m.decimals) })
  // Opening a token account costs ~0.002 SOL of rent: not worth a mention next to a real move
  const sol = solChange(tx)
  if (Math.abs(sol) >= (moves.length ? 0.005 : 0.000001)) moves.push({ mint: SOL_MINT, amount: sol })
  return { signature: tx.signature, blockTime: tx.blockTime, apps: [...appsUsed(tx)], moves }
}

type Position = {
  opened: boolean
  /** Dollars and base units of each buy and sell */
  cost: number
  proceeds: number
  bought: bigint
  sold: bigint
  decimals: number
  fills: WrappedFill[]
}

/** SOL's dollar price by UTC day, falling back to today's price */
type SolPrice = (blockTime: number) => number

/**
 * Buys and sells of each token, in dollars. A trade is a transaction the wallet signed where exactly one token
 * moved one way and SOL or dollars moved the other way. SOL is valued at the price of the trade's day.
 */
function positions(txs: Tx[], solPrice: SolPrice) {
  const book = new Map<string, Position>()
  for (const tx of txs) {
    if (tx.failed) continue
    const traded = [...tx.tokens].filter(([mint, m]) => !QUOTE_MINTS.has(mint) && m.decimals > 0)
    for (const [mint, m] of traded) {
      // Only positions opened in the transactions read can be scored: an older balance has an unknown cost
      if (!book.has(mint)) book.set(mint, { opened: m.pre === 0n, cost: 0, proceeds: 0, bought: 0n, sold: 0n, decimals: m.decimals, fills: [] })
    }
    if (!tx.signer || traded.length !== 1) continue
    const dollars = dollarsOf(tx, solPrice)
    if (Math.abs(dollars) < 0.05) continue
    const [mint, m] = traded[0]
    const p = book.get(mint)!
    const d = delta(m)
    const amount = units(d < 0n ? -d : d, m.decimals)
    if (d > 0n && dollars < 0) {
      p.cost -= dollars
      p.bought += d
      p.fills.push({ t: tx.blockTime, side: 'buy', usd: -dollars, price: -dollars / amount })
    } else if (d < 0n && dollars > 0) {
      p.proceeds += dollars
      p.sold -= d
      p.fills.push({ t: tx.blockTime, side: 'sell', usd: dollars, price: dollars / amount })
    }
  }
  return book
}

type Held = Map<string, { ui: number; raw: bigint }>

/** Token balances the wallet holds today, by mint (ui amounts, and raw base units) */
async function readBalances(url: string, wallet: string): Promise<Held> {
  const held: Held = new Map()
  type Accounts = {
    value: { account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string; uiAmount: number | null } } } } } }[]
  }
  for (const programId of [TOKEN_PROGRAM, TOKEN_2022]) {
    const res = await rpc<Accounts>(url, 'getTokenAccountsByOwner', [wallet, { programId }, { encoding: 'jsonParsed' }])
    for (const a of res.value) {
      const info = a.account.data.parsed.info
      const h = held.get(info.mint) ?? { ui: 0, raw: 0n }
      held.set(info.mint, { ui: h.ui + (info.tokenAmount.uiAmount ?? 0), raw: h.raw + BigInt(info.tokenAmount.amount) })
    }
  }
  return held
}

/** Dollar prices from Jupiter, by mint. Tokens Jupiter can't price are left out. */
async function readPrices(mints: string[]) {
  const prices = new Map<string, number>()
  for (let i = 0; i < mints.length; i += 50) {
    const ids = mints.slice(i, i + 50).join(',')
    const res = await fetch(`https://lite-api.jup.ag/price/v3?ids=${ids}`)
    if (!res.ok) continue
    const body = (await res.json()) as Record<string, { usdPrice?: number } | null>
    for (const [mint, p] of Object.entries(body)) if (p?.usdPrice != null) prices.set(mint, p.usdPrice)
  }
  return prices
}

/** SOL's daily price over the year, by UTC day: CoinGecko, or Kraken when CoinGecko refuses */
async function fetchSolHistory(geckoKey?: string): Promise<Record<string, number>> {
  // CoinGecko answers 403 to requests without a user agent, which is how a Worker's fetch goes out
  const gecko = await fetch(`https://api.coingecko.com/api/v3/coins/solana/market_chart/range?vs_currency=usd&from=${FROM}&to=${TO}`, {
    headers: { Accept: 'application/json', 'User-Agent': 'spark-wrapped/1.0', ...(geckoKey && { 'x-cg-demo-api-key': geckoKey }) },
  }).catch(() => null)
  if (gecko?.ok) {
    const { prices } = (await gecko.json()) as { prices: [number, number][] }
    if (prices?.length) return Object.fromEntries(prices.map(([t, p]) => [day(t / 1000), p]))
  }
  // Kraken's daily candles: [time, open, high, low, close, ...]
  const kraken = await fetch(`https://api.kraken.com/0/public/OHLC?pair=SOLUSD&interval=1440&since=${FROM}`)
  if (!kraken.ok) throw new Error(`SOL history ${gecko?.status ?? 'error'} / ${kraken.status}`)
  const body = (await kraken.json()) as { error: string[]; result?: Record<string, [number, string, string, string, string][] | number> }
  const rows = Object.values(body.result ?? {}).find(Array.isArray)
  if (!rows?.length) throw new Error(`SOL history: ${body.error.join(', ') || 'empty'}`)
  return Object.fromEntries(rows.map((r) => [day(r[0]), Number(r[4])]))
}

/** SOL's daily price over the year, kept in the edge cache so wallets share one request a day */
async function readSolHistory(geckoKey?: string): Promise<Map<string, number>> {
  const edge = typeof caches === 'undefined' ? null : (caches as unknown as { default: Cache }).default
  const key = new Request(`https://wrapped.cache/sol-history/v2/${YEAR}/${day(Date.now() / 1000)}`)
  const hit = edge && (await edge.match(key))
  const history = hit ? ((await hit.json()) as Record<string, number>) : await fetchSolHistory(geckoKey)
  if (edge && !hit) {
    const copy = new Response(JSON.stringify(history), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` } })
    await edge.put(key, copy).catch(() => {})
  }
  return new Map(Object.entries(history))
}

/** Smallest trade worth calling one: what the tokens sold had cost, in dollars */
const MIN_TRADE = 10
/** Buys and sells drawn on the chart, at most */
const MAX_FILLS = 40

/**
 * Best and worst trades by realized PnL: for each token bought then sold this year, what the sold tokens brought
 * back minus what they had cost (at the average buy price). Tokens still held are not counted: no guess at what
 * they would sell for. Tokens sold beyond what was bought (an airdrop, a transfer in) are scaled back to the bought amount.
 */
function bestAndWorst(txs: Tx[], held: Held, solPrice: SolPrice) {
  const scored = [...positions(txs, solPrice)].flatMap(([mint, p]) => {
    if (!p.opened || p.bought === 0n || p.sold === 0n) return []
    const closed = p.sold < p.bought ? p.sold : p.bought
    const cost = (p.cost * Number(closed)) / Number(p.bought)
    const value = (p.proceeds * Number(closed)) / Number(p.sold)
    if (cost < MIN_TRADE) return []
    const fills = p.fills.length > MAX_FILLS ? [...p.fills.slice(0, MAX_FILLS / 2), ...p.fills.slice(-MAX_FILLS / 2)] : p.fills
    return [
      {
        mint,
        cost,
        value,
        pnl: value - cost,
        open: (held.get(mint)?.raw ?? 0n) > 0n && p.sold < p.bought,
        from: p.fills.find((f) => f.side === 'buy')!.t,
        to: p.fills.findLast((f) => f.side === 'sell')!.t,
        fills,
      },
    ]
  })
  const best = scored.reduce<(typeof scored)[number] | null>((b, t) => (t.pnl > 0 && (!b || t.pnl > b.pnl) ? t : b), null)
  const worst = scored.reduce<(typeof scored)[number] | null>((w, t) => (t.pnl < 0 && (!w || t.pnl < w.pnl) ? t : w), null)
  return { best, worst, positions: scored.length }
}

/**
 * The token's price around a trade, from CoinGecko's on-chain data (GeckoTerminal): candles of the token's most
 * liquid pool, from a little before the first buy to a little after the last sell. Hourly candles for trades of up to 3 days,
 * every 4 hours up to 45 days, daily ones beyond.
 */
async function priceChart(key: string, mint: string, from: number, to: number): Promise<[number, number][]> {
  const pad = Math.max((to - from) * 0.15, 3600 * 6)
  const start = from - pad
  const end = Math.min(to + pad, Date.now() / 1000)
  const headers = { Accept: 'application/json', 'User-Agent': 'spark-wrapped/1.0', 'x-cg-demo-api-key': key }
  const candles = await poolCandles(headers, mint, start, end).catch(() => [])
  if (candles.length) return candles
  // The demo plan serves pool candles of the last 180 days only: older trades use the coin's own history, for
  // coins CoinGecko lists
  const res = await fetch(
    `https://api.coingecko.com/api/v3/coins/solana/contract/${mint}/market_chart/range?vs_currency=usd&from=${Math.floor(start)}&to=${Math.floor(end)}`,
    { headers },
  )
  if (!res.ok) return []
  const { prices } = (await res.json()) as { prices?: [number, number][] }
  return (prices ?? []).map(([t, p]): [number, number] => [Math.floor(t / 1000), p])
}

async function poolCandles(headers: Record<string, string>, mint: string, start: number, end: number): Promise<[number, number][]> {
  const base = 'https://api.coingecko.com/api/v3/onchain/networks/solana'
  const pools = await fetch(`${base}/tokens/${mint}/pools?page=1`, { headers })
  if (!pools.ok) return []
  const pool = ((await pools.json()) as { data?: { attributes: { address: string } }[] }).data?.[0]?.attributes.address
  if (!pool) return []
  const span = end - start
  const [timeframe, aggregate, step] = span > 45 * 86400 ? ['day', 1, 86400] : span > 3 * 86400 ? ['hour', 4, 4 * 3600] : ['hour', 1, 3600]
  const limit = Math.min(1000, Math.ceil(span / step) + 1)
  const res = await fetch(
    `${base}/pools/${pool}/ohlcv/${timeframe}?aggregate=${aggregate}&before_timestamp=${Math.floor(end)}&limit=${limit}&currency=usd&token=${mint}`,
    { headers },
  )
  if (!res.ok) return []
  const list = ((await res.json()) as { data?: { attributes?: { ohlcv_list?: number[][] } } }).data?.attributes?.ohlcv_list ?? []
  // [time, open, high, low, close, volume], newest first
  return list
    .filter((c) => c[0] >= start)
    .map((c): [number, number] => [c[0], c[4]])
    .sort((a, b) => a[0] - b[0])
}

/** What a transaction did to the wallet's dollars: SOL at the day's price, plus USDC and USDT */
function dollarsOf(tx: Tx, solPrice: SolPrice | null) {
  const stable = (mint: string) => (tx.tokens.has(mint) ? units(delta(tx.tokens.get(mint)!), tx.tokens.get(mint)!.decimals) : 0)
  return solChange(tx) * (solPrice?.(tx.blockTime) ?? 0) + stable(USDC) + stable(USDT)
}

/* ---------- Collectibles ---------- */

type OwnedAsset = {
  id: string
  interface: string
  burnt?: boolean
  compression?: { compressed?: boolean }
  grouping?: { group_key: string; group_value: string }[]
  authorities?: { address: string }[]
  content?: {
    metadata?: { name?: string; attributes?: { trait_type?: string; value?: unknown }[] }
    links?: { image?: string }
    files?: { cdn_uri?: string; uri?: string }[]
  }
}

/** Interfaces of one-of-one collectibles (fungible assets and editions of a token are left out) */
const NFT_INTERFACES = new Set(['V1_NFT', 'V2_NFT', 'LEGACY_NFT', 'ProgrammableNFT', 'MplCoreAsset'])
/** Receipts for liquidity positions (Meteora, Raydium, Orca...): NFTs by form, not collectibles */
const POSITION_NAME = /liquidity provider|position|whirlpool|concentrated liquidity/i

/**
 * Collectibles held today, read with DAS. Compressed NFTs are left out: they cost a fraction of a cent to mint,
 * so they are what spammers airdrop by the thousand ("Claim 5000 JUP", "WIF lucky drop"...).
 */
async function readCollectibles(url: string, wallet: string) {
  const assets: OwnedAsset[] = []
  for (let page = 1; page <= 5; page++) {
    const res = await rpc<{ items: OwnedAsset[] }>(url, 'getAssetsByOwner', { ownerAddress: wallet, page, limit: 1000 })
    assets.push(...res.items)
    if (res.items.length < 1000) break
  }
  return assets.filter(
    (a) => NFT_INTERFACES.has(a.interface) && !a.burnt && !a.compression?.compressed && !POSITION_NAME.test(a.content?.metadata?.name ?? ''),
  )
}

type Platform = (typeof RIPPING)[number]

const isFrom = (r: Platform, a: OwnedAsset) =>
  !!a.grouping?.some((g) => g.group_key === 'collection' && r.collections.includes(g.group_value)) ||
  !!a.authorities?.some((au) => r.authorities.includes(au.address))

const assetImage = (a: OwnedAsset) => [a.content?.files?.[0]?.cdn_uri, a.content?.links?.image, a.content?.files?.[0]?.uri].filter((u): u is string => !!u && /^https:\/\//.test(u))

/** Cards sold back looked up to find the biggest hit, the best paid first */
const MAX_SOLD_LOOKUPS = 4

/**
 * Packs bought, cards sold back and cards still held on each ripping platform, the most spent on first, and the
 * year's biggest hit: the card worth the most, valued by what the platform paid to buy it back or, for a
 * Collector Crypt card still held, its insured value. Rip Cars and Phygitals cards still held carry no value on chain.
 */
async function ripping(url: string, txs: Tx[], collectibles: OwnedAsset[] | null, solPrice: SolPrice | null) {
  const sold: { platform: Platform; dollars: number; accounts: string[] }[] = []
  const platforms = RIPPING.map((r) => {
    let packs = 0
    let spent = 0
    let soldBack = 0
    let recovered = 0
    for (const tx of txs) {
      if (tx.failed || !tx.signer) continue
      const dollars = dollarsOf(tx, solPrice)
      const into = 'marker' in r && r.marker ? tx.marks.has(r.marker) : tx.toTreasury.has(r.treasury)
      const outOf = 'marker' in r && r.marker ? tx.marks.has(r.marker) : tx.fromTreasury.has(r.treasury)
      if (into && dollars < 0) {
        packs++
        spent -= dollars
      } else if (outOf && dollars > 0) {
        soldBack++
        recovered += dollars
        if (tx.accounts) sold.push({ platform: r, dollars, accounts: tx.accounts })
      }
    }
    const cards = (collectibles ?? []).filter((a) => isFrom(r, a)).length
    return { platform: r.name, packs, spent, soldBack, recovered, cards }
  })
    .filter((r) => r.packs || r.soldBack || r.cards)
    .sort((a, b) => b.spent - a.spent || b.cards - a.cards)

  const hits: WrappedHit[] = []
  for (const r of RIPPING) {
    for (const a of collectibles ?? []) {
      if (!isFrom(r, a)) continue
      const insured = Number(a.content?.metadata?.attributes?.find((t) => t.trait_type === 'Insured Value')?.value)
      if (insured > 0) hits.push({ platform: r.name, name: a.content?.metadata?.name?.trim() || 'A card', images: assetImage(a), value: insured, how: 'insured' })
    }
  }
  const best = sold.sort((a, b) => b.dollars - a.dollars).slice(0, MAX_SOLD_LOOKUPS)
  if (best.length) {
    const ids = [...new Set(best.flatMap((b) => b.accounts))]
    const assets = await rpc<(OwnedAsset | null)[]>(url, 'getAssetBatch', { ids }).catch((): (OwnedAsset | null)[] => [])
    const byId = new Map(assets.filter((a): a is OwnedAsset => !!a).map((a) => [a.id, a]))
    for (const b of best) {
      const card = b.accounts.map((k) => byId.get(k)).find((a) => a && isFrom(b.platform, a))
      if (card) hits.push({ platform: b.platform.name, name: card.content?.metadata?.name?.trim() || 'A card', images: assetImage(card), value: b.dollars, how: 'sold' })
    }
  }
  const hit = hits.reduce<WrappedHit | null>((h, c) => (!h || c.value > h.value ? c : h), null)
  return { platforms, hit }
}

type Check = { id: string; label: string; match: (tx: Tx) => boolean; mints?: string[] }

const touches =
  (...programs: string[]) =>
  (tx: Tx) =>
    programs.some((p) => tx.all.has(p))
const moves =
  (...mints: string[]) =>
  (tx: Tx) =>
    mints.some((m) => tx.tokens.has(m))
const either =
  (...tests: ((tx: Tx) => boolean)[]) =>
  (tx: Tx) =>
    tests.some((t) => t(tx))

// Program ids and mints checked on mainnet on 2026-12-07
const METEORA = ['LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo', 'Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB', 'cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG']
const RAYDIUM = ['675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8', 'CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK', 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C', 'LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj']
const KAMINO_LEND = ['KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD', 'KvauGMspG5k6rtzrqqn7WNn3oZdyKqLKwK2XWQ8FLjd']
const OMNIPAIR = 'omnixgS8fnqHfCcTGKWj6JtKjzpJZ1Y5y9pyFkQDkYE'
/** Pools whose add-liquidity instructions make the wallet an LP */
const LP_PROGRAMS = new Set([...METEORA, OMNIPAIR])
/**
 * Anchor discriminators, sha256("global:<name>")[0..8], of the add-liquidity instructions of
 * Meteora DLMM (add_liquidity*), DAMM v1 (add_balance/add_imbalance/bootstrap_liquidity),
 * DAMM v2 and Omnipair (add_liquidity). Swaps routed through the same pools don't match.
 */
const ADD_LIQUIDITY = new Set([
  'b59d59438fb63448', // add_liquidity
  'e4a24e1c46db7473', // add_liquidity2
  '1c8cee63e7a21595', // add_liquidity_by_weight
  '0703967f94283dc8', // add_liquidity_by_strategy
  '03dd95da6f8d76d5', // add_liquidity_by_strategy2
  '2905eeaf64e106cd', // add_liquidity_by_strategy_one_side
  '5e9b6797465fdca5', // add_liquidity_one_side
  'a1c26754ab47fa9a', // add_liquidity_one_side_precise
  '2133a3c975627de7', // add_liquidity_one_side_precise2
  'a8e3323ebdab54b0', // add_balance_liquidity
  '4f237a54ad0f5dbf', // add_imbalance_liquidity
  '04e4d747e1fd77ce', // bootstrap_liquidity
  'd13b3f5b6fc899e4', // add_liquidity_by_weight2
  'df37e14e8c6406bc', // add_liquidity_by_strategy_one_side2
  '6de657a22c31614b', // initialize_position_and_add_liquidity_by_strategy
  '5c04b0c177b95309', // rebalance_liquidity: DLMM moves the position's liquidity to new bins, adding to it
])
const PHOENIX = 'PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY'
/** Deaton, the Triceratops skull tokenized by Jurassic Finance ($TRCH1) */
const DINO = 'DeatoN4UYU2B658Lh4ZV1VXy1u2ros32UEwnAtCRv4nB'
const SANCTUM = [
  '5ocnV1qiCgaQR8Jb8xWnVbApfaygJ8tNoZfgPwsgx9kx',
  'SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY',
  'SPMBzsVUuoHA4Jm6KunbsotaahvVikZs1JyTW6iJvbn',
  'stkitrT1Uoy18Dk1fTrgPw8W6MVzoCfYoAFT4MLsmhq',
  'unpXTU2Ndrc7WWNyEhQWe4udTzSibLPi25SXv2xbCHQ',
]
/** The biggest liquid staking tokens: INF, JupSOL, JitoSOL, mSOL, bSOL, hSOL, bonkSOL, dSOL, vSOL */
const LSTS = [
  '5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm',
  'jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v',
  'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
  'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So',
  'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1',
  'he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A',
  'BonK1YhkXEGLZzwtcvRTip3gAL9nCeQD7ppZBLXhtTs',
  'Dso1bDeDjCQxTrWHqUUi63oBvV7Mdm6WaobLbQ7gnPQ',
  'vSoLxydx6akxyMD9XEcPvGYNGq6Nn66oqVb3UkGkei7',
]
const ORE = ['oreV3EG1i9BEgiAJ8b177Z2S2rMarzak4NMv1kULvWv', 'oreV2ZymfyeXgNgBdqMkumTqqAprVqgBWQfoYkrtKWQ', 'mineRHF5r6S7HyD9SppBfVMXMavDkJsxwGesEvxZr2A']
const ORE_MINTS = ['oreoU2P8bN6jkk3jbaiVxYnG1dCXcYxwhwyK9jSybcp', 'oreoN2tQbHXVaZsr3pf66A48miqcBXCDJozganhEJgz']
const HYLO = ['HYEXCHtHkBagdStcJCp3xbbb9B7sdMdWXFNj6mdsG4hn', 'HysTabVUfmQBFcmzu1ctRd1Y1fxd66RBpboy1bmtDSQQ', 'hyRouTRDAgn65xyyJ3L5c4k5SFmSdr3NxDV8Euzjy3f']
/** hyUSD, xSOL, sHYUSD */
const HYLO_MINTS = ['5YMkXAYccHSGnHn9nob9xEvv6Pvka9DZWH7nTbotTu9E', '4sWNB8zGWHkh6UnmwiEtzNxL4XrN7uK9tosbESbJFfVs', 'HnnGv3HrSqjRpgdFmx7vQGjntNEoex1SU4e9Lxcxuihz']

/** A pack bought: the wallet signed a payment into one of these ripping treasuries (a sale back is paid out of it) */
const boughtPack =
  (...treasuries: string[]) =>
  (tx: Tx) =>
    tx.signer && treasuries.some((t) => tx.toTreasury.has(t) && !tx.fromTreasury.has(t))

/** The Wrapped checklist: things a Solana user may have done this year */
const CHECKS: Check[] = [
  { id: 'metadao', label: 'MetaDAO investor', match: (tx) => tx.signer && tx.funded },
  { id: 'stocks', label: 'Bought a tokenized stock', match: () => false },
  { id: 'swissborg', label: 'Deposited on SwissBorg', match: () => false },
  {
    id: 'dino',
    label: 'Bought the first on-chain dino',
    match: (tx) => {
      const m = tx.tokens.get(DINO)
      return !!m && m.post > m.pre
    },
    mints: [DINO],
  },
  { id: 'pokemon-gacha', label: 'Ripped a Pokémon pack (Collector Crypt, Phygitals, MimiKrew)', match: either(boughtPack(CC_GACHA, PHYGITALS_TREASURY), (tx) => tx.signer && tx.marks.has(MIMIKREW_FEE_PAYER)) },
  { id: 'ripcars-gacha', label: 'Ripped a Rip Cars or Lego pack', match: boughtPack(RIP_CARS_TREASURY) },
  { id: 'pump', label: 'Pump coin trader', match: () => false },
  { id: 'meteora-lp', label: 'Meteora LP', match: (tx) => METEORA.some((p) => tx.lp.has(p)) },
  { id: 'kamino-lend', label: 'Kamino lender', match: touches(...KAMINO_LEND) },
  { id: 'omnipair-lp', label: 'Omnipair LP', match: (tx) => tx.lp.has(OMNIPAIR) },
  { id: 'lst', label: 'Liquid staking tokens', match: either(touches(...SANCTUM), moves(...LSTS)), mints: LSTS },
  { id: 'raydium', label: 'Raydium', match: touches(...RAYDIUM) },
  { id: 'ore', label: 'ORE', match: either(touches(...ORE), moves(...ORE_MINTS)), mints: ORE_MINTS },
  { id: 'hylo', label: 'Hylo', match: either(touches(...HYLO), moves(...HYLO_MINTS)), mints: HYLO_MINTS },
  { id: 'stonkfun', label: 'StonkFun', match: (tx) => tx.marks.has(STONKFUN_CONFIG) },
  { id: 'phoenix', label: 'Phoenix', match: touches(PHOENIX) },
]

/** Checklist items found outside the transactions' own programs and mints */
type Found = Partial<Record<string, { count: number; held?: boolean; unit?: string }>>

/** How many transactions touched each item of the checklist, and whether the wallet holds its token */
function checklist(txs: Tx[], held: Held | null, found: Found): WrappedCheck[] {
  return CHECKS.map((c) => {
    const f = found[c.id]
    const counter = actionCounter()
    for (const tx of txs) if (!tx.failed && c.match(tx)) counter.add(c.id, tx)
    const count = counter.counts.get(c.id)?.actions ?? 0
    return {
      id: c.id,
      label: c.label,
      ...(f && f.count >= count ? { count: f.count, ...(f.unit && { unit: f.unit }) } : { count }),
      held: !!f?.held || !!c.mints?.some((m) => (held?.get(m)?.ui ?? 0) > 0),
    }
  })
}

/*
 * Badges: slides that show only when the wallet did the thing. Addresses checked on mainnet on 2026-12-17.
 */

const MPL_CORE = 'CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d'
/** Rip Cars collections (Metaplex Core): Hot Wheels cars, and Bricks, LEGO sets and minifigures (from December 2026) */
const HOT_WHEELS = 'DiRqf7eyipQ7nPKtjWzFUZRyWT3M63GC75qyMDHe9Z81'
const BRICKS = 'R9y4zxC5Kwh1MwJq7siy6yAWxGu97LDPuGu9ndB19P3'
/** A pack's card lands in a transaction Rip Cars signs, after the payment: the ones within this window are read */
const DELIVERY_WINDOW = 3600
const MAX_CARD_LOOKUPS = 1000

/**
 * Which Rip Cars collections the wallet pulled from this year, or holds a card of today, with a card of each:
 * one still held first, else one pulled this year
 */
async function ripCarsCollections(url: string, wallet: string, txs: Tx[], collectibles: OwnedAsset[] | null) {
  const found = new Map<string, OwnedAsset>()
  const collectionOf = (a: OwnedAsset) => a.grouping?.find((g) => g.group_key === 'collection')?.group_value
  const keep = (a: OwnedAsset) => {
    const c = collectionOf(a)
    if ((c === HOT_WHEELS || c === BRICKS) && (!found.has(c) || !assetImage(found.get(c)!).length)) found.set(c, a)
  }
  for (const a of collectibles ?? []) keep(a)
  const bought = txs.filter((tx) => !tx.failed && tx.signer && tx.toTreasury.has(RIP_CARS_TREASURY)).map((tx) => tx.blockTime)
  const ids = new Set<string>()
  for (const tx of txs) {
    if (tx.failed || !tx.core || !bought.some((t) => tx.blockTime >= t && tx.blockTime - t <= DELIVERY_WINDOW)) continue
    for (const k of tx.core) if (k !== wallet) ids.add(k)
  }
  if (ids.size) {
    const assets = await rpc<(OwnedAsset | null)[]>(url, 'getAssetBatch', { ids: [...ids].slice(0, MAX_CARD_LOOKUPS) }).catch((): (OwnedAsset | null)[] => [])
    for (const a of assets) if (a) keep(a)
  }
  const card = (c: string) => {
    const a = found.get(c)
    return a ? { name: a.content?.metadata?.name?.trim() || null, images: assetImage(a) } : null
  }
  return { hotWheels: found.has(HOT_WHEELS), bricks: found.has(BRICKS), cards: { hotWheels: card(HOT_WHEELS), bricks: card(BRICKS) } }
}

/** Solana Mobile: the Seeker Genesis Token (one per activated phone, Token-2022 group member) and the SKR token */
const SKR = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
const SEEKER_GROUP = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te'

/** Whether the wallet holds a Seeker Genesis Token: a Token-2022 mint whose group is Seeker's */
async function seekerGenesis(url: string, wallet: string) {
  type Accounts = { value: { account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number } } } } } }[] }
  const res = await rpc<Accounts>(url, 'getTokenAccountsByOwner', [wallet, { programId: TOKEN_2022 }, { encoding: 'jsonParsed' }])
  const mints = res.value
    .map((a) => a.account.data.parsed.info)
    .filter((i) => i.tokenAmount.amount === '1' && i.tokenAmount.decimals === 0)
    .map((i) => i.mint)
    .slice(0, 100)
  if (!mints.length) return false
  type Mints = { value: ({ data: { parsed?: { info?: { extensions?: { extension: string; state?: { group?: string } }[] } } } } | null)[] }
  const info = await rpc<Mints>(url, 'getMultipleAccounts', [mints, { encoding: 'jsonParsed' }])
  return info.value.some((m) => m?.data.parsed?.info?.extensions?.some((e) => e.extension === 'tokenGroupMember' && e.state?.group === SEEKER_GROUP))
}

const KYSOL = 'kySo1nETpsZE2NWe5vj2C64mPSciH1SppmHb4XieQ7B'
const JITOSOL = 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn'
const MSOL = 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So'
const SYRUP_USDC = 'AvZZF1YaZDziPY2RCK4oJrRVrbN3mTD9NL24hPeaZeUj'
const ONYC = '5Y8NV33Vv7WbnLfq3zBcKSdYPrk7g2KoiQoe7M2tcxp5'
const USDY = 'A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6'
const PRIME = '3b8X44fLF9ooXaUm3hhSgjpmVs6rZZ3pPoGnGahc3Uu7'

type Usage = { name: string; programs?: string[]; mints?: string[] }

/** Yield strategies YieldCompass rates, by the protocol's own token or program; the logo is its token's, or a local one */
const YIELD_STRATEGIES: (Usage & { logo: string })[] = [
  { name: 'Kyros', mints: [KYSOL], logo: KYSOL },
  { name: 'Jito', mints: [JITOSOL], logo: '/apps/jito.network.png' },
  { name: 'Marinade', mints: [MSOL], logo: MSOL },
  { name: 'Kamino', programs: KAMINO_LEND, logo: '/apps/kamino.com.png' },
  { name: 'Maple', mints: [SYRUP_USDC], logo: SYRUP_USDC },
  { name: 'OnRe', mints: [ONYC], logo: ONYC },
]

/** Privacy apps: Privacy Cash's shielded pool, and apps running on Arcium's encrypted execution (Umbra...) */
const PRIVACY: Usage[] = [
  { name: 'Privacy Cash', programs: ['9fhQBbumKEFuXtMBDw8AaQyAjCorLGJQiS3skWZdQyQD'] },
  { name: 'Arcium', programs: ['Arcj82pX7HxYKLR92qvgZUAd7vGS1k4hQvAFcPATFdEQ'] },
]

/**
 * 2026's Solana exploits where users' funds sat in the hacked product, from the user's research of 2026-12-17
 * (DefiLlama, SlowMist, rekt, post-mortems). Program ids and mints checked on mainnet on 2026-12-18. Left out:
 * prop AMMs reached through aggregators (GoonFi, Aquifer: the market maker's funds), Raydium's retired AMM v3 and
 * Across' relayer (no user funds), Coffer and the WAX bridge (a few dollars on Solana), Degen Coin Flip (no program
 * found). Rain's card programs hold Avici's and Tria's card balances. `at` is the day of the exploit (UTC).
 */
const HACKS: (Usage & { at: number; lost: number })[] = [
  { name: 'Step Finance', at: Date.UTC(2026, 0, 31) / 1000, lost: 27_000_000, programs: ['Stk5NCWomVN3itaFjLu382u9ibb5jMSHEsh6CuhaGjB'], mints: ['StepAscQoEioFxxWGnh2sLBDFp9d8rvKz2Yp39iDpyT', 'xStpgUCss9piqeFUk2iLVcvJEGhAdJxJQuwLkXP555G'] },
  { name: 'StakeNova', at: Date.UTC(2026, 1, 27) / 1000, lost: 137_000, programs: ['C2Pih4xC7qtZ1PPuQhP1cH3fmQxM4gHYFJupkHLySLcJ'], mints: ['noVAT4aYxYeKBLuPXG58FngNnnKEQxt4RZtu8f3wFLE'] },
  { name: 'Drift', at: Date.UTC(2026, 3, 1) / 1000, lost: 285_000_000, programs: ['dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH'] },
  { name: 'DeFiTuna', at: Date.UTC(2026, 6, 16) / 1000, lost: 580_000, programs: ['tuna4uSQZncNeeiAMKbstuxA9CUkHH6HmC64wgmnogD'] },
  { name: 'Allbridge', at: Date.UTC(2026, 6, 19) / 1000, lost: 1_650_000, programs: ['BrdgN2RPzEMWF96ZbnnJaUtQDQx7VRXYaHHbYCBvceWB'] },
  { name: 'FlashTrade', at: Date.UTC(2026, 6, 21) / 1000, lost: 98_000, programs: ['FLASH6Lo6h3iasJKWDs2F8TkW2UKf3s15C8PMGuVfgBn'] },
  { name: 'Avici · Tria', at: Date.UTC(2026, 7, 28) / 1000, lost: 1_100_000, programs: ['26DkA98jjctzPkBEteUsN935CR4dsKx3XvjrtE7MeL4a', '3zVB27Gap6fbxpAcV2hsBBUcV3vRjkCikBXREiyBzDuc'] },
  // Dominion's SILV silver token: treasury keys compromised, the stolen SILV dumped (Dominion shut down in October)
  { name: 'Dominion', at: Date.UTC(2026, 8, 11) / 1000, lost: 238_000, mints: ['SiLVFMgD3eD2rgK628NbTBq9MnuJF5FW2CRaVyTB35L'] },
  { name: 'Vanish', at: Date.UTC(2026, 8, 20) / 1000, lost: 335_000, programs: ['vanshF62ku4jVVdf8DS47SXuJC1rq8qokGSANAomhey'] },
  { name: 'Loopscale', at: Date.UTC(2026, 10, 1) / 1000, lost: 933_000, programs: ['1oopBoJG58DgkUVKkEzKgyG9dvRmpgeEm1AVjoHkF78'] },
  // Unbacked CYBER minted on Solana through a forged LayerZero message, then sold
  { name: 'Cyber', at: Date.UTC(2026, 10, 21) / 1000, lost: 1_100_000, mints: ['5gzCDgVf5Nk6gosa5dpYZV6P6RiAytvCyQUaMwAVyf8z'] },
  { name: 'DiversiFi', at: Date.UTC(2026, 10, 27) / 1000, lost: 353_000, programs: ['3vyr9DRfMZb2KvUQdnps7YG3PY38XdguLBQaJ2DFkSxk'] },
  { name: 'GMX', at: Date.UTC(2026, 11, 5) / 1000, lost: 420_000, programs: ['Gmso1uvJnLbawvw7yezdfCDcPydwW2s2iqG3w6MDucLo'] },
  { name: 'Hylo', at: Date.UTC(2026, 11, 11) / 1000, lost: 9_860_000, programs: HYLO, mints: HYLO_MINTS },
  { name: 'Omnipair', at: Date.UTC(2026, 11, 14) / 1000, lost: 165_000, programs: [OMNIPAIR] },
  // Its staking pools' lending side: the pools' receipt tokens, lstSOL and the USDC one
  { name: 'Lavarage', at: Date.UTC(2026, 11, 14) / 1000, lost: 262_000, programs: ['85vAnW1P89t9tdNddRGk6fo5bDxhYAY854NfVJDqzf7h'], mints: ['1stqQC3rTGhCwsXsXqF8qEwz7LQ2euK858V7adB7gaQ', 'usd17M4wqDEpKvukyJVA9BuW8SVcugq8Kw31x22Pqc9'] },
]

const uses = (u: Usage) => (tx: Tx) => !tx.failed && (!!u.programs?.some((p) => tx.all.has(p)) || !!u.mints?.some((m) => tx.tokens.has(m)))
const holds = (u: Usage, held: Held | null) => !!u.mints?.some((m) => (held?.get(m)?.ui ?? 0) > 0)

/** A Rip Cars card: its name and image candidates (Helius CDN first) */
export type RipCard = { name: string | null; images: string[] }

export type WrappedBadges = {
  /** Firsts on chain: Deaton the dino, a Rip Cars Hot Wheels car, a Bricks LEGO set, and the wallet's card of each */
  history: {
    dino: boolean
    hotWheels: boolean
    bricks: boolean
    cards: { hotWheels: RipCard | null; bricks: RipCard | null }
  }
  /** The yield strategies rated by YieldCompass the wallet used, with their logo */
  smart: { strategies: { name: string; images: string[] }[] }
  /** Liquid staking tokens traded or held (Sanctum's list and kySOL), and whether it used Sanctum's own programs */
  staking: { tokens: BadgeToken[]; kysol: boolean; sanctum: boolean }
  /** Exploited protocols the wallet used before the exploit */
  hacks: { name: string; day: string; lost: number }[]
  seeker: { genesis: boolean; skr: boolean }
  privacy: { apps: string[]; transactions: number }
  /** Real-world assets traded this year or held today, tokenized stocks included */
  rwa: { tokens: BadgeToken[] }
}

function badges(
  txs: Tx[],
  held: Held | null,
  found: { dino: boolean; rip: Omit<WrappedBadges['history'], 'dino'>; genesis: boolean; tokens: Awaited<ReturnType<typeof walletTokens>> },
): WrappedBadges {
  const logo = (l: string) => (l.startsWith('/') ? [l] : (found.tokens.icons.get(l) ?? []))
  const used = (u: Usage) => holds(u, held) || txs.some(uses(u))
  const privateTxs = txs.filter((tx) => PRIVACY.some((u) => uses(u)(tx)))
  return {
    history: { dino: found.dino, ...found.rip },
    smart: { strategies: YIELD_STRATEGIES.filter(used).map((u) => ({ name: u.name, images: logo(u.logo) })) },
    staking: {
      tokens: found.tokens.lst,
      kysol: found.tokens.lst.some((t) => t.mint === KYSOL),
      sanctum: txs.some(uses({ name: 'Sanctum', programs: SANCTUM })),
    },
    hacks: HACKS.filter((h) => txs.some((tx) => tx.blockTime < h.at && uses(h)(tx))).map((h) => ({ name: h.name, day: day(h.at), lost: h.lost })),
    seeker: { genesis: found.genesis, skr: used({ name: 'SKR', mints: [SKR] }) },
    privacy: { apps: PRIVACY.filter((u) => privateTxs.some(uses(u))).map((u) => u.name), transactions: privateTxs.length },
    rwa: { tokens: found.tokens.rwa },
  }
}

/** Tokenized stocks (xStocks, Sunrise/Backpack Securities, Ondo...): Jupiter tags them "stocks" once verified */
const isStock = (t: JupiterToken | undefined) => !!t?.tags?.includes('stocks') && t.tags.includes('verified')

/** A token the wallet traded this year or holds today, with its logo */
export type BadgeToken = { mint: string; symbol: string; images: string[]; held: boolean }

/** Real-world assets Jupiter doesn't tag "rwa": treasuries, reinsurance, credit, home equity */
const RWA_MINTS = [USDY, ONYC, SYRUP_USDC, PRIME]
/** Mints looked up on every wallet, for the logos of the yield strategies */
const STRATEGY_MINTS = [KYSOL, JITOSOL, MSOL, SYRUP_USDC, ONYC]

/**
 * The tokens the wallet moved this year or holds today, sorted out with Jupiter's tags: tokenized stocks (and the
 * transactions that bought one), real-world assets, and liquid staking tokens (Sanctum's list, tagged "lst", plus
 * kySOL, Kyros' restaked SOL). Each list goes from the most traded token to the least.
 */
async function walletTokens(txs: Tx[], held: Held | null, jupiter: JupiterLookup) {
  const moves = new Map<string, number>()
  for (const tx of txs) {
    if (tx.failed) continue
    for (const [mint, m] of tx.tokens) if (!QUOTE_MINTS.has(mint) && m.decimals > 0 && delta(m) !== 0n) moves.set(mint, (moves.get(mint) ?? 0) + 1)
  }
  const holding = new Set([...(held ?? [])].filter(([, h]) => h.ui > 0).map(([mint]) => mint))
  const known = [...RWA_MINTS, KYSOL].filter((m) => moves.has(m) || holding.has(m))
  // Busy wallets touch thousands of coins: the most recent ones are looked up
  const tokens = await jupiter([...known, ...STRATEGY_MINTS, ...[...moves.keys()].reverse().slice(0, 400), ...[...holding].slice(0, 100)])
  const stocks = new Set([...tokens.values()].filter(isStock).map((t) => t.id))
  const list = (keep: (t: JupiterToken) => boolean): BadgeToken[] =>
    [...tokens.values()]
      .filter((t) => (moves.has(t.id) || holding.has(t.id)) && keep(t))
      .sort((a, b) => (moves.get(b.id) ?? 0) - (moves.get(a.id) ?? 0))
      .map((t) => ({ mint: t.id, symbol: t.symbol ?? shortMint(t.id), images: t.icon ? [t.icon] : [], held: holding.has(t.id) }))
  return {
    stocks: {
      count: txs.filter((tx) => !tx.failed && [...tx.tokens].some(([mint, m]) => stocks.has(mint) && delta(m) > 0n)).length,
      held: [...holding].some((mint) => stocks.has(mint)),
    },
    rwa: list((t) => isStock(t) || !!t.tags?.includes('rwa') || RWA_MINTS.includes(t.id)),
    lst: list((t) => !!t.tags?.includes('lst') || t.id === KYSOL),
    icons: new Map([...tokens.values()].filter((t) => t.icon).map((t) => [t.id, [t.icon!]])),
  }
}
const shortMint = (m: string) => `${m.slice(0, 4)}…`

/**
 * Transfers to SwissBorg. SwissBorg sweeps a deposit address to its hot wallet right after funds land, so for each
 * address the wallet paid, the few transactions that follow the first payment are read: a sweep among them makes
 * it a SwissBorg deposit address. The most paid addresses are looked at first, up to MAX_RECIPIENTS.
 */
async function swissborgDeposits(url: string, txs: Tx[]) {
  const paid = new Map<string, { count: number; first: number }>()
  for (const tx of txs) {
    for (const to of tx.paid) {
      const p = paid.get(to)
      paid.set(to, { count: (p?.count ?? 0) + 1, first: p?.first ?? tx.blockTime })
    }
  }
  const candidates = [...paid].sort((a, b) => b[1].count - a[1].count || b[1].first - a[1].first).slice(0, MAX_RECIPIENTS)
  const isSwept = async ([address, { first }]: (typeof candidates)[number]) => {
    if (address === SWISSBORG_HOT) return true
    const res = await rpc<Page<FullTransaction>>(url, 'getTransactionsForAddress', [
      address,
      {
        transactionDetails: 'full',
        encoding: 'json',
        maxSupportedTransactionVersion: 0,
        sortOrder: 'asc',
        limit: SWEEP_WINDOW,
        filters: { blockTime: { gte: first } },
      },
    ]).catch(() => null)
    return !!res?.data.some((tx) => {
      const m = tx.transaction.message
      const signers = m.accountKeys.slice(0, m.header.numRequiredSignatures)
      // SwissBorg's sweeper key co-signs every sweep; a token deposit can be swept by a SwissBorg fee payer rather
      // than the deposit address itself. Otherwise the address must send to SwissBorg's hot wallet itself.
      const swissborg = signers.includes(SWISSBORG_SWEEPER) || (signers.includes(address) && m.accountKeys.includes(SWISSBORG_HOT))
      // The sweeper also co-signs SwissBorg's withdrawals: in a sweep the money leaves the address, it doesn't land there
      return swissborg && sendsOut(tx, address)
    })
  }
  const swept: boolean[] = new Array(candidates.length)
  let next = 0
  const worker = async () => {
    while (next < candidates.length) {
      const i = next++
      swept[i] = await isSwept(candidates[i])
    }
  }
  await Promise.all(Array.from({ length: SWEEP_CONCURRENCY }, worker))
  return candidates.reduce((n, [, p], i) => n + (swept[i] ? p.count : 0), 0)
}

/** Whether SOL (beyond the fee it paid) or a token owned by the address left it in this transaction */
function sendsOut(tx: FullTransaction, address: string) {
  const meta = tx.meta
  if (!meta || meta.err) return false
  const keys = [...tx.transaction.message.accountKeys, ...(meta.loadedAddresses?.writable ?? []), ...(meta.loadedAddresses?.readonly ?? [])]
  const at = keys.indexOf(address)
  if (at >= 0 && (meta.postBalances?.[at] ?? 0) - (meta.preBalances?.[at] ?? 0) + (at === 0 ? meta.fee : 0) < 0) return true
  const owned = new Map<string, bigint>()
  for (const b of meta.preTokenBalances ?? []) if (b.owner === address) owned.set(b.mint, (owned.get(b.mint) ?? 0n) + BigInt(b.uiTokenAmount.amount))
  for (const b of meta.postTokenBalances ?? []) if (b.owner === address) owned.set(b.mint, (owned.get(b.mint) ?? 0n) - BigInt(b.uiTokenAmount.amount))
  return [...owned.values()].some((left) => left > 0n)
}

type Asset = {
  id: string
  content?: {
    metadata?: { symbol?: string; name?: string }
    links?: { image?: string }
    files?: { cdn_uri?: string; uri?: string }[]
  }
}
type TokenInfo = { symbol?: string; name?: string; images: string[] }

type JupiterToken = { id: string; symbol?: string; name?: string; icon?: string; tags?: string[] }

/** Jupiter's token list: icons on its own CDN (steadier than IPFS gateways) and tags */
type JupiterLookup = (mints: string[]) => Promise<Map<string, JupiterToken>>

/** Looks each mint up once per request, however many parts of the answer ask for it */
function jupiterLookup(): JupiterLookup {
  const known = new Map<string, JupiterToken | null>()
  return async (mints) => {
    const missing = [...new Set(mints)].filter((m) => !known.has(m))
    await Promise.all(
      Array.from({ length: Math.ceil(missing.length / 100) }, async (_, i) => {
        const batch = missing.slice(i * 100, i * 100 + 100)
        const res = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${batch.join(',')}`).catch(() => null)
        if (!res?.ok) return
        for (const t of (await res.json()) as JupiterToken[]) known.set(t.id, t)
        for (const m of batch) if (!known.has(m)) known.set(m, null)
      }),
    )
    return new Map(mints.flatMap((m) => (known.get(m) ? [[m, known.get(m)!] as const] : [])))
  }
}

/**
 * Symbol, name and image candidates for each mint. Images are tried in order by the page: Jupiter's copy first,
 * then Helius's image CDN, then the original link (IPFS gateways often rate limit).
 */
async function describe(url: string, mints: string[], jupiter: JupiterLookup): Promise<Map<string, TokenInfo>> {
  const out = new Map<string, TokenInfo>([[SOL_MINT, { symbol: 'SOL', name: 'Solana', images: [] }]])
  const ids = [...new Set(mints)].filter((m) => !out.has(m))
  if (!ids.length) return out
  const [assets, listed] = await Promise.all([
    rpc<(Asset | null)[]>(url, 'getAssetBatch', { ids }).catch((): (Asset | null)[] => []),
    jupiter(ids).catch(() => new Map<string, JupiterToken>()),
  ])
  const byId = new Map(assets.filter((a): a is Asset => !!a).map((a) => [a.id, a]))
  for (const mint of ids) {
    const a = byId.get(mint)
    const j = listed.get(mint)
    const file = a?.content?.files?.[0]
    const images = [j?.icon, file?.cdn_uri, a?.content?.links?.image, file?.uri].filter((u): u is string => !!u && /^https:\/\//.test(u))
    out.set(mint, {
      symbol: a?.content?.metadata?.symbol?.trim() || j?.symbol?.trim() || undefined,
      name: a?.content?.metadata?.name?.trim() || j?.name?.trim() || undefined,
      images: [...new Set(images)],
    })
  }
  return out
}

/** Not a favorite token: SOL, stablecoins, and LP receipts (e.g. "OM.US-omLP") */
const BORING_SYMBOL = /^(w?SOL|USD.*|.*USD|EURC|PYUSD|USDG|USD1|FDUSD|.*LP)$/i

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

/** A ripping item of the checklist: packs bought on these platforms, and whether their cards are still held */
const packs = (platforms: WrappedRip[]) => ({ count: platforms.reduce((n, r) => n + r.packs, 0), unit: 'pack', held: platforms.some((r) => r.cards > 0) })

/* ---------- FairScale ---------- */

type FairLine = { top: string | null; score: number | null; raw: string | null }
type FairOnchain = Partial<Record<'holdings' | 'trade_behaviour' | 'finances' | 'activity', Record<string, FairLine>>> & { fairscore?: number }
type FairResponse = FairOnchain & { fairscore?: number | null; tier?: string; onchain?: FairOnchain }

/** On-chain lines shown on the slide, at most */
const MAX_HIGHLIGHTS = 3

/** The wallet's FairScore (10 FairScale credits a call; the edge cache keeps the answer with the rest) */
async function readFairScore(key: string, wallet: string): Promise<WrappedFairScore | null> {
  const res = await fetch(`https://backend.api.fairscale.xyz/api/v1/sold/score?wallet=${wallet}`, { headers: { fairkey: key, Accept: 'application/json' } })
  if (!res.ok) return null
  const body = (await res.json()) as FairResponse
  if (typeof body.fairscore !== 'number') return null
  // With an X account linked the headline is the 0-100 composite and the on-chain part moves under `onchain`
  const composite = !!body.onchain
  const onchain = body.onchain ?? body
  const lines = (['activity', 'trade_behaviour', 'finances', 'holdings'] as const).flatMap((section) =>
    Object.entries(onchain[section] ?? {}).flatMap(([label, l]) => {
      const top = parseFloat(l.top ?? '')
      // A line scored by being at the top: "top 2%" of transactions is a lot of them, of failed ones is few
      return l.raw && l.score != null && Number.isFinite(top) && top < 50 && label !== 'Failed transactions' ? [{ label, top, raw: l.raw }] : []
    }),
  )
  return {
    score: body.fairscore,
    max: composite ? 100 : 800,
    ...(body.tier && { tier: body.tier }),
    highlights: lines.sort((a, b) => a.top - b.top).slice(0, MAX_HIGHLIGHTS),
  }
}

/** Adds the price chart to the best and worst trades, when a CoinGecko key is set */
async function withCharts<T extends { best: Chartable | null; worst: Chartable | null }>(key: string | undefined, trades: T) {
  const chart = async (t: Chartable | null) => (t ? { ...t, chart: key ? await priceChart(key, t.mint, t.from, t.to).catch(() => []) : [] } : null)
  const [best, worst] = await Promise.all([chart(trades.best), chart(trades.worst)])
  return { ...trades, best, worst }
}
type Chartable = Omit<WrappedTrade, 'chart' | 'symbol' | 'name' | 'images'>

export async function computeWrapped(env: Env, wallet: string): Promise<Wrapped> {
  const url = env.HELIUS_RPC_URL
  const jupiter = jupiterLookup()
  const [calendar, firstSeen, read, held, solToday, solHistory, ownership, collectibles, fairScore] = await Promise.all([
    readCalendar(url, wallet),
    readFirstSeen(url, wallet).catch(() => null),
    readTransactions(url, wallet),
    readBalances(url, wallet).catch(() => null),
    readPrices([SOL_MINT])
      .then((p) => p.get(SOL_MINT) ?? null)
      .catch(() => null),
    readSolHistory(env.COINGECKO_API_KEY).catch(() => null),
    env.RESOLVED_API_KEY ? readOwnership(env.RESOLVED_API_KEY, wallet) : Promise.resolve(null),
    readCollectibles(url, wallet).catch(() => null),
    env.FAIRSCALE_API_KEY ? readFairScore(env.FAIRSCALE_API_KEY, wallet).catch(() => null) : Promise.resolve(null),
  ])
  const { topMints, ...summary } = summarise(read.txs)
  const first = firstTransaction(read.txs)
  // Today's price from Jupiter, or the last day of the history when Jupiter doesn't answer
  const solNow = solToday ?? (solHistory?.size ? [...solHistory.values()].at(-1)! : null)
  const solPrice: SolPrice | null = solNow ? (t) => solHistory?.get(day(t)) ?? solNow : null

  const [trades, tokens, swissborg, rip, ripCars, genesis] = await Promise.all([
    held && solPrice ? withCharts(env.COINGECKO_API_KEY, bestAndWorst(read.txs, held, solPrice)).catch(() => null) : null,
    walletTokens(read.txs, held, jupiter).catch(() => ({ stocks: { count: 0, held: false }, rwa: [], lst: [], icons: new Map<string, string[]>() })),
    swissborgDeposits(url, read.txs).catch(() => 0),
    ripping(url, read.txs, collectibles, solPrice).catch(() => ({ platforms: [], hit: null })),
    ripCarsCollections(url, wallet, read.txs, collectibles).catch(() => ({ hotWheels: false, bricks: false, cards: { hotWheels: null, bricks: null } })),
    seekerGenesis(url, wallet).catch(() => false),
  ])

  const checks = checklist(read.txs, held, {
    pump: { count: summary.pumpTokens, unit: 'coin' },
    stocks: tokens.stocks,
    swissborg: { count: swissborg, unit: 'deposit' },
    // 01Resolved counts every ICO the wallet joined, beyond the transactions read
    metadao: { count: ownership?.icos.length ?? 0, unit: 'ICO', held: !!ownership?.holdings.length },
    // Packs counted one by one (several bought in a minute are still several packs); cards kept from a
    // platform tick its item even when the packs were bought before the year
    'pokemon-gacha': packs(rip.platforms.filter((r) => r.platform !== 'Rip Cars')),
    'ripcars-gacha': packs(rip.platforms.filter((r) => r.platform === 'Rip Cars')),
  })

  const info = await describe(
    url,
    [
      ...topMints.map(([mint]) => mint),
      ...(first?.moves.map((m) => m.mint) ?? []),
      ...(trades?.best ? [trades.best.mint] : []),
      ...(trades?.worst ? [trades.worst.mint] : []),
    ],
    jupiter,
  )
  const named = <T extends { mint: string }>(t: T) => ({ ...t, ...(info.get(t.mint) ?? { images: [] }) })

  return {
    wallet,
    year: YEAR,
    generatedAt: Math.floor(Date.now() / 1000),
    solana: {
      ...calendar,
      firstSeen,
      analysed: read.txs.length,
      complete: read.complete,
      ...summary,
      nfts: collectibles?.length ?? summary.nfts,
      ripping: rip.platforms,
      hit: rip.hit,
      fairScore,
      tokens: topMints
        .map(([mint, count]) => named({ mint, count }))
        .filter((t) => !t.symbol || !BORING_SYMBOL.test(t.symbol))
        // LP tokens can copy their pool token's metadata: one entry per symbol, the most used
        .filter((t, i, all) => !t.symbol || all.findIndex((o) => o.symbol === t.symbol) === i)
        .slice(0, 5),
      firstTx: first && { ...first, moves: first.moves.map((m) => ({ mint: m.mint, amount: m.amount, symbol: info.get(m.mint)?.symbol, images: info.get(m.mint)?.images ?? [] })) },
      trades: trades && {
        positions: trades.positions,
        best: trades.best && named(trades.best),
        worst: trades.worst && named(trades.worst),
        solPricing: solHistory?.size ? 'daily' : 'today',
      },
      checks,
      badges: badges(read.txs, held, {
        dino: checks.some((c) => c.id === 'dino' && (c.count > 0 || c.held)),
        rip: ripCars,
        genesis,
        tokens,
      }),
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
  // Every try counts, a cached result too: one row per wallet in D1 (see ../stats)
  waitUntil(recordWallet(env, wallet).catch(() => {}))

  const edge = (caches as unknown as { default: Cache }).default
  // Bump the version when the result changes shape or gains data, so cached results are not served
  const key = new Request(`${new URL(request.url).origin}/api/wrapped/cache/v20/${YEAR}/${wallet}`)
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
