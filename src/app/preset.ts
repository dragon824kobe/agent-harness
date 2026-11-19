/** Preset loading: user config first, bundled default as fallback. @module */
import { loadPreset, type Preset } from '../core/preset/index.ts'
import { configPath } from './config.ts'

export async function mountPreset(fallbackPath: string): Promise<Preset> {
  try {
    return await loadPreset(configPath())
  } catch {
    return loadPreset(fallbackPath)
  }
}
