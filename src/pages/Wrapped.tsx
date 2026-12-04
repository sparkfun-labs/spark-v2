import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useWallet } from '@solana/wallet-adapter-react'
import { Button, Glow, Pill, cx } from '../components/ui'
import { CountUp } from '../components/CountUp'
import { useConnectWallet, isPhone } from '../components/ConnectWallet'
import { IDEAS } from '../data/ideas'
import { formatNumber, formatUsd, shortAddress } from '../lib/links'
import { WRAPPED_YEAR, calendarStats, fetchWrapped, formatDay, isSolanaAddress, multiple, persona, type Wrapped as WrappedData } from '../lib/wrapped'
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
      .then((d) => live && setData(d))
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
        className="relative isolate flex h-[min(740px,calc(100svh-150px))] min-h-[540px] w-full max-w-[440px] flex-col overflow-hidden rounded-3xl border border-line bg-card shadow-float select-none"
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

        <div key={slides[index].key} className="slide-in relative flex flex-1 flex-col justify-center overflow-y-auto px-7 py-8">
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
          <div className="mt-6 flex flex-col gap-2 text-sm">
            {cal.busiest && <Fact label="Busiest day" value={`${formatDay(cal.busiest.day)} · ${formatNumber(cal.busiest.count)} tx`} />}
            {cal.streak > 1 && <Fact label="Longest streak" value={`${cal.streak} days in a row`} />}
            {cal.topMonth && <Fact label="Your month" value={cal.topMonth} />}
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
                <div className="flex items-baseline justify-between gap-3">
                  <span className={cx('font-bold', i === 0 ? 'text-3xl' : 'text-lg')}>{a.name}</span>
                  <span className="font-mono text-sm text-muted">{formatNumber(a.count)} tx</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-hover">
                  <div className="bar-grow h-full rounded-full bg-brand-gradient" style={{ width: `${(a.count / max) * 100}%`, animationDelay: `${i * 90}ms` }} />
                </div>
              </div>
            ))}
          </div>
          {s.swaps > 0 && (
            <p className="mt-6 text-muted">
              <span className="font-bold text-ink">{formatNumber(s.swaps)}</span> swaps{!s.complete && ' in your latest transactions'}.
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
                {fav.image ? (
                  <img src={fav.image} alt="" className="h-16 w-16 shrink-0 rounded-full bg-art object-cover" />
                ) : (
                  <div className="h-16 w-16 shrink-0 rounded-full bg-brand-gradient" />
                )}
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
                      {t.image && <img src={t.image} alt="" className="h-4 w-4 rounded-full object-cover" />}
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
            <Tile label="NFTs" value={s.nfts} />
          </div>
        </div>
      ),
    })
  }

  if (s.feesSol > 0) {
    slides.push({
      key: 'fees',
      content: (
        <div>
          <Label>{s.complete ? 'All year, you paid' : 'You paid at least'}</Label>
          <Big>{formatNumber(s.feesSol, s.feesSol < 1 ? 4 : 2)} SOL</Big>
          <p className="mt-1 text-lg font-medium">in network fees.</p>
          <p className="mt-6 text-muted">
            {s.complete
              ? `For ${formatNumber(s.analysed)} transactions. Try that on another chain.`
              : `Counted over your latest ${formatNumber(s.analysed)} transactions.`}
          </p>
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

function ShareCard({ w, persona: p, stats }: { w: WrappedData; persona: ReturnType<typeof persona>; stats: CardStat[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const c = document.createElement('canvas')
    canvas.current = c
    drawWrappedCard(c, w.wallet, p, stats).then(() => setUrl(c.toDataURL('image/png')))
  }, [w.wallet, p, stats])

  const text = `My ${WRAPPED_YEAR} on Solana: ${p.title}.\n\nGet your Solana Wrapped on @JustSparkIdeas`
  const filename = `solana-wrapped-${WRAPPED_YEAR}-${w.wallet.slice(0, 4)}.png`

  const download = (blob: Blob) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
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
      // Desktop: X can't receive an image from a link, so the card is saved to attach it
      download(blob)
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
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button onClick={share} disabled={!url || busy}>
          Share on X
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
      {!isPhone() && <p className="mt-3 text-center text-xs text-muted">Share on X saves the card first, so you can attach it to your post.</p>}
    </div>
  )
}

/* ---------- Small parts ---------- */

function Label({ children }: { children: ReactNode }) {
  return <p className="text-xs font-medium tracking-wide text-muted uppercase">{children}</p>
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
