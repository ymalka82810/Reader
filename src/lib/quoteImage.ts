import { FONTS } from './settings'

/** greedy word wrap; a word wider than the line is split by characters */
export function wrapLines(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = []
  for (const para of text.split(/\n+/)) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (!line || measure(next) <= maxWidth) {
        line = next
        continue
      }
      lines.push(line)
      line = word
    }
    // a lone word can still be wider than the image: break it
    for (const chunk of splitWide(line, maxWidth, measure)) lines.push(chunk)
  }
  return lines
}

function splitWide(word: string, maxWidth: number, measure: (s: string) => number): string[] {
  if (measure(word) <= maxWidth) return [word]
  const out: string[] = []
  let cur = ''
  for (const ch of word) {
    if (cur && measure(cur + ch) > maxWidth) {
      out.push(cur)
      cur = ''
    }
    cur += ch
  }
  if (cur) out.push(cur)
  return out
}

const WIDTH = 1080
const PAD = 96

/** where the credit line goes relative to the quote */
export type CreditPlace = 'top' | 'bottom'
/** which side of the image the credit line sits on: the physical right or left, the middle, or the side the text starts on */
export type CreditAlign = 'auto' | 'right' | 'center' | 'left'

/** a graphic drawn behind the text, in the theme's accent colour */
export type Decor = 'none' | 'frame' | 'quotemark' | 'dots' | 'stripes' | 'circles' | 'waves' | 'corners' | 'stars'
export const DECORS: Decor[] = ['none', 'frame', 'quotemark', 'dots', 'stripes', 'circles', 'waves', 'corners', 'stars']

export interface QuoteImageOptions {
  /** the quoted passage, without quotation marks: they are added here */
  text: string
  /** who or what the quote is credited to: the book's title or the speaker; empty = no credit line */
  credit: string
  /** `bg2` makes the background a diagonal gradient from `bg` to `bg2` */
  colors: { bg: string; bg2?: string; fg: string }
  /** key of FONTS */
  fontFamily: string
  /** text size multiplier, 1 = the default size for the passage's length */
  scale?: number
  decor?: Decor
  /** the colour of the decor; the text colour when missing */
  accent?: string
  creditPlace?: CreditPlace
  creditAlign?: CreditAlign
}

/** the x position and canvas alignment of the credit line */
export function creditAnchor(align: CreditAlign, rtl: boolean): { x: number; textAlign: 'left' | 'right' | 'center' } {
  const side = align === 'auto' ? (rtl ? 'right' : 'left') : align
  if (side === 'center') return { x: WIDTH / 2, textAlign: 'center' }
  return side === 'right' ? { x: WIDTH - PAD, textAlign: 'right' } : { x: PAD, textAlign: 'left' }
}

/** a small repeatable pseudo-random sequence: the same image size always gets the same scatter */
function seeded(seed: number) {
  let x = seed || 1
  return () => {
    x = (x * 16807) % 2147483647
    return x / 2147483647
  }
}

const sparkle = (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) => {
  ctx.beginPath()
  ctx.moveTo(cx, cy - r)
  ctx.quadraticCurveTo(cx, cy, cx + r, cy)
  ctx.quadraticCurveTo(cx, cy, cx, cy + r)
  ctx.quadraticCurveTo(cx, cy, cx - r, cy)
  ctx.quadraticCurveTo(cx, cy, cx, cy - r)
  ctx.fill()
}

