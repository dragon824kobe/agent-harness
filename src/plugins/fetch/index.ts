/** Fetch tool: read one page as text after a search. @module */
import { fetchPage, type FetchedPage } from './backends/http.ts'

export const FETCH_NAME = 'web-fetch'

export interface FetchRequest {
  readonly url: string
}

/** Parse untrusted model arguments; only absolute http(s) URLs are reachable. */
export function parseFetchRequest(input: unknown): FetchRequest {
  if (typeof input !== 'object' || input === null) {
    throw new TypeError('fetch arguments must be an object')
  }
  const raw = (input as Record<string, unknown>).url
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new TypeError('fetch requires a url')
  }
  const url = new URL(raw.trim())
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new TypeError('fetch supports http and https urls only')
  }
  return { url: url.toString() }
}

/** Model-facing declaration; the schema stays one field wide. */
export function fetchSpec() {
  return {
    name: FETCH_NAME,
    description: 'Fetch one web page and return its readable text with the page title.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Absolute http(s) URL, usually a websearch result.' },
      },
      required: ['url'],
    },
  } as const
}

/** Tool definition plus execution body, ready for the agent loop. */
export function defineFetch() {
  const spec = fetchSpec()
  return {
    name: spec.name,
    description: spec.description,
    parameters: spec.parameters,
    run: (args: unknown, signal?: AbortSignal): Promise<FetchedPage> =>
      fetchPage(parseFetchRequest(args).url, signal),
  }
}
