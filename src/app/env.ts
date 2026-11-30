/** Environment-driven model and search settings. @module */

export const SEED_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3'

export interface ModelConfig {
  readonly provider: string
  readonly apiKey: string
  readonly baseUrl: string
  readonly model: string
}

export interface SearchConfig {
  readonly provider: 'so360' | 'bing'
  readonly apiKey: string
  readonly baseUrl: string
  readonly model: string
}

/** Absent config means no key was supplied; the caller reports it to the user. */
export function readModelConfig(env: NodeJS.ProcessEnv): ModelConfig | undefined {
  const apiKey = (env.LLM_API_KEY ?? '').trim()
  if (apiKey === '') return undefined
  const model = (env.LLM_MODEL ?? '').trim()
  if (model === '') throw new Error('已设置 LLM_API_KEY，但缺少 LLM_MODEL')
  return {
    provider: (env.LLM_PROVIDER ?? 'seed').trim() || 'seed',
    apiKey,
    baseUrl: (env.LLM_BASE_URL ?? '').trim() || SEED_BASE_URL,
    model,
  }
}

/**
 * A configured key selects the vendor backend; otherwise Bing scraping keeps
 * search working without credentials.
 */
export function readSearchConfig(env: NodeJS.ProcessEnv): SearchConfig {
  const requested = (env.SEARCH_PROVIDER ?? '').trim()
  if (requested === 'bing') return { provider: 'bing', apiKey: '', baseUrl: '', model: '' }
  // 360 HTML search needs no key and is the default.
  return { provider: 'so360', apiKey: '', baseUrl: '', model: '' }
}
