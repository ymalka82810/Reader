import { describe, expect, it } from 'vitest'
import { creditAnchor, wrapLines } from './quoteImage'
import { DEFAULT_STYLE, GROUPS, parseStyle, PRESETS, styleColors, styleDecor, styleFont } from './quoteStyle'
import { FONTS } from './settings'

const measure = (s: string) => s.length

describe('wrapLines', () => {
  it('breaks at word boundaries within the width', () => {
    expect(wrapLines('aaa bbb ccc ddd', 7, measure)).toEqual(['aaa bbb', 'ccc ddd'])
  })

  it('splits a word wider than the line', () => {
    expect(wrapLines('abcdefghij', 4, measure)).toEqual(['abcd', 'efgh', 'ij'])
  })

  it('starts a new line at a paragraph break', () => {
    expect(wrapLines('aa\nbb', 20, measure)).toEqual(['aa', 'bb'])
  })
})

describe('creditAnchor', () => {
  it('follows the text direction when automatic', () => {
    expect(creditAnchor('auto', true)).toEqual({ x: 984, textAlign: 'right' })
    expect(creditAnchor('auto', false)).toEqual({ x: 96, textAlign: 'left' })
  })

  it('uses the physical side that was picked', () => {
    expect(creditAnchor('left', true).textAlign).toBe('left')
    expect(creditAnchor('right', false).textAlign).toBe('right')
    expect(creditAnchor('center', true)).toEqual({ x: 540, textAlign: 'center' })
  })
})

describe('quote style', () => {
  it('falls back to the defaults for anything invalid', () => {
    expect(parseStyle(null)).toEqual(DEFAULT_STYLE)
    expect(parseStyle({ preset: 'nope', size: 'huge', place: 'side', align: 'x', font: 'comic', custom: { bg: 'red' } })).toEqual(DEFAULT_STYLE)
  })

  it('keeps valid choices', () => {
    const s = parseStyle({ preset: 'ocean', size: 'large', place: 'top', align: 'center', font: 'sans', custom: { bg: '#112233', fg: '#abcdef' } })
    expect(s).toMatchObject({ preset: 'ocean', size: 'large', place: 'top', align: 'center', font: 'sans', custom: { bg: '#112233', fg: '#abcdef' } })
  })

  it('uses the graphic of the theme unless another one is picked', () => {
    expect(styleDecor({ ...DEFAULT_STYLE, preset: 'gold' })).toEqual({ decor: 'corners', accent: '#d4af37' })
    expect(styleDecor({ ...DEFAULT_STYLE, preset: 'gold', decor: 'stars' }).decor).toBe('stars')
    expect(styleDecor(DEFAULT_STYLE).decor).toBe('none')
    expect(parseStyle({ decor: 'nope' }).decor).toBe('auto')
    expect(styleDecor({ ...DEFAULT_STYLE, preset: 'love' }).decor).toBe('hearts')
    expect(styleDecor({ ...DEFAULT_STYLE, preset: 'steampunk' }).decor).toBe('gears')
  })

  it('every theme has a name in every list and a font that exists', () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length)
    for (const p of PRESETS) {
      expect(GROUPS).toContain(p.group)
      if (p.font) expect(p.font in FONTS).toBe(true)
    }
    expect(styleFont({ ...DEFAULT_STYLE, preset: 'apple' }, 'serif')).toBe('sans')
    expect(styleFont({ ...DEFAULT_STYLE, preset: 'apple', font: 'mono' }, 'serif')).toBe('mono')
    expect(styleFont(DEFAULT_STYLE, 'serif')).toBe('serif')
  })

  it('picks the colours of the theme, a preset or the custom pair', () => {
    const theme = { bg: '#000000', fg: '#ffffff' }
    expect(styleColors(DEFAULT_STYLE, theme)).toBe(theme)
    expect(styleColors({ ...DEFAULT_STYLE, preset: 'sunset' }, theme)).toMatchObject({ bg: '#ff9966', bg2: '#ff5e62' })
    expect(styleColors({ ...DEFAULT_STYLE, preset: 'custom', custom: { bg: '#111111', fg: '#eeeeee' } }, theme)).toEqual({ bg: '#111111', fg: '#eeeeee' })
  })
})
