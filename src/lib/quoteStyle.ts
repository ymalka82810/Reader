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
  /** key of FONTS this theme is set in, when the reader did not pick a font for the image */
  font?: string
  /** which heading of the theme list it sits under */
  group: 'basic' | 'graphic' | 'apple' | 'mood'
}

export const GROUPS: QuotePreset['group'][] = ['basic', 'graphic', 'apple', 'mood']

/** ready-made looks; 'theme' (the reader's own colours) and 'custom' (the user's two colours) are handled apart */
export const PRESETS: QuotePreset[] = [
  { id: 'white', bg: '#ffffff', fg: '#1a1a1a' , group: 'basic' },
  { id: 'paper', bg: '#f4ecd8', fg: '#3b2f1e' , group: 'basic' },
  { id: 'night', bg: '#151515', fg: '#e6e6e6' , group: 'basic' },
  { id: 'navy', bg: '#12233f', fg: '#f2f5fa' , group: 'basic' },
  { id: 'forest', bg: '#1f3d2b', fg: '#eef5ea' , group: 'basic' },
  { id: 'sunset', bg: '#ff9966', bg2: '#ff5e62', fg: '#ffffff' , group: 'basic' },
  { id: 'ocean', bg: '#2193b0', bg2: '#6dd5ed', fg: '#ffffff' , group: 'basic' },
  { id: 'purple', bg: '#41295a', bg2: '#2f0743', fg: '#ffffff' , group: 'basic' },
  // themes with a graphic of their own
  { id: 'parchment', bg: '#f4ecd8', bg2: '#e6d5ac', fg: '#3b2f1e', accent: '#8b5e3c', decor: 'frame' , group: 'graphic' },
  { id: 'rose', bg: '#fbe4e8', bg2: '#f7c6d0', fg: '#5b1f2e', accent: '#c2415d', decor: 'circles' , group: 'graphic' },
  { id: 'mint', bg: '#e3f6ee', bg2: '#bfe8d6', fg: '#1d4d3a', accent: '#2e8b6a', decor: 'waves' , group: 'graphic' },
  { id: 'midnight', bg: '#0f1b3d', bg2: '#2a1b5e', fg: '#f3eaff', accent: '#b79cff', decor: 'stars' , group: 'graphic' },
  { id: 'gold', bg: '#1a1a1a', fg: '#f5e6b8', accent: '#d4af37', decor: 'corners' , group: 'graphic' },
  { id: 'sky', bg: '#dbeeff', bg2: '#f4fbff', fg: '#12395c', accent: '#3b82c4', decor: 'quotemark' , group: 'graphic' },
  { id: 'coral', bg: '#ff9a8b', bg2: '#ff6a88', fg: '#ffffff', accent: '#ffffff', decor: 'dots' , group: 'graphic' },
  { id: 'lavender', bg: '#e9e0ff', bg2: '#d3c5ff', fg: '#3a2a6b', accent: '#7c5cd6', decor: 'stripes' , group: 'graphic' },
  { id: 'sage', bg: '#e8eddc', fg: '#33402a', accent: '#6b8f4e', decor: 'frame' , group: 'graphic' },
  { id: 'ink', bg: '#ffffff', fg: '#111111', accent: '#111111', decor: 'quotemark' , group: 'graphic' },
  { id: 'desert', bg: '#f6d6a8', bg2: '#e8a87c', fg: '#4a2511', accent: '#a8512c', decor: 'waves' , group: 'graphic' },
  { id: 'neon', bg: '#0b0b14', fg: '#e6fff9', accent: '#19f0c4', decor: 'corners' , group: 'graphic' },
  // Apple style: clean, soft, system look
  { id: 'apple', bg: '#fbfbfd', fg: '#1d1d1f', accent: '#0071e3', decor: 'aurora', font: 'sans', group: 'apple' },
  { id: 'appleDark', bg: '#000000', bg2: '#1c1c1e', fg: '#f5f5f7', accent: '#2997ff', decor: 'aurora', font: 'sans', group: 'apple' },
  { id: 'appleBlue', bg: '#5ac8fa', bg2: '#007aff', fg: '#ffffff', font: 'sans', group: 'apple' },
  { id: 'appleGray', bg: '#e5e5ea', bg2: '#c7c7cc', fg: '#1c1c1e', font: 'sans', group: 'apple' },
  { id: 'appleNotes', bg: '#fef7c0', fg: '#1c1c1e', accent: '#c9a800', decor: 'lines', font: 'sans', group: 'apple' },
  // moods
  { id: 'nice', bg: '#ffe9d6', bg2: '#e8d9ff', fg: '#4a3358', accent: '#ff9ecb', decor: 'circles', group: 'mood' },
  { id: 'epic', bg: '#0d0d12', bg2: '#5a1a1a', fg: '#ffe9c2', accent: '#050507', decor: 'mountains', group: 'mood' },
  { id: 'storm', bg: '#0b132b', bg2: '#1c2541', fg: '#e0fbfc', accent: '#5bc0be', decor: 'rays', group: 'mood' },
  { id: 'happy', bg: '#ffe066', bg2: '#ff9f43', fg: '#3d2200', decor: 'confetti', group: 'mood' },
  { id: 'sunny', bg: '#fff3a3', bg2: '#ffd166', fg: '#5a3a00', accent: '#ffb703', decor: 'rays', group: 'mood' },
  { id: 'love', bg: '#ff758c', bg2: '#ff7eb3', fg: '#ffffff', accent: '#ffffff', decor: 'hearts', group: 'mood' },
  { id: 'romance', bg: '#3d0c1f', bg2: '#7a1233', fg: '#ffe5ec', accent: '#ff8fa3', decor: 'hearts', group: 'mood' },
  { id: 'steampunk', bg: '#3b2a1a', bg2: '#6b4a2b', fg: '#f1dfb0', accent: '#c9a45c', decor: 'gears', font: 'georgia', group: 'mood' },
  { id: 'copper', bg: '#2a1a12', bg2: '#8a4b2a', fg: '#ffe8cc', accent: '#d98c5f', decor: 'gears', font: 'georgia', group: 'mood' },
  { id: 'winter', bg: '#1b3a5c', bg2: '#4a7ba7', fg: '#f4faff', accent: '#ffffff', decor: 'snow', group: 'mood' },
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

/** the font the image is set in: the one picked, else the theme's own, else the reader's */
export function styleFont(s: QuoteStyle, readerFont: string): string {
  return s.font || PRESETS.find((x) => x.id === s.preset)?.font || readerFont
}

/** the graphic and its colour: the one picked, else the one that comes with the theme */
export function styleDecor(s: QuoteStyle): { decor: Decor; accent?: string } {
  const p = PRESETS.find((x) => x.id === s.preset)
  return { decor: s.decor === 'auto' ? (p?.decor ?? 'none') : s.decor, accent: p?.accent }
}

/** a CSS background for a preset's swatch */
export const swatchBackground = (c: { bg: string; bg2?: string }) =>
  c.bg2 ? `linear-gradient(135deg, ${c.bg}, ${c.bg2})` : c.bg
