/** words in a piece of text: runs of letters or digits, so Hebrew, Latin and punctuation-glued text all count alike */
export const countWords = (text: string) => text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0

/** words in a book that was just converted (PDF, TXT, DOCX): counted from the text the converter already has,
 *  instead of opening the finished book again and walking every chapter */
export const wordsOfExtracted = (x: { chapters: { paras: string[] }[] }) =>
  x.chapters.reduce((n, c) => n + c.paras.reduce((m, p) => m + countWords(p), 0), 0)

/**
 * lets the page draw and handle a tap between two heavy steps of a long conversion. On the screen, a setTimeout: it
 * leaves the page a real gap to draw and take a tap in, where a message on a MessageChannel runs again at once and
 * kept the screen frozen and jumping while books were added. Off the screen, a MessageChannel message: there Chromium
 * makes every setTimeout wait at least a second (and after five minutes, a minute), so a conversion of a few hundred
 * pages crawled for hours with the app in the background.
 */
export const tick = () =>
  new Promise<void>((r) => {
    if (typeof MessageChannel === 'undefined' || typeof document === 'undefined' || document.visibilityState !== 'hidden') {
      setTimeout(r, 0)
      return
    }
    const ch = new MessageChannel()
    ch.port1.onmessage = () => {
      ch.port1.close()
      r()
    }
    ch.port2.postMessage(null)
  })

/** how long a loop may hold the page before it lets it draw */
const SLICE_MS = 30
let lastBreath = 0
/**
 * For loops whose steps are short but many (a book's sections, a library's books): lets the page draw only once the
 * loop has held it for a slice of time, so it stays smooth without slowing a fast loop down with a pause per step.
 */
export async function breathe(): Promise<void> {
  if (performance.now() - lastBreath < SLICE_MS) return
  await tick()
  lastBreath = performance.now()
}

interface Countable {
  sections?: { linear?: string; createDocument?: () => Document | Promise<Document> }[]
}

/** words in the reading text of a book opened by foliate-js; sections without a document (images, PDF pages) add none */
export async function wordsOfBook(book: Countable, signal?: AbortSignal): Promise<number> {
  let n = 0
  for (const s of book.sections ?? []) {
    signal?.throwIfAborted() // a cancelled import stops counting at once
    if (s.linear === 'no' || !s.createDocument) continue
    await breathe() // a long book is parsed section by section, and the screen keeps up meanwhile
    try {
      n += countWords((await s.createDocument()).body?.textContent ?? '')
    } catch {
      /* an unreadable section does not stop the count */
    }
  }
  return n
}

/** opens a stored book file just to count its words */
export async function wordsOfFile(file: File | Blob): Promise<number> {
  const { makeBook } = await import('foliate-js/view.js')
  const book = await makeBook(file)
  try {
    return await wordsOfBook(book)
  } finally {
    book.destroy?.()
  }
}
