/** Seed (Volcengine Ark) chat provider adapter. @module */

export interface SeedConfig {
  readonly apiKey: string
  readonly baseUrl: string
  readonly model: string
}

export interface ChatMessage {
  readonly role: 'system' | 'user' | 'assistant'
  readonly content: string
}

export interface TokenUsage {
  readonly promptTokens: number
  readonly completionTokens: number
  readonly totalTokens: number
}

export interface SeedTurn {
  readonly text: string
  readonly reasoning: string
  readonly usage?: TokenUsage
}

interface WireDelta {
  content?: string
  reasoning_content?: string
}

interface WireUsage {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
}

/** Map provider-specific stream frames to one normalized turn. */
export function normalizeFrames(frames: readonly WireDelta[]): SeedTurn {
  let text = ''
  let reasoning = ''
  for (const frame of frames) {
    if (typeof frame.content === 'string') text += frame.content
    if (typeof frame.reasoning_content === 'string') reasoning += frame.reasoning_content
  }
  return { text, reasoning }
}

/** Ark reports usage on a trailing frame whose choices array is empty. */
export function readUsage(value: unknown): TokenUsage | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const usage = value as WireUsage
  if (typeof usage.prompt_tokens !== 'number' || typeof usage.completion_tokens !== 'number') {
    return undefined
  }
  return {
    promptTokens: usage.prompt_tokens,
    completionTokens: usage.completion_tokens,
    totalTokens: usage.total_tokens ?? usage.prompt_tokens + usage.completion_tokens,
  }
}

/** Seed provider: text chat over the Ark-compatible streaming endpoint. */
export class SeedProvider {
  constructor(private readonly config: SeedConfig) {}

  async chat(messages: readonly ChatMessage[], signal?: AbortSignal): Promise<SeedTurn> {
    const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages,
        stream: true,
        stream_options: { include_usage: true },
      }),
    })
    if (!response.ok) {
      throw new Error(`seed provider returned ${response.status}`)
    }
    const body = await response.text()
    const frames: WireDelta[] = []
    let usage: TokenUsage | undefined
    for (const line of body.split('\n')) {
      if (!line.startsWith('data:')) continue
      const raw = line.slice(5).trim()
      if (raw === '[DONE]') break
      try {
        const parsed = JSON.parse(raw) as {
          choices?: Array<{ delta?: WireDelta }>
          usage?: unknown
        }
        const delta = parsed.choices?.[0]?.delta
        if (delta) frames.push(delta)
        usage = readUsage(parsed.usage) ?? usage
      } catch {
        continue
      }
    }
    const turn = normalizeFrames(frames)
    return usage === undefined ? turn : { ...turn, usage }
  }
}

/** CLI config example: model.provider = "seed". */
export const configExample = {
  model: { provider: 'seed', name: 'doubao-seed' },
  seed: { baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', apiKey: '' },
} as const
