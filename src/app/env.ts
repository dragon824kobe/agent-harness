/** Environment-driven model and search settings. @module */

export const SEED_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3'

export interface ModelConfig {
  readonly provider: string
  readonly apiKey: string
  readonly baseUrl: string
  readonly model: string
}

export interface SearchConfig {
  readonly provider: 'bing' | 'deepseek'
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
  const apiKey = (env.SEARCH_API_KEY ?? '').trim()
  const requested = (env.SEARCH_PROVIDER ?? '').trim()
  if (requested === 'bing') return bingConfig()
  if (requested === '' && apiKey === '') return bingConfig()
  if (apiKey === '') throw new Error('SEARCH_PROVIDER=deepseek 需要 SEARCH_API_KEY')
  return {
    provider: 'deepseek',
    apiKey,
    baseUrl: (env.SEARCH_BASE_URL ?? 'https://api.deepseek.com').trim(),
    model: (env.SEARCH_MODEL ?? 'deepseek-chat').trim(),
  }
}

function bingConfig(): SearchConfig {
  return { provider: 'bing', apiKey: '', baseUrl: '', model: '' }
}
