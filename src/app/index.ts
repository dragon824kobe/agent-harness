/** Application entry: load preset, wire runtime, render traces. @module */
import { ensureUserPreset } from './config.ts'
import { mountPreset } from './preset.ts'
import { applyRuntime, planFromPreset } from './runtime.ts'
import { renderTrace, type ToolTrace } from './tui/index.ts'

export interface BootstrapResult {
  readonly presetId: string
  readonly tools: readonly string[]
  readonly backend: string
}

/** Bootstrap the app from the bundled default template. */
export async function bootstrap(templatePath: string): Promise<BootstrapResult> {
  const userPath = await ensureUserPreset(templatePath)
  const preset = await mountPreset(userPath)
  const plan = planFromPreset(preset, 'src/app')
  const tools = applyRuntime(undefined, plan)
  return { presetId: preset.id, tools, backend: plan.backend }
}

export function showTrace(trace: ToolTrace): string {
  return renderTrace(trace)
}
