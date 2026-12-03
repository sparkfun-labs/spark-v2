import { useState, type ReactNode } from 'react'
import { LogoMark, Logo } from '../components/Logo'
import {
  ArrowRight,
  ArrowUpRight,
  Badge,
  Button,
  Card,
  ChartLine,
  ChevronDown,
  Coins,
  Eyebrow,
  Github,
  Glow,
  Globe,
  LiveDot,
  Pickaxe,
  Pill,
  ProgressBar,
  RaiseProgress,
  Sparkle,
  StatCard,
  StatTile,
  TelegramLogo,
  ThumbsUp,
  XLogo,
  cx,
} from '../components/ui'

/*
 * Living reference of the Spark design system, served at /design-system (not linked from the menu).
 * Everything here renders the real tokens from src/index.css and the real components from components/ui.tsx,
 * so it can't drift from the site. Theme-dependent parts are shown side by side in light and dark.
 */

const BRAND = [
  { name: 'brand', value: '#f59122', cls: 'bg-brand' },
  { name: 'brand-dark', value: '#f85e1b', cls: 'bg-brand-dark' },
  { name: 'brand-gradient', value: '#f59122 → #f85e1b', cls: 'bg-brand-gradient' },
]

const STATUS = [
  { name: 'success', value: '#00b078', cls: 'bg-success' },
  { name: 'error', value: '#d64853', cls: 'bg-error' },
  { name: 'telegram', value: '#229ed9', cls: 'bg-telegram' },
]

const THEMED = [
  { name: 'bg', cls: 'bg-bg', light: '#faf7f2', dark: '#000000', use: 'Page background' },
  { name: 'card', cls: 'bg-card', light: '#ffffff', dark: '#0c0c0c', use: 'Cards, modals' },
  { name: 'surface', cls: 'bg-surface', light: 'rgb(60 40 20 / 3.5%)', dark: 'rgb(255 255 255 / 5%)', use: 'Tiles, inputs' },
  { name: 'surface-hover', cls: 'bg-surface-hover', light: 'rgb(60 40 20 / 6.5%)', dark: 'rgb(255 255 255 / 8%)', use: 'Hover, secondary button' },
  { name: 'line', cls: 'bg-line', light: 'rgb(60 40 20 / 9%)', dark: 'rgb(255 255 255 / 8%)', use: 'Borders, dividers' },
  { name: 'ink', cls: 'bg-ink', light: '#14110e', dark: '#ffffff', use: 'Text, dark button' },
  { name: 'muted', cls: 'bg-muted', light: '#6b645c', dark: '#828282', use: 'Secondary text' },
  { name: 'art', cls: 'bg-art', light: '#f2ece3', dark: '#161616', use: 'Image placeholders' },
]

const TYPE = [
  { name: 'Display', cls: 'text-[clamp(2.5rem,6vw,4rem)] leading-none font-bold', spec: 'Satoshi Bold · 48–96px · hero titles' },
  { name: 'Heading 1', cls: 'text-[32px] leading-tight font-bold', spec: 'Satoshi Bold · 32px' },
  { name: 'Heading 2', cls: 'text-2xl leading-tight font-bold', spec: 'Satoshi Bold · 24px' },
  { name: 'Heading 3', cls: 'text-lg font-bold', spec: 'Satoshi Bold · 18px' },
  { name: 'Body', cls: 'text-base', spec: 'Satoshi Regular · 16px' },
  { name: 'Body small', cls: 'text-sm text-muted', spec: 'Satoshi Regular · 14px · muted' },
  { name: 'Label', cls: 'text-xs font-medium uppercase text-muted', spec: 'Satoshi Medium · 12px · uppercase' },
  { name: 'Eyebrow', cls: 'text-xs font-medium tracking-wide text-brand uppercase', spec: 'Satoshi Medium · 12px · brand' },
  { name: 'Mono', cls: 'font-mono text-sm', spec: 'Geist Mono · 14px · numbers, addresses' },
]

const ICONS: [string, ReactNode][] = [
  ['ArrowRight', <ArrowRight className="h-5 w-5" />],
  ['ArrowUpRight', <ArrowUpRight className="h-5 w-5" />],
  ['ChevronDown', <ChevronDown className="h-5 w-5" />],
  ['Sparkle', <Sparkle className="h-5 w-5" />],
  ['Coins', <Coins className="h-5 w-5" />],
  ['Pickaxe', <Pickaxe className="h-5 w-5" />],
  ['ChartLine', <ChartLine className="h-5 w-5" />],
  ['ThumbsUp', <ThumbsUp className="h-5 w-5" />],
  ['Github', <Github className="h-5 w-5" />],
  ['Globe', <Globe className="h-5 w-5" />],
  ['XLogo', <XLogo className="h-5 w-5" />],
  ['TelegramLogo', <TelegramLogo className="h-5 w-5" />],
]

const SECTIONS = ['Colors', 'Typography', 'Radius & shadows', 'Buttons', 'Badges', 'Cards', 'Data', 'Icons', 'Motion'] as const
const anchor = (title: string) => title.toLowerCase().replace(/[^a-z]+/g, '-')

