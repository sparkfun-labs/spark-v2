import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, Button, cx } from './ui'
import { LINKS } from '../lib/links'
import { useTrackRecord } from '../lib/useTrackRecord'

/**
 * The Wrapped's surprise: a buzzing button at the end of the story opens a short film, scene after scene like a
 * video. Solana, bonding-curve coins against ownership coins, Spark and its record, then where to follow it.
 * Figures carry their source on the scene; prices and counts are dated where they come from a snapshot.
 */
export function SurpriseButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="surprise-buzz surprise-glow surprise-shine relative z-20 mt-3 w-full overflow-hidden rounded-2xl bg-brand-gradient px-4 py-3 text-left text-[#14110e]"
      >
        <span className="relative z-10 block text-[14px] leading-snug font-black text-balance">Your profile caught our eye: you invest on Solana.</span>
        <span className="relative z-10 mt-1 flex items-center gap-1.5 text-sm font-bold">
          We have a surprise for you <span aria-hidden="true">→</span>
        </span>
      </button>
      {open && createPortal(<Story onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}

type Scene = { key: string; seconds: number | null; content: ReactNode }

function Story({ onClose }: { onClose: () => void }) {
  const record = useTrackRecord()
  const scenes = SCENES(record)
  const [index, setIndex] = useState(0)
  const [held, setHeld] = useState(false)
  const close = useRef<HTMLButtonElement>(null)
  const last = scenes.length - 1
  const go = (d: number) => setIndex((i) => Math.min(Math.max(i + d, 0), last))
  const scene = scenes[index]

  useEffect(() => {
    close.current?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Captured on window, so the Wrapped's own arrow keys don't move the slides behind the film
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation()
      if (e.key === 'Escape') onClose()
      if (e.key === ' ') e.preventDefault() // not a click on the focused close button
      if (e.key === 'ArrowRight' || e.key === ' ') setIndex((i) => Math.min(i + 1, last))
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0))
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey, true)
    }
  }, [onClose, last])

  return (
    // A portal's clicks still bubble through React to the slide card, whose taps change slides: stop them here
    <div role="dialog" aria-modal="true" aria-label="A surprise from Spark" onClick={(e) => e.stopPropagation()} className="fixed inset-0 z-[100] grid place-items-center bg-black/80 backdrop-blur-sm sm:p-6">
      <div
        data-theme="dark"
        className="story-film relative flex h-full w-full flex-col overflow-hidden bg-[#0c0c0c] text-ink select-none sm:h-[min(760px,92svh)] sm:max-w-[440px] sm:rounded-[28px] sm:ring-1 sm:ring-white/10"
        onPointerDown={() => setHeld(true)}
        onPointerUp={() => setHeld(false)}
        onPointerLeave={() => setHeld(false)}
        onPointerCancel={() => setHeld(false)}
      >
        {/* Progress: each bar fills over its scene's length, and pauses while the film is held */}
        <div className="relative z-20 flex gap-1 px-5 pt-4">
          {scenes.map((s, i) => (
            <span key={s.key} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/20">
              {i < index && <span className="block h-full w-full bg-white" />}
              {i === index && (
                <span
                  key={index}
                  className="story-bar block h-full bg-white"
                  style={{ animationDuration: `${s.seconds ?? 0.01}s`, animationPlayState: held ? 'paused' : 'running' }}
                  onAnimationEnd={() => s.seconds && go(1)}
                />
              )}
            </span>
          ))}
        </div>
        <div className="relative z-20 flex items-center justify-between px-5 pt-3">
          <span className="flex items-center gap-1.5 text-[13px] font-black tracking-[0.04em] uppercase">
            <img src="/LOGO.svg" alt="" className="h-[18px] w-[18px]" />
            Spark
          </span>
          <button ref={close} type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-lg hover:bg-white/20">
            ×
          </button>
        </div>

        {/* Tap zones: the left third goes back, the rest forward; the scene's own links and buttons stay clickable */}
        <div
          key={scene.key}
          className={cx('story-scene relative z-10 flex flex-1 flex-col justify-center-safe overflow-y-auto px-6 pt-4 pb-8', index < last && 'cursor-e-resize')}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('a, button')) return
            const r = e.currentTarget.getBoundingClientRect()
            go(e.clientX - r.left < r.width / 3 ? -1 : 1)
          }}
        >
          {scene.content}
        </div>
        <div className="pointer-events-none absolute inset-x-[-30%] bottom-[-35%] h-[65%] bg-[radial-gradient(closest-side,rgb(248_94_27/0.35),transparent)]" />
      </div>
    </div>
  )
}

