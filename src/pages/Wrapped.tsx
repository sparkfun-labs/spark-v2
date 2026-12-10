import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useWallet } from '@solana/wallet-adapter-react'
import { ArrowUpRight, Button, Glow, Pill, cx } from '../components/ui'
import { CountUp } from '../components/CountUp'
import { useConnectWallet, isPhone } from '../components/ConnectWallet'
import { IDEAS } from '../data/ideas'
import { formatNumber, formatUsd, shortAddress } from '../lib/links'
import { WRAPPED_YEAR, calendarStats, fetchWrapped, formatDay, isSolanaAddress, multiple, persona, type Wrapped as WrappedData, type WrappedMove, type WrappedTrade } from '../lib/wrapped'
import { canvasBlob, cardStat, drawWrappedCard, type CardStat } from '../lib/wrappedCard'

/*
 * Solana Wrapped: /wrapped asks for a wallet, /wrapped/<address> tells its year as a few story slides and ends on a
 * card to share. Everything comes from functions/api/wrapped.ts in one request.
 */

export default function Wrapped() {
  const { wallet } = useParams()
  if (!wallet) return <Start />
  if (!isSolanaAddress(wallet)) return <Start error="That doesn’t look like a Solana address." />
  return <Story key={wallet} wallet={wallet} />
}

/* ---------- Start ---------- */

function Start({ error: initialError }: { error?: string }) {
  const navigate = useNavigate()
  const { publicKey } = useWallet()
  const connect = useConnectWallet()
  const [address, setAddress] = useState('')
  const [error, setError] = useState(initialError)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const a = address.trim()
    if (!a) return setError('Paste a wallet address first.')
    if (!isSolanaAddress(a)) return setError('That doesn’t look like a Solana address.')
    navigate(`/wrapped/${a}`)
  }

  return (
    <section className="relative mx-auto flex min-h-[calc(100svh-72px)] max-w-[1072px] flex-col items-center justify-center px-5 py-20 text-center">
      <Glow className="top-10 left-1/2 h-[420px] w-[620px] -translate-x-1/2" />
      <div className="rise">
        <Pill dot>Wrapped {WRAPPED_YEAR}</Pill>
      </div>
      <h1 className="rise mt-6 text-[clamp(2.75rem,8vw,5.5rem)] leading-[0.95] font-bold text-balance [animation-delay:80ms]">
        Your year on <span className="text-brand-gradient">Solana</span>
      </h1>
      <p className="rise mt-5 max-w-md text-pretty text-muted [animation-delay:160ms]">
        Transactions, apps, tokens, fees, and your ownership coins if you have some. One wallet, one card to share.
      </p>

      <form onSubmit={submit} className="rise mt-10 flex w-full max-w-lg flex-col gap-3 [animation-delay:240ms]" noValidate>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={address}
            onChange={(e) => {
              setAddress(e.target.value)
              setError(undefined)
            }}
            placeholder="Paste a Solana wallet address"
            aria-label="Solana wallet address"
            aria-invalid={!!error}
            spellCheck={false}
            autoComplete="off"
            className="h-12 min-w-0 flex-1 rounded-xl border border-line bg-card px-4 font-mono text-sm outline-none placeholder:font-sans placeholder:text-muted focus:border-brand"
          />
          <Button type="submit" size="lg">
            See my year
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-left text-sm text-error">
            {error}
          </p>
        )}
        <div className="mt-2 flex items-center justify-center gap-2 text-sm text-muted">
          {publicKey ? (
            <button type="button" onClick={() => navigate(`/wrapped/${publicKey.toBase58()}`)} className="font-medium text-ink underline-offset-4 hover:underline">
              Use my connected wallet ({shortAddress(publicKey.toBase58())})
            </button>
          ) : (
            <>
              or
              <button type="button" onClick={connect} className="font-medium text-ink underline-offset-4 hover:underline">
                connect your wallet
              </button>
            </>
          )}
        </div>
      </form>
    </section>
  )
}

/* ---------- Story ---------- */

const LOADING = ['Reading your 2026…', 'Counting your transactions…', 'Finding your favorite apps…', 'Checking your ownership coins…']

function Story({ wallet }: { wallet: string }) {
  const [data, setData] = useState<WrappedData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    fetchWrapped(wallet)
      .then((d) => {
        preloadAppLogos([...d.solana.apps, ...d.solana.ripping.map((r) => ({ name: r.platform }))])
        for (const src of d.solana.hit?.images.slice(0, 1) ?? []) new Image().src = src
        if (live) setData(d)
      })
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [wallet, attempt])

  if (error) {
    return (
      <Centered>
        <p className="text-2xl font-bold">Something went wrong</p>
        <p className="mt-2 max-w-sm text-muted">{error}</p>
        <div className="mt-6 flex gap-2">
          <Button
            onClick={() => {
              setError(null)
              setAttempt((n) => n + 1)
            }}
          >
            Try again
          </Button>
          <Button variant="secondary" to="/wrapped">
            Another wallet
          </Button>
        </div>
      </Centered>
    )
  }
  if (!data) return <Loading />
  return <Slides data={data} />
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex min-h-[calc(100svh-72px)] max-w-md flex-col items-center justify-center px-5 py-16 text-center">{children}</div>
}

