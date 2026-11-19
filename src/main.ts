/** dsh CLI: seed-backed agent loop with tools, traces on stderr. @module */
import { loadEnvFile } from 'node:process'
import { createInterface } from 'node:readline/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runAgent, type AgentDeps, type ToolRecord } from './app/agent.ts'
import { ensureUserPreset } from './app/config.ts'
import { readModelConfig, readSearchConfig } from './app/env.ts'
import { mountPreset } from './app/preset.ts'
import { renderTrace } from './app/tui/index.ts'
import { renderHeader, renderUser, renderAssistant, renderStatus, renderPrompt } from './app/tui/chat.ts'
import type { Preset } from './core/preset/index.ts'
import { SeedProvider, type ChatMessage, type ChatTool } from './plugins/providers/seed/index.ts'
import { createExecutor } from './plugins/tool-executor-native/index.ts'
import { defineWeather } from './plugins/weather/index.ts'
import { DeepSeekSearchBackend } from './plugins/websearch/backends/deepseek.ts'
import { BingSearchBackend } from './plugins/websearch/backends/bing.ts'
import { defineWebSearch } from './plugins/websearch/tool-spec.ts'
import type { SearchBackend } from './plugins/websearch/types.ts'

const HELP = `Usage: dsh [command] [options]

Commands:
  prompt <task>    Run one task, print the answer, then exit.
  (none)           Start interactive chat across multiple turns.

Arguments:
  <task>           Task text for the prompt command.

Options:
  --help           Show this help and exit.
  --config <path>  Use a preset file instead of ~/.dsh/agent.cordis.yml.

Redirect final output to a file; traces and errors go to stderr.
`

const SYSTEM = `你是网络信息采集 Agent，工作目录是用户当前终端。
需要外部事实时先调用工具：天气类问题用 weather，其他信息用 websearch；不要凭记忆编造。
回答使用工具返回的来源，逐条附上 URL；结果不足时说明缺口，不补写未检索到的内容。`

interface Tool {
  readonly name: string
  readonly description: string
  readonly parameters: unknown
  run(args: unknown, signal?: AbortSignal): Promise<unknown>
}

function pickBackend(): SearchBackend {
  const search = readSearchConfig(process.env)
  return search.provider === 'deepseek'
    ? new DeepSeekSearchBackend(search)
    : new BingSearchBackend()
}

/** Build the enabled tools from the preset; a preset entry decides availability. */
function buildTools(preset: Preset): Tool[] {
  const tools: Tool[] = []
  const search = preset.plugins.find((plugin) => plugin.id === 'websearch')
  if (search !== undefined) {
    tools.push(defineWebSearch(pickBackend(), {
      includeSnippet: search.config?.includeSnippet === true,
      defaultCount: Number(search.config?.count ?? 10),
    }))
  }
  if (preset.plugins.some((plugin) => plugin.id === 'weather')) tools.push(defineWeather())
  return tools
}

function traceResults(result: unknown): string[] {
  if (typeof result !== 'object' || result === null) return []
  const record = result as Record<string, unknown>
  if ('error' in record) return [`错误: ${String(record.error)}`]
  if (Array.isArray(record.results)) {
    return record.results.map((item) => {
      const hit = item as { title?: string; url?: string }
      return `${hit.title ?? ''} ${hit.url ?? ''}`.trim()
    })
  }
  if ('current' in record) {
    const place = record as { location?: string; current: { temperature: number; description: string } }
    return [`${place.location ?? ''} ${place.current.temperature}°C ${place.current.description}`.trim()]
  }
  return []
}

function writeTrace(record: ToolRecord): void {
  process.stderr.write(`${renderTrace({
    name: record.name,
    args: record.args,
    elapsedMs: record.elapsedMs,
    results: traceResults(record.result),
  })}\n`)
}

interface Runtime {
  readonly deps: AgentDeps
  readonly model: string
  readonly tools: readonly string[]
}

