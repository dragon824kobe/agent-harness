/** Full-screen framed TUI shell: a windowed chat application in the terminal. @module */
import { createInterface } from 'node:readline'
import { APP_MARK, APP_NAME, APP_TITLE } from '../brand.ts'
import { GOLD, renderFrame, type FrameSize, type ScreenLine } from './screen.ts'

const CLEAR = '\x1b[2J\x1b[H'
const ALT_ON = '\x1b[?1049h'
const ALT_OFF = '\x1b[?1049l'
const HIDE_CURSOR = '\x1b[?25l'
const SHOW_CURSOR = '\x1b[?25h'

/** Text stays readable rather than stretching across a very wide window. */
const MAX_COLS = 78
/** Below this the frame cannot draw a border, an input and a status row. */
const MIN_COLS = 12
const MIN_ROWS = 6
/** Logical lines kept for scrollback; the frame only shows the tail. */
const HISTORY_LIMIT = 400

/** Terminal control sequences such as arrows and function keys, dropped from input. */
const CONTROL = /\x1b\[[0-9;?]*[A-Za-z]|\x1b[^[]/g

export interface ShellOptions {
  readonly model: string
  readonly tools: number
  readonly session: string
  readonly onLine: (task: string) => Promise<readonly string[]>
}

/** Fit the frame to the terminal, reserving one column against auto-wrap. */
export function measure(columns: number | undefined, rows: number | undefined): FrameSize {
  return {
    cols: Math.min(MAX_COLS, Math.max(MIN_COLS, (columns || 90) - 1)),
    rows: Math.max(MIN_ROWS, rows || 30),
  }
}

/** Run a full-screen framed chat session. */
export async function runShell(options: ShellOptions): Promise<void> {
  const stdin = process.stdin
  const stdout = process.stdout
  const history: ScreenLine[] = []
  let input = ''
  let turns = 0
  let busy = false
  let size = measure(stdout.columns, stdout.rows)

  const push = (text: string, color?: string) => {
    for (const line of text.split('\n')) history.push({ text: line, color })
    if (history.length > HISTORY_LIMIT) history.splice(0, history.length - HISTORY_LIMIT)
  }

  const draw = () => {
    stdout.write(CLEAR + renderFrame({
      titles: [APP_TITLE, APP_MARK],
      mark: APP_MARK,
      profile: 'cli',
      model: options.model,
      tools: options.tools,
      session: options.session,
      turns,
      input,
      hint: '输入消息，Enter 发送，/help 查看命令',
      busy,
      history,
    }, size))
  }

  const onResize = () => {
    size = measure(stdout.columns, stdout.rows)
    draw()
  }
  stdout.on('resize', onResize)

  /** Apply one submitted line; shared by the piped and the interactive paths. */
  const submit = async (task: string) => {
    push('▍YOU', GOLD)
    push(task)
    busy = true
    draw()
    try {
      const lines = await options.onLine(task)
      turns += 1
      push(`◆${APP_MARK}`, GOLD)
      for (const line of lines) push(line)
    } catch (error: unknown) {
      push(`${APP_NAME}: ${error instanceof Error ? error.message : String(error)}`)
    }
    busy = false
    draw()
  }

  if (!stdin.isTTY) {
    draw()
    for await (const line of createInterface({ input: stdin })) {
      const task = line.trim()
      if (task === '/exit' || task === '/quit') return
      if (task === '/clear') { history.length = 0; draw(); continue }
      if (task === '') continue
      await submit(task)
    }
    return
  }

  stdin.setRawMode(true)
  stdin.resume()
  stdout.write(ALT_ON + HIDE_CURSOR)

  const cleanup = () => {
    stdin.removeListener('data', onData)
    stdout.removeListener('resize', onResize)
    if (stdin.isTTY) stdin.setRawMode(false)
    stdout.write(SHOW_CURSOR + ALT_OFF)
  }

  const onData = async (raw: Buffer) => {
    const chunk = raw.toString('utf8').replace(CONTROL, '')
    if (chunk.includes('\x03')) {
      cleanup()
      process.exit(0)
    }
    for (const ch of chunk) {
      if (ch === '\r' || ch === '\n') {
        const task = input.trim()
        input = ''
        if (task === '/exit' || task === '/quit') { cleanup(); return }
        if (task === '/clear') { history.length = 0; draw(); return }
        if (task === '/help') {
          push('命令：/help 帮助 · /clear 清屏 · /exit 退出 · Ctrl-C 中断')
          push('提示：Enter 发送，Backspace 删除，Ctrl-C 直接退出。')
          draw()
          return
        }
        if (!task) { draw(); continue }
        stdin.removeListener('data', onData)
        await submit(task)
        stdin.on('data', onData)
      } else if (ch === '\x7f') {
        input = input.slice(0, -1)
        draw()
      } else if (ch >= ' ') {
        input += ch
        draw()
      }
    }
  }

  stdin.on('data', onData)
  draw()
}
