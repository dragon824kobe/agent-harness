/** Tool schema and validation for websearch. @module */
import { clampCount, invoke, toolSpec, WEBSEARCH_NAME } from './index.ts'
import type { SearchBackend, SearchRequest, SearchToolOptions } from './types.ts'

export { toolSpec, WEBSEARCH_NAME }

/** Parse untrusted model arguments into a bounded request. */
export function parseRequest(input: unknown, fallbackCount = 10): SearchRequest {
  if (typeof input !== 'object' || input === null) {
    throw new TypeError('websearch arguments must be an object')
  }
  const record = input as Record<string, unknown>
  if (typeof record.query !== 'string' || record.query.trim() === '') {
    throw new TypeError('websearch requires a non-empty query')
  }
  return { query: record.query, count: clampCount(record.count ?? fallbackCount) }
}

/** Model-facing tool bound to one backend: declaration plus execution. */
export function defineWebSearch(
  backend: SearchBackend,
  options: SearchToolOptions = {},
) {
  const spec = toolSpec()
  return {
    name: spec.name,
    description: spec.description,
    parameters: spec.parameters,
    run: (args: unknown, signal?: AbortSignal) =>
      invoke(backend, parseRequest(args, options.defaultCount), options, signal),
  }
}
