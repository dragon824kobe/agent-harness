/** User config discovery under ~/.daodaodragon, with a first-run template copy. @module */
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { APP_NAME } from './brand.ts'

export interface AppConfig {
  readonly presetPath: string
}

export function configDir(): string {
  return join(homedir(), `.${APP_NAME}`)
}

export function configPath(): string {
  return join(configDir(), 'agent.cordis.yml')
}

/** Copy the bundled template on first run so the user can edit it safely. */
export async function ensureUserPreset(templatePath: string): Promise<string> {
  const target = configPath()
  await mkdir(configDir(), { recursive: true })
  try {
    await readFile(target)
  } catch {
    await copyFile(templatePath, target)
  }
  return target
}

/** Load JSON config, falling back to an empty object when absent. */
export async function loadJsonConfig(path: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>
  } catch {
    const empty = {}
    await writeFile(path, JSON.stringify(empty, null, 2), 'utf8')
    return empty
  }
}
