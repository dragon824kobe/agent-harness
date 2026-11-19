/** Minimal preset loader: reads a small YAML subset with no external deps. @module */
import { readFile } from 'node:fs/promises'

export interface PresetPlugin {
  readonly id: string
  readonly name: string
  readonly config?: Record<string, unknown>
}

export interface Preset {
  readonly id: string
  readonly name: string
  readonly plugins: readonly PresetPlugin[]
}

/** Parse the constrained YAML shape used by agent.cordis.yml. */
export function parsePreset(source: string): Preset {
  const lines = source.split('\n')
  const root: Record<string, string> = {}
  const plugins: PresetPlugin[] = []
  let current: { id?: string; name?: string; config: Record<string, unknown> } | undefined
  let inConfig = false
  let section = ''

  for (const raw of lines) {
    const line = raw.split('#')[0].trimEnd()
    if (!line.trim()) continue
    const indent = line.length - line.trimStart().length
    const text = line.trim()
    if (indent === 0) {
      if (text === 'plugins:') { section = 'plugins'; continue }
      const m = text.match(/^(\w+):\s*(.*)$/)
      if (m) root[m[1]] = m[2].trim()
      section = ''
      continue
    }
    if (text === 'plugins:') { section = 'plugins'; continue }
    if (section !== 'plugins') continue
    if (indent === 2 && text.startsWith('- ')) {
      if (current) plugins.push({ id: current.id ?? '', name: current.name ?? '', config: current.config })
      current = { config: {} }
      inConfig = false
      const m = text.slice(2).match(/^(\w+):\s*(.*)$/)
      if (m && current) (current as Record<string, unknown>)[m[1]] = m[2].trim()
    } else if (current) {
      if (text === 'config:') { inConfig = true; continue }
      const m = text.match(/^(\w+):\s*(.*)$/)
      if (!m) continue
      if (inConfig) current.config[m[1]] = coerce(m[2].trim())
      else (current as Record<string, unknown>)[m[1]] = m[2].trim()
    }
  }
  if (current) plugins.push({ id: current.id ?? '', name: current.name ?? '', config: current.config })
  return {
    id: root.id ?? '',
    name: root.name ?? root.id ?? '',
    plugins,
  }
}

function coerce(value: string): unknown {
  if (value === 'true') return true
  if (value === 'false') return false
  if (/^\d+$/.test(value)) return Number(value)
  return value
}

/** Load a preset from a local YAML file. */
export async function loadPreset(path: string): Promise<Preset> {
  return parsePreset(await readFile(path, 'utf8'))
}

/** Resolve a plugin path relative to the preset file location. */
export function resolvePluginPath(baseDir: string, pluginPath: string): string {
  const parts = baseDir.split('/').filter(Boolean)
  for (const seg of pluginPath.split('/')) {
    if (seg === '.' || seg === '') continue
    if (seg === '..') parts.pop()
    else parts.push(seg)
  }
  return parts.join('/')
}