/** draws a graphic behind the text; everything is translucent so the text stays readable */
function drawDecor(ctx: CanvasRenderingContext2D, w: number, h: number, decor: Decor, color: string, rtl: boolean) {
  if (decor === 'none') return
  ctx.save()
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  const rnd = seeded(Math.round(h) + 7)
  switch (decor) {
    case 'frame': {
      ctx.globalAlpha = 0.75
      ctx.lineWidth = 5
      ctx.beginPath()
      // older WebViews have no roundRect: a square frame then
      if (ctx.roundRect) ctx.roundRect(36, 36, w - 72, h - 72, 28)
      else ctx.rect(36, 36, w - 72, h - 72)
      ctx.stroke()
      ctx.globalAlpha = 0.4
      ctx.lineWidth = 2
      ctx.beginPath()
      if (ctx.roundRect) ctx.roundRect(58, 58, w - 116, h - 116, 18)
      else ctx.rect(58, 58, w - 116, h - 116)
      ctx.stroke()
      break
    }
    case 'quotemark': {
      ctx.globalAlpha = 0.16
      ctx.font = '640px Georgia, "Times New Roman", serif'
      ctx.textBaseline = 'alphabetic'
      ctx.direction = 'ltr'
      ctx.textAlign = rtl ? 'right' : 'left'
      ctx.fillText('\u201C', rtl ? w - 40 : 40, 430)
      break
    }
    case 'dots': {
      ctx.globalAlpha = 0.14
      for (let y = 48; y < h; y += 54) for (let x = 48 + ((y / 54) % 2) * 27; x < w; x += 54) {
        ctx.beginPath()
        ctx.arc(x, y, 5, 0, Math.PI * 2)
        ctx.fill()
      }
      break
    }
    case 'stripes': {
      ctx.globalAlpha = 0.1
      ctx.lineWidth = 14
      for (let d = -h; d < w; d += 64) {
        ctx.beginPath()
        ctx.moveTo(d, h)
        ctx.lineTo(d + h, 0)
        ctx.stroke()
      }
      break
    }
    case 'circles': {
      const spots: [number, number, number, number][] = [
        [0.08, 0.1, 230, 0.2],
        [0.95, 0.22, 160, 0.14],
        [0.82, 0.9, 280, 0.18],
        [0.06, 0.78, 150, 0.14],
        [0.5, 0.5, 90, 0.07],
      ]
      for (const [fx, fy, r, a] of spots) {
        ctx.globalAlpha = a
        ctx.beginPath()
        ctx.arc(fx * w, fy * h, r, 0, Math.PI * 2)
        ctx.fill()
      }
      break
    }
    case 'waves': {
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = 0.14 + i * 0.07
        const base = h - 150 + i * 60
        ctx.beginPath()
        ctx.moveTo(0, h)
        for (let x = 0; x <= w; x += 12) ctx.lineTo(x, base + Math.sin((x / w) * Math.PI * 2 * 1.5 + i * 1.3) * 34)
        ctx.lineTo(w, h)
        ctx.closePath()
        ctx.fill()
      }
      break
    }
    case 'corners': {
      ctx.globalAlpha = 0.85
      ctx.lineWidth = 6
      const m = 48
      const len = 120
      for (const [cx, cy, sx, sy] of [
        [m, m, 1, 1],
        [w - m, m, -1, 1],
        [m, h - m, 1, -1],
        [w - m, h - m, -1, -1],
      ] as const) {
        ctx.beginPath()
        ctx.moveTo(cx, cy + sy * len)
        ctx.lineTo(cx, cy)
        ctx.lineTo(cx + sx * len, cy)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(cx + sx * 22, cy + sy * 22, 6, 0, Math.PI * 2)
        ctx.fill()
      }
      break
    }
    case 'stars': {
      for (let i = 0; i < 26; i++) {
        ctx.globalAlpha = 0.18 + rnd() * 0.5
        sparkle(ctx, rnd() * w, rnd() * h, 8 + rnd() * 22)
      }
      break
    }
  }
  ctx.restore()
}

/** draws the quote, in quotation marks, with its credit line above or below it, and returns it as a PNG */
export async function renderQuoteImage({
  text,
  credit,
  colors,
  fontFamily,
  scale = 1,
  decor = 'none',
  accent,
  creditPlace = 'bottom',
  creditAlign = 'auto',
}: QuoteImageOptions): Promise<Blob> {
  const rtl = /[֐-׿؀-ۿ]/.test(text)
  const family = FONTS[fontFamily]?.family || FONTS.serif?.family || 'serif'
  const quote = `“${text.trim().replace(/\s+/g, ' ')}”`
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas unavailable')
  ctx.direction = rtl ? 'rtl' : 'ltr'

  const inner = WIDTH - PAD * 2
  const base = quote.length > 700 ? 30 : quote.length > 400 ? 38 : quote.length > 220 ? 48 : 60
  let size = Math.round(base * scale)
  let lines: string[] = []
  for (; ; size -= 2) {
    ctx.font = `${size}px ${family}`
    lines = wrapLines(quote, inner, (s) => ctx.measureText(s).width)
    if (lines.length * size * 1.5 <= 1500 || size <= 24) break
  }
  const lineH = size * 1.5
  const creditSize = Math.max(28, Math.round(size * 0.6))
  const creditText = credit.trim() ? `— ${credit.trim()}` : ''
  const body = lines.length * lineH
  const gap = creditText ? creditSize * 2.4 : 0
  const height = Math.max(WIDTH, Math.ceil(PAD * 2 + body + gap))
  canvas.width = WIDTH
  canvas.height = height
  // resizing resets the context state
  ctx.direction = rtl ? 'rtl' : 'ltr'
  if (colors.bg2) {
    const g = ctx.createLinearGradient(0, 0, WIDTH, height)
    g.addColorStop(0, colors.bg)
    g.addColorStop(1, colors.bg2)
    ctx.fillStyle = g
  } else ctx.fillStyle = colors.bg
  ctx.fillRect(0, 0, WIDTH, height)
  drawDecor(ctx, WIDTH, height, decor, accent ?? colors.fg, rtl)
  ctx.fillStyle = colors.fg
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = rtl ? 'right' : 'left'
  const x = rtl ? WIDTH - PAD : PAD

  const start = (height - body - gap) / 2
  const above = creditPlace === 'top' && !!creditText
  let y = start + (above ? gap : 0) + size * 1.1
  const drawCredit = (cy: number) => {
    const a = creditAnchor(creditAlign, rtl)
    ctx.globalAlpha = 0.7
    ctx.textAlign = a.textAlign
    ctx.font = `${creditSize}px ${family}`
    ctx.fillText(creditText, a.x, cy)
    ctx.globalAlpha = 1
    ctx.textAlign = rtl ? 'right' : 'left'
  }
  if (above) drawCredit(start + creditSize * 0.9)
  ctx.font = `${size}px ${family}`
  for (const l of lines) {
    ctx.fillText(l, x, y)
    y += lineH
  }
  if (creditText && !above) drawCredit(y + creditSize * 0.9)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('image failed'))), 'image/png'),
  )
}
