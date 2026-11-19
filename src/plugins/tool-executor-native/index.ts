/** Native tool executor: forwards calls to registered plugins. @module */
import type { PresetPlugin } from '../../core/preset/index.ts'

export interface ToolCall {
  readonly name: string
  readonly args: Record<string, unknown>
}

/** Minimal executor: resolves a tool by id from the preset plugins. */
export function createExecutor(plugins: readonly PresetPlugin[]) {
  return {
    async execute(call: ToolCall, signal?: AbortSignal) {
      signal?.throwIfAborted()
      const plugin = plugins.find((item) => item.id === call.name)
      if (!plugin) throw new Error(`tool not enabled: ${call.name}`)
      return { name: plugin.id, args: call.args }
    },
  }
}
