/** Page fetch backend: one URL in, readable text out. @module */

export interface FetchedPage {
  readonly url: string
  readonly title: string
  readonly text: string
  readonly truncated: boolean
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'

/** Cap on downloaded bytes, so one large page cannot exhaust memory. */
const MAX_BYTES = 2_000_000

/** Cap on text handed to the model; enough for an article body, not the whole site. */
export const MAX_CHARS = 6000

const ENTITIES: Readonly<Record<string, string>> = {
  '&nbsp;': ' ',
  '&ensp;': ' ',
  '&emsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
}

/** Decode the entities that survive markup stripping, including numeric ones. */
export function decodeEntities(text: string): string {
  return text
    .replace(/&(?:nbsp|ensp|emsp|amp|lt|gt|quot|apos|#39);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
}

/**
 * Reduce HTML to readable text. Block boundaries become newlines so headings,
 * list items and paragraphs stay separable instead of collapsing into one line.
 */
export function readableText(html: string): string {
  const stripped = html
    .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|section|article|header|footer|td)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
  return decodeEntities(stripped)
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function pageTitle(html: string): string {
  const raw = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''
  return decodeEntities(raw).replace(/\s+/g, ' ').trim()
}

/** Read at most MAX_BYTES of the body; a page that exceeds it is cut, not refused. */
async function readCapped(response: Response): Promise<string> {
  const reader = response.body?.getReader()
  if (reader === undefined) return ''
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    text += decoder.decode(value, { stream: true })
    if (bytes >= MAX_BYTES) {
      await reader.cancel()
      break
    }
  }
  return text + decoder.decode()
}

/** Fetch one page and reduce it to the text a model can actually read. */
export async function fetchPage(url: string, signal?: AbortSignal): Promise<FetchedPage> {
  const response = await fetch(url, {
    signal,
    redirect: 'follow',
    headers: { 'user-agent': UA, 'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8' },
  })
  if (!response.ok) throw new Error(`fetch returned ${response.status}`)
  const body = await readCapped(response)
  const markup = /html|xml/i.test(response.headers.get('content-type') ?? '')
  const text = markup ? readableText(body) : body.trim()
  return {
    url: response.url || url,
    title: markup ? pageTitle(body) : '',
    text: text.slice(0, MAX_CHARS),
    truncated: text.length > MAX_CHARS,
  }
}
