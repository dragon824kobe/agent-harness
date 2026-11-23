/** Full-screen chat shell: input with a visible caret, live progress, scrollback. @module */
import { createInterface } from 'node:readline'
import { APP_NAME } from '../brand.ts'
import { renderChat, type ChatLine, type FrameSize } from './screen.ts'

const ALT_ON = '\x1b[?1049h'
const ALT_OFF = '\x1b[?1049l'
const HOME = '\x1b[H'
const ERASE_TO_END = '\x1b[K'
const ERASE_BELOW = '\x1b[J'
const HIDE_CURSOR = '\x1b[?25l'
const SHOW_CURSOR = '\x1b[?25h'
const place = (row: number, col: number) => `\x1b[${row};${col}H`

const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
const SPIN_MS = 90
/** Redraws during streaming are coalesced so a fast model does not flood the terminal. */
const FRAME_MS = 33

const PAGE_UP = '\x1b[5~'
const PAGE_DN = '\x1b[6~'
/** Arrows, function keys and other sequences the input line does not act on. */
const CONTROL = /\x1b\[[0-9;?]*[A-Za-z~]|\x1b[^[]/g

export interface LineContext {
  /** What the agent is doing right now, e.g. a running tool call. */
  progress(text: string): void
  /** Streamed text of the answer in flight. */
  delta(text: string): void
}

export interface ShellOptions {
  readonly model: string
  readonly tools: number
  readonly session: string
  readonly onLine: (task: string, context: LineContext) => Promise<readonly string[]>
}

/** Fit the frame to the terminal, reserving one column against auto-wrap. */
export function measure(columns: number | undefined, rows: number | undefined): FrameSize {
  return {
    cols: Math.max(24, Math.min(96, (columns || 90) - 1)),
    rows: Math.max(8, rows || 30),
  }
}

/** Run a full-screen chat session. */
export async function runShell(options: ShellOptions): Promise<void> {
  const stdin = process.stdin
  const stdout = process.stdout
  const history: ChatLine[] = []
  let input = ''
  let turns = 0
  let busy = false
  let live = ''
  let progress = ''
  let scroll = 0
  let spin = 0
  let size = measure(stdout.columns, stdout.rows)
  /** Piped runs keep one frame per message instead of animating every delta. */
  const animate = Boolean(stdin.isTTY)

  const push = (line: ChatLine) => {
    history.push(line)
    if (history.length > 400) history.splice(0, history.length - 400)
  }
  const say = (text: string, role: ChatLine['role']) => {
    for (const part of text.split('\n')) push({ role, text: part })
  }

  const frame = () => renderChat({
    name: APP_NAME,
    model: options.model,
    status: turns === 0 ? '就绪' : `就绪 · ${turns} 轮`,
    spinner: SPINNER[spin % SPINNER.length] ?? '',
    busy,
    progress,
    live,
    input,
    hint: '输入消息…',
    scroll,
    history,
  }, size)

  const draw = () => {
    const rendered = frame()
    let out = HOME
    rendered.lines.forEach((line, index) => {
      out += line + ERASE_TO_END
      if (index < rendered.lines.length - 1) out += '\n'
    })
    out += ERASE_BELOW
    out += `${place(rendered.caret.row, rendered.caret.col)}${SHOW_CURSOR}`
    stdout.write(out)
  }

  let queued = false
  const schedule = () => {
    if (queued || !animate) return
    queued = true
    setTimeout(() => { queued = false; draw() }, FRAME_MS)
  }

  let ticker: NodeJS.Timeout | undefined
  const setBusy = (value: boolean) => {
    busy = value
    if (value) {
      if (animate) ticker ??= setInterval(() => { spin += 1; draw() }, SPIN_MS)
    } else {
      if (ticker !== undefined) clearInterval(ticker)
      ticker = undefined
    }
  }

  const onResize = () => {
    size = measure(stdout.columns, stdout.rows)
    draw()
  }
  stdout.on('resize', onResize)

  const submit = async (task: string) => {
    say(task, 'user')
    push({ role: 'note', text: '' })
    progress = '思考中'
    setBusy(true)
    draw()
    try {
      const lines = await options.onLine(task, {
        progress: (text) => { progress = text; live = ''; schedule() },
        delta: (text) => { live += text; schedule() },
      })
      turns += 1
      live = ''
      say(lines.join('\n'), 'assistant')
      push({ role: 'note', text: '' })
    } catch (error: unknown) {
      live = ''
      say(`${APP_NAME}: ${error instanceof Error ? error.message : String(error)}`, 'note')
    }
    progress = ''
    setBusy(false)
    scroll = 0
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
    if (ticker !== undefined) clearInterval(ticker)
    stdin.removeListener('data', onData)
    stdout.removeListener('resize', onResize)
    if (stdin.isTTY) stdin.setRawMode(false)
    stdout.write(SHOW_CURSOR + ALT_OFF)
  }

  const page = Math.max(3, Math.floor((size.rows - 5) / 2))
  const onData = async (raw: Buffer) => {
    const chunk = raw.toString('utf8')
    if (chunk.includes('\x03')) { cleanup(); process.exit(0) }
    if (chunk.includes(PAGE_UP)) { scroll += page; draw(); return }
    if (chunk.includes(PAGE_DN)) { scroll = Math.max(0, scroll - page); draw(); return }

    for (const ch of chunk.replace(CONTROL, '')) {
      if (ch === '\r' || ch === '\n') {
        const task = input.trim()
        input = ''
        if (task === '/exit' || task === '/quit') { cleanup(); return }
        if (task === '/clear') { history.length = 0; scroll = 0; draw(); continue }
        if (task === '/help') {
          say('命令：/help 帮助 · /clear 清屏 · /exit 退出 · PgUp/PgDn 翻看', 'note')
          push({ role: 'note', text: '' })
          draw()
          continue
        }
        if (task === '' || busy) { draw(); continue }
        await submit(task)
      } else if (ch === '\x7f') {
        input = input.slice(0, -1)
        draw()
      } else if (ch === '\x15') {
        input = ''
        draw()
      } else if (ch >= ' ') {
        input += ch
        scroll = 0
        draw()
      }
    }
  }

  stdin.on('data', onData)
  say(`${APP_NAME} 已就绪 · 输入问题开始对话`, 'note')
  push({ role: 'note', text: '' })
  draw()
}
