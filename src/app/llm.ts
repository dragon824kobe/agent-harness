/** DeepSeek chat client with Tool Calls, reading credentials from process.env. @module */

export interface LlmConfig {
  readonly apiKey: string
  readonly baseUrl: string
  readonly model: string
}

export interface ToolCall {
  readonly id: string
  readonly name: string
  readonly arguments: Record<string, unknown>
}

export interface LlmReply {
  readonly content: string
  readonly toolCalls: readonly ToolCall[]
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): LlmConfig {
  const apiKey = env.LLM_API_KEY
  if (!apiKey) throw new Error('LLM_API_KEY is not set')
  return {
    apiKey,
    baseUrl: env.LLM_BASE_URL ?? 'https://api.deepseek.com',
    model: env.LLM_MODEL ?? 'deepseek-chat',
  }
}

/** Call chat/completions and normalize the Tool Calls response. */
export async function chat(
  config: LlmConfig,
  messages: readonly Record<string, unknown>[],
  tools?: readonly Record<string, unknown>[],
  signal?: AbortSignal,
): Promise<LlmReply> {
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    stream: false,
  }
  if (tools?.length) body.tools = tools
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    signal,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    throw new Error(`llm returned ${response.status}: ${(await response.text()).slice(0, 200)}`)
  }
  const payload = await response.json() as {
    choices?: Array<{ message?: {
      content?: string
      tool_calls?: Array<{
        id: string
        function?: { name?: string; arguments?: string }
      }>
    } }>
  }
  const message = payload.choices?.[0]?.message ?? {}
  const toolCalls: ToolCall[] = (message.tool_calls ?? []).map((call) => {
    let args: Record<string, unknown> = {}
    try {
      args = JSON.parse(call.function?.arguments ?? '{}') as Record<string, unknown>
    } catch {
      args = {}
    }
    return { id: call.id, name: call.function?.name ?? '', arguments: args }
  })
  return { content: message.content ?? '', toolCalls }
}
