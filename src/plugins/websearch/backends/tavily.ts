/** Tavily Search backend. Maps results to the shared search contract. @module */
import type { SearchBackend, SearchRequest, SearchResponse, SearchResult } from '../types.ts'

export interface TavilyOptions {
  readonly apiKey: string
  readonly baseUrl?: string
  readonly searchDepth?: 'fast' | 'basic' | 'advanced'
}

interface TavilyHit {
  title?: unknown
  url?: unknown
  content?: unknown
  score?: unknown
}

/** Parse Tavily results into normalized search results. */
export function parseTavily(payload: { results?: readonly TavilyHit[] }): SearchResult[] {
  return (payload.results ?? []).map((hit) => ({
    title: typeof hit.title === 'string' ? hit.title : '',
    url: typeof hit.url === 'string' ? hit.url : '',
    snippet: typeof hit.content === 'string' ? hit.content : '',
    source: 'tavily',
  }))
}

/** Live backend over the Tavily search endpoint. */
export class TavilyBackend implements SearchBackend {
  readonly name = 'tavily'

  constructor(private readonly options: TavilyOptions) {}

  async search(request: SearchRequest, signal?: AbortSignal): Promise<SearchResponse> {
    const response = await fetch(this.options.baseUrl ?? 'https://api.tavily.com/search', {
      method: 'POST',
      signal,
      headers: {
        authorization: `Bearer ${this.options.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        query: request.query,
        max_results: request.count,
        search_depth: this.options.searchDepth ?? 'basic',
      }),
    })
    if (!response.ok) throw new Error(`tavily returned ${response.status}`)
    const payload = await response.json() as { results?: readonly TavilyHit[] }
    return { results: parseTavily(payload).slice(0, request.count) }
  }
}
