// How the shared quote image looks: background, text colour, font, size and where the credit line goes. Remembered
// between shares (localStorage); the first look follows the reader's current theme and font.

import { FONTS } from './settings'
import { DECORS, type CreditAlign, type CreditPlace, type Decor } from './quoteImage'

export interface QuotePreset {
  id: string
  bg: string
  bg2?: string
  fg: string
  /** the colour of the graphic, the text colour when missing */
  accent?: string
  /** the graphic this theme comes with */
  decor?: Decor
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
  // themes with a graphic of their own
  { id: 'parchment', bg: '#f4ecd8', bg2: '#e6d5ac', fg: '#3b2f1e', accent: '#8b5e3c', decor: 'frame' },
  { id: 'rose', bg: '#fbe4e8', bg2: '#f7c6d0', fg: '#5b1f2e', accent: '#c2415d', decor: 'circles' },
  { id: 'mint', bg: '#e3f6ee', bg2: '#bfe8d6', fg: '#1d4d3a', accent: '#2e8b6a', decor: 'waves' },
  { id: 'midnight', bg: '#0f1b3d', bg2: '#2a1b5e', fg: '#f3eaff', accent: '#b79cff', decor: 'stars' },
  { id: 'gold', bg: '#1a1a1a', fg: '#f5e6b8', accent: '#d4af37', decor: 'corners' },
  { id: 'sky', bg: '#dbeeff', bg2: '#f4fbff', fg: '#12395c', accent: '#3b82c4', decor: 'quotemark' },
  { id: 'coral', bg: '#ff9a8b', bg2: '#ff6a88', fg: '#ffffff', accent: '#ffffff', decor: 'dots' },
  { id: 'lavender', bg: '#e9e0ff', bg2: '#d3c5ff', fg: '#3a2a6b', accent: '#7c5cd6', decor: 'stripes' },
  { id: 'sage', bg: '#e8eddc', fg: '#33402a', accent: '#6b8f4e', decor: 'frame' },
  { id: 'ink', bg: '#ffffff', fg: '#111111', accent: '#111111', decor: 'quotemark' },
  { id: 'desert', bg: '#f6d6a8', bg2: '#e8a87c', fg: '#4a2511', accent: '#a8512c', decor: 'waves' },
  { id: 'neon', bg: '#0b0b14', fg: '#e6fff9', accent: '#19f0c4', decor: 'corners' },
]

export type QuoteSize = 'small' | 'medium' | 'large'
export const SIZE_SCALE: Record<QuoteSize, number> = { small: 0.8, medium: 1, large: 1.25 }

export interface QuoteStyle {
  /** 'theme', 'custom' or a PRESETS id */
  preset: string
  custom: { bg: string; fg: string }
  /** key of FONTS, '' = the reader's font */
  font: string
  /** 'auto' = the graphic that comes with the theme */
  decor: 'auto' | Decor
  size: QuoteSize
  place: CreditPlace
  align: CreditAlign
}

export const DEFAULT_STYLE: QuoteStyle = {
  preset: 'theme',
  custom: { bg: '#ffffff', fg: '#1a1a1a' },
  font: '',
  decor: 'auto',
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
    decor: DECORS.includes(p.decor as Decor) ? (p.decor as Decor) : d.decor,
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

/** the graphic and its colour: the one picked, else the one that comes with the theme */
export function styleDecor(s: QuoteStyle): { decor: Decor; accent?: string } {
  const p = PRESETS.find((x) => x.id === s.preset)
  return { decor: s.decor === 'auto' ? (p?.decor ?? 'none') : s.decor, accent: p?.accent }
}

/** a CSS background for a preset's swatch */
export const swatchBackground = (c: { bg: string; bg2?: string }) =>
  c.bg2 ? `linear-gradient(135deg, ${c.bg}, ${c.bg2})` : c.bg
