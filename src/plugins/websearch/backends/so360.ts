/** 360 HTML search backend. Extracts result blocks into the shared contract. @module */
import type { SearchBackend, SearchRequest, SearchResponse, SearchResult } from '../types.ts'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'

/** Strip tags and decode the few entities 360 leaves in snippets. */
function decode(text: string): string {
  return text
    .replace(/&ensp;|&emsp;|&nbsp;/g, ' ')
    .replace(/&#\d+;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Parse a 360 search result page. Each `li.res-list` carries a title anchor
 * with `data-mdurl` (the real URL behind the tracking redirect), and an
 * optional `data-result-summary` snippet.
 */
export function parseSo360(html: string): SearchResult[] {
  const results: SearchResult[] = []
  const block = /<li class="res-list"[\s\S]*?<\/li>/g
  for (const match of html.match(block) ?? []) {
    // Skip promoted / non-organic entries.
    if (/data-result-type="(ad|promotion|guan")"/.test(match)) continue
    const anchor = match.match(/<h3[^>]*>\s*<a[^>]+data-mdurl="([^"]+)"[^>]*>([\s\S]*?)<\/a>/)
    if (!anchor) continue
    const url = anchor[1]?.startsWith('http') ? anchor[1] : ''
    const title = decode(anchor[2] ?? '')
    const snippetMatch = match.match(/data-result-summary[^>]*>([\s\S]*?)<\/span>/)
      ?? match.match(/<p class="res-desc"[^>]*>([\s\S]*?)<\/p>/)
    const snippet = snippetMatch ? decode(snippetMatch[1]) : ''
    if (!title || !url) continue
    results.push({ title, url, snippet, source: 'so360' })
  }
  return results
}

/** Live backend over the 360 HTML search endpoint; no API key required. */
export class So360Backend implements SearchBackend {
  readonly name = 'so360'

  async search(request: SearchRequest, signal?: AbortSignal): Promise<SearchResponse> {
    const url = `https://www.so.com/s?q=${encodeURIComponent(request.query)}`
    const response = await fetch(url, {
      signal,
      redirect: 'follow',
      headers: { 'user-agent': UA, 'accept-language': 'zh-CN,zh;q=0.9' },
    })
    if (!response.ok) throw new Error(`so360 returned ${response.status}`)
    const html = await response.text()
    return { results: parseSo360(html).slice(0, request.count) }
  }
}