export default function DesignSystem() {
  return (
    <div className="relative overflow-x-clip">
      <Glow className="top-0 left-1/2 h-[420px] w-[620px] -translate-x-1/2 opacity-60" />

      <header className="mx-auto max-w-[1072px] px-5 pt-20 pb-12 text-center md:pt-28">
        <div className="rise">
          <Pill>Design system</Pill>
        </div>
        <h1 className="rise mt-6 text-[clamp(2.5rem,7vw,4.5rem)] leading-none font-bold [animation-delay:80ms]">
          Spark <span className="text-brand-gradient">design system</span>
        </h1>
        <p className="rise mx-auto mt-5 max-w-xl text-pretty text-muted [animation-delay:160ms]">
          Colors, type and components used across justspark.fun. Everything below is rendered from the site’s own tokens and components.
        </p>
        <nav className="rise mt-8 flex flex-wrap justify-center gap-2 [animation-delay:240ms]">
          {SECTIONS.map((s) => (
            <a key={s} href={`#${anchor(s)}`} className="rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-medium text-muted transition hover:bg-surface-hover hover:text-ink">
              {s}
            </a>
          ))}
        </nav>
      </header>

      <div className="mx-auto flex max-w-[1072px] flex-col gap-24 px-5 pb-32">
        <Section title="Colors" intro="Brand and status colors are the same in both themes. Neutrals switch with the theme.">
          <Sub title="Brand">
            <div className="grid gap-3 sm:grid-cols-3">
              {BRAND.map((c) => (
                <Swatch key={c.name} {...c} />
              ))}
            </div>
          </Sub>
          <Sub title="Status">
            <div className="grid gap-3 sm:grid-cols-3">
              {STATUS.map((c) => (
                <Swatch key={c.name} {...c} />
              ))}
            </div>
          </Sub>
          <Sub title="Neutrals (light · dark)">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {THEMED.map((c) => (
                <ThemedSwatch key={c.name} {...c} />
              ))}
            </div>
          </Sub>
        </Section>

        <Section title="Typography" intro="Satoshi for everything, Geist Mono for numbers, prices and addresses.">
          <Card className="divide-y divide-line">
            {TYPE.map((t) => (
              <div key={t.name} className="flex flex-col gap-2 p-5 md:flex-row md:items-baseline md:gap-8">
                <p className="w-28 shrink-0 text-xs font-medium text-muted uppercase">{t.name}</p>
                <p className={cx('min-w-0 flex-1', t.cls)}>{t.name === 'Mono' ? '$1,027,450.00 · 2HPN…meta' : t.name === 'Display' ? 'Fund ideas' : 'Fund the next big idea'}</p>
                <p className="shrink-0 font-mono text-xs text-muted">{t.spec}</p>
              </div>
            ))}
            <div className="flex flex-col gap-2 p-5 md:flex-row md:items-baseline md:gap-8">
              <p className="w-28 shrink-0 text-xs font-medium text-muted uppercase">Gradient</p>
              <p className="min-w-0 flex-1 text-[32px] leading-tight font-bold">
                Back an <span className="text-brand-gradient">idea</span>
              </p>
              <p className="shrink-0 font-mono text-xs text-muted">text-brand-gradient</p>
            </div>
          </Card>
        </Section>

        <Section title="Radius & shadows">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['rounded-lg', '8px', 'Small controls'],
              ['rounded-xl', '12px', 'Buttons, inputs'],
              ['rounded-2xl', '16px', 'Cards, tiles'],
              ['rounded-full', '9999px', 'Pills, badges'],
            ].map(([cls, px, use]) => (
              <div key={cls} className="flex items-center gap-4 rounded-2xl border border-line bg-card p-4">
                <div className={cx('h-14 w-14 shrink-0 border-2 border-brand bg-brand/10', cls)} />
                <div>
                  <p className="font-mono text-sm">{cls}</p>
                  <p className="text-xs text-muted">
                    {px} · {use}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <ThemePair>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex h-24 items-center justify-center rounded-2xl bg-card text-sm font-medium shadow-card">shadow-card</div>
              <div className="flex h-24 items-center justify-center rounded-2xl bg-card text-sm font-medium shadow-float">shadow-float</div>
            </div>
          </ThemePair>
        </Section>

        <Section title="Buttons" intro="Six variants, three sizes. Primary is the main call to action, one per view.">
          <ThemePair>
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2">
                <Button>Primary</Button>
                <Button variant="solid">Solid</Button>
                <Button variant="dark">Dark</Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary">Secondary</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="success">Buy $KREW</Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm">Small</Button>
                <Button size="md">
                  Medium <ArrowRight />
                </Button>
                <Button size="lg">Large</Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button disabled>Disabled</Button>
              </div>
            </div>
          </ThemePair>
          <Code>{`<Button variant="primary | solid | secondary | dark | ghost | success" size="sm | md | lg" to="/ideas" />`}</Code>
        </Section>

        <Section title="Badges" intro="Badges carry a status. Pills label a page or a section.">
          <ThemePair>
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="brand" dot>
                  Live
                </Badge>
                <Badge tone="success">Building</Badge>
                <Badge tone="neutral">Ended</Badge>
                <Badge tone="brand">Soon</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Pill dot>Live on Solana</Pill>
                <Pill>How it works</Pill>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <LiveDot /> Live dot
              </div>
            </div>
          </ThemePair>
        </Section>

        <Section title="Cards">
          <ThemePair>
            <Card className="p-5">
              <div className="flex items-center gap-1.5">
                <Badge tone="brand" dot>
                  Live
                </Badge>
                <span className="text-xs font-medium text-muted uppercase">Season 2 · Memecoins</span>
              </div>
              <p className="mt-4 text-lg font-bold">$IDEA · An idea worth funding</p>
              <p className="mt-1 text-sm text-muted">One line that says what gets built and for whom.</p>
              <RaiseProgress raised={32_400} goal={50_000} className="mt-5" />
            </Card>
          </ThemePair>
        </Section>

        <Section title="Data">
          <ThemePair>
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-3 gap-2">
                <StatTile label="Raised" value="$348K" />
                <StatTile label="Backers" value="28" />
                <StatTile label="ATH" value="10.4x" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <StatCard label="Total committed" value="$1.0M+" />
                <StatCard label="Investors" value="1,204" />
              </div>
              <ProgressBar pct={64} />
            </div>
          </ThemePair>
          <Code>{`<StatTile label="Raised" value="$348K" />   <StatCard label="Investors" value="1,204" />   <ProgressBar pct={64} />`}</Code>
        </Section>

        <Section title="Icons" intro="2px stroke, round caps, drawn on a 16 or 24 grid. They take the text color.">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {ICONS.map(([name, icon]) => (
              <div key={name} className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-card px-2 py-5">
                {icon}
                <span className="text-xs text-muted">{name}</span>
              </div>
            ))}
          </div>
          <Sub title="Logo">
            <ThemePair>
              <div className="flex items-center gap-6">
                <LogoMark />
                <Logo />
              </div>
            </ThemePair>
          </Sub>
        </Section>

        <Section title="Motion" intro="One easing for everything that enters: cubic-bezier(0.16, 1, 0.3, 1). All motion stops with reduced motion.">
          <MotionDemo />
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ['.rise', '0.8s', 'Hero elements on load, staggered by 80ms'],
              ['.reveal', '0.9s', 'Sections as they scroll in'],
              ['.page-enter', '0.5s', 'Each page change'],
            ].map(([cls, d, use]) => (
              <div key={cls} className="rounded-2xl border border-line bg-surface p-4">
                <p className="font-mono text-sm">{cls}</p>
                <p className="mt-1 text-xs text-muted">
                  {d} · {use}
                </p>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  )
}

function Section({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <section id={anchor(title)} className="reveal flex scroll-mt-24 flex-col gap-6">
      <div>
        <Eyebrow>{title}</Eyebrow>
        {intro && <p className="mt-2 max-w-2xl text-muted">{intro}</p>}
      </div>
      {children}
    </section>
  )
}

function Sub({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-bold">{title}</p>
      {children}
    </div>
  )
}

/** The same content rendered once in each theme, whatever theme the page is in */
function ThemePair({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {(['light', 'dark'] as const).map((theme) => (
        <div key={theme} data-theme={theme} className="rounded-2xl border border-line bg-bg p-5 text-ink sm:p-6">
          <p className="mb-4 text-xs font-medium text-muted uppercase">{theme}</p>
          {children}
        </div>
      ))}
    </div>
  )
}

function Swatch({ name, value, cls }: { name: string; value: string; cls: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-card">
      <div className={cx('h-20', cls)} />
      <div className="p-3">
        <p className="text-sm font-medium">{name}</p>
        <p className="font-mono text-xs text-muted">{value}</p>
      </div>
    </div>
  )
}

function ThemedSwatch({ name, cls, light, dark, use }: { name: string; cls: string; light: string; dark: string; use: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-card">
      <div className="grid h-20 grid-cols-2">
        {(['light', 'dark'] as const).map((theme) => (
          <div key={theme} data-theme={theme} className="bg-bg p-2">
            <div className={cx('h-full rounded-lg border border-line', cls)} />
          </div>
        ))}
      </div>
      <div className="p-3">
        <p className="text-sm font-medium">{name}</p>
        <p className="text-xs text-muted">{use}</p>
        <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-muted">
          {light}
          <br />
          {dark}
        </p>
      </div>
    </div>
  )
}

function Code({ children }: { children: string }) {
  return <pre className="overflow-x-auto rounded-xl border border-line bg-surface px-4 py-3 font-mono text-xs text-muted">{children}</pre>
}

function MotionDemo() {
  const [run, setRun] = useState(0)
  return (
    <Card className="flex flex-col items-start gap-5 p-5 sm:flex-row sm:items-center">
      <Button variant="secondary" size="sm" onClick={() => setRun((n) => n + 1)}>
        Replay
      </Button>
      <div key={run} className="flex gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rise h-12 w-12 rounded-xl bg-brand-gradient" style={{ animationDelay: `${i * 80}ms` }} />
        ))}
      </div>
    </Card>
  )
}
