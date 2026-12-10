import { formatNumber } from './links'
import { WRAPPED_YEAR, type Persona, type Wrapped } from './wrapped'

/*
 * The share card, drawn on a canvas at 1200×675 (the size X shows in full in a post).
 * Drawn by hand rather than captured from the page, so it looks the same on every device and theme.
 */

export const CARD_W = 1200
export const CARD_H = 675

export type CardStat = { label: string; value: string }

const BRAND = '#f59122'
const BRAND_DARK = '#f85e1b'
const MUTED = '#8a8a8a'
const SANS = "'Satoshi', ui-sans-serif, system-ui, sans-serif"
const MONO = "'Geist Mono', ui-monospace, Menlo, monospace"

function loadImage(src: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

/** Shrinks the font until the text fits the width */
function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, maxWidth: number, family = SANS) {
  let s = size
  ctx.font = `${weight} ${s}px ${family}`
  while (ctx.measureText(text).width > maxWidth && s > 12) {
    s -= 2
    ctx.font = `${weight} ${s}px ${family}`
  }
  return s
}

/** The card leaves the wallet address out: it is shared publicly. The FairScore shows under the year when known. */
export async function drawWrappedCard(canvas: HTMLCanvasElement, p: Persona, stats: CardStat[], fair: Wrapped['solana']['fairScore']) {
  await Promise.all([document.fonts.load(`700 80px ${SANS}`), document.fonts.load(`500 24px ${SANS}`), document.fonts.load(`400 20px ${MONO}`)]).catch(
    () => {},
  )
  const logo = await loadImage('/spark-logo.png')

  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')!

  // Background with the brand glow
  ctx.fillStyle = '#0a0a0a'
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  const glow = ctx.createRadialGradient(CARD_W - 140, 60, 0, CARD_W - 140, 60, 620)
  glow.addColorStop(0, 'rgba(245,145,34,0.38)')
  glow.addColorStop(1, 'rgba(245,145,34,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  const glow2 = ctx.createRadialGradient(80, CARD_H, 0, 80, CARD_H, 420)
  glow2.addColorStop(0, 'rgba(248,94,27,0.16)')
  glow2.addColorStop(1, 'rgba(248,94,27,0)')
  ctx.fillStyle = glow2
  ctx.fillRect(0, 0, CARD_W, CARD_H)

  const PAD = 64

  // Header: logo, and the year and FairScore on the right
  if (logo) {
    const h = 40
    ctx.drawImage(logo, PAD, PAD - 4, (logo.width / logo.height) * h, h)
  }
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  ctx.font = `500 22px ${MONO}`
  ctx.fillStyle = '#ffffff'
  ctx.fillText(`WRAPPED ${WRAPPED_YEAR}`, CARD_W - PAD, PAD + 4)
  if (fair) {
    const score = `FairScore ${formatNumber(fair.score, fair.max === 100 ? 1 : 0)}`
    const tier = fair.tier ? ` · ${fair.tier[0].toUpperCase()}${fair.tier.slice(1)}` : ''
    ctx.font = `500 20px ${MONO}`
    ctx.fillStyle = MUTED
    ctx.fillText(tier, CARD_W - PAD, PAD + 38)
    const tierW = ctx.measureText(tier).width
    ctx.font = `700 20px ${MONO}`
    ctx.fillStyle = BRAND
    ctx.fillText(score, CARD_W - PAD - tierW, PAD + 38)
  }

  // Title
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `500 26px ${SANS}`
  ctx.fillStyle = MUTED
  ctx.fillText('My year on Solana', PAD, 212)

  const titleSize = fit(ctx, p.title, 700, 96, CARD_W - PAD * 2)
  const grad = ctx.createLinearGradient(PAD, 0, PAD + ctx.measureText(p.title).width, 0)
  grad.addColorStop(0, BRAND)
  grad.addColorStop(1, BRAND_DARK)
  ctx.fillStyle = grad
  ctx.fillText(p.title, PAD, 212 + titleSize + 4)

  ctx.font = `500 28px ${SANS}`
  ctx.fillStyle = '#d6d6d6'
  ctx.fillText(p.line, PAD, 212 + titleSize + 56)

  // Stat tiles
  const n = stats.length
  const gap = 16
  const tileW = (CARD_W - PAD * 2 - gap * (n - 1)) / n
  const tileH = 128
  const tileY = CARD_H - PAD - 44 - tileH
  stats.forEach((s, i) => {
    const x = PAD + i * (tileW + gap)
    roundRect(ctx, x, tileY, tileW, tileH, 20)
    ctx.fillStyle = 'rgba(255,255,255,0.06)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.fillStyle = MUTED
    ctx.font = `500 18px ${SANS}`
    ctx.fillText(s.label.toUpperCase(), x + 24, tileY + 42)
    ctx.fillStyle = '#ffffff'
    fit(ctx, s.value, 700, 44, tileW - 48)
    ctx.fillText(s.value, x + 24, tileY + 98)
  })

  // Footer
  ctx.font = `500 20px ${SANS}`
  ctx.fillStyle = MUTED
  ctx.fillText('Get yours on', PAD, CARD_H - PAD + 6)
  const w = ctx.measureText('Get yours on ').width
  ctx.fillStyle = BRAND
  ctx.fillText('justspark.fun/wrapped', PAD + w, CARD_H - PAD + 6)
}

export const cardStat = (label: string, value: number | string) => ({ label, value: typeof value === 'number' ? formatNumber(value) : value })

export function canvasBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
}
