/** Full-screen chat shell: input with a visible caret, live progress, scrollback. @module */
import { createInterface } from 'node:readline'
import { APP_NAME } from '../brand.ts'
import { renderChat, type ChatLine, type FrameSize } from './screen.ts'

const ALT_ON = '\x1b[?1049h'
const ALT_OFF = '\x1b[?1049l'
/** Ask the terminal to report the wheel; without this it scrolls its own buffer. */
const MOUSE_ON = '\x1b[?1000h\x1b[?1006h'
const MOUSE_OFF = '\x1b[?1000l\x1b[?1006l'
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
/** End of the transcript: VT `End`, application-mode `End`, and Ctrl-E. */
const BOTTOM_KEYS = ['\x1b[4~', '\x1bOF', '\x1b[F', '\x05']
/** One wheel notch moves this many body lines. */
const WHEEL_LINES = 3
/** SGR mouse report: button, column, row, then `M` press or `m` release. */
const MOUSE_REPORT = /\x1b\[<(\d+);\d+;\d+[Mm]/g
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

/**
 * Lines to scroll for one SGR mouse button code, or `undefined` when the report
 * is not a vertical wheel event. Button bits: 64 marks the wheel, the low two
 * bits give the direction (0 up, 1 down, 2 left, 3 right).
 */
export function wheelStep(button: number): number | undefined {
  if ((button & 64) === 0) return undefined
  const direction = button & 3
  if (direction === 0) return WHEEL_LINES
  if (direction === 1) return -WHEEL_LINES
  return undefined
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
    // Clamp here so the stored scroll cannot drift past the content.
    scroll = rendered.scroll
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
  stdout.write(ALT_ON + MOUSE_ON + HIDE_CURSOR)

  const cleanup = () => {
    if (ticker !== undefined) clearInterval(ticker)
    stdin.removeListener('data', onData)
    stdout.removeListener('resize', onResize)
    if (stdin.isTTY) stdin.setRawMode(false)
    stdout.write(MOUSE_OFF + SHOW_CURSOR + ALT_OFF)
  }

  const page = Math.max(3, Math.floor((size.rows - 5) / 2))

  /**
   * Consume every mouse report: wheel events scroll, the rest are dropped so a
   * click never leaks escape bytes into the input line.
   */
  const handleMouse = (chunk: string): string =>
    chunk.replace(MOUSE_REPORT, (_report, code: string) => {
      const step = wheelStep(Number(code))
      if (step !== undefined) {
        scroll = Math.max(0, scroll + step)
        draw()
      }
      return ''
    })

  const onData = async (raw: Buffer) => {
    const chunk = handleMouse(raw.toString('utf8'))
    if (chunk.includes('\x03')) { cleanup(); process.exit(0) }
    if (chunk.includes(PAGE_UP)) { scroll += page; draw(); return }
    if (chunk.includes(PAGE_DN)) { scroll = Math.max(0, scroll - page); draw(); return }
    if (BOTTOM_KEYS.some((key) => chunk.includes(key))) { scroll = 0; draw(); return }

    for (const ch of chunk.replace(CONTROL, '')) {
      if (ch === '\r' || ch === '\n') {
        const task = input.trim()
        input = ''
        if (task === '/exit' || task === '/quit') { cleanup(); return }
        if (task === '/clear') { history.length = 0; scroll = 0; draw(); continue }
        if (task === '/help') {
          say('命令：/help 帮助 · /clear 清屏 · /exit 退出', 'note')
          say('翻看：滚轮、PgUp/PgDn 上下翻页，End 或 Ctrl-E 回到底部', 'note')
          say('选择文字：按住 Shift 再用鼠标拖选，滚轮被程序接管', 'note')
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
