/** A "page" that is really binary junk (a damaged or still scrambled file inside the book): bytes that are not text,
 *  and no content markup (html/head/body alone do not count: a parser adds them around anything). A real page in another encoding still has its tags, so it is not caught. */
export function isGarbledPage(text: string): boolean {
  if (/<(?:\w+:)?(?:div|p|h[1-6]|svg|img)[\s/>]/i.test(text)) return false
  const bad = text.match(/\uFFFD/g)?.length ?? 0
  return bad > text.length * 0.1
}