function Loading() {
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % LOADING.length), 1800)
    return () => clearInterval(t)
  }, [])
  return (
    <Centered>
      <div className="relative h-16 w-16">
        <div className="absolute inset-0 animate-ping rounded-full bg-brand/30" />
        <div className="absolute inset-2 rounded-full bg-brand-gradient" />
      </div>
      <p key={i} className="rise mt-8 text-lg font-medium">
        {LOADING[i]}
      </p>
      <p className="mt-2 text-sm text-muted">Busy wallets take a few seconds.</p>
    </Centered>
  )
}

type Slide = { key: string; content: ReactNode }

function Slides({ data }: { data: WrappedData }) {
  const slides = useMemo(() => buildSlides(data), [data])
  const [index, setIndex] = useState(0)
  const last = slides.length - 1

  const go = useCallback((d: number) => setIndex((i) => Math.min(Math.max(i + d, 0), last)), [last])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowRight' || e.key === ' ') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [go])

  // Swipe on phones
  const touch = useRef<number | null>(null)

  return (
    <div className="mx-auto flex max-w-[1072px] flex-col items-center px-4 pt-3 pb-12 sm:pt-6">
      <div
        className="relative isolate flex h-[min(740px,calc(100svh-150px))] min-h-[540px] w-full max-w-[440px] flex-col overflow-clip rounded-3xl border border-line bg-card shadow-float select-none"
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current == null) return
          const dx = e.changedTouches[0].clientX - touch.current
          touch.current = null
          if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
        }}
      >
        <Glow className="-top-24 -right-24 h-[340px] w-[340px]" />

        {/* Progress */}
        <div className="relative z-10 flex gap-1 px-4 pt-4">
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              aria-label={`Slide ${i + 1}`}
              onClick={() => setIndex(i)}
              className="h-1 flex-1 overflow-hidden rounded-full bg-surface-hover"
            >
              <span className={cx('block h-full rounded-full bg-brand transition-[width] duration-500', i <= index ? 'w-full' : 'w-0')} />
            </button>
          ))}
        </div>

        {/* Tap zones: left half goes back, right half goes forward (the last slide keeps its buttons clickable) */}
        {index < last && (
          <>
            <button type="button" aria-label="Previous" onClick={() => go(-1)} className="absolute inset-y-0 left-0 z-10 w-1/3 cursor-w-resize" />
            <button type="button" aria-label="Next" onClick={() => go(1)} className="absolute inset-y-0 right-0 z-10 w-2/3 cursor-e-resize" />
          </>
        )}

        <div key={slides[index].key} className="slide-in relative flex flex-1 flex-col justify-center-safe overflow-y-auto px-7 py-8">
          {slides[index].content}
        </div>

        <div className="relative z-10 flex items-center justify-between px-5 pb-4 text-xs text-muted">
          <span className="font-mono">{shortAddress(data.wallet)}</span>
          <span>
            {index + 1} / {slides.length}
          </span>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => go(-1)} disabled={index === 0}>
          Back
        </Button>
        {index < last ? (
          <>
            <Button size="sm" onClick={() => go(1)}>
              Next
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setIndex(last)}>
              Skip to my card
            </Button>
          </>
        ) : (
          <Button variant="ghost" size="sm" to="/wrapped">
            Try another wallet
          </Button>
        )}
      </div>
    </div>
  )
}

/* ---------- Slides ---------- */

const sparkTickers = new Set(IDEAS.map((i) => i.ticker.toUpperCase()))

