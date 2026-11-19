/** Seed (Volcengine Ark) chat provider adapter. @module */

export interface SeedConfig {
  readonly apiKey: string
  readonly baseUrl: string
  readonly model: string
}

/** One function call requested by the model; `arguments` stays raw JSON text. */
export interface ToolCall {
  readonly id: string
  readonly name: string
  readonly arguments: string
}

export interface ChatMessage {
  readonly role: 'system' | 'user' | 'assistant' | 'tool'
  readonly content: string
  /** Set on `tool` messages to bind the result to the call it answers. */
  readonly toolCallId?: string
  /** Set on `assistant` messages that requested tools. */
  readonly toolCalls?: readonly ToolCall[]
}

/** Model-facing tool declaration; `parameters` is a JSON Schema node. */
export interface ChatTool {
  readonly name: string
  readonly description: string
  readonly parameters: unknown
}

export interface ChatOptions {
  readonly tools?: readonly ChatTool[]
  /** Receives text deltas as they arrive, for live terminal output. */
  readonly onText?: (delta: string) => void
}

export interface TokenUsage {
  readonly promptTokens: number
  readonly completionTokens: number
  readonly totalTokens: number
}

export interface SeedTurn {
  readonly text: string
  readonly reasoning: string
  readonly toolCalls: readonly ToolCall[]
  readonly usage?: TokenUsage
}

interface WireToolCall {
  index?: number
  id?: string
  function?: { name?: string; arguments?: string }
}

interface WireDelta {
  content?: string
  reasoning_content?: string
  tool_calls?: WireToolCall[]
}

interface WireUsage {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
}

interface WireMessage {
  role: ChatMessage['role']
  content: string
  tool_call_id?: string
  tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>
}

/** Serialize canonical messages into the Ark wire shape. */
export function toWireMessages(messages: readonly ChatMessage[]): WireMessage[] {
  return messages.map((message) => {
    const wire: WireMessage = { role: message.role, content: message.content }
    if (message.toolCallId !== undefined) wire.tool_call_id = message.toolCallId
    if (message.toolCalls?.length) {
      wire.tool_calls = message.toolCalls.map((call) => ({
        id: call.id,
        type: 'function',
        function: { name: call.name, arguments: call.arguments },
      }))
    }
    return wire
  })
}

/** Streamed call arguments arrive as fragments keyed by `index`; fold them per slot. */
export function collectToolCalls(frames: readonly WireDelta[]): ToolCall[] {
  const slots = new Map<number, { id: string; name: string; arguments: string }>()
  for (const frame of frames) {
    for (const [position, chunk] of (frame.tool_calls ?? []).entries()) {
      const index = chunk.index ?? position
      const slot = slots.get(index) ?? { id: '', name: '', arguments: '' }
      if (chunk.id) slot.id = chunk.id
      if (chunk.function?.name) slot.name += chunk.function.name
      if (chunk.function?.arguments) slot.arguments += chunk.function.arguments
      slots.set(index, slot)
    }
  }
  return [...slots].sort(([left], [right]) => left - right).map(([index, slot]) => ({
    id: slot.id || `call_${index}`,
    name: slot.name,
    arguments: slot.arguments,
  }))
}

/** Map provider-specific stream frames to one normalized turn. */
export function normalizeFrames(frames: readonly WireDelta[]): SeedTurn {
  let text = ''
  let reasoning = ''
  for (const frame of frames) {
    if (typeof frame.content === 'string') text += frame.content
    if (typeof frame.reasoning_content === 'string') reasoning += frame.reasoning_content
  }
  return { text, reasoning, toolCalls: collectToolCalls(frames) }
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

  async chat(
    messages: readonly ChatMessage[],
    options: ChatOptions = {},
    signal?: AbortSignal,
  ): Promise<SeedTurn> {
    const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: toWireMessages(messages),
        stream: true,
        stream_options: { include_usage: true },
        ...options.tools?.length
          ? { tools: options.tools.map((tool) => ({ type: 'function', function: tool })) }
          : {},
      }),
    })
    if (!response.ok) {
      throw new Error(`seed provider returned ${response.status}`)
    }
    const frames: WireDelta[] = []
    let usage: TokenUsage | undefined
    const consume = (line: string) => {
      if (!line.startsWith('data:')) return false
      const raw = line.slice(5).trim()
      if (raw === '[DONE]') return true
      try {
        const parsed = JSON.parse(raw) as {
          choices?: Array<{ delta?: WireDelta }>
          usage?: unknown
        }
        const delta = parsed.choices?.[0]?.delta
        if (delta) {
          frames.push(delta)
          if (delta.content) options.onText?.(delta.content)
        }
        usage = readUsage(parsed.usage) ?? usage
      } catch {
        // A partial or vendor-specific frame is skipped; later frames still count.
      }
      return false
    }

    const reader = response.body?.getReader()
    if (reader === undefined) throw new Error('seed provider returned an empty body')
    const decoder = new TextDecoder()
    let pending = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      pending += decoder.decode(value, { stream: true })
      const lines = pending.split('\n')
      pending = lines.pop() ?? ''
      if (lines.some(consume)) {
        await reader.cancel()
        break
      }
    }
    if (pending !== '') consume(pending)

    const turn = normalizeFrames(frames)
    return usage === undefined ? turn : { ...turn, usage }
  }
}

/** CLI config example: model.provider = "seed". */
export const configExample = {
  model: { provider: 'seed', name: 'doubao-seed' },
  seed: { baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', apiKey: '' },
} as const
