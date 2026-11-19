/** dsh CLI: preset-driven tool invocation with compact trace output. @module */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ensureUserPreset } from './app/config.ts'
import { mountPreset } from './app/preset.ts'
import { planFromPreset } from './app/runtime.ts'
import { renderTrace } from './app/tui/index.ts'
import { createWebSearch } from './plugins/websearch/index.ts'
import type { SearchResponse } from './plugins/websearch/types.ts'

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

/** Offline backend: exercises the full tool path without contacting a vendor. */
function localBackend(query: string): SearchResponse {
  const clean = query.replace(/\s+/g, ' ').trim()
  return {
    results: [
      {
        title: `${clean} - 本地演示结果`,
        url: 'https://example.com/search?q=demo',
        snippet: `这是 preset 驱动的 websearch 工具返回的离线样例，用于演示调用链。`,
        source: 'local-demo',
      },
    ],
  }
}

function parse(argv: readonly string[]) {
  if (argv.includes('--help') || argv.includes('-h')) return { kind: 'help' as const }
  if (argv[0] === 'prompt') {
    return { kind: 'prompt' as const, task: argv.slice(1).join(' ') }
  }
  return { kind: 'interactive' as const }
}

export async function run(argv: readonly string[]): Promise<string> {
  const args = parse(argv)
  if (args.kind === 'help') return HELP
  if (!args.task || !args.task.trim()) {
    process.stderr.write('dsh prompt requires a task\n')
    return ''
  }

  const here = dirname(fileURLToPath(import.meta.url))
  const template = join(here, 'core/preset/default.yml')
  const userPreset = await ensureUserPreset(template)
  const preset = await mountPreset(userPreset)
  const plan = planFromPreset(preset, join(here, 'app'))

  const started = Date.now()
  const plugin = preset.plugins.find((item: { id: string }) => item.id === 'web-search')
  const count = Number(plugin?.config?.count ?? 10)
  const websearch = createWebSearch({
    name: 'deepseek',
    async search(request) {
      void request
      return localBackend(args.task)
    },
  })
  const out = await websearch.invoke({ query: args.task, count }, { includeSnippet: true })
  const trace = renderTrace({
    name: 'web-search',
    args: { query: args.task, provider: plan.backend, count },
    elapsedMs: Date.now() - started,
    results: out.results.map((item: unknown) => JSON.stringify(item)),
  })

  return [`preset: ${preset.id} · tools: ${plan.tools.length}`, trace].join('\n')
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop() ?? '')) {
  const output = await run(process.argv.slice(2))
  if (output) process.stdout.write(`${output}\n`)
}
