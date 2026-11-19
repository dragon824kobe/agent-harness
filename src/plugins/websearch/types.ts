/** Public contracts for the websearch tool. @module */

/** One search request. Bounds on `count` are enforced by the tool layer. */
export interface SearchRequest {
  readonly query: string
  readonly count: number
}

/** A single de-duplicated result with a traceable source. */
export interface SearchResult {
  readonly title: string
  readonly url: string
  readonly snippet: string
  readonly source: string
}

/** Normalized result list returned by every backend. */
export interface SearchResponse {
  readonly results: readonly SearchResult[]
}

/** Backend boundary: only the request contract is exposed to callers. */
export interface SearchBackend {
  readonly name: string
  search(request: SearchRequest, signal?: AbortSignal): Promise<SearchResponse>
}

/** Options that alter presentation without changing the backend contract. */
export interface SearchToolOptions {
  readonly includeSnippet?: boolean
  /** Count used when the model omits one; bounds are still enforced. */
  readonly defaultCount?: number
}
