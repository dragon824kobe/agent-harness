/** Bounded model↔tool loop driving one task to a final answer. @module */
import type { ChatMessage, ChatTool, SeedTurn } from '../plugins/providers/seed/index.ts'

/** One executed call, reported for tracing after it settles. */
export interface ToolRecord {
  readonly name: string
  readonly args: Record<string, unknown>
  readonly elapsedMs: number
  readonly result: unknown
}

export interface AgentDeps {
  /** One model request; the provider owns transport and protocol details. */
  chat(
    messages: readonly ChatMessage[],
    tools: readonly ChatTool[],
    signal?: AbortSignal,
    onText?: (delta: string) => void,
  ): Promise<SeedTurn>
  /** Run one tool call; failures are observations, not loop exits. */
  execute(call: { name: string; args: Record<string, unknown> }, signal?: AbortSignal): Promise<unknown>
  readonly tools?: readonly ChatTool[]
  readonly system?: string
  /** Prior transcript to continue, so interactive turns share one conversation. */
  readonly history?: readonly ChatMessage[]
  /** Model requests allowed before the loop gives up. */
  readonly maxSteps?: number
  readonly signal?: AbortSignal
  readonly onTool?: (record: ToolRecord) => void
  /** Receives answer text as it streams, for live display. */
  readonly onText?: (delta: string) => void
}

export interface AgentResult {
  readonly answer: string
  /** Full transcript including tool observations, reusable for later turns. */
  readonly messages: readonly ChatMessage[]
  readonly steps: number
}

function parseArgs(raw: string): Record<string, unknown> {
  const value: unknown = raw.trim() === '' ? {} : JSON.parse(raw)
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError('tool arguments must be a JSON object')
  }
  return value as Record<string, unknown>
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Drive the conversation until the model answers without requesting tools. */
export async function runAgent(task: string, deps: AgentDeps): Promise<AgentResult> {
  const { chat, execute, tools = [], system, history, maxSteps = 8, signal, onTool, onText } = deps
  const messages: ChatMessage[] = history === undefined ? [] : [...history]
  if (system !== undefined && messages.length === 0) messages.push({ role: 'system', content: system })
  messages.push({ role: 'user', content: task })

  for (let step = 1; step <= maxSteps; step += 1) {
    const turn = await chat(messages, tools, signal, onText)
    messages.push({ role: 'assistant', content: turn.text, toolCalls: turn.toolCalls })
    if (turn.toolCalls.length === 0) {
      return { answer: turn.text, messages, steps: step }
    }

    for (const call of turn.toolCalls) {
      const started = Date.now()
      let args: Record<string, unknown> = {}
      let result: unknown
      try {
        args = parseArgs(call.arguments)
        result = await execute({ name: call.name, args }, signal)
      } catch (error: unknown) {
        result = { error: messageOf(error) }
      }
      messages.push({ role: 'tool', content: JSON.stringify(result), toolCallId: call.id })
      onTool?.({ name: call.name, args, elapsedMs: Date.now() - started, result })
    }
  }

  // A spent tool budget still owes the user what was gathered, so one tool-free
  // turn closes the answer instead of discarding the whole run.
  messages.push({
    role: 'user',
    content: '工具调用预算已用尽。请只依据上面的检索结果作答，并说明哪些部分未能核实。',
  })
  const turn = await chat(messages, [], signal, onText)
  messages.push({ role: 'assistant', content: turn.text, toolCalls: turn.toolCalls })
  return { answer: turn.text, messages, steps: maxSteps + 1 }
}
