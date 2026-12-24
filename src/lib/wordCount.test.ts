// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { breathe, countWords, tick, wordsOfBook, wordsOfExtracted } from './wordCount'

describe('word count', () => {
  it('counts Hebrew, Latin and numbers', () => {
    expect(countWords('שלום עולם, hello-world 42!')).toBe(5)
    expect(countWords('  ')).toBe(0)
  })

  it('adds up the linear sections that have a document', async () => {
    const doc = (text: string) => () => new DOMParser().parseFromString(`<p>${text}</p>`, 'text/html')
    const n = await wordsOfBook({
      sections: [
        { createDocument: doc('one two three') },
        { linear: 'no', createDocument: doc('skipped skipped') },
        {},
        { createDocument: async () => doc('four five')() },
      ],
    })
    expect(n).toBe(5)
  })
})

describe('wordsOfExtracted', () => {
  it('counts the words of every paragraph of every chapter', () => {
    expect(
      wordsOfExtracted({ chapters: [{ paras: ['שלום עולם', 'one two three'] }, { paras: [] }, { paras: ['ארבע, חמש.'] }] }),
    ).toBe(7)
  })
  it('is zero for no chapters', () => {
    expect(wordsOfExtracted({ chapters: [] })).toBe(0)
  })
})

describe('tick', () => {
  it('yields without a timer while the page is hidden, so a page in the background is not slowed down', async () => {
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    const timer = vi.spyOn(globalThis, 'setTimeout')
    await tick()
    expect(timer).not.toHaveBeenCalled()
    timer.mockRestore()
    vis.mockRestore()
  })
  it('yields with a timer on the screen, so the page gets a gap to draw and take a tap', async () => {
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const timer = vi.spyOn(globalThis, 'setTimeout')
    await tick()
    expect(timer).toHaveBeenCalled()
    timer.mockRestore()
    vis.mockRestore()
  })
})

describe('breathe', () => {
  it('lets the page draw only once a slice of time has passed', async () => {
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    let now = performance.now() + 10_000 // past any breath an earlier test took
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now)
    await breathe() // the first one after a while yields
    const timer = vi.spyOn(globalThis, 'setTimeout')
    now += 5
    await breathe()
    expect(timer).not.toHaveBeenCalled()
    now += 50
    await breathe()
    expect(timer).toHaveBeenCalledTimes(1)
    timer.mockRestore()
    clock.mockRestore()
    vis.mockRestore()
  })
})
