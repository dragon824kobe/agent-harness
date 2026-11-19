/** Native tool executor: forwards calls to registered plugins. @module */
import type { PresetPlugin } from '../../core/preset/index.ts'

export interface ToolCall {
  readonly name: string
  readonly args: Record<string, unknown>
}

/** Plugin-supplied execution body for one enabled tool. */
export type ToolHandler = (args: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>

/**
 * Resolve a tool by id from the preset plugins.
 * Plugins without a handler only echo their args, keeping preset validation
 * usable before the tool layer is wired.
 */
export function createExecutor(
  plugins: readonly PresetPlugin[],
  handlers: Readonly<Record<string, ToolHandler>> = {},
) {
  return {
    async execute(call: ToolCall, signal?: AbortSignal) {
      signal?.throwIfAborted()
      const plugin = plugins.find((item) => item.id === call.name)
      if (!plugin) throw new Error(`tool not enabled: ${call.name}`)
      const handler = handlers[call.name]
      if (!handler) return { name: plugin.id, args: call.args }
      return handler(call.args, signal)
    },
  }
}
