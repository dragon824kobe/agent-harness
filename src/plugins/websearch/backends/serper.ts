/** Serper Google Search backend. Maps organic hits to the shared contract. @module */
import type { SearchBackend, SearchRequest, SearchResponse, SearchResult } from '../types.ts'

export interface SerperOptions {
  readonly apiKey: string
  readonly baseUrl?: string
}

interface OrganicHit {
  title?: unknown
  link?: unknown
  snippet?: unknown
}

/** Parse the Serper organic section without leaking wire fields upward. */
export function parseSerper(payload: { organic?: readonly OrganicHit[] }): SearchResult[] {
  return (payload.organic ?? []).map((hit) => ({
    title: typeof hit.title === 'string' ? hit.title : '',
    url: typeof hit.link === 'string' ? hit.link : '',
    snippet: typeof hit.snippet === 'string' ? hit.snippet : '',
    source: 'serper',
  }))
}

/** Live backend over the Serper Google Search endpoint. */
export class SerperBackend implements SearchBackend {
  readonly name = 'serper'

  constructor(private readonly options: SerperOptions) {}

  async search(request: SearchRequest, signal?: AbortSignal): Promise<SearchResponse> {
    const response = await fetch(this.options.baseUrl ?? 'https://google.serper.dev/search', {
      method: 'POST',
      signal,
      headers: {
        'X-API-KEY': this.options.apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ q: request.query, num: request.count }),
    })
    if (!response.ok) throw new Error(`serper returned ${response.status}`)
    const payload = await response.json() as { organic?: readonly OrganicHit[] }
    return { results: parseSerper(payload).slice(0, request.count) }
  }
}
