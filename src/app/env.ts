/** Environment-driven model and search settings. @module */

export const SEED_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3'

export interface ModelConfig {
  readonly provider: string
  readonly apiKey: string
  readonly baseUrl: string
  readonly model: string
}

export interface SearchConfig {
  readonly apiKey: string
  readonly baseUrl: string
  readonly model: string
}

/** Absent config means no key was supplied; the caller falls back to offline mode. */
export function readModelConfig(env: NodeJS.ProcessEnv): ModelConfig | undefined {
  const apiKey = (env.LLM_API_KEY ?? '').trim()
  if (apiKey === '') return undefined
  const model = (env.LLM_MODEL ?? '').trim()
  if (model === '') throw new Error('LLM_MODEL is required when LLM_API_KEY is set')
  return {
    provider: (env.LLM_PROVIDER ?? 'seed').trim() || 'seed',
    apiKey,
    baseUrl: (env.LLM_BASE_URL ?? '').trim() || SEED_BASE_URL,
    model,
  }
}

export function readSearchConfig(env: NodeJS.ProcessEnv): SearchConfig | undefined {
  const apiKey = (env.SEARCH_API_KEY ?? '').trim()
  if (apiKey === '') return undefined
  return {
    apiKey,
    baseUrl: (env.SEARCH_BASE_URL ?? 'https://api.deepseek.com').trim(),
    model: (env.SEARCH_MODEL ?? 'deepseek-chat').trim(),
  }
}
