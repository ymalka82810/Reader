// How the shared quote image looks: background, text colour, font, size and where the credit line goes. Remembered
// between shares (localStorage); the first look follows the reader's current theme and font.

import { FONTS } from './settings'
import type { CreditAlign, CreditPlace } from './quoteImage'

export interface QuotePreset {
  id: string
  bg: string
  bg2?: string
  fg: string
}

/** ready-made looks; 'theme' (the reader's own colours) and 'custom' (the user's two colours) are handled apart */
export const PRESETS: QuotePreset[] = [
  { id: 'white', bg: '#ffffff', fg: '#1a1a1a' },
  { id: 'paper', bg: '#f4ecd8', fg: '#3b2f1e' },
  { id: 'night', bg: '#151515', fg: '#e6e6e6' },
  { id: 'navy', bg: '#12233f', fg: '#f2f5fa' },
  { id: 'forest', bg: '#1f3d2b', fg: '#eef5ea' },
  { id: 'sunset', bg: '#ff9966', bg2: '#ff5e62', fg: '#ffffff' },
  { id: 'ocean', bg: '#2193b0', bg2: '#6dd5ed', fg: '#ffffff' },
  { id: 'purple', bg: '#41295a', bg2: '#2f0743', fg: '#ffffff' },
]

export type QuoteSize = 'small' | 'medium' | 'large'
export const SIZE_SCALE: Record<QuoteSize, number> = { small: 0.8, medium: 1, large: 1.25 }

export interface QuoteStyle {
  /** 'theme', 'custom' or a PRESETS id */
  preset: string
  custom: { bg: string; fg: string }
  /** key of FONTS, '' = the reader's font */
  font: string
  size: QuoteSize
  place: CreditPlace
  align: CreditAlign
}

export const DEFAULT_STYLE: QuoteStyle = {
  preset: 'theme',
  custom: { bg: '#ffffff', fg: '#1a1a1a' },
  font: '',
  size: 'medium',
  place: 'bottom',
  align: 'auto',
}

const KEY = 'reader:quoteStyle'
const HEX = /^#[0-9a-f]{6}$/i

/** a stored (or hand-edited) value, with every field that is not valid replaced by its default */
export function parseStyle(raw: unknown): QuoteStyle {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof QuoteStyle, unknown>>
  const c = (p.custom && typeof p.custom === 'object' ? p.custom : {}) as { bg?: unknown; fg?: unknown }
  const d = DEFAULT_STYLE
  return {
    preset: p.preset === 'custom' || PRESETS.some((x) => x.id === p.preset) ? (p.preset as string) : d.preset,
    custom: {
      bg: typeof c.bg === 'string' && HEX.test(c.bg) ? c.bg : d.custom.bg,
      fg: typeof c.fg === 'string' && HEX.test(c.fg) ? c.fg : d.custom.fg,
    },
    font: typeof p.font === 'string' && p.font in FONTS ? p.font : d.font,
    size: p.size === 'small' || p.size === 'large' ? p.size : d.size,
    place: p.place === 'top' ? 'top' : d.place,
    align: p.align === 'right' || p.align === 'center' || p.align === 'left' ? p.align : d.align,
  }
}

export function loadStyle(): QuoteStyle {
  try {
    return parseStyle(JSON.parse(localStorage.getItem(KEY) ?? '{}'))
  } catch {
    return DEFAULT_STYLE
  }
}

export function saveStyle(s: QuoteStyle) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* private mode: the look is not remembered */
  }
}

/** the colours the image is drawn with */
export function styleColors(s: QuoteStyle, theme: { bg: string; fg: string }): { bg: string; bg2?: string; fg: string } {
  if (s.preset === 'custom') return s.custom
  const p = PRESETS.find((x) => x.id === s.preset)
  return p ? { bg: p.bg, bg2: p.bg2, fg: p.fg } : theme
}

/** a CSS background for a preset's swatch */
export const swatchBackground = (c: { bg: string; bg2?: string }) =>
  c.bg2 ? `linear-gradient(135deg, ${c.bg}, ${c.bg2})` : c.bg
