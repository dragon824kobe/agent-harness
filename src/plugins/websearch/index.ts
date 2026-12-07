/** Websearch tool definition and registration. @module */
import type { SearchBackend, SearchRequest, SearchToolOptions } from './types.ts'

export const WEBSEARCH_NAME = 'web-search'

/** Clamp a caller count to the tool's supported range. */
export function clampCount(value: unknown): number {
  const n = typeof value === 'number' ? Math.trunc(value) : 10
  return Math.min(50, Math.max(1, Number.isFinite(n) ? n : 10))
}

/** Build the model-facing tool schema without exposing backend details. */
export function toolSpec() {
  return {
    name: WEBSEARCH_NAME,
    description: 'Search the web for de-duplicated sources: title, url and snippet. Snippets often start with a freshness date; use fetch to read a page in full.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query.' },
        count: { type: 'integer', minimum: 1, maximum: 50 },
      },
      required: ['query'],
    },
  } as const
}

/** One tool invocation: provider and query are supplied by the shared layer. */
export async function invoke(
  backend: SearchBackend,
  request: SearchRequest,
  options: SearchToolOptions = {},
  signal?: AbortSignal,
) {
  const response = await backend.search(
    { query: request.query.trim(), count: clampCount(request.count) },
    signal,
  )
  const seen = new Set<string>()
  const results = response.results.filter((result) => {
    if (!result.url || seen.has(result.url)) return false
    seen.add(result.url)
    return true
  })
  return {
    provider: backend.name,
    query: request.query.trim(),
    results: options.includeSnippet === false
      ? results.map(({ title, url, source }) => ({ title, url, source }))
      : results,
  }
}

/** Register a backend instance as the tool's runtime dependency. */
export function createWebSearch(backend: SearchBackend) {
  return {
    name: WEBSEARCH_NAME,
    spec: toolSpec,
    invoke: (request: SearchRequest, options?: SearchToolOptions, signal?: AbortSignal) =>
      invoke(backend, request, options, signal),
  }
}
