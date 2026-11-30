/** dragon CLI: seed-backed agent loop with tools, traces on stderr. @module */
import { loadEnvFile } from 'node:process'
import { createInterface } from 'node:readline/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runAgent, type AgentDeps, type ToolRecord } from './app/agent.ts'
import { COMMAND } from './app/brand.ts'
import { configPath, ensureUserPreset } from './app/config.ts'
import { readModelConfig, readSearchConfig } from './app/env.ts'
import { mountPreset } from './app/preset.ts'
import { renderTrace } from './app/tui/index.ts'
import { runShell } from './app/tui/shell.ts'
import type { Preset } from './core/preset/index.ts'
import { SeedProvider, type ChatMessage, type ChatTool } from './plugins/providers/seed/index.ts'
import { createExecutor } from './plugins/tool-executor-native/index.ts'
import { defineFetch } from './plugins/fetch/index.ts'
import { defineWeather } from './plugins/weather/index.ts'
import { DeepSeekSearchBackend } from './plugins/websearch/backends/deepseek.ts'
import { BingSearchBackend } from './plugins/websearch/backends/bing.ts'
import { SerperBackend } from './plugins/websearch/backends/serper.ts'
import { TavilyBackend } from './plugins/websearch/backends/tavily.ts'
import { FallbackSearchBackend } from './plugins/websearch/backends/fusion.ts'
import { defineWebSearch } from './plugins/websearch/tool-spec.ts'
import type { SearchBackend } from './plugins/websearch/types.ts'

const HELP = `Usage: ${COMMAND} [command] [options]

Commands:
  prompt <task>    Run one task, print the answer, then exit.
  (none)           Start interactive chat across multiple turns.

Arguments:
  <task>           Task text for the prompt command.

Options:
  --help           Show this help and exit.
  --config <path>  Use a preset file instead of ${configPath()}.

Redirect final output to a file; traces and errors go to stderr.
`

function beijingToday(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function systemPrompt(today: string): string {
  return `你是网络信息采集 Agent，工作目录是用户当前终端。
今天是 ${today}（北京时间）。遇到“最新”“最近”“今年”这类时效问题，以检索结果和页面上的日期为准，不凭训练记忆作答。

工作方式：
1. 天气类问题用 weather，其他外部事实用 websearch 找候选来源；时效性强的查询在 query 里带上年份或月份。
2. 对关键来源用 fetch 读取正文后再下结论，只看标题不足以判断进展。
3. 回答逐条附上 URL，并注明来源的发布或更新日期。
4. 结果不支撑结论时说明缺口，不补写未检索到的内容。`
}

interface Tool {
  readonly name: string
  readonly description: string
  readonly parameters: unknown
  run(args: unknown, signal?: AbortSignal): Promise<unknown>
}

function pickBackend(): SearchBackend {
  const backends: SearchBackend[] = []
  const env = process.env

  const serperKey = (env.SERPER_API_KEY ?? '').trim()
  if (serperKey !== '') backends.push(new SerperBackend({ apiKey: serperKey }))

  const tavilyKey = (env.TAVILY_API_KEY ?? '').trim()
  if (tavilyKey !== '') backends.push(new TavilyBackend({ apiKey: tavilyKey }))

  // DeepSeek chat key doubles as the search key for its HTTP search endpoint.
  const llmKey = (env.LLM_API_KEY ?? '').trim()
  if (llmKey !== '') {
    backends.push(new DeepSeekSearchBackend({
      apiKey: llmKey,
      baseUrl: (env.LLM_BASE_URL ?? 'https://api.deepseek.com').trim(),
      model: (env.LLM_MODEL ?? 'deepseek-chat').trim(),
    }))
  }

  // Bing needs no credentials and is reliable here, so it answers first.
  // Keyed vendors are kept in the chain as higher-quality fallbacks.
  backends.unshift(new BingSearchBackend())
  return new FallbackSearchBackend({ backends })
}

/** Build the enabled tools from the preset; a preset entry decides availability. */
function buildTools(preset: Preset): Tool[] {
  const tools: Tool[] = []
  const search = preset.plugins.find((plugin) => plugin.id === 'websearch')
  if (search !== undefined) {
    tools.push(defineWebSearch(pickBackend(), {
      // Snippets carry the text and the freshness dates the model needs; only an explicit false drops them.
      includeSnippet: search.config?.includeSnippet !== false,
      defaultCount: Number(search.config?.count ?? 10),
    }))
  }
  if (preset.plugins.some((plugin) => plugin.id === 'fetch')) tools.push(defineFetch())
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
  if (typeof record.text === 'string') {
    const page = record as { title?: string; text: string; truncated?: boolean }
    const size = `${page.text.length} 字${page.truncated === true ? '（已截断）' : ''}`
    return [`${page.title ?? ''} ${size}`.trim()]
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
    system: systemPrompt(beijingToday()),
    // Search, then read several sources; one broad question costs ~8 steps.
    maxSteps: 20,
    onTool: writeTrace,
  }
  return { deps, model: model.model, tools: tools.map((tool) => tool.name) }
}

async function interactive(runtime: Runtime): Promise<void> {
  const { deps } = runtime
  const today = new Date().toISOString().slice(0, 10)
  let history: readonly ChatMessage[] = []
  await runShell({
    model: runtime.model,
    tools: runtime.tools.length,
    session: today,
    onLine: async (task, context) => {
      // Inside the full-screen frame, traces belong on the status line: stderr
      // would print straight into the frame and tear it apart.
      const result = await runAgent(task, {
        ...deps,
        history,
        onText: (delta) => context.delta(delta),
        onTool: (record) => context.progress(`${record.name} · ${record.elapsedMs} ms`),
      })
      history = result.messages
      return result.answer.split(String.fromCharCode(10))
    },
  })
}


function parse(argv: readonly string[]) {
  if (argv.includes('--help') || argv.includes('-h')) return { kind: 'help' as const }
  const at = argv.indexOf('--config')
  const config = at >= 0 ? argv[at + 1] : undefined
  const rest = at >= 0 ? [...argv.slice(0, at), ...argv.slice(at + 2)] : [...argv]
  if (rest[0] === 'backends') return { kind: 'backends' as const, config }
  if (rest[0] === 'prompt') return { kind: 'prompt' as const, task: rest.slice(1).join(' '), config }
  return { kind: 'interactive' as const, config }
}

export async function run(argv: readonly string[]): Promise<string> {
  const args = parse(argv)
  if (args.kind === 'help') return HELP
  if (args.kind === 'backends') {
    const here = dirname(fileURLToPath(import.meta.url))
    loadEnvFile(join(here, '..', '.env'))
    const backend = pickBackend()
    const priority = (backend as { priority?: readonly string[] }).priority ?? []
    return `search backends (priority): ${priority.join(' -> ')}`
  }
  if (args.kind === 'prompt' && !args.task.trim()) throw new Error(`${COMMAND} prompt 需要任务文本`)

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
    process.stderr.write(`${COMMAND}: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}
