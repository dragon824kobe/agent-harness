/** DeepSeek HTTP Search backend. Returns the normalized result list only. @module */
import type {
  SearchBackend,
  SearchRequest,
  SearchResponse,
  SearchResult,
} from '../types.ts'

export interface DeepSeekSearchOptions {
  readonly baseUrl: string
  readonly apiKey: string
  readonly model?: string
}

interface WireHit {
  title?: unknown
  url?: unknown
  content?: unknown
  snippet?: unknown
  source?: unknown
}

/** The wire shape keeps provider-specific fields out of the public contract. */
export class DeepSeekSearchBackend implements SearchBackend {
  readonly name = 'deepseek'

  constructor(private readonly options: DeepSeekSearchOptions) {}

  async search(request: SearchRequest, signal?: AbortSignal): Promise<SearchResponse> {
    const response = await fetch(`${this.options.baseUrl}/chat/completions`, {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.options.apiKey}`,
      },
      body: JSON.stringify({
        model: this.options.model ?? 'deepseek-chat',
        messages: [{ role: 'user', content: request.query }],
        stream: false,
      }),
    })
    if (!response.ok) {
      throw new Error(`search backend returned ${response.status}`)
    }
    const payload = await response.json() as { hits?: WireHit[] }
    const results: SearchResult[] = (payload.hits ?? []).map((hit) => ({
      title: typeof hit.title === 'string' ? hit.title : '',
      url: typeof hit.url === 'string' ? hit.url : '',
      snippet: typeof hit.content === 'string' ? hit.content
        : typeof hit.snippet === 'string' ? hit.snippet : '',
      source: typeof hit.source === 'string' ? hit.source : this.name,
    }))
    return { results: results.slice(0, request.count) }
  }
}