async function createRuntime(userPresetPath?: string): Promise<Runtime> {
  const here = dirname(fileURLToPath(import.meta.url))
  loadEnvFile(join(here, '..', '.env'))
  const model = readModelConfig(process.env)
  if (model === undefined) throw new Error('未配置 LLM_API_KEY：请填写 .env 后重试')
  const provider = new SeedProvider(model)
  const presetPath = userPresetPath ?? await ensureUserPreset(join(here, 'core/preset/default.yml'))
  const loaded = await mountPreset(presetPath)
  // Presets written before the tool rename keep working.
  const preset: Preset = {
    ...loaded,
    plugins: loaded.plugins.map((plugin) => ({
      ...plugin,
      id: plugin.id === 'web-search' ? 'websearch' : plugin.id,
    })),
  }

  const tools = buildTools(preset)
  const executor = createExecutor(
    preset.plugins,
    Object.fromEntries(tools.map((tool) => [tool.name, tool.run])),
  )
  const specs: ChatTool[] = tools.map(({ name, description, parameters }) => ({ name, description, parameters }))

  const deps: AgentDeps = {
    chat: (messages: readonly ChatMessage[], _tools, signal, onText) =>
      provider.chat(messages, { tools: specs, onText }, signal),
    execute: (call, signal) => executor.execute(call, signal),
    tools: specs,
    system: SYSTEM,
    onTool: writeTrace,
  }
  return { deps, model: model.model, tools: tools.map((tool) => tool.name) }
}

async function interactive(runtime: Runtime): Promise<void> {
  const { deps } = runtime
  const today = new Date().toISOString().slice(0, 10)
  process.stdout.write(renderHeader({ model: runtime.model, tools: runtime.tools.length, session: today, turns: 0 }) + '\n')
  process.stdout.write(renderStatus(today, 0) + '\n')

  const rl = createInterface({ input: process.stdin, output: process.stdout })
  let history: readonly ChatMessage[] = []
  let active: AbortController | undefined
  const onInterrupt = () => {
    active?.abort()
    process.stderr.write('\n')
  }
  process.on('SIGINT', onInterrupt)

  try {
    for (;;) {
      const line = await rl.question('› ').catch(() => undefined)
      if (line === undefined) return
      const task = line.trim()
      if (task === '') continue
      if (task === '/exit' || task === '/quit') return
      if (task === '/clear') {
        history = []
        process.stderr.write('上下文已清空\n')
        continue
      }
      if (task === '/help') {
        process.stderr.write('/exit 退出 · /clear 清空上下文 · Ctrl-C 中断当前任务\n')
        continue
      }

      process.stdout.write(renderUser(task) + '\n')
      active = new AbortController()
      let streamed = false
      try {
        process.stdout.write(renderAssistant() + '\n')
        const result = await runAgent(task, {
          ...deps,
          history,
          signal: active.signal,
          chat: (messages, tools, signal, onText) => {
            const write = onText === undefined ? undefined : (delta: string) => {
              streamed = true
              process.stdout.write(delta)
            }
            return deps.chat(messages, tools, signal, write)
          },
        })
        history = result.messages
        if (streamed) process.stdout.write('\n')
        else process.stdout.write(`${result.answer}\n`)
        process.stdout.write(renderStatus(today, Math.floor(history.length / 2) + 1) + '\n')
      } catch (error: unknown) {
        if (streamed) process.stdout.write('\n')
        process.stderr.write(`dsh: ${error instanceof Error ? error.message : String(error)}\n`)
      } finally {
        active = undefined
      }
    }
  } finally {
    process.off('SIGINT', onInterrupt)
    rl.close()
  }
}

function parse(argv: readonly string[]) {
  if (argv.includes('--help') || argv.includes('-h')) return { kind: 'help' as const }
  const at = argv.indexOf('--config')
  const config = at >= 0 ? argv[at + 1] : undefined
  const rest = at >= 0 ? [...argv.slice(0, at), ...argv.slice(at + 2)] : [...argv]
  if (rest[0] === 'prompt') return { kind: 'prompt' as const, task: rest.slice(1).join(' '), config }
  return { kind: 'interactive' as const, config }
}

export async function run(argv: readonly string[]): Promise<string> {
  const args = parse(argv)
  if (args.kind === 'help') return HELP
  if (args.kind === 'prompt' && !args.task.trim()) throw new Error('dsh prompt 需要任务文本')

  const runtime = await createRuntime(args.config)
  if (args.kind === 'interactive') {
    await interactive(runtime)
    return ''
  }
  const result = await runAgent(args.task, runtime.deps)
  return result.answer
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop() ?? '')) {
  try {
    const output = await run(process.argv.slice(2))
    if (output) process.stdout.write(`${output}\n`)
  } catch (error: unknown) {
    process.stderr.write(`dsh: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}
