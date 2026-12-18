import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useWallet } from '@solana/wallet-adapter-react'
import { Button, Glow, Pill, cx } from '../components/ui'
import { CountUp } from '../components/CountUp'
import { useConnectWallet, isPhone } from '../components/ConnectWallet'
import { IDEAS } from '../data/ideas'
import { LINKS, formatNumber, formatUsd, shortAddress } from '../lib/links'
import { useTrackRecord } from '../lib/useTrackRecord'
import { copySnapshot } from '../lib/snapshot'
import { SurpriseButton } from '../components/WrappedSurprise'
import { track } from '../lib/track'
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
            className="h-14 min-w-0 shrink-0 rounded-xl border border-brand/50 bg-card px-4 font-mono text-base shadow-[0_0_0_4px_rgb(245_145_34/0.08)] outline-none placeholder:font-sans placeholder:text-ink/60 focus:border-brand focus:shadow-[0_0_0_4px_rgb(245_145_34/0.18)] sm:h-12 sm:flex-1 sm:text-sm"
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

/**
 * Each slide sits on one of three surfaces: Night (the dark theme) for most of the story, Paper (the light theme) for
 * the lists, Flame (the brand gradient) for its peaks only, never two in a row. Alarm is Night lit red, for the hacks
 */
type Surface = 'night' | 'paper' | 'flame' | 'alarm'
type Slide = { key: string; surface: Surface; content: ReactNode }

const SURFACES: Record<Surface, { theme: 'dark' | 'light'; className: string }> = {
  night: { theme: 'dark', className: 'wrapped-night' },
  paper: { theme: 'light', className: 'wrapped-paper' },
  flame: { theme: 'light', className: 'wrapped-flame' },
  alarm: { theme: 'dark', className: 'wrapped-night wrapped-alarm' },
}

const pad2 = (n: number) => String(n).padStart(2, '0')

function Slides({ data }: { data: WrappedData }) {
  const slides = useMemo(() => buildSlides(data), [data])
  const [index, setIndex] = useState(0)
  const last = slides.length - 1
  const title = Math.max(
    slides.findIndex((s) => s.key === 'title'),
    0,
  )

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

  // Reached the share card (the end of the wallet's own story; an intro to ownership coins may follow): counted once
  const ended = useRef(false)
  const share = slides.findIndex((s) => s.key === 'share')
  const end = share >= 0 ? share : last
  useEffect(() => {
    if (index < end || ended.current) return
    ended.current = true
    track('story_end', data.wallet)
  }, [index, end, data.wallet])

  // Swipe on phones
  const touch = useRef<number | null>(null)
  const slide = slides[index]
  const surface = SURFACES[slide.surface]

  // Copy image: the slide card as a PNG, its pictures included
  const card = useRef<HTMLDivElement>(null)
  // What the copy of a slide did, shown only while that slide is on screen
  const [copy_, setCopy] = useState<{ key: string; status: 'busy' | 'copied' | 'downloaded' | 'failed' } | null>(null)
  const copied = copy_?.key === slide.key ? copy_.status : null
  const copy = async () => {
    if (!card.current || copied === 'busy') return
    const key = slide.key
    setCopy({ key, status: 'busy' })
    track('slide_copy', data.wallet)
    const status = await copySnapshot(card.current, `spark-wrapped-${WRAPPED_YEAR}-${key}.png`).catch(() => 'failed' as const)
    setCopy({ key, status })
    setTimeout(() => setCopy((c) => (c?.key === key && c.status === status ? null : c)), 2500)
  }

  return (
    <div className="mx-auto flex max-w-[1072px] flex-col items-center px-4 pt-3 pb-12 sm:pt-6">
      <div
        ref={card}
        data-theme={surface.theme}
        className={cx(
          'relative isolate flex h-[min(740px,calc(100svh-150px))] min-h-[560px] w-full max-w-[440px] flex-col overflow-clip rounded-[28px] text-ink select-none',
          surface.className,
        )}
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current == null) return
          const dx = e.changedTouches[0].clientX - touch.current
          touch.current = null
          if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
        }}
      >
        {/* The cover glows from below */}
        {slide.key === 'intro' && (
          <div className="pointer-events-none absolute inset-x-[-40%] bottom-[-30%] h-[70%] bg-[radial-gradient(closest-side,rgb(248_94_27/0.55),transparent)]" />
        )}

        {/* Progress */}
        <div className="relative z-20 flex gap-1 px-6 pt-5">
          {slides.map((s, i) => (
            <button key={s.key} type="button" aria-label={`Slide ${i + 1}`} onClick={() => setIndex(i)} className="h-[3px] flex-1 overflow-hidden rounded-full bg-current/20">
              <span className={cx('block h-full rounded-full bg-current transition-[width] duration-500', i <= index ? 'w-full' : 'w-0')} />
            </button>
          ))}
        </div>

        {/* Tap zones: left third goes back, the rest goes forward (the last slide keeps its buttons clickable) */}
        {index < last && (
          <>
            <button type="button" aria-label="Previous" onClick={() => go(-1)} className="absolute inset-y-0 left-0 z-10 w-1/3 cursor-w-resize" />
            <button type="button" aria-label="Next" onClick={() => go(1)} className="absolute inset-y-0 right-0 z-10 w-2/3 cursor-e-resize" />
          </>
        )}

        {/* Above the tap zones, so its links and buttons get their clicks; a tap anywhere else in it still turns the page */}
        <div
          key={slide.key}
          className={cx('slide-in @container relative z-20 flex flex-1 flex-col justify-center-safe overflow-y-auto px-6 pt-6 pb-2', index < last && 'cursor-e-resize')}
          onClick={(e) => {
            if (index === last || (e.target as HTMLElement).closest('a, button, input, label')) return
            const r = e.currentTarget.getBoundingClientRect()
            go(e.clientX - r.left < r.width / 3 ? -1 : 1)
          }}
        >
          {slide.content}
        </div>

        {/* Every slide carries the brand, so a screenshot still says where it comes from */}
        <div className="pointer-events-none relative mx-6 mb-4 flex items-center justify-between border-t border-line pt-3 font-mono text-[10.5px] tracking-[0.08em] uppercase">
          <span className="flex items-center gap-1.5 font-sans text-[13px] font-black tracking-[0.04em]">
            <img src="/LOGO.svg" alt="" className="h-[18px] w-[18px] in-[.wrapped-flame]:brightness-0" />
            Spark
          </span>
          <span>Wrapped {WRAPPED_YEAR}</span>
          <span className="opacity-60">
            {pad2(index + 1)} / {pad2(slides.length)}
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
            {index < title && (
              <Button variant="ghost" size="sm" onClick={() => setIndex(title)}>
                Skip to my title
              </Button>
            )}
          </>
        ) : (
          <Button variant="ghost" size="sm" to="/wrapped">
            Try another wallet
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={copy} disabled={copied === 'busy'} aria-label="Copy this slide as an image" aria-live="polite">
          {copied === 'busy' ? (
            '…'
          ) : copied === 'copied' || copied === 'downloaded' ? (
            '✓'
          ) : (
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.7} aria-hidden="true">
              <rect x="6.5" y="6.5" width="10" height="10" rx="2" />
              <path d="M13.5 6.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v7A1.5 1.5 0 0 0 5 13.5h1.5" />
            </svg>
          )}
          <span className="hidden sm:inline">
            {copied === 'copied' ? 'Copied' : copied === 'downloaded' ? 'Downloaded' : copied === 'failed' ? 'Try again' : 'Copy image'}
          </span>
        </Button>
      </div>
    </div>
  )
}

