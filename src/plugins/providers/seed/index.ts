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
      }),
    })
    if (!response.ok) {
      throw new Error(`seed provider returned ${response.status}`)
    }
    const body = await response.text()
    const frames: WireDelta[] = []
    for (const line of body.split('\n')) {
      if (!line.startsWith('data:')) continue
      const raw = line.slice(5).trim()
      if (raw === '[DONE]') break
      try {
        const parsed = JSON.parse(raw) as { choices?: Array<{ delta?: WireDelta }> }
        const delta = parsed.choices?.[0]?.delta
        if (delta) frames.push(delta)
      } catch {
        continue
      }
    }
    return normalizeFrames(frames)
  }
}

/** CLI config example: model.provider = "seed". */
export const configExample = {
  model: { provider: 'seed', name: 'doubao-seed' },
  seed: { baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', apiKey: '' },
} as const
