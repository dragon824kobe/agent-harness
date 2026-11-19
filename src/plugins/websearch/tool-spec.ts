/** Tool schema and validation for websearch. @module */
import { clampCount, toolSpec, WEBSEARCH_NAME } from './index.ts'
import type { SearchRequest } from './types.ts'

export { toolSpec, WEBSEARCH_NAME }

/** Parse untrusted model arguments into a bounded request. */
export function parseRequest(input: unknown): SearchRequest {
  if (typeof input !== 'object' || input === null) {
    throw new TypeError('websearch arguments must be an object')
  }
  const record = input as Record<string, unknown>
  if (typeof record.query !== 'string' || record.query.trim() === '') {
    throw new TypeError('websearch requires a non-empty query')
  }
  return { query: record.query, count: clampCount(record.count) }
}