const Kicker = ({ children, tone }: { children: ReactNode; tone?: 'red' }) => (
  <p className={cx('font-mono text-[11px] tracking-[0.12em] uppercase', tone === 'red' ? 'text-[#ff6b57]' : 'text-brand')}>{children}</p>
)
const Big = ({ children }: { children: ReactNode }) => <p className="mt-3 text-[clamp(30px,9vw,40px)] leading-[1.02] font-black tracking-[-0.03em] text-balance">{children}</p>
const Line = ({ children }: { children: ReactNode }) => <p className="mt-4 text-[17px] leading-snug text-pretty text-muted">{children}</p>
const Source = ({ children }: { children: ReactNode }) => <p className="mt-6 font-mono text-[10px] leading-relaxed text-muted/80">{children}</p>

function Stat({ value, label, tone }: { value: string; label: string; tone?: 'red' }) {
  return (
    <div className="flex items-baseline gap-3 border-b border-white/10 py-2.5 last:border-0">
      <span className={cx('w-[5.5rem] shrink-0 text-[28px] leading-none font-black tracking-[-0.03em] tabular-nums', tone === 'red' ? 'text-[#ff6b57]' : 'text-brand-gradient')}>
        {value}
      </span>
      <span className="text-[15px] leading-snug">{label}</span>
    </div>
  )
}