/* ---------- Slides ---------- */

const sparkTickers = new Set(IDEAS.map((i) => i.ticker.toUpperCase()))

const plural = (n: number, word: string) => `${formatNumber(n)} ${n === 1 ? word : `${word}s`}`
const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const shortDate = (u: number) => new Date(u * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const YEAR_DAYS = (Date.UTC(WRAPPED_YEAR + 1, 0, 1) - Date.UTC(WRAPPED_YEAR, 0, 1)) / 86_400_000

function buildSlides(w: WrappedData): Slide[] {
  const s = w.solana
  const o = w.ownership
  const cal = calendarStats(s.days)
  const p = persona(w)
  const slides: Slide[] = []
  const txs = `${formatNumber(s.transactions)}${s.capped ? '+' : ''}`

  slides.push({
    key: 'intro',
    surface: 'night',
    content: (
      <>
        <Eyebrow>Wrapped {WRAPPED_YEAR}</Eyebrow>
        <p className="text-brand-gradient mt-5 text-[min(96px,19cqw)] leading-[0.86] font-black tracking-[-0.05em]">
          Your
          <br />
          {WRAPPED_YEAR}
          <br />
          on Solana
        </p>
        <Say>
          {s.transactions > 0 ? (
            <>
              <Em>{txs} transactions</Em>. Let’s go through them.
            </>
          ) : (
            'One wallet, one year. Let’s see.'
          )}
        </Say>
        <p className="mt-4 text-sm text-muted">Tap to start →</p>
        <Gap />
        <Receipt rows={[['Wallet', shortAddress(w.wallet)], s.firstSeen ? ['On Solana since', new Date(s.firstSeen * 1000).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })] : null]} />
      </>
    ),
  })

  if (s.firstTx) slides.push({ key: 'first', surface: 'night', content: <FirstTransaction tx={s.firstTx} /> })

  if (s.transactions === 0) {
    slides.push({
      key: 'quiet',
      surface: 'night',
      content: (
        <>
          <Eyebrow>This year</Eyebrow>
          <Hero fit={1}>0</Hero>
          <Say>
            transactions in {WRAPPED_YEAR}. <Em>A quiet year.</Em>
          </Say>
          <p className="mt-4 text-muted">Try the wallet you use every day.</p>
        </>
      ),
    })
  } else {
    // The streak is the peak of the year; a wallet without one gets its active days instead
    const streak = cal.streak >= 3
    const busiest: Row = cal.busiest && ['Busiest day', `${shortDay(cal.busiest.day)} · ${formatNumber(cal.busiest.count)} tx`]
    slides.push({
      key: 'activity',
      surface: 'flame',
      content: (
        <>
          <Eyebrow>{streak ? 'Longest streak' : 'Active days'}</Eyebrow>
          <Hero fit={String(streak ? cal.streak : cal.activeDays).length} max={150}>
            <CountUp value={formatNumber(streak ? cal.streak : cal.activeDays)} />
          </Hero>
          <Say>
            {streak ? (
              <>
                days in a row on-chain
                {cal.streakFrom && cal.streakTo && (
                  <>
                    , <Em>{shortDay(cal.streakFrom)} to {shortDay(cal.streakTo)}</Em>
                  </>
                )}
                .
              </>
            ) : (
              <>
                {cal.activeDays === 1 ? 'day' : 'days'} on-chain this year, <Em>{txs} transactions</Em>.
              </>
            )}
          </Say>
          <Heatmap days={s.days} streak={streak ? [cal.streakFrom, cal.streakTo] : null} className="mt-6" />
          <Gap />
          <Receipt
            rows={
              streak
                ? [['Active days', `${formatNumber(cal.activeDays)} of ${YEAR_DAYS}`], busiest, ['Transactions', txs]]
                : [busiest, cal.topMonth && ['Most active month', `${cal.topMonth.name} · ${formatNumber(cal.topMonth.count)} tx`]]
            }
          />
        </>
      ),
    })
  }

  if (s.apps.length) {
    const [top, second, third] = s.apps
    const lead = !second
      ? 'this year.'
      : third && top.count > second.count + third.count
        ? ', more than the next two together.'
        : top.count >= second.count * 2
          ? `, ${formatNumber(top.count / second.count, 1)}x as many as ${second.name}.`
          : `, ahead of ${second.name}.`
    slides.push({
      key: 'apps',
      surface: 'paper',
      content: (
        <>
          <Eyebrow>Your favorite app</Eyebrow>
          <Hero fit={top.name.length} max={88}>
            {top.name}
          </Hero>
          <Say>
            <Em>{plural(top.count, 'action')}</Em>
            {lead.startsWith(',') ? lead : ` ${lead}`}
          </Say>
          <div className="mt-6 flex flex-col gap-2.5">
            {s.apps.map((a, i) => (
              <div key={a.name} className="grid grid-cols-[20px_1fr_auto] items-center gap-x-2.5 gap-y-1">
                <span className="font-mono text-xs text-muted">{pad2(i + 1)}</span>
                <span className="flex min-w-0 items-center gap-2 font-bold">
                  <AppLogo name={a.name} size={20} />
                  <span className="truncate">{a.name}</span>
                </span>
                <span className="font-mono text-xs text-muted">{formatNumber(a.count)}</span>
                <span className="col-span-2 col-start-2 h-2 overflow-hidden rounded-full bg-ink/8">
                  <span
                    className={cx('bar-grow block h-full rounded-full', i === 0 ? 'bg-brand-gradient' : 'bg-ink')}
                    style={{ width: `${(a.count / top.count) * 100}%`, animationDelay: `${i * 90}ms` }}
                  />
                </span>
              </div>
            ))}
          </div>
          <Gap />
          <Receipt rows={[s.swaps > 0 && ['Swaps', formatNumber(s.swaps)], !s.complete && ['Transactions read', formatNumber(s.analysed)]]} />
        </>
      ),
    })
  }

  if (s.tokensTouched > 0) {
    const fav = s.tokens[0]
    slides.push({
      key: 'tokens',
      surface: 'night',
      content: (
        <>
          <Eyebrow>{fav ? 'Your favorite token' : 'Tokens'}</Eyebrow>
          {fav ? (
            <>
              <div className="mt-5 flex items-center gap-3">
                <TokenImage key={fav.mint} images={fav.images} label={fav.symbol ?? fav.mint} className="h-12 w-12 text-xl" />
                {fav.name && <span className="min-w-0 truncate text-muted">{fav.name}</span>}
              </div>
              <Hero fit={tokenName(fav).length} max={104} gradient>
                {tokenName(fav)}
              </Hero>
              <Say>
                Moved in <Em>{plural(fav.count, 'transaction')}</Em>.
              </Say>
              {s.tokens.length > 1 && (
                <div className="mt-5 flex flex-wrap gap-1.5">
                  {s.tokens.slice(1).map((t) => (
                    <TokenChip key={t.mint} token={t} />
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <Hero fit={String(s.tokensTouched).length} gradient>
                <CountUp value={formatNumber(s.tokensTouched)} />
              </Hero>
              <Say>tokens touched this year.</Say>
            </>
          )}
          <Gap />
          <Receipt rows={[fav && ['Tokens touched', formatNumber(s.tokensTouched)], ['Pump coins', formatNumber(s.pumpTokens)], ['NFTs held', formatNumber(s.nfts)]]} />
        </>
      ),
    })
  }

  if (s.trades) {
    const { positions, solPricing } = s.trades
    for (const [key, label, trade] of [
      ['best', 'Your best trade', s.trades.best],
      ['worst', 'Your worst trade', s.trades.worst],
    ] as const) {
      if (!trade) continue
      slides.push({ key: `trade-${key}`, surface: 'night', content: <Trade label={label} trade={trade} positions={positions} solPricing={solPricing} /> })
    }
  }

  if (s.ripping.length) {
    const packs = s.ripping.reduce((n, r) => n + r.packs, 0)
    const spent = s.ripping.reduce((n, r) => n + r.spent, 0)
    const recovered = s.ripping.reduce((n, r) => n + r.recovered, 0)
    const cards = s.ripping.reduce((n, r) => n + r.cards, 0)
    slides.push({
      key: 'ripping',
      surface: 'night',
      content: (
        <>
          <Eyebrow>Ripping</Eyebrow>
          <Hero fit={String(packs > 0 ? packs : cards).length} gradient>
            <CountUp value={formatNumber(packs > 0 ? packs : cards)} />
          </Hero>
          <Say>
            {packs > 0 ? (
              <>
                {packs === 1 ? 'pack' : 'packs'} ripped, for <Em>{formatUsd(spent)}</Em>.
              </>
            ) : (
              <>vaulted {cards === 1 ? 'collectible' : 'collectibles'}.</>
            )}
          </Say>
          <div className="mt-6 flex flex-col gap-2">
            {s.ripping.map((r) => (
              <div key={r.platform} className="rounded-2xl bg-surface px-3.5 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-bold">
                    <AppLogo name={r.platform} size={22} />
                    {r.platform}
                  </span>
                  <span className="font-mono text-xs text-muted">{plural(r.packs, 'pack')}</span>
                </div>
                <p className="mt-1 font-mono text-xs text-muted">
                  {[r.spent > 0 && `${formatUsd(r.spent)} spent`, r.soldBack > 0 && `${formatNumber(r.soldBack)} sold back`, plural(r.cards, 'card') + ' kept']
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            ))}
          </div>
          <Gap />
          {packs > 0 && <Receipt rows={[recovered > 0 && ['Sold back for', formatUsd(recovered)], ['Cards in your vault', formatNumber(cards)]]} />}
        </>
      ),
    })
  }

  if (s.hit) {
    const h = s.hit
    slides.push({
      key: 'hit',
      surface: 'flame',
      content: (
        <>
          <Eyebrow>Your biggest hit</Eyebrow>
          <Hero fit={formatUsd(h.value).length} max={120}>
            {formatUsd(h.value)}
          </Hero>
          <Say className={h.name.length > 40 ? 'text-lg' : undefined}>
            <Em>{h.name}</Em>, pulled on {h.platform}.
          </Say>
          <div className="mt-5 flex min-h-0 justify-center">
            <CardImage images={h.images} label={h.name} />
          </div>
          <Gap />
          <Receipt rows={[['Priced as', h.how === 'sold' ? `Bought back by ${h.platform}` : `Insured value on ${h.platform}`]]} />
        </>
      ),
    })
  }

  if (s.fairScore) {
    const f = s.fairScore
    const score = formatNumber(f.score, f.max === 100 ? 1 : 0)
    slides.push({
      key: 'fairscore',
      surface: 'night',
      content: (
        <>
          <Eyebrow
            icon={
              // FairScale's icon is white: it sits on a black tile
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-black ring-1 ring-white/10">
                <img src="/apps/fairscale.svg" alt="FairScale" className="h-3.5 w-auto" />
              </span>
            }
          >
            Your FairScore
          </Eyebrow>
          <Hero fit={score.length + 2} max={132}>
            <span className="text-brand-gradient">
              <CountUp value={score} />
            </span>
            <span className="text-[0.28em] font-medium tracking-normal text-muted"> / {f.max}</span>
          </Hero>
          <Say>
            {f.tier ? (
              <>
                FairScale ranks you <Em className="capitalize">{f.tier}</Em>.
              </>
            ) : (
              'How trustworthy this wallet looks on Solana.'
            )}
          </Say>
          <p className="mt-4 text-pretty text-muted">FairScale scores how trustworthy a wallet is on Solana, from how it holds, trades, earns and shows up over time.</p>
          <Gap />
          <a
            href="https://fairscale.xyz"
            target="_blank"
            rel="noopener noreferrer"
            className="relative z-20 self-start font-mono text-xs tracking-wide text-muted uppercase underline underline-offset-4 hover:text-ink"
          >
            See it on FairScale ↗
          </a>
        </>
      ),
    })
  }

  const b = s.badges
  const ripCar = '/apps/ripcars.io.png'
  const firsts: Exhibit[] = b
    ? [
        b.history.dino && { title: 'First dinosaur', detail: 'Deaton', images: ['/wrapped/deaton.webp'], cutout: true },
        b.history.hotWheels && {
          title: 'First Hot Wheels',
          detail: b.history.cards?.hotWheels?.name ?? 'Pulled on Rip Cars',
          images: [...(b.history.cards?.hotWheels?.images ?? []), ripCar],
        },
        b.history.bricks && {
          title: 'First LEGO',
          detail: b.history.cards?.bricks?.name ?? 'Pulled from Bricks',
          images: [...(b.history.cards?.bricks?.images ?? []), ripCar],
        },
      ].filter((x): x is Exhibit => !!x)
    : []
  if (firsts.length) {
    slides.push({
      key: 'history',
      surface: 'flame',
      content: (
        <>
          <Eyebrow>You were part of history</Eyebrow>
          <Hero fit={String(firsts.length).length + 4} max={110}>
            {firsts.length} {firsts.length === 1 ? 'first' : 'firsts'}
          </Hero>
          <Say>
            {firsts.length === 1 ? 'A first' : 'Firsts'} of {firsts.length === 1 ? 'its' : 'their'} kind on Solana. <Em>You own a piece of it.</Em>
          </Say>
          <Exhibits items={firsts} />
        </>
      ),
    })
  }

  if (b && b.smart.strategies.length) {
    const st = b.smart.strategies
    slides.push({
      key: 'smart',
      surface: 'night',
      content: (
        <>
          <Eyebrow>Smart investor</Eyebrow>
          <Hero fit={String(st.length).length} gradient>
            <CountUp value={formatNumber(st.length)} />
          </Hero>
          <Say>
            {st.length === 1 ? 'yield strategy' : 'yield strategies'} put to work. <Em>Smart money.</Em>
          </Say>
          <LogoChips items={st.map((x) => ({ label: x.name, images: x.images }))} />
          <p className="mt-4 text-pretty text-muted">YieldCompass rates Solana yield strategies on risk and realized return.</p>
          <Gap />
          <a
            href="https://yieldcompass.fi"
            target="_blank"
            rel="noopener noreferrer"
            className="relative z-20 font-mono text-xs tracking-wide text-muted uppercase underline underline-offset-4 hover:text-ink self-start"
          >
            Rate your strategies on YieldCompass ↗
          </a>
        </>
      ),
    })
  }

  if (b && b.staking.tokens.length) {
    const t = b.staking.tokens
    slides.push({
      key: 'staking',
      surface: 'paper',
      content: (
        <>
          <Eyebrow>Liquid staking</Eyebrow>
          <Hero fit={String(t.length).length}>
            <CountUp value={formatNumber(t.length)} />
          </Hero>
          <Say>
            liquid staking {t.length === 1 ? 'token' : 'tokens'}
            {b.staking.kysol ? <>, kySOL restaked with <Em>Kyros</Em> among them</> : null}. <Em>Your SOL kept earning.</Em>
          </Say>
          <TokenList tokens={t} />
          <Gap />
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <a href="https://app.sanctum.so" target="_blank" rel="noopener noreferrer" className="relative z-20 font-mono text-xs tracking-wide text-muted uppercase underline underline-offset-4 hover:text-ink">
              Find LSTs on Sanctum ↗
            </a>
            <a href="https://kyros.fi" target="_blank" rel="noopener noreferrer" className="relative z-20 font-mono text-xs tracking-wide text-muted uppercase underline underline-offset-4 hover:text-ink">
              Restake with Kyros ↗
            </a>
          </div>
        </>
      ),
    })
  }

  if (b && b.rwa.tokens.length) {
    const t = b.rwa.tokens
    slides.push({
      key: 'rwa',
      surface: 'night',
      content: (
        <>
          <Eyebrow>Real-world assets</Eyebrow>
          <Hero fit={String(t.length).length}>
            <CountUp value={formatNumber(t.length)} />
          </Hero>
          <Say>
            real-world {t.length === 1 ? 'asset' : 'assets'} traded on chain. <Em>Warren Buffett would approve.</Em>
          </Say>
          <TokenList tokens={t} />
        </>
      ),
    })
  }

  if (b && b.hacks.length) {
    const h = b.hacks
    const lost = h.reduce((sum, x) => sum + x.lost, 0)
    slides.push({
      key: 'hacks',
      surface: 'alarm',
      content: (
        <>
          <Eyebrow>Hacks you went through</Eyebrow>
          <Hero fit={String(h.length).length + 6} max={120}>
            <span className="text-[#ff6b57]">
              {h.length} {h.length === 1 ? 'hack' : 'hacks'}
            </span>
          </Hero>
          <Say>
            {h.length === 1 ? (
              <>
                <Em>{h[0].name}</Em> got exploited on {shortDay(h[0].day)}, after you used it. {formatUsd(h[0].lost, true)} drained.
              </>
            ) : (
              <>
                hit apps you used this year. {formatUsd(lost, true)} drained in all.
              </>
            )}
          </Say>
          <HackList items={h} />
        </>
      ),
    })
  }

  if (b) {
    const has = b.seeker.genesis || b.seeker.skr
    slides.push({
      key: 'seeker',
      surface: 'paper',
      content: (
        <>
          <img src="/apps/solanamobile.com.png" alt="Seeker" className="mb-4 h-14 w-14 rounded-full" />
          <Eyebrow>Seeker</Eyebrow>
          <Hero fit={b.seeker.genesis ? 7 : has ? 3 : 7} max={120}>
            {b.seeker.genesis ? 'Genesis' : has ? 'SKR' : 'Not yet'}
          </Hero>
          <Say>
            {b.seeker.genesis ? (
              <>
                You carry Solana in your pocket. <Em>Seeker</Em> owner.
              </>
            ) : has ? (
              <>
                You got <Em>SKR</Em>, the Seeker phone’s token.
              </>
            ) : (
              <>
                No Seeker in your wallet this year. <Em>Solana fits in a pocket.</Em>
              </>
            )}
          </Say>
          <Gap />
          <Receipt rows={[['Seeker Genesis Token', b.seeker.genesis ? 'In your wallet' : 'Not yet'], ['SKR', b.seeker.skr ? 'Received' : 'None']]} />
          {!b.seeker.genesis && (
            <a href="https://solanamobile.com" target="_blank" rel="noopener noreferrer" className="relative z-20 font-mono text-xs tracking-wide text-muted uppercase underline underline-offset-4 hover:text-ink mt-5 self-start">
              Meet Seeker ↗
            </a>
          )}
        </>
      ),
    })
  }

  if (b && b.privacy.transactions > 0) {
    slides.push({
      key: 'privacy',
      surface: 'night',
      content: (
        <>
          <Eyebrow>Privacy</Eyebrow>
          <Hero fit={formatNumber(b.privacy.transactions).length}>
            <CountUp value={formatNumber(b.privacy.transactions)} />
          </Hero>
          <Say>
            private {b.privacy.transactions === 1 ? 'transaction' : 'transactions'}, through {list(b.privacy.apps)}. <Em>Nobody saw a thing.</Em>
          </Say>
        </>
      ),
    })
  }

  if (s.transactions > 0 && s.checks.length) slides.push({ key: 'checklist', surface: 'paper', content: <Checklist checks={s.checks} /> })

  if (o) {
    const best = o.icos[0]
    const viaSpark = o.icos.filter((i) => sparkTickers.has(i.symbol.toUpperCase())).length
    const topHolding = [...o.holdings].filter((h) => h.rank != null).sort((a, b) => a.rank! - b.rank!)[0]
    const lean = o.passVolume + o.failVolume > 0 ? (o.passVolume >= o.failVolume ? 'Pass' : 'Fail') : null
    const up = o.value >= o.invested
    slides.push({
      key: 'ownership',
      surface: 'night',
      content: (
        <>
          <Eyebrow>Bonus · Ownership coins</Eyebrow>
          <Hero fit={String(o.icos.length || o.holdings.length).length} gradient>
            <CountUp value={formatNumber(o.icos.length || o.holdings.length)} />
          </Hero>
          <Say>
            {o.icos.length > 0 ? (
              <>
                {o.icos.length === 1 ? 'ICO' : 'ICOs'} joined
                {viaSpark > 0 && <>, {viaSpark === o.icos.length ? (o.icos.length === 1 ? 'on Spark' : 'all on Spark') : `${viaSpark} on Spark`}</>}. In for{' '}
                {formatUsd(o.invested)}, <Em color={up ? 'text-success' : 'text-error'}>worth {formatUsd(o.value)}</Em> today.
              </>
            ) : (
              <>
                ownership {o.holdings.length === 1 ? 'coin' : 'coins'} in your wallet. <Em>You own a piece of what you use.</Em>
              </>
            )}
          </Say>
          <Gap />
          <Receipt
            rows={[
              best && ['Best pick', `$${best.symbol} · ${formatNumber(multiple(best.value, best.invested), 2)}x`],
              topHolding && ['Best rank', `#${formatNumber(topHolding.rank!)} of $${topHolding.symbol}`],
              o.trades > 0 && ['Decision markets', `${plural(o.trades, 'trade')}${lean ? ` · leaned ${lean}` : ''}`],
            ]}
          />
        </>
      ),
    })
  }

  // An empty year has nothing to share
  if (s.transactions > 0 || o) {
    const stats = cardStats(w)
    // The line's last sentence carries the punch: "Fresh coins, every day. No fear."
    const cut = p.line.lastIndexOf('. ', p.line.length - 2)
    slides.push({
      key: 'title',
      surface: 'flame',
      content: (
        <>
          <Eyebrow>Your title</Eyebrow>
          <p
            className="mt-4 leading-[0.9] font-black tracking-[-0.045em] text-balance"
            style={{ fontSize: `min(76px, ${(150 / Math.max(...p.title.split(' ').map((x) => x.length), 5)).toFixed(1)}cqw)` }}
          >
            {p.title}
          </p>
          <Say>
            {cut > 0 ? (
              <>
                {p.line.slice(0, cut + 1)} <Em>{p.line.slice(cut + 2)}</Em>
              </>
            ) : (
              p.line
            )}
          </Say>
          <div className="mt-6 grid grid-cols-2 gap-2">
            {stats.map((st) => (
              <div key={st.label} className="min-w-0 rounded-2xl bg-surface px-3.5 py-3">
                <p className="font-mono text-[10.5px] tracking-[0.08em] text-muted uppercase">{st.label}</p>
                <p className={cx('mt-0.5 truncate font-black tracking-[-0.03em]', st.value.length > 9 ? 'text-lg' : 'text-2xl')}>{st.value}</p>
              </div>
            ))}
          </div>
          <Gap />
          <p className="text-sm text-muted">Tap for your card to share →</p>
        </>
      ),
    })
    slides.push({ key: 'share', surface: 'night', content: <ShareCard w={w} persona={p} options={cardOptions(w)} initial={stats.map((x) => x.label)} /> })
  }

  // No ownership coin yet: the story ends on what one is, and where to find the next ones
  if (!o || (!o.icos.length && !o.holdings.length)) {
    slides.push({ key: 'ownership-intro', surface: 'flame', content: <OwnershipIntro smart={!!b?.smart.strategies.length} /> })
  }

  // Flame is for peaks: two in a row would flatten both, so the first one goes back to Night
  for (let i = 1; i < slides.length; i++) if (slides[i].surface === 'flame' && slides[i - 1].surface === 'flame') slides[i - 1].surface = 'night'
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

/** Every stat the share card can carry: the person ticks the ones they want (up to CARD_MAX) */
const CARD_MAX = 4
function cardOptions(w: WrappedData): CardStat[] {
  const s = w.solana
  const o = w.ownership
  const b = s.badges
  const cal = calendarStats(s.days)
  const ticked = s.checks.filter((c) => c.count > 0 || c.held).length
  const best = s.trades?.best
  const firsts = b ? [b.history.dino && 'Dino', b.history.hotWheels && 'Hot Wheels', b.history.bricks && 'LEGO'].filter((x): x is string => !!x) : []
  const options: (CardStat | false | null | undefined | 0 | '')[] = [
    ...cardStats(w),
    cardStat('Transactions', `${formatNumber(s.transactions)}${s.capped ? '+' : ''}`),
    cardStat('Active days', cal.activeDays),
    cal.streak > 1 && cardStat('Longest streak', `${cal.streak} days`),
    s.apps[0] && cardStat('Top app', s.apps[0].name),
    s.tokens[0]?.symbol && cardStat('Favorite token', `$${s.tokens[0].symbol}`),
    s.swaps > 0 && cardStat('Swaps', s.swaps),
    best && best.pnl > 0 && cardStat('Best trade', `+${formatUsd(best.pnl, true)} $${best.symbol ?? '?'}`),
    ticked > 0 && cardStat('Checklist', `${ticked}/${s.checks.length}`),
    o && o.icos.length > 0 && cardStat('ICOs joined', o.icos.length),
    firsts.length > 0 && cardStat('Part of history', list(firsts)),
    b && b.smart.strategies.length > 0 && cardStat('Smart investor', list(b.smart.strategies.slice(0, 2).map((x) => x.name))),
    b && b.staking.tokens.length > 0 && cardStat('Liquid staking', list(b.staking.tokens.slice(0, 2).map((x) => x.symbol))),
    b && b.hacks.length > 0 && cardStat('Hacks', list(b.hacks.map((h) => h.name))),
    b && b.rwa.tokens.length > 0 && cardStat('Real-world assets', list(b.rwa.tokens.slice(0, 2).map((x) => x.symbol))),
    b && (b.seeker.genesis || b.seeker.skr) && cardStat('Seeker', b.seeker.genesis ? 'Genesis' : 'SKR'),
    b && b.privacy.transactions > 0 && cardStat('Private txs', b.privacy.transactions),
  ]
  // One tile per label, the default ones first
  return options.filter((x): x is CardStat => !!x).filter((x, i, all) => all.findIndex((y) => y.label === x.label) === i)
}

/** Ticked items in full, the rest as small chips to unlock next year */
function Checklist({ checks }: { checks: WrappedData['solana']['checks'] }) {
  const ticked = checks.filter((c) => c.count > 0 || c.held)
  const left = checks.filter((c) => !(c.count > 0 || c.held))
  const detail = (c: (typeof checks)[number]) =>
    c.count > 0 ? (c.unit ? plural(c.count, c.unit) : plural(c.count, 'action')) : 'still holding'
  // Many ticks: two columns, so the list still fits
  const grid = ticked.length > 5
  // Chips for what is left: a few when the ticks already fill the slide
  const shown = ticked.length > 0 ? 4 : 12
  return (
    <>
      <Eyebrow>Solana checklist</Eyebrow>
      <Hero fit={`${ticked.length}/${checks.length}`.length} max={88}>
        {ticked.length}
        <span className="opacity-25">/{checks.length}</span>
      </Hero>
      {(ticked.length === 0 || left.length === 0) && <Say>{ticked.length === 0 ? 'Plenty left to try next year.' : <Em>You did it all.</Em>}</Say>}
      {ticked.length > 0 && (
        <div className={cx('mt-4 grid gap-1.5', grid && 'grid-cols-2')}>
          {ticked.map((c) => (
            <div key={c.id} className={cx('flex min-w-0 items-center rounded-2xl bg-white shadow-card', grid ? 'gap-2 px-2.5 py-2' : 'gap-3 px-3.5 py-2')}>
              <Tick small={grid} />
              <span className="min-w-0">
                <span className={cx('block truncate font-bold', grid ? 'text-[13px] leading-tight' : 'text-[15px]')}>{c.label}</span>
                <span className={cx('block truncate font-mono text-muted', grid ? 'text-[10.5px]' : 'text-xs')}>{detail(c)}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      {left.length > 0 && (
        <div className="mt-3 text-[13px] leading-normal text-muted">
          {ticked.length > 0 && <p>{formatNumber(left.length)} to unlock in {WRAPPED_YEAR + 1}:</p>}
          <div className="mt-1 flex flex-wrap gap-1">
            {left.slice(0, shown).map((c) => (
              <span key={c.id} className="rounded-full border border-dashed border-ink/25 px-2.5 py-0.5 text-xs">
                {c.label}
              </span>
            ))}
            {left.length > shown && (
              <span className="rounded-full border border-dashed border-ink/25 px-2.5 py-0.5 text-xs">+{left.length - shown}</span>
            )}
          </div>
        </div>
      )}
    </>
  )
}

/* ---------- Share card ---------- */

function ShareCard({ w, persona: p, options, initial }: { w: WrappedData; persona: ReturnType<typeof persona>; options: CardStat[]; initial: string[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [picked, setPicked] = useState(initial)
  // Tiles keep the order of the list, whatever order they were ticked in
  const stats = useMemo(() => options.filter((o) => picked.includes(o.label)), [options, picked])
  const toggle = (label: string) =>
    setPicked((now) => (now.includes(label) ? (now.length > 1 ? now.filter((l) => l !== label) : now) : now.length < CARD_MAX ? [...now, label] : now))

  useEffect(() => {
    const c = document.createElement('canvas')
    canvas.current = c
    let live = true
    drawWrappedCard(c, p, stats, w.solana.fairScore).then(() => live && setUrl(c.toDataURL('image/png')))
    return () => {
      live = false
    }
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
    track('card_share', w.wallet)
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
    <div className="flex flex-col">
      <Eyebrow>Share your year</Eyebrow>
      <Say>
        <Em>{p.title}</Em>, on one card.
      </Say>
      <div className="mt-4 aspect-[16/9] w-full overflow-hidden rounded-2xl bg-black ring-1 ring-white/10">
        {url && <img src={url} alt={`Wrapped card: ${p.title}`} className="h-full w-full" />}
      </div>
      {/* Right under the card, where it's seen without scrolling */}
      <SurpriseButton wallet={w.wallet} />
      <p className="mt-3 font-mono text-[10.5px] tracking-[0.08em] text-muted uppercase">
        On your card · {picked.length}/{CARD_MAX}
      </p>
      <div className="relative z-20 mt-1.5 flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = picked.includes(o.label)
          const full = !on && picked.length >= CARD_MAX
          return (
            <button
              key={o.label}
              type="button"
              aria-pressed={on}
              disabled={full}
              onClick={() => toggle(o.label)}
              className={cx(
                'flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition',
                on ? 'bg-ink text-bg' : 'bg-surface text-ink hover:bg-surface-hover',
                full && 'opacity-40',
              )}
            >
              {on && (
                <svg viewBox="0 0 14 14" className="h-3 w-3" aria-hidden="true">
                  <path d="M3 7.4 5.8 10 11 4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
              {o.label}
            </button>
          )
        })}
      </div>
      <Button onClick={share} disabled={!url || busy} className="relative z-20 mt-4 w-full">
        Share on X
      </Button>
      <div className="relative z-20 mt-2 grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          disabled={!url}
          onClick={async () => {
            track('card_copy', w.wallet)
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
            track('card_download', w.wallet)
            const blob = canvas.current && (await canvasBlob(canvas.current))
            if (blob) download(blob)
          }}
        >
          Download
        </Button>
      </div>
      {!isPhone() && <p className="mt-3 text-center text-xs text-muted">Share on X copies the card: paste it into your post.</p>}
    </div>
  )
}

/** The last slide for a wallet with no ownership coin: what one is, Spark's numbers, and where to follow */
function OwnershipIntro({ smart }: { smart: boolean }) {
  const record = useTrackRecord()
  const shown = (
    [
      ['Total raised', 'Raised'],
      ['Ideas funded', 'Funded'],
      ['Investors', 'Investors'],
    ] as const
  ).flatMap(([from, label]) => record.filter((r) => r.label === from).map((r) => ({ label, value: r.value })))
  return (
    <div className="relative z-20 flex flex-col">
      <Eyebrow>{smart ? 'One more thing' : 'Not a smart investor yet'}</Eyebrow>
      <Hero fit={4} max={84}>
        0 <span className="text-[0.3em] font-bold tracking-normal">ownership coins</span>
      </Hero>
      <Say>
        You haven’t owned one yet. <Em>2027 is a good year to start.</Em>
      </Say>
      <p className="mt-3 text-pretty text-muted">
        An ownership coin is a token with real rights: the holders own the treasury, and the market decides how it’s spent.
      </p>
      <p className="mt-4 font-mono text-[10.5px] tracking-[0.08em] text-muted uppercase">Spark’s track record</p>
      <div className="mt-1.5 grid grid-cols-3 gap-2">
        {shown.map((r) => (
          <div key={r.label} className="min-w-0 rounded-2xl bg-surface px-3 py-2.5">
            <p className="truncate font-mono text-[10px] tracking-[0.08em] text-muted uppercase">{r.label}</p>
            <p className="mt-0.5 truncate text-lg font-black tracking-[-0.03em]">{r.value}</p>
          </div>
        ))}
      </div>
      <p className="mt-5 text-center text-sm text-muted">The best ownership coin opportunities and tools, first.</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button variant="dark" href={LINKS.telegram}>
          Join our Telegram
        </Button>
        <Button variant="secondary" href={LINKS.x}>
          Follow on X
        </Button>
      </div>
    </div>
  )
}

/* ---------- The parts of a slide ---------- */

/** What the slide is about, in small capitals, after an orange dot (or an icon) */
function Eyebrow({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <p className="flex items-center gap-2 font-mono text-[11.5px] tracking-[0.1em] text-muted uppercase">
      {icon ?? <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-accent" />}
      {children}
    </p>
  )
}

/**
 * The slide's one number, the biggest thing on it: as large as the slide's width allows for `fit` characters,
 * `max` pixels at most
 */
function Hero({ children, fit, max = 140, gradient }: { children: ReactNode; fit: number; max?: number; gradient?: boolean }) {
  return (
    <p
      className={cx('mt-4 leading-[0.86] font-black tracking-[-0.05em] break-words tabular-nums', gradient && 'text-brand-gradient')}
      style={{ fontSize: `min(${max}px, ${(138 / Math.max(fit, 1)).toFixed(1)}cqw)` }}
    >
      {children}
    </p>
  )
}

/** The one sentence under the number */
function Say({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx('mt-3.5 text-[22px] leading-[1.22] font-medium tracking-[-0.01em] text-pretty', className)}>{children}</p>
}

/** The word the sentence leans on: orange, or black on the Flame slides */
function Em({ children, className, color = 'text-accent' }: { children: ReactNode; className?: string; color?: string }) {
  return <em className={cx('font-bold not-italic in-[.wrapped-flame]:font-black', color, className)}>{children}</em>
}

/** The space before the details: the slide stays one block, centred on the card, with no hole in the middle */
function Gap() {
  return <div className="h-8 shrink-0" />
}

/** The tick of the checklist, in brand gradient */
function Tick({ small }: { small?: boolean }) {
  return (
    <span className={cx('grid shrink-0 place-items-center rounded-full bg-brand-gradient', small ? 'h-5 w-5' : 'h-[26px] w-[26px]')}>
      <svg viewBox="0 0 14 14" className={small ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden="true">
        <path d="M3 7.4 5.8 10 11 4" fill="none" stroke="#14110e" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  )
}

/** cutout: a picture on a transparent background, shown whole on a light backdrop rather than cropped */
type Exhibit = { title: string; detail: string; images: string[]; cutout?: boolean }

/** The wallet's firsts as pinned exhibits: the object's picture, what it was the first of, and its name */
function Exhibits({ items }: { items: Exhibit[] }) {
  const tilt = ['-rotate-2', 'rotate-1', '-rotate-1']
  return (
    <div className={cx('mt-6 grid gap-3', items.length === 1 ? 'max-w-48 grid-cols-1' : items.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
      {items.map((x, i) => (
        <figure key={x.title} className={cx('min-w-0 rounded-2xl bg-white p-1.5 pb-2.5 text-[#14110e] shadow-xl shadow-black/25', tilt[i])}>
          <ExhibitImage images={x.images} label={x.detail} cutout={x.cutout} />
          <figcaption className="mt-2 px-1">
            <span className="block text-[13px] leading-tight font-bold text-balance">{x.title}</span>
            <span className="mt-0.5 block truncate font-mono text-[10.5px] text-[#14110e]/60">{x.detail}</span>
          </figcaption>
        </figure>
      ))}
    </div>
  )
}
function ExhibitImage({ images, label, cutout }: { images: string[]; label: string; cutout?: boolean }) {
  const [tried, setTried] = useState(0)
  const src = images[tried]
  return (
    <div className={cx('aspect-[4/5] w-full overflow-hidden rounded-xl', cutout ? 'bg-[radial-gradient(circle_at_50%_40%,#fbf6ee,#e9dfcf)]' : 'bg-[#14110e]')}>
      {src && (
        <img
          src={src}
          alt={label}
          onError={() => setTried((n) => n + 1)}
          className={cx('h-full w-full', cutout ? 'object-contain p-1.5 drop-shadow-[0_6px_8px_rgb(20_17_14/0.3)]' : 'object-cover')}
        />
      )}
    </div>
  )
}

/** The exploits that hit the wallet's apps: the app's logo struck in red, the day, what was drained */
function HackList({ items, max = 6 }: { items: { name: string; day: string; lost: number }[]; max?: number }) {
  const shown = items.slice(0, items.length > max ? max - 1 : max)
  return (
    <div className="mt-5 grid gap-1.5">
      {shown.map((x) => (
        <div key={x.name} className="flex min-w-0 items-center gap-3 rounded-xl bg-surface px-2.5 py-2 ring-1 ring-[#ff6b57]/20">
          <span className="relative shrink-0">
            <span className="block opacity-75 grayscale">
              <AppLogo name={x.name} size={30} />
            </span>
            <svg viewBox="0 0 40 40" className="absolute inset-0 h-[30px] w-[30px]" aria-hidden="true">
              <path d="M7 33 33 7" stroke="#ff6b57" strokeWidth={4} strokeLinecap="round" />
            </svg>
          </span>
          <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{x.name}</span>
          <span className="shrink-0 font-mono text-[11.5px] text-muted">{shortDay(x.day)}</span>
          <span className="w-[4.5rem] shrink-0 text-right font-mono text-[12px] font-medium text-[#ff6b57]">−{formatUsd(x.lost, true)}</span>
        </div>
      ))}
      {items.length > shown.length && <span className="px-2.5 font-mono text-xs text-muted">+{items.length - shown.length} more</span>}
    </div>
  )
}

/** Chips with a logo: the strategies of the Smart investor slide */
function LogoChips({ items }: { items: { label: string; images: string[] }[] }) {
  return (
    <div className="mt-5 flex flex-wrap gap-1.5">
      {items.map((x) => (
        <span key={x.label} className="inline-flex items-center gap-2 rounded-full bg-surface py-1 pr-3 pl-1 text-sm font-medium">
          <TokenImage images={x.images} label={x.label} className="h-6 w-6 text-[11px]" />
          {x.label}
        </span>
      ))}
    </div>
  )
}

/** Tokens with their logo, two columns, the most traded first; past `max`, a count of the rest */
function TokenList({ tokens, max = 8 }: { tokens: { mint: string; symbol: string; images: string[]; held: boolean }[]; max?: number }) {
  const shown = tokens.slice(0, tokens.length > max ? max - 1 : max)
  return (
    <div className="mt-5 grid grid-cols-2 gap-1.5">
      {shown.map((t) => (
        <span key={t.mint} className="flex min-w-0 items-center gap-2 rounded-xl bg-surface px-2 py-1.5">
          <TokenImage images={t.images} label={t.symbol} className="h-7 w-7 text-xs" />
          <span className="min-w-0 truncate text-sm font-bold">{t.symbol}</span>
          {t.held && <span className="ml-auto shrink-0 font-mono text-[10px] text-muted uppercase">Held</span>}
        </span>
      ))}
      {tokens.length > shown.length && (
        <span className="flex items-center rounded-xl px-2 py-1.5 font-mono text-xs text-muted">+{tokens.length - shown.length} more</span>
      )}
    </div>
  )
}

type Row = [label: string, value: string] | null | undefined | false | ''

/** At most three details at the bottom, like the lines of a receipt: label, dotted leader, value */
function Receipt({ rows, max = 3 }: { rows: Row[]; max?: number }) {
  const shown = rows.filter((r): r is [string, string] => !!r).slice(0, max)
  if (!shown.length) return null
  return (
    <div className="grid gap-[7px] font-mono text-[12.5px]">
      {shown.map(([label, value]) => (
        <div key={label} className="flex items-baseline gap-2">
          <span className="shrink-0 text-muted">{label}</span>
          <span className="min-w-4 flex-1 -translate-y-[3px] border-b-[1.5px] border-dotted border-current opacity-30" />
          <span className="min-w-0 truncate text-right font-medium">{value}</span>
        </div>
      ))}
    </div>
  )
}

function TokenChip({ token: t }: { token: { mint: string; symbol?: string; images: string[] } }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-hover px-2.5 py-1 text-sm">
      <TokenImage images={t.images} label={t.symbol ?? t.mint} className="h-4 w-4 text-[9px]" />
      {tokenName(t)}
    </span>
  )
}

/* ---------- Small parts ---------- */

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
  Avici: 'avici.money',
  'Avici · Tria': 'avici.money',
  'Step Finance': 'step.finance',
  StakeNova: 'stakenova.fun',
  DeFiTuna: 'defituna.com',
  Allbridge: 'allbridge.io',
  FlashTrade: 'flash.trade',
  Vanish: 'vanish.trade',
  Loopscale: 'loopscale.com',
  Cyber: 'cyber.co',
  DiversiFi: 'diversifi.trade',
  GMX: 'gmx.io',
  Lavarage: 'lavarage.xyz',
  MimiKrew: 'mimikrew.xyz',
  Dominion: 'dominion.market',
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
  return <img src={src} alt={label} onError={() => setTried((n) => n + 1)} className="max-h-52 w-auto rounded-xl object-contain shadow-lg" />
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
  const day = when.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const tokens = tx.moves.filter((m) => m.mint !== 'So11111111111111111111111111111111111111112')
  return (
    <>
      <Eyebrow>Your first move of {WRAPPED_YEAR}</Eyebrow>
      <Hero fit={day.length} max={120} gradient>
        {day}
      </Hero>
      <Say>{describeFirst(tx)}</Say>
      {tokens.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-1.5">
          {tokens.slice(0, 4).map((m) => (
            <TokenChip key={m.mint} token={m} />
          ))}
        </div>
      )}
      <Gap />
      <Receipt rows={[['Time', `${when.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })} UTC`], tx.apps[0] && ['App', tx.apps[0]]]} />
      <a
        href={`https://orbmarkets.io/tx/${tx.signature}`}
        target="_blank"
        rel="noopener noreferrer"
        className="relative z-20 mt-4 self-start font-mono text-xs tracking-wide text-muted uppercase underline underline-offset-4 hover:text-ink"
      >
        See it on Orb ↗
      </a>
    </>
  )
}

function Trade({ label, trade: t, positions, solPricing }: { label: string; trade: WrappedTrade; positions: number; solPricing: 'daily' | 'today' }) {
  const up = t.pnl >= 0
  const pnl = `${up ? '+' : '−'}${formatUsd(Math.abs(t.pnl))}`
  return (
    <>
      <Eyebrow>{label}</Eyebrow>
      <Hero fit={pnl.length} max={112} gradient={up}>
        {pnl}
      </Hero>
      <Say>
        on{' '}
        <Em>
          <span className="mr-1 inline-flex h-[1em] w-[1em] align-[-0.12em]">
            <TokenImage key={t.mint} images={t.images} label={t.symbol ?? t.mint} className="h-full w-full text-[10px]" />
          </span>
          {tokenName(t)}
        </Em>
        : in for {formatUsd(t.cost)}, out for {formatUsd(t.value)}.
      </Say>
      <TradeChart trade={t} />
      <Gap />
      <Receipt
        rows={[
          ['Return', `${formatNumber(multiple(t.value, t.cost), 1)}x`],
          t.from && t.to ? ['Held', shortDate(t.from) === shortDate(t.to) ? shortDate(t.from) : `${shortDate(t.from)} → ${shortDate(t.to)}`] : null,
          positions > 0 && ['Trades scored', formatNumber(positions)],
        ]}
      />
      <p className="mt-3 text-[11px] leading-snug text-muted">
        What the coins you sold brought back, minus what they cost. SOL at {solPricing === 'daily' ? 'its price on the day of each trade' : 'today’s price'}.
        {t.open ? ' You still hold some: that part is not counted.' : ' Coins still held are not counted.'}
      </p>
    </>
  )
}

/** A token price, readable whatever its size: $1,234 · $12.30 · $0.0047 · $0.0000091 */
function formatPrice(p: number) {
  if (p >= 1000) return `$${Math.round(p).toLocaleString('en-US')}`
  if (p >= 1) return `$${p.toFixed(2)}`
  return `$${Number(p.toPrecision(2)).toString()}`
}

/**
 * The token's price over the trade, with each buy (green) and sell (orange) at the price it was made, the average buy
 * and sell prices as dashed lines, and the price range on the right
 */
function TradeChart({ trade: t }: { trade: WrappedTrade }) {
  const W = 320
  const H = 120
  const PAD = 8
  const GUTTER = 52 // room for the price labels on the right
  const points = t.chart
  // A fill priced far outside the market (a transfer read as a buy, a bundled transaction) would squash the chart
  // into a line: with a price history, fills more than OUTLIER times away from its range are not drawn. Without one,
  // the fills are the only prices there are, and all of them are drawn
  const OUTLIER = 5
  const market = points.map((p) => p[1]).filter((p) => p > 0)
  const [lo, hi] = market.length >= 2 ? [Math.min(...market), Math.max(...market)] : [0, Infinity]
  const fills = t.fills.filter((f) => f.price > 0 && f.price >= lo / OUTLIER && f.price <= hi * OUTLIER)
  if (!points.length && fills.length < 2) return null
  // Average prices of every fill, weighted by dollars: what a token cost and what it sold for on the whole
  const average = (side: 'buy' | 'sell') => {
    const own = t.fills.filter((f) => f.side === side && f.price > 0)
    const usd = own.reduce((n, f) => n + f.usd, 0)
    const tokens = own.reduce((n, f) => n + f.usd / f.price, 0)
    return tokens > 0 ? usd / tokens : null
  }
  const times = [...points.map((p) => p[0]), ...fills.map((f) => f.t)]
  const averages = [average('buy'), average('sell')].filter((p): p is number => p != null)
  const prices = [...market, ...fills.map((f) => f.price), ...averages]
  const [t0, t1] = [Math.min(...times), Math.max(...times)]
  const [p0, p1] = [Math.min(...prices), Math.max(...prices)]
  // Log scale: memecoin charts move by multiples
  const [l0, l1] = [Math.log(p0), Math.log(p1)]
  const right = W - GUTTER
  const x = (u: number) => PAD + ((u - t0) / (t1 - t0 || 1)) * (right - PAD * 2)
  const y = (p: number) => H - PAD - ((Math.log(p) - l0) / (l1 - l0 || 1)) * (H - PAD * 2)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('')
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
            d={fills.map((f, i) => `${i ? 'L' : 'M'}${x(f.t).toFixed(1)},${y(f.price).toFixed(1)}`).join('')}
            fill="none"
            stroke="currentColor"
            strokeWidth={1}
            strokeDasharray="3 4"
            className="text-muted"
          />
        )}
        {levels.map((l, i) => (
          <g key={l.side} className={l.side === 'buy' ? 'text-success' : 'text-brand'}>
            <line x1={PAD} x2={right} y1={y(l.price)} y2={y(l.price)} stroke="currentColor" strokeWidth={1} strokeDasharray="2 3" opacity={0.6} />
            <text x={W} y={labelY[i] - 2} textAnchor="end" fill="currentColor" className="font-mono text-[9px]">
              {l.label}
            </text>
            <text x={W} y={labelY[i] + 9} textAnchor="end" fill="currentColor" className="font-mono text-[10px] font-bold">
              {formatPrice(l.price)}
            </text>
          </g>
        ))}
        {fills.map((f, i) => (
          <circle
            key={i}
            cx={x(f.t)}
            cy={y(f.price)}
            r={Math.min(7, 3 + Math.sqrt(f.usd) / 4)}
            className={f.side === 'buy' ? 'fill-success' : 'fill-brand'}
            stroke="var(--card)"
            strokeWidth={1.5}
          />
        ))}
      </svg>
      <div className="mt-1 flex gap-4 font-mono text-[11px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-success" /> Buy
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-brand" /> Sell
        </span>
        {!points.length && <span>Dashed: your own trade prices</span>}
      </div>
    </div>
  )
}

/** The year as a grid of days, one column per week, like a contribution graph, the longest streak in white */
function Heatmap({ days, streak, className }: { days: Record<string, number>; streak: [string | null, string | null] | null; className?: string }) {
  const cells = useMemo(() => {
    const start = Date.UTC(WRAPPED_YEAR, 0, 1)
    const offset = (new Date(start).getUTCDay() + 6) % 7 // Monday first
    const values = Object.values(days).sort((a, b) => a - b)
    const q = (f: number) => values[Math.floor((values.length - 1) * f)] ?? 0
    const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)]
    const [from, to] = streak ?? [null, null]
    const out: { col: number; row: number; level: number; title: string }[] = []
    for (let i = 0; i < YEAR_DAYS; i++) {
      const d = new Date(start + i * 86_400_000).toISOString().slice(0, 10)
      const n = days[d] ?? 0
      const level = from && to && d >= from && d <= to ? 5 : n === 0 ? 0 : n <= q1 ? 1 : n <= q2 ? 2 : n <= q3 ? 3 : 4
      out.push({ col: Math.floor((i + offset) / 7), row: (i + offset) % 7, level, title: `${formatDay(d)}: ${n} tx` })
    }
    return out
  }, [days, streak])

  // Drawn on the orange Flame slide: ink for activity, white for the streak
  const LEVEL = ['bg-ink/12', 'bg-ink/30', 'bg-ink/50', 'bg-ink/75', 'bg-ink', 'bg-white']
  return (
    <div className={cx('grid grid-flow-col grid-rows-7 gap-[2px]', className)} style={{ gridTemplateColumns: 'repeat(53, minmax(0, 1fr))' }}>
      {cells.map((c, i) => (
        <span key={i} title={c.title} className={cx('aspect-square rounded-[1.5px]', LEVEL[c.level])} style={{ gridColumn: c.col + 1, gridRow: c.row + 1 }} />
      ))}
    </div>
  )
}
