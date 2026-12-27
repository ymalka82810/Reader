import { describe, expect, it } from 'vitest'
import { isGarbledPage } from './garbledPage'

describe('isGarbledPage', () => {
  it('catches binary junk read as text', () => {
    const bytes = Uint8Array.from({ length: 2800 }, (_, i) => (i * 167 + 131) % 256)
    expect(isGarbledPage(new TextDecoder().decode(bytes))).toBe(true)
  })
  it('catches junk the HTML parser has already wrapped', () => {
    expect(isGarbledPage(`<html><head></head><body>${'\uFFFD?'.repeat(500)}</body></html>`)).toBe(true)
  })
  it('keeps real pages, short text and tagged pages with bad characters', () => {
    expect(isGarbledPage('<html><body><p>שלום</p></body></html>')).toBe(false)
    expect(isGarbledPage('plain text')).toBe(false)
    expect(isGarbledPage(`<p>${'\uFFFD'.repeat(100)}</p>`)).toBe(false)
  })
})
