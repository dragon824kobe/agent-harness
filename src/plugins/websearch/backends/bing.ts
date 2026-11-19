/** Bing HTML search backend. Fetches real results without a vendor key. @module */
import type { SearchBackend, SearchRequest, SearchResponse, SearchResult } from '../types.ts'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'

function decode(text: string): string {
  return text
    .replace(/&ensp;|&emsp;|&nbsp;/g, ' ')
    .replace(/&#\d+;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Extract result blocks from a Bing HTML result page. */
export function parseBing(html: string): SearchResult[] {
  const results: SearchResult[] = []
  const block = /<li class="b_algo"[\s\S]*?<\/li>/g
  for (const match of html.match(block) ?? []) {
    const href = match.match(/<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/)
    if (!href) continue
    const snippet = match.match(/<p[^>]*>([\s\S]*?)<\/p>/)
    results.push({
      title: decode(href[2]),
      url: decode(href[1]),
      snippet: snippet ? decode(snippet[1]) : '',
      source: 'bing',
    })
  }
  return results
}

/** Live search over Bing HTML endpoint. */
export class BingSearchBackend implements SearchBackend {
  readonly name = 'bing'

  async search(request: SearchRequest, signal?: AbortSignal): Promise<SearchResponse> {
    const url = `https://www.bing.com/search?q=${encodeURIComponent(request.query)}&setlang=zh-CN`
    const response = await fetch(url, {
      signal,
      redirect: 'follow',
      headers: { 'user-agent': UA, 'accept-language': 'zh-CN,zh;q=0.9' },
    })
    if (!response.ok) throw new Error(`bing returned ${response.status}`)
    const html = await response.text()
    return { results: parseBing(html).slice(0, request.count) }
  }
}