function buildSlides(w: WrappedData): Slide[] {
  const s = w.solana
  const o = w.ownership
  const cal = calendarStats(s.days)
  const p = persona(w)
  const slides: Slide[] = []

  slides.push({
    key: 'intro',
    content: (
      <div className="text-center">
        <p className="text-xs font-medium tracking-wide text-brand uppercase">Wrapped {WRAPPED_YEAR}</p>
        <p className="mt-4 text-5xl leading-[0.95] font-bold">
          Your year on <span className="text-brand-gradient">Solana</span>
        </p>
        {s.firstSeen && (
          <p className="mt-6 text-muted">
            On Solana since{' '}
            <span className="font-medium text-ink">
              {new Date(s.firstSeen * 1000).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </span>
          </p>
        )}
        <p className="mt-10 text-sm text-muted">Tap to start →</p>
      </div>
    ),
  })

  if (s.firstTx) slides.push({ key: 'first', content: <FirstTransaction tx={s.firstTx} /> })

  if (s.transactions === 0) {
    slides.push({
      key: 'quiet',
      content: (
        <div className="text-center">
          <p className="text-4xl font-bold">A quiet year</p>
          <p className="mt-3 text-muted">This wallet made no transaction in {WRAPPED_YEAR}. Try the wallet you use every day.</p>
        </div>
      ),
    })
  } else {
    slides.push({
      key: 'activity',
      content: (
        <div>
          <Label>This year you made</Label>
          <Big>
            <CountUp value={formatNumber(s.transactions)} />
            {s.capped && '+'}
          </Big>
          <p className="mt-1 text-lg font-medium">transactions, on {formatNumber(cal.activeDays)} different days.</p>
          <Heatmap days={s.days} className="mt-6" />
          {cal.streak > 1 && (
            <div className="mt-6 rounded-2xl border border-brand/30 bg-brand/10 px-4 py-4">
              <p className="text-[11px] font-medium text-brand-dark uppercase">Longest streak</p>
              <p className="mt-1.5 text-4xl leading-none font-bold">
                <span className="text-brand-gradient">{formatNumber(cal.streak)} days</span> in a row
              </p>
              {cal.streakFrom && cal.streakTo && (
                <p className="mt-2 text-sm text-muted">
                  {formatDay(cal.streakFrom)} to {formatDay(cal.streakTo)}
                </p>
              )}
            </div>
          )}
          <div className="mt-5 flex flex-col gap-2 text-sm">
            {cal.busiest && <Fact label="Busiest day" value={`${formatDay(cal.busiest.day)} · ${formatNumber(cal.busiest.count)} tx`} />}
            {cal.topMonth && <Fact label="Most active month" value={`${cal.topMonth.name} · ${formatNumber(cal.topMonth.count)} tx`} />}
          </div>
        </div>
      ),
    })
  }

  if (s.apps.length) {
    const max = s.apps[0].count
    slides.push({
      key: 'apps',
      content: (
        <div>
          <Label>Your go-to apps</Label>
          <div className="mt-5 flex flex-col gap-3">
            {s.apps.map((a, i) => (
              <div key={a.name}>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <AppLogo name={a.name} size={i === 0 ? 36 : 26} />
                    <span className={cx('truncate font-bold', i === 0 ? 'text-3xl' : 'text-lg')}>{a.name}</span>
                  </span>
                  <span className="shrink-0 text-right font-mono text-sm text-muted">
                    {formatNumber(a.count)} {a.count === 1 ? 'action' : 'actions'}
                    {a.tx > a.count && <span className="block text-[11px] opacity-70">{formatNumber(a.tx)} tx</span>}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-hover">
                  <div className="bar-grow h-full rounded-full bg-brand-gradient" style={{ width: `${(a.count / max) * 100}%`, animationDelay: `${i * 90}ms` }} />
                </div>
              </div>
            ))}
          </div>
          {s.swaps > 0 && (
            <p className="mt-6 text-muted">
              <span className="font-bold text-ink">{formatNumber(s.swaps)}</span> swaps{!s.complete && ` in the ${formatNumber(s.analysed)} transactions we read`}.
            </p>
          )}
        </div>
      ),
    })
  }

  if (s.tokensTouched > 0) {
    const fav = s.tokens[0]
    slides.push({
      key: 'tokens',
      content: (
        <div>
          {fav && (
            <>
              <Label>Your favorite token</Label>
              <div className="mt-5 flex items-center gap-4">
                <TokenImage key={fav.mint} images={fav.images} label={fav.symbol ?? fav.mint} className="h-16 w-16 text-2xl" />
                <div className="min-w-0">
                  <p className="truncate text-4xl font-bold">{fav.symbol ? `$${fav.symbol}` : shortAddress(fav.mint)}</p>
                  {fav.name && <p className="truncate text-sm text-muted">{fav.name}</p>}
                </div>
              </div>
              <p className="mt-3 text-muted">Moved in {formatNumber(fav.count)} transactions.</p>
              {s.tokens.length > 1 && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {s.tokens.slice(1).map((t) => (
                    <span key={t.mint} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-sm">
                      <TokenImage images={t.images} label={t.symbol ?? t.mint} className="h-4 w-4 text-[9px]" />
                      {t.symbol ? `$${t.symbol}` : shortAddress(t.mint)}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
          <div className="mt-8 grid grid-cols-3 gap-2">
            <Tile label="Tokens" value={s.tokensTouched} />
            <Tile label="Pump coins" value={s.pumpTokens} />
            <Tile label="NFTs held" value={s.nfts} />
          </div>
        </div>
      ),
    })
  }

  if (s.trades) {
    const note = (
      <p className="mt-6 text-xs text-muted">
        What the coins you sold brought back, minus what they cost you. SOL at {s.trades.solPricing === 'daily' ? 'its price on the day of each trade' : 'today’s price'}.
        Coins you still hold are not counted.
      </p>
    )
    for (const [key, label, trade] of [
      ['best', 'Your best trade', s.trades.best],
      ['worst', 'Your worst trade', s.trades.worst],
    ] as const) {
      if (!trade) continue
      slides.push({
        key: `trade-${key}`,
        content: (
          <div>
            <Label>{label}</Label>
            <Trade trade={trade} />
            {note}
          </div>
        ),
      })
    }
  }

  if (s.ripping.length) {
    const packs = s.ripping.reduce((n, r) => n + r.packs, 0)
    const spent = s.ripping.reduce((n, r) => n + r.spent, 0)
    const recovered = s.ripping.reduce((n, r) => n + r.recovered, 0)
    const cards = s.ripping.reduce((n, r) => n + r.cards, 0)
    slides.push({
      key: 'ripping',
      content: (
        <div>
          <Label>Ripping</Label>
          {packs > 0 ? (
            <>
              <Big>
                <CountUp value={formatNumber(packs)} />
              </Big>
              <p className="mt-1 text-lg font-medium">
                {packs === 1 ? 'pack' : 'packs'} ripped, for {formatUsd(spent)}.
              </p>
            </>
          ) : (
            <p className="mt-3 text-4xl leading-tight font-bold">{formatNumber(cards)} vaulted collectibles</p>
          )}
          <div className="mt-6 flex flex-col gap-3">
            {s.ripping.map((r) => (
              <div key={r.platform} className="rounded-2xl border border-line bg-surface px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2.5">
                    <AppLogo name={r.platform} size={26} />
                    <span className="text-lg font-bold">{r.platform}</span>
                  </span>
                  <span className="font-mono text-sm text-muted">
                    {formatNumber(r.packs)} {r.packs === 1 ? 'pack' : 'packs'}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted">
                  {[
                    r.spent > 0 && `${formatUsd(r.spent)} spent`,
                    r.soldBack > 0 && `${formatNumber(r.soldBack)} sold back for ${formatUsd(r.recovered)}`,
                    `${formatNumber(r.cards)} ${r.cards === 1 ? 'card' : 'cards'} kept`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            ))}
          </div>
          {packs > 0 && (
            <p className="mt-5 text-muted">
              {recovered > 0 && (
                <>
                  Sold back for <span className="font-bold text-ink">{formatUsd(recovered)}</span>,{' '}
                </>
              )}
              <span className="font-bold text-ink">{formatNumber(cards)}</span> {cards === 1 ? 'card' : 'cards'} still in your vault.
            </p>
          )}
        </div>
      ),
    })
  }

  if (s.hit) {
    const h = s.hit
    slides.push({
      key: 'hit',
      content: (
        <div>
          <Label>Your biggest hit</Label>
          <div className="mt-5 flex justify-center">
            <CardImage images={h.images} label={h.name} />
          </div>
          <p className="mt-5 text-2xl leading-tight font-bold text-balance">{h.name}</p>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted">
            <AppLogo name={h.platform} size={18} />
            Pulled on {h.platform}
          </p>
          <p className="mt-4 text-4xl leading-none font-bold">
            <span className="text-brand-gradient">{formatUsd(h.value)}</span>
          </p>
          <p className="mt-2 text-sm text-muted">{h.how === 'sold' ? `What ${h.platform} paid to buy it back.` : `Its insured value on ${h.platform}.`}</p>
        </div>
      ),
    })
  }

  if (s.fairScore) {
    const f = s.fairScore
    slides.push({
      key: 'fairscore',
      content: (
        <div>
          <Label>Your FairScore</Label>
          <Big>
            <span className="text-brand-gradient">
              <CountUp value={formatNumber(f.score, f.max === 100 ? 1 : 0)} />
            </span>
            <span className="text-2xl font-medium text-muted"> / {f.max}</span>
          </Big>
          {f.tier && (
            <p className="mt-3">
              <span className="rounded-full border border-brand/40 bg-brand/10 px-3 py-1 text-sm font-bold text-brand capitalize">{f.tier}</span>
            </p>
          )}
          <p className="mt-4 text-muted">Your reputation on Solana, by FairScale.</p>
          {f.highlights.length > 0 && (
            <div className="mt-6 flex flex-col gap-2">
              {f.highlights.map((h) => (
                <div key={h.label} className="flex items-baseline justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
                  <span>
                    <span className="block font-bold">{h.label}</span>
                    <span className="text-sm text-muted">{h.raw}</span>
                  </span>
                  <span className="shrink-0 font-mono text-sm font-bold text-brand">Top {formatNumber(h.top, 1)}%</span>
                </div>
              ))}
            </div>
          )}
          <a
            href="https://fairscale.xyz"
            target="_blank"
            rel="noopener noreferrer"
            className="relative z-20 mt-5 inline-block text-sm text-muted underline underline-offset-4 hover:text-ink"
          >
            See it on FairScale
          </a>
        </div>
      ),
    })
  }

  if (s.transactions > 0 && s.checks.length) {
    const ticked = (c: (typeof s.checks)[number]) => c.count > 0 || c.held
    const done = s.checks.filter(ticked).length
    const detail = (c: (typeof s.checks)[number]) =>
      c.count > 0 ? `✓ ${formatNumber(c.count)} ${c.unit ? (c.count === 1 ? c.unit : `${c.unit}s`) : 'action'}${c.count === 1 || c.unit ? '' : 's'}` : c.held ? '✓ Holding' : 'Not this year'
    slides.push({
      key: 'checklist',
      content: (
        <div>
          <Label>Your Solana checklist</Label>
          <p className="mt-2 text-4xl leading-none font-bold tabular-nums">
            <span className="text-brand-gradient">{done}</span>
            <span className="text-muted"> / {s.checks.length}</span>
          </p>
          <p className="mt-1 text-sm text-muted">{done === 0 ? 'Plenty left to try next year.' : done === s.checks.length ? 'You did it all.' : 'Ticked this year.'}</p>
          <div className="mt-3 grid grid-cols-2 gap-1">
            {s.checks.map((c) => (
              <div key={c.id} className={cx('rounded-lg border px-2.5 py-1.5', ticked(c) ? 'border-brand/30 bg-brand/10' : 'border-line bg-surface')}>
                <p className={cx('text-xs leading-tight font-bold', !ticked(c) && 'text-muted')}>{c.label}</p>
                <p className={cx('text-[11px] leading-tight', ticked(c) ? 'text-brand-dark' : 'text-muted')}>{detail(c)}</p>
              </div>
            ))}
          </div>
        </div>
      ),
    })
  }

  if (o) {
    const best = o.icos[0]
    const viaSpark = o.icos.filter((i) => sparkTickers.has(i.symbol.toUpperCase())).length
    const topHolding = [...o.holdings].filter((h) => h.rank != null).sort((a, b) => a.rank! - b.rank!)[0]
    const lean = o.passVolume + o.failVolume > 0 ? (o.passVolume >= o.failVolume ? 'Pass' : 'Fail') : null
    slides.push({
      key: 'ownership',
      content: (
        <div>
          <p className="text-xs font-medium tracking-wide text-brand uppercase">Bonus · Ownership coins</p>
          {o.icos.length > 0 ? (
            <>
              <p className="mt-4 text-4xl leading-tight font-bold">
                You joined {o.icos.length} ICO{o.icos.length > 1 && 's'}
              </p>
              {viaSpark > 0 && <p className="mt-1 text-muted">{viaSpark === o.icos.length ? 'All of them' : `${viaSpark} of them`} on Spark.</p>}
              <div className="mt-6 grid grid-cols-2 gap-2">
                <Tile label="Put in" value={formatUsd(o.invested)} />
                <Tile label="Worth today" value={formatUsd(o.value)} accent={o.value >= o.invested ? 'up' : 'down'} />
              </div>
              {best && (
                <p className="mt-5 text-muted">
                  Best pick: <span className="font-bold text-ink">${best.symbol}</span>,{' '}
                  <span className={cx('font-bold', multiple(best.value, best.invested) >= 1 ? 'text-success' : 'text-error')}>
                    {formatNumber(multiple(best.value, best.invested), 2)}x
                  </span>
                </p>
              )}
            </>
          ) : (
            <p className="mt-4 text-4xl leading-tight font-bold">You hold ownership coins</p>
          )}
          <div className="mt-5 flex flex-col gap-2 text-sm">
            {topHolding && <Fact label="Best rank" value={`#${formatNumber(topHolding.rank!)} holder of $${topHolding.symbol}`} />}
            {o.trades > 0 && <Fact label="Decision markets" value={`${formatNumber(o.trades)} trades on ${formatNumber(o.proposals)} proposals`} />}
            {lean && <Fact label="You leaned" value={lean} />}
          </div>
        </div>
      ),
    })
  }

  // An empty year has nothing to share
  if (s.transactions > 0 || o) slides.push({ key: 'card', content: <ShareCard w={w} persona={p} stats={cardStats(w)} /> })
  return slides
}

function cardStats(w: WrappedData): CardStat[] {
  const s = w.solana
  const o = w.ownership
  const cal = calendarStats(s.days)
  const stats: CardStat[] = [cardStat('Transactions', `${formatNumber(s.transactions)}${s.capped ? '+' : ''}`), cardStat('Active days', cal.activeDays)]
  if (o && o.icos.length) {
    stats.push(cardStat('ICOs joined', o.icos.length))
    const best = o.icos[0]
    stats.push(cardStat('Best ICO', `$${best.symbol} ${formatNumber(multiple(best.value, best.invested), 1)}x`))
  } else {
    stats.push(s.apps[0] ? cardStat('Top app', s.apps[0].name) : cardStat('Longest streak', `${cal.streak} days`))
    const fav = s.tokens[0]
    stats.push(fav?.symbol ? cardStat('Favorite token', `$${fav.symbol}`) : cardStat('Swaps', s.swaps))
  }
  return stats
}

/* ---------- Share card ---------- */

/** Where the last slide sends people next: the ownership coins live on Spark */
const SPARK_APP = 'https://app.justspark.fun/GmhCYpqVxUFwtcepZ7equctmxPKXH1GNQqhSEukjmPgj'

function ShareCard({ w, persona: p, stats }: { w: WrappedData; persona: ReturnType<typeof persona>; stats: CardStat[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const c = document.createElement('canvas')
    canvas.current = c
    drawWrappedCard(c, p, stats, w.solana.fairScore).then(() => setUrl(c.toDataURL('image/png')))
  }, [w.solana.fairScore, p, stats])

  const text = `My ${WRAPPED_YEAR} on Solana: ${p.title}.\n\nGet your Solana Wrapped on @JustSparkIdeas`
  const filename = `solana-wrapped-${WRAPPED_YEAR}-${w.wallet.slice(0, 4)}.png`

  const download = (blob: Blob) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  /** Puts the card on the clipboard as an image, ready to paste in a post or a chat */
  const copy = async (blob: Blob) => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
      return true
    } catch {
      return false
    }
  }

  const share = async () => {
    if (!canvas.current) return
    setBusy(true)
    try {
      const blob = await canvasBlob(canvas.current)
      if (!blob) return
      const file = new File([blob], filename, { type: 'image/png' })
      // Phones: the share sheet attaches the image to the post directly
      if (isPhone() && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${text} justspark.fun/wrapped` }).catch(() => {})
        return
      }
      // Desktop: X can't receive an image from a link, so the card goes on the clipboard to paste in the post
      // (saved instead when the browser refuses)
      if (!(await copy(blob))) download(blob)
      window.open(`https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent('https://justspark.fun/wrapped')}`, '_blank', 'noopener')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative z-20">
      <p className="text-xs font-medium tracking-wide text-brand uppercase">Your title</p>
      <p className="text-brand-gradient mt-2 text-4xl leading-tight font-bold">{p.title}</p>
      <p className="mt-1 text-muted">{p.line}</p>
      <div className="mt-6 aspect-[16/9] w-full overflow-hidden rounded-2xl border border-line bg-black">
        {url && <img src={url} alt={`Wrapped card: ${p.title}`} className="h-full w-full" />}
      </div>
      <Button onClick={share} disabled={!url || busy} className="mt-5 w-full">
        Share on X
      </Button>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          disabled={!url}
          onClick={async () => {
            const blob = canvas.current && (await canvasBlob(canvas.current))
            if (blob) await copy(blob)
          }}
        >
          {copied ? 'Copied ✓' : 'Copy image'}
        </Button>
        <Button
          variant="secondary"
          disabled={!url}
          onClick={async () => {
            const blob = canvas.current && (await canvasBlob(canvas.current))
            if (blob) download(blob)
          }}
        >
          Download
        </Button>
      </div>
      {!isPhone() && <p className="mt-3 text-center text-xs text-muted">Share on X copies the card: paste it into your post.</p>}
      <Button variant="dark" href={SPARK_APP} className="mt-5 w-full">
        Check what's new on ownership coins
        <ArrowUpRight />
      </Button>
    </div>
  )
}

/* ---------- Small parts ---------- */

function Label({ children }: { children: ReactNode }) {
  return <p className="text-xs font-medium tracking-wide text-muted uppercase">{children}</p>
}

/** App logos: each app's site icon, served from /public/apps so they show at once */
const APP_SITES: Record<string, string> = {
  Jupiter: 'jup.ag',
  'Jupiter Perps': 'jup.ag',
  Raydium: 'raydium.io',
  LaunchLab: 'raydium.io',
  Orca: 'orca.so',
  Meteora: 'meteora.ag',
  'Pump.fun': 'pump.fun',
  PumpSwap: 'pump.fun',
  Phoenix: 'phoenix.trade',
  Tensor: 'tensor.trade',
  'Magic Eden': 'magiceden.io',
  Drift: 'drift.trade',
  Kamino: 'kamino.com',
  Omnipair: 'omnipair.fi',
  Sanctum: 'sanctum.so',
  ORE: 'ore.supply',
  Hylo: 'hylo.so',
  marginfi: 'marginfi.com',
  'Liquid staking': 'jito.network',
  'Native staking': 'solana.com',
  Squads: 'squads.xyz',
  MetaDAO: 'metadao.fi',
  Wormhole: 'wormhole.com',
  deBridge: 'debridge.com',
  'Collector Crypt': 'collectorcrypt.com',
  Phygitals: 'phygitals.com',
  'Rip Cars': 'ripcars.io',
}

/** Loads the logos of the apps slide as soon as the data is in, so they are cached before the slide shows */
function preloadAppLogos(apps: { name: string }[]) {
  for (const a of apps) {
    const site = APP_SITES[a.name]
    if (site) new Image().src = `/apps/${site}.png`
  }
}

function AppLogo({ name, size }: { name: string; size: number }) {
  const site = APP_SITES[name]
  const [failed, setFailed] = useState(false)
  const box = { width: size, height: size }
  if (!site || failed)
    return (
      <span className="grid shrink-0 place-items-center rounded-lg bg-surface-hover text-xs font-bold" style={box}>
        {name.slice(0, 1)}
      </span>
    )
  return (
    <img
      src={`/apps/${site}.png`}
      alt=""
      onError={() => setFailed(true)}
      className="shrink-0 rounded-lg bg-white object-contain p-0.5"
      style={box}
    />
  )
}

/** A collectible's picture, trying each known source in turn */
function CardImage({ images, label }: { images: string[]; label: string }) {
  const [tried, setTried] = useState(0)
  const src = images[tried]
  if (!src) return null
  return <img src={src} alt={label} onError={() => setTried((n) => n + 1)} className="max-h-64 w-auto rounded-xl object-contain shadow-lg" />
}

/** A token's image, trying each known source in turn, then its initial */
function TokenImage({ images, label, className }: { images: string[]; label: string; className?: string }) {
  const [tried, setTried] = useState(0)
  const src = images[tried]
  if (!src)
    return (
      <span className={cx('grid shrink-0 place-items-center rounded-full bg-brand-gradient leading-none font-bold text-white', className)} aria-hidden="true">
        {label.replace(/^\$/, '').slice(0, 1).toUpperCase()}
      </span>
    )
  return <img src={src} alt="" onError={() => setTried((n) => n + 1)} className={cx('shrink-0 rounded-full bg-art object-cover', className)} />
}

const amount = (n: number) => {
  const a = Math.abs(n)
  if (a >= 100_000) return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(a)
  if (a >= 1) return a.toLocaleString('en-US', { maximumFractionDigits: 2 })
  return a.toLocaleString('en-US', { maximumSignificantDigits: 3 })
}
const tokenName = (m: { mint: string; symbol?: string }) => (m.symbol === 'SOL' ? 'SOL' : m.symbol ? `$${m.symbol}` : shortAddress(m.mint))
const moveText = (m: WrappedMove) => `${amount(m.amount)} ${tokenName(m)}`
const list = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`)

function describeFirst(tx: NonNullable<WrappedData['solana']['firstTx']>) {
  const sent = tx.moves.filter((m) => m.amount < 0)
  const got = tx.moves.filter((m) => m.amount > 0)
  const app = tx.apps[0]
  if (sent.length && got.length) return `You swapped ${list(sent.map(moveText))} for ${list(got.map(moveText))}${app ? ` on ${app}` : ''}.`
  if (got.length) return `You received ${list(got.map(moveText))}${app ? ` through ${app}` : ''}.`
  if (sent.length) return `You sent ${list(sent.map(moveText))}${app ? ` through ${app}` : ''}.`
  return app ? `You opened ${app}.` : 'A transaction that moved no tokens.'
}

function FirstTransaction({ tx }: { tx: NonNullable<WrappedData['solana']['firstTx']> }) {
  const when = new Date(tx.blockTime * 1000)
  const tokens = tx.moves.filter((m) => m.mint !== 'So11111111111111111111111111111111111111112')
  return (
    <div>
      <Label>Your first move of {WRAPPED_YEAR}</Label>
      <p className="mt-3 text-5xl leading-none font-bold">{when.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })}</p>
      <p className="mt-2 font-mono text-sm text-muted">{when.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })} UTC</p>
      <p className="mt-6 text-2xl leading-snug font-medium text-pretty">{describeFirst(tx)}</p>
      {tokens.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-2">
          {tokens.slice(0, 4).map((m) => (
            <span key={m.mint} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-sm">
              <TokenImage images={m.images} label={m.symbol ?? m.mint} className="h-4 w-4 text-[9px]" />
              {tokenName(m)}
            </span>
          ))}
        </div>
      )}
      <a
        href={`https://orbmarkets.io/tx/${tx.signature}`}
        target="_blank"
        rel="noopener noreferrer"
        className="relative z-20 mt-6 inline-block text-sm text-muted underline underline-offset-4 hover:text-ink"
      >
        See it on Orb
      </a>
    </div>
  )
}

function Trade({ trade: t }: { trade: WrappedTrade }) {
  const up = t.pnl >= 0
  const date = (u: number) => new Date(u * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  return (
    <div className="mt-3">
      <div className="flex items-center gap-3">
        <TokenImage key={t.mint} images={t.images} label={t.symbol ?? t.mint} className="h-12 w-12 text-xl" />
        <div className="min-w-0">
          <p className="truncate text-3xl leading-tight font-bold">{tokenName(t)}</p>
          {t.name && <p className="truncate text-sm text-muted">{t.name}</p>}
        </div>
      </div>
      <p className={cx('mt-3 text-4xl leading-none font-bold tabular-nums', up ? 'text-success' : 'text-error')}>
        {up ? '+' : '−'}
        {formatUsd(Math.abs(t.pnl))}
        <span className="ml-2 text-lg font-medium">{formatNumber(multiple(t.value, t.cost), 1)}x</span>
      </p>
      <p className="mt-2 text-sm text-muted">
        Bought for {formatUsd(t.cost)}, sold for {formatUsd(t.value)}
        {t.from && t.to && ` · ${date(t.from) === date(t.to) ? date(t.from) : `${date(t.from)} → ${date(t.to)}`}`}
        {t.open && '. You still hold some.'}
      </p>
      <TradeChart trade={t} />
    </div>
  )
}

/** A token price, readable whatever its size: $1,234 · $12.30 · $0.0047 · $0.0000091 */
function formatPrice(p: number) {
  if (p >= 1000) return `$${Math.round(p).toLocaleString('en-US')}`
  if (p >= 1) return `$${p.toFixed(2)}`
  return `$${Number(p.toPrecision(2)).toString()}`
}

/**
 * The token's price over the trade, with each buy (green) and sell (red) at the price it was made, the average buy
 * and sell prices as dashed lines, and the price range on the right
 */
function TradeChart({ trade: t }: { trade: WrappedTrade }) {
  const W = 320
  const H = 150
  const PAD = 8
  const GUTTER = 52 // room for the price labels on the right
  const points = t.chart
  if (!points.length && t.fills.length < 2) return null
  const times = [...points.map((p) => p[0]), ...t.fills.map((f) => f.t)]
  const prices = [...points.map((p) => p[1]), ...t.fills.map((f) => f.price)].filter((p) => p > 0)
  const [t0, t1] = [Math.min(...times), Math.max(...times)]
  const [p0, p1] = [Math.min(...prices), Math.max(...prices)]
  // Log scale: memecoin charts move by multiples
  const [l0, l1] = [Math.log(p0), Math.log(p1)]
  const right = W - GUTTER
  const x = (u: number) => PAD + ((u - t0) / (t1 - t0 || 1)) * (right - PAD * 2)
  const y = (p: number) => H - PAD - ((Math.log(p) - l0) / (l1 - l0 || 1)) * (H - PAD * 2)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('')
  // Average prices, weighted by dollars: what a token cost and what it sold for on the whole
  const average = (side: 'buy' | 'sell') => {
    const fills = t.fills.filter((f) => f.side === side)
    const usd = fills.reduce((n, f) => n + f.usd, 0)
    const tokens = fills.reduce((n, f) => n + f.usd / f.price, 0)
    return tokens > 0 ? usd / tokens : null
  }
  const levels = (['buy', 'sell'] as const).flatMap((side) => {
    const price = average(side)
    return price == null ? [] : [{ side, price, label: side === 'buy' ? 'Avg buy' : 'Avg sell' }]
  })
  // Two labels too close to read apart: the lower one moves down
  const labelY = levels.map((l) => y(l.price))
  if (labelY.length === 2 && Math.abs(labelY[0] - labelY[1]) < 22) labelY[labelY[0] > labelY[1] ? 0 : 1] += 22 - Math.abs(labelY[0] - labelY[1])
  return (
    <div className="mt-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img" aria-label={`Price of ${tokenName(t)} with your buys and sells`}>
        {line ? (
          <path d={line} fill="none" stroke="currentColor" strokeWidth={1.5} className="text-muted" strokeLinejoin="round" />
        ) : (
          // No price history: the trade's own prices, joined
          <path
            d={t.fills.map((f, i) => `${i ? 'L' : 'M'}${x(f.t).toFixed(1)},${y(f.price).toFixed(1)}`).join('')}
            fill="none"
            stroke="currentColor"
            strokeWidth={1}
            strokeDasharray="3 4"
            className="text-muted"
          />
        )}
        {levels.map((l, i) => (
          <g key={l.side} className={l.side === 'buy' ? 'text-success' : 'text-error'}>
            <line x1={PAD} x2={right} y1={y(l.price)} y2={y(l.price)} stroke="currentColor" strokeWidth={1} strokeDasharray="2 3" opacity={0.6} />
            <text x={W} y={labelY[i] - 2} textAnchor="end" fill="currentColor" className="font-mono text-[9px]">
              {l.label}
            </text>
            <text x={W} y={labelY[i] + 9} textAnchor="end" fill="currentColor" className="font-mono text-[10px] font-bold">
              {formatPrice(l.price)}
            </text>
          </g>
        ))}
        {t.fills.map((f, i) => (
          <circle
            key={i}
            cx={x(f.t)}
            cy={y(f.price)}
            r={Math.min(7, 3 + Math.sqrt(f.usd) / 4)}
            className={f.side === 'buy' ? 'fill-success' : 'fill-error'}
            stroke="var(--color-bg, #0a0a0a)"
            strokeWidth={1.5}
          />
        ))}
      </svg>
      <div className="mt-1 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-success" /> Buy
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-error" /> Sell
        </span>
        {!points.length && <span>Dashed: your own trade prices</span>}
      </div>
    </div>
  )
}

function Big({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-[clamp(3.5rem,16vw,5rem)] leading-none font-bold tabular-nums">{children}</p>
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
      <span className="text-muted">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  )
}

function Tile({ label, value, accent }: { label: string; value: number | string; accent?: 'up' | 'down' }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-3 py-3">
      <p className="text-[11px] font-medium text-muted uppercase">{label}</p>
      <p className={cx('mt-1 text-xl font-bold tabular-nums', accent === 'up' && 'text-success', accent === 'down' && 'text-error')}>
        {typeof value === 'number' ? formatNumber(value) : value}
      </p>
    </div>
  )
}

/** The year as a grid of days, one column per week, like a contribution graph */
function Heatmap({ days, className }: { days: Record<string, number>; className?: string }) {
  const cells = useMemo(() => {
    const start = Date.UTC(WRAPPED_YEAR, 0, 1)
    const offset = (new Date(start).getUTCDay() + 6) % 7 // Monday first
    const total = (Date.UTC(WRAPPED_YEAR + 1, 0, 1) - start) / 86_400_000
    const values = Object.values(days).sort((a, b) => a - b)
    const q = (f: number) => values[Math.floor((values.length - 1) * f)] ?? 0
    const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)]
    const out: { col: number; row: number; level: number; title: string }[] = []
    for (let i = 0; i < total; i++) {
      const d = new Date(start + i * 86_400_000).toISOString().slice(0, 10)
      const n = days[d] ?? 0
      const level = n === 0 ? 0 : n <= q1 ? 1 : n <= q2 ? 2 : n <= q3 ? 3 : 4
      out.push({ col: Math.floor((i + offset) / 7), row: (i + offset) % 7, level, title: `${formatDay(d)}: ${n} tx` })
    }
    return out
  }, [days])

  const LEVEL = ['bg-surface-hover', 'bg-brand/30', 'bg-brand/55', 'bg-brand/80', 'bg-brand']
  return (
    <div className={cx('grid grid-flow-col grid-rows-7 gap-[2px]', className)} style={{ gridTemplateColumns: 'repeat(53, minmax(0, 1fr))' }}>
      {cells.map((c, i) => (
        <span key={i} title={c.title} className={cx('aspect-square rounded-[2px]', LEVEL[c.level])} style={{ gridColumn: c.col + 1, gridRow: c.row + 1 }} />
      ))}
    </div>
  )
}
