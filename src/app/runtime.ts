/** Wire tool registration, executor and model adapter into one runtime. @module */
import type { Context } from 'cordis'
import type { Preset } from '../core/preset/index.ts'
import { resolvePluginPath } from '../core/preset/index.ts'

export interface RuntimePlan {
  readonly tools: readonly string[]
  readonly backend: string
}

/** Derive the runtime wiring from a preset without importing plugin modules. */
export function planFromPreset(preset: Preset, baseDir: string): RuntimePlan {
  return {
    tools: preset.plugins.map((plugin) => resolvePluginPath(baseDir, plugin.name)),
    backend: String(
      preset.plugins.find((plugin) => plugin.id === 'web-search')?.config?.provider ?? 'deepseek',
    ),
  }
}

/** Register plan tools on a Cordis context when one is provided. */
export function applyRuntime(ctx: Context | undefined, plan: RuntimePlan): string[] {
  if (!ctx) return [...plan.tools]
  const registry = (ctx as unknown as { tools?: { register: (name: string) => void } }).tools
  if (!registry) return [...plan.tools]
  for (const tool of plan.tools) {
    registry.register(tool.split('/').pop() ?? tool)
  }
  return [...plan.tools]
}
