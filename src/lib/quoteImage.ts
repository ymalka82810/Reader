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
export type Decor =
  | 'none'
  | 'frame'
  | 'quotemark'
  | 'dots'
  | 'stripes'
  | 'circles'
  | 'waves'
  | 'corners'
  | 'stars'
  | 'hearts'
  | 'gears'
  | 'confetti'
  | 'rays'
  | 'mountains'
  | 'aurora'
  | 'lines'
  | 'snow'
export const DECORS: Decor[] = [
  'none', 'frame', 'quotemark', 'dots', 'stripes', 'circles', 'waves', 'corners', 'stars',
  'hearts', 'gears', 'confetti', 'rays', 'mountains', 'aurora', 'lines', 'snow',
]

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

const heart = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rot: number) => {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.beginPath()
  ctx.moveTo(0, size * 0.4)
  ctx.bezierCurveTo(-size, -size * 0.1, -size * 0.5, -size * 0.9, 0, -size * 0.35)
  ctx.bezierCurveTo(size * 0.5, -size * 0.9, size, -size * 0.1, 0, size * 0.4)
  ctx.fill()
  ctx.restore()
}

/** a toothed wheel with a hole in the middle */
const gear = (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, teeth: number, rot: number) => {
  const step = (Math.PI * 2) / teeth
  const inner = r * 0.82
  ctx.beginPath()
  for (let k = 0; k < teeth; k++) {
    const a = rot + k * step
    for (const [rad, f] of [[inner, 0], [r, 0.12], [r, 0.38], [inner, 0.5]] as const) {
      const x = cx + Math.cos(a + f * step) * rad
      const y = cy + Math.sin(a + f * step) * rad
      if (k === 0 && f === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
  }
  ctx.closePath()
  ctx.moveTo(cx + r * 0.3, cy)
  ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2, true)
  ctx.fill('evenodd')
  ctx.lineWidth = Math.max(3, r * 0.04)
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.6, 0, Math.PI * 2)
  ctx.stroke()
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
    case 'hearts': {
      for (let i = 0; i < 20; i++) {
        ctx.globalAlpha = 0.12 + rnd() * 0.25
        heart(ctx, rnd() * w, rnd() * h, 22 + rnd() * 60, (rnd() - 0.5) * 0.9)
      }
      break
    }
    case 'gears': {
      ctx.globalAlpha = 0.24
      gear(ctx, w * 0.04, h * 0.06, 190, 14, 0.2)
      gear(ctx, w * 0.2, h * 0.02, 90, 9, 0.5)
      gear(ctx, w * 0.96, h * 0.95, 220, 16, 0.1)
      gear(ctx, w * 0.78, h * 1.0, 100, 10, 0.4)
      gear(ctx, w * 0.97, h * 0.1, 110, 10, 0.3)
      gear(ctx, w * 0.03, h * 0.92, 120, 11, 0.6)
      break
    }
    case 'confetti': {
      const palette = ['#ff5a5f', '#ffb400', '#00a699', '#3b82f6', '#a855f7', '#ffffff', '#ff4d94']
      for (let i = 0; i < 90; i++) {
        const x = rnd() * w
        const y = rnd() * h
        const c = palette[Math.floor(rnd() * palette.length)]!
        const size = 10 + rnd() * 20
        const rot = rnd() * Math.PI
        const shape = rnd()
        // the middle of the picture, where the text is, stays mostly clear
        if (Math.abs(x - w / 2) < w * 0.36 && Math.abs(y - h / 2) < h * 0.3 && rnd() < 0.85) continue
        ctx.globalAlpha = 0.75
        ctx.fillStyle = c
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(rot)
        if (shape < 0.4) ctx.fillRect(-size / 2, -size / 4, size, size / 2)
        else if (shape < 0.7) {
          ctx.beginPath()
          ctx.arc(0, 0, size / 3, 0, Math.PI * 2)
          ctx.fill()
        } else {
          ctx.lineWidth = 5
          ctx.strokeStyle = c
          ctx.beginPath()
          ctx.moveTo(-size / 2, 0)
          ctx.quadraticCurveTo(0, -size / 2, size / 2, 0)
          ctx.stroke()
        }
        ctx.restore()
      }
      break
    }
    case 'rays': {
      const ox = w / 2
      const oy = h * 0.18
      const n = 24
      const far = Math.max(w, h) * 1.6
      ctx.globalAlpha = 0.13
      for (let i = 0; i < n; i += 2) {
        const a0 = (i / n) * Math.PI * 2
        const a1 = ((i + 1) / n) * Math.PI * 2
        ctx.beginPath()
        ctx.moveTo(ox, oy)
        ctx.lineTo(ox + Math.cos(a0) * far, oy + Math.sin(a0) * far)
        ctx.lineTo(ox + Math.cos(a1) * far, oy + Math.sin(a1) * far)
        ctx.closePath()
        ctx.fill()
      }
      break
    }
    case 'mountains': {
      for (let layer = 0; layer < 3; layer++) {
        ctx.globalAlpha = 0.22 + layer * 0.2
        const base = h - layer * 40
        const top = 150 + (2 - layer) * 110
        ctx.beginPath()
        ctx.moveTo(0, h)
        let x = 0
        let up = rnd() < 0.5
        ctx.lineTo(0, base - top * (0.3 + rnd() * 0.4))
        while (x < w) {
          x += 70 + rnd() * 110
          const y = base - (up ? top * (0.6 + rnd() * 0.4) : top * (0.15 + rnd() * 0.3))
          ctx.lineTo(Math.min(x, w), y)
          up = !up
        }
        ctx.lineTo(w, h)
        ctx.closePath()
        ctx.fill()
      }
      break
    }
    case 'aurora': {
      const blobs: [number, number, number, string][] = [
        [0.12, 0.12, 560, '#ff9ff3'],
        [0.88, 0.22, 520, '#74b9ff'],
        [0.25, 0.88, 600, '#a29bfe'],
        [0.92, 0.92, 520, '#ffeaa7'],
        [0.55, 0.5, 420, '#55efc4'],
      ]
      for (const [fx, fy, r, c] of blobs) {
        const g = ctx.createRadialGradient(fx * w, fy * h, 0, fx * w, fy * h, r)
        g.addColorStop(0, `${c}aa`)
        g.addColorStop(1, `${c}00`)
        ctx.globalAlpha = 0.65
        ctx.fillStyle = g
        ctx.fillRect(0, 0, w, h)
      }
      break
    }
    case 'lines': {
      ctx.globalAlpha = 0.55
      ctx.lineWidth = 2
      for (let y = 150; y < h - 40; y += 64) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }
      ctx.globalAlpha = 0.45
      ctx.strokeStyle = '#e2574c'
      ctx.beginPath()
      const mx = rtl ? w - 70 : 70
      ctx.moveTo(mx, 0)
      ctx.lineTo(mx, h)
      ctx.stroke()
      break
    }
    case 'snow': {
      for (let i = 0; i < 70; i++) {
        ctx.globalAlpha = 0.25 + rnd() * 0.6
        ctx.beginPath()
        ctx.arc(rnd() * w, rnd() * h, 3 + rnd() * 9, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.lineWidth = 3
      for (let i = 0; i < 6; i++) {
        const cx = rnd() * w
        const cy = rnd() * h
        const r = 28 + rnd() * 30
        ctx.globalAlpha = 0.4
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2
          ctx.beginPath()
          ctx.moveTo(cx, cy)
          ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
          ctx.stroke()
        }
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
