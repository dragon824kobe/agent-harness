/** dsh CLI: preset-driven agent loop with DeepSeek tool calls and compact trace. @module */
import { loadEnvFile } from 'node:process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ensureUserPreset } from './app/config.ts'
import { mountPreset } from './app/preset.ts'
import { planFromPreset } from './app/runtime.ts'
import { renderTrace } from './app/tui/index.ts'
import { BingSearchBackend } from './plugins/websearch/backends/bing.ts'
import { createWebSearch } from './plugins/websearch/index.ts'
import { chat, configFromEnv } from './app/llm.ts'

const HELP = `Usage: dsh [command] [options]

Commands:
  prompt <task>    Run one task and print the answer, then exit.
  (none)           Start interactive chat across multiple turns.

Arguments:
  <task>           Task text for the prompt command.

Options:
  --help           Show this help and exit.
  --config <path>  Use a user config file.

Redirect final output to a file; progress and errors go to stderr.
`

const WEBSEARCH_TOOL = {
  type: 'function',
  function: {
    name: 'websearch',
    description: 'Search the web for up-to-date information and return sources.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query.' },
        count: { type: 'integer', minimum: 1, maximum: 10 },
      },
      required: ['query'],
    },
  },
} as const

function parse(argv: readonly string[]) {
  if (argv.includes('--help') || argv.includes('-h')) return { kind: 'help' as const }
  if (argv[0] === 'prompt') return { kind: 'prompt' as const, task: argv.slice(1).join(' ') }
  return { kind: 'interactive' as const }
}

/** Run one agent turn: model decides tool use, tool runs, model summarizes. */
export async function run(argv: readonly string[]): Promise<string> {
  const args = parse(argv)
  if (args.kind === 'help') return HELP
  if (!args.task?.trim()) {
    process.stderr.write('dsh prompt requires a task\n')
    return ''
  }

  const here = dirname(fileURLToPath(import.meta.url))
  loadEnvFile(join(here, '..', '.env'))
  const config = configFromEnv()
  const userPreset = await ensureUserPreset(join(here, 'core/preset/default.yml'))
  const preset = await mountPreset(userPreset)
  const plan = planFromPreset(preset, join(here, 'app'))

  const backend = new BingSearchBackend()
  const websearch = createWebSearch(backend)
  const count = 5
  const started = Date.now()

  const first = await chat(config, [
    { role: 'system', content: 'You may call websearch when the task needs current information. Otherwise answer directly.' },
    { role: 'user', content: args.task },
  ], [WEBSEARCH_TOOL])

  const lines = [`preset: ${preset.id} · tools: ${plan.tools.length} · model: ${config.model}`]
  if (!first.toolCalls.length) return [...lines, first.content].join('\n')

  let resultsText = ''
  for (const call of first.toolCalls) {
    if (call.name !== 'websearch') continue
    const query = String(call.arguments.query ?? args.task)
    const out = await websearch.invoke({ query, count }, { includeSnippet: true })
    resultsText = JSON.stringify(out.results)
    lines.push(renderTrace({
      name: 'websearch',
      args: { query, count },
      elapsedMs: Date.now() - started,
      results: out.results.map((item: unknown) => JSON.stringify(item)),
    }))
  }

  const final = await chat(config, [
    { role: 'system', content: 'Answer the user task briefly in Chinese using the search results. Cite source urls.' },
    { role: 'user', content: args.task },
    { role: 'assistant', content: '', tool_calls: first.toolCalls.map((call: { id: string; name: string; arguments: Record<string, unknown> }) => ({
      id: call.id,
      type: 'function',
      function: { name: call.name, arguments: JSON.stringify(call.arguments) },
    })) },
    { role: 'tool', tool_call_id: first.toolCalls[0].id, content: resultsText },
  ])
  lines.push('', final.content)
  return lines.join('\n')
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop() ?? '')) {
  const output = await run(process.argv.slice(2))
  if (output) process.stdout.write(`${output}\n`)
}
