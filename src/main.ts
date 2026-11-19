/** Codex-style CLI entry: dsh [prompt "task"] | --help | --config. @module */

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

function parse(argv: readonly string[]) {
  if (argv.includes('--help') || argv.includes('-h')) return { kind: 'help' as const }
  const configAt = argv.indexOf('--config')
  const config = configAt >= 0 ? argv[configAt + 1] : undefined
  if (argv[0] === 'prompt') {
    return { kind: 'prompt' as const, task: argv.slice(1).join(' '), config }
  }
  return { kind: 'interactive' as const, config }
}

export async function run(argv: readonly string[], input?: string): Promise<string> {
  const args = parse(argv)
  if (args.kind === 'help') return HELP
  if (args.kind === 'prompt') {
    if (!args.task.trim()) {
      process.stderr.write('dsh prompt requires a task\n')
      return ''
    }
    return `task received: ${args.task}`
  }
  return input ? `interactive: ${input}` : 'interactive session ready'
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop() ?? '')) {
  const output = await run(process.argv.slice(2))
  if (output) process.stdout.write(output)
}