function Right({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2">
      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-gradient text-[11px] font-black text-[#14110e]">✓</span>
      <span className="text-[15px] leading-snug">{children}</span>
    </div>
  )
}

const MetaDao = ({ size = 'h-5 w-5' }: { size?: string }) => <img src="/apps/metadao.fi.png" alt="" className={cx(size, 'shrink-0 rounded-full')} />

const SCENES = (record: { label: string; value: string }[]): Scene[] => {
  const pick = (label: string) => record.find((r) => r.label === label)?.value ?? '…'
  return [
    {
      key: 'solana',
      seconds: 5,
      content: (
        <>
          <Kicker>A surprise for you</Kicker>
          <Big>
            Solana is where new markets are <span className="text-brand-gradient">born.</span>
          </Big>
          <Line>Stocks, collectibles, payments, apps: this year the internet’s boldest ideas launched here first. You were part of it.</Line>
        </>
      ),
    },
    {
      key: 'two-ways',
      seconds: 8,
      content: (
        <>
          <Kicker>Two ways to back a new coin</Kicker>
          <div className="mt-5 grid gap-3">
            <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-[#ff6b57]/30">
              <p className="font-mono text-[11px] tracking-[0.1em] text-[#ff6b57] uppercase">Bonding curve</p>
              <p className="mt-1.5 text-[22px] leading-tight font-black">A gamble.</p>
              <p className="mt-1 text-[15px] text-muted">Nobody buys at the same price: bots get in first and cheapest, every buyer after pays more. No treasury, no rights.</p>
            </div>
            <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-brand/40">
              <p className="flex items-center gap-1.5 font-mono text-[11px] tracking-[0.1em] text-brand uppercase">
                Ownership coin · by <MetaDao size="h-4 w-4" /> MetaDAO
              </p>
              <p className="mt-1.5 text-[22px] leading-tight font-black">A stake.</p>
              <p className="mt-1 text-[15px] text-muted">Everyone buys at the same price, in one raise. Real rights over the treasury, money protected by rules the team can’t bend.</p>
            </div>
          </div>
        </>
      ),
    },
    {
      key: 'gamble',
      seconds: 9,
      content: (
        <>
          <Kicker tone="red">Bonding curve coins · Pump.fun</Kicker>
          <Big>Most go to zero.</Big>
          <div className="mt-4">
            <Stat tone="red" value="~1%" label="of coins ever graduate from the curve" />
            <Stat tone="red" value="69%" label="stop trading on the day they launch" />
            <Stat tone="red" value="−96%" label="for the median graduate, 24 hours after graduating" />
            <Stat tone="red" value="~4%" label="of traders made over $1,000, in Pump.fun’s best month in two years" />
          </div>
          <Source>CoinGecko: 18.7M launches, Jan 2024 to Jun 2026; trader PnL, Apr 2026 (realized gains only) · MemeFees: graduations Sep to Nov 2026</Source>
        </>
      ),
    },
    {
      key: 'ownership',
      seconds: 10,
      content: (
        <>
          <p className="flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-brand uppercase">
            <MetaDao /> Ownership coins by MetaDAO
          </p>
          <Big>Your money has rights.</Big>
          <div className="mt-3">
            <Right>What you put in sits in a treasury the holders control, not the team.</Right>
            <Right>The raise falls short? Everyone gets refunded.</Right>
            <Right>The project goes wrong? Holders can vote to wind it down and take the USDC back.</Right>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-white/5 p-3.5">
              <p className="text-brand-gradient text-[26px] leading-none font-black tracking-[-0.03em]">14x</p>
              <p className="mt-1.5 text-[13px] leading-snug text-muted">oversubscribed: $625M committed for $45M raised, over 23 sales</p>
            </div>
            <div className="rounded-2xl bg-white/5 p-3.5">
              <p className="text-brand-gradient text-[26px] leading-none font-black tracking-[-0.03em]">127x</p>
              <p className="mt-1.5 text-[13px] leading-snug text-muted">for Rip Cars: $31.9M wanted in on a $250K raise</p>
            </div>
          </div>
          <Source>MetaDAO docs · KuCoin News and Solana Compass, 2026</Source>
        </>
      ),
    },
    {
      key: 'spark',
      seconds: 10,
      content: (
        <>
          <Kicker>That’s where we come in</Kicker>
          <Big>
            We’re <span className="text-brand-gradient">Spark.</span> We help founders launch ownership coins.
          </Big>
          <Line>We get them raised on Backable, then build and market alongside them.</Line>
          <div className="mt-4 rounded-2xl bg-white/5 p-4 ring-1 ring-brand/30">
            <p className="text-brand-gradient text-[30px] leading-none font-black tracking-[-0.03em]">10x oversubscribed</p>
            <p className="mt-1.5 text-[14px] text-muted">$1.34M committed for $130K accepted, across Spark’s 7 ideas on Backable.</p>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {[
              ['Raised', pick('Total raised')],
              ['Funded', pick('Ideas funded')],
              ['Investors', pick('Investors')],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-2xl bg-white/5 px-3 py-3">
                <p className="truncate font-mono text-[10px] tracking-[0.08em] text-muted uppercase">{label}</p>
                <p className="mt-1 truncate text-[20px] font-black">{value}</p>
              </div>
            ))}
          </div>
          <Source>ICM (@icm_stream), Nov 26, 2026 · live from justspark.fun</Source>
        </>
      ),
    },
    {
      key: 'hundred',
      seconds: 9,
      content: (
        <>
          <Kicker>$100 in each of Spark’s 7 idea coins</Kicker>
          <Big>$700 in. Here’s what came out.</Big>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-white/5 p-4">
              <p className="font-mono text-[10px] tracking-[0.08em] text-muted uppercase">Sold at every peak</p>
              <p className="text-brand-gradient mt-1 text-[30px] leading-none font-black tracking-[-0.03em]">$19,616</p>
              <p className="mt-1 font-mono text-xs text-muted">+2,702%</p>
            </div>
            <div className="rounded-2xl bg-white/5 p-4">
              <p className="font-mono text-[10px] tracking-[0.08em] text-muted uppercase">Held until today</p>
              <p className="mt-1 text-[30px] leading-none font-black tracking-[-0.03em]">$815</p>
              <p className="mt-1 font-mono text-xs text-muted">+16%</p>
            </div>
          </div>
          <Line>Every Spark idea ran at least 1.5x after launch. One hit 152x.</Line>
          <Source>ICM (@icm_stream), prices as of Nov 26, 2026. Past performance says nothing about the next one.</Source>
        </>
      ),
    },
    {
      key: 'join',
      seconds: null,
      content: (
        <>
          <Kicker>What’s next</Kicker>
          <Big>We’re building the tools for ownership coins.</Big>
          <Line>Join us and get the best opportunities first, and every tool we ship around this ecosystem.</Line>
          <div className="mt-6 grid gap-2">
            <Button href={LINKS.telegram} className="w-full">
              Join our Telegram
              <ArrowUpRight />
            </Button>
            <Button variant="secondary" href={LINKS.x} className="w-full">
              Follow Spark on X
              <ArrowUpRight />
            </Button>
          </div>
        </>
      ),
    },
  ]
}
