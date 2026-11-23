/** Full-screen framed TUI shell: a windowed chat application in the terminal. @module */
import { APP_MARK, APP_NAME } from '../brand.ts'

const GOLD = '\x1b[38;2;214;163;79m'
const DIM = '\x1b[38;2;125;125;125m'
const BOLD = '\x1b[1m'
const RESET = '\x1b[0m'
const CLEAR = '\x1b[2J\x1b[H'
const ALT_ON = '\x1b[?1049h'
const ALT_OFF = '\x1b[?1049l'
const HIDE_CURSOR = '\x1b[?25l'
const SHOW_CURSOR = '\x1b[?25h'

export interface ShellOptions {
  readonly model: string
  readonly tools: number
  readonly session: string
  readonly onLine: (task: string) => Promise<readonly string[]>
}

interface ScreenLine {
  readonly text: string
  readonly color: string
}

function width(text: string): number {
  let n = 0
  for (const ch of text) n += /[\u2E80-\u9FFF]/.test(ch) ? 2 : 1
  return n
}

function fit(text: string, max: number): string {
  const clean = text.replace(/\x1b\[[0-9;]*m/g, '')
  if (width(clean) <= max) return text
  let out = ''
  let used = 0
  for (const ch of clean) {
    const w = /[\u2E80-\u9FFF]/.test(ch) ? 2 : 1
    if (used + w > max - 1) break
    out += ch
    used += w
  }
  return out + '…'
}

function wrap(text: string, max: number): string[] {
  const lines: string[] = []
  for (const raw of text.split('\n')) {
    if (raw === '') { lines.push(''); continue }
    let rest = raw
    while (width(rest) > max) {
      let cut = 0
      let used = 0
      for (const ch of rest) {
        const w = /[\u2E80-\u9FFF]/.test(ch) ? 2 : 1
        if (used + w > max) break
        used += w
        cut += ch.length
      }
      lines.push(rest.slice(0, cut))
      rest = rest.slice(cut)
    }
    lines.push(rest)
  }
  return lines
}

/** Run a full-screen framed chat session. */
export async function runShell(options: ShellOptions): Promise<void> {
  const stdin = process.stdin
  const stdout = process.stdout
  const cols = Math.min(78, Math.max(50, stdout.columns || 90))
  const rows = Math.max(16, stdout.rows || 30)
  const inner = cols - 4
  const history: ScreenLine[] = []
  let input = ''
  let turns = 0
  let busy = false

  const push = (text: string, color = '') => {
    for (const line of wrap(text, inner)) history.push({ text: line, color })
    if (history.length > rows * 4) history.splice(0, history.length - rows * 4)
  }

  const draw = () => {
    const topMid = `${BOLD}${GOLD}${APP_MARK}${RESET}${GOLD} ─`
    const meta = ` profile ${DIM}cli${RESET}${GOLD} · model ${DIM}${options.model}${RESET}${GOLD} · tools ${DIM}${options.tools}${RESET} `
    const topFill = Math.max(1, cols - width(topMid) - width(meta) - 3)
    let out = CLEAR
    out += `${GOLD}┌─${topMid}${'─'.repeat(topFill)}${meta}┐${RESET}\n`

    const visible = history.slice(-(rows - 5))
    for (const line of visible) {
      out += `${GOLD}│${RESET} ${line.color}${fit(line.text, inner)}${RESET}${' '.repeat(Math.max(0, inner - width(line.text)))} ${GOLD}│${RESET}\n`
    }
    const blanks = rows - 5 - visible.length
    for (let i = 0; i < blanks; i++) {
      out += `${GOLD}│${RESET}${' '.repeat(cols - 2)}${GOLD}│${RESET}\n`
    }

    out += `${GOLD}├${'─'.repeat(cols - 2)}┤${RESET}\n`
    const prompt = busy ? `${DIM}思考中…${RESET}` : `${GOLD}›${RESET} ${input}`
    out += `${GOLD}│${RESET} ${fit(prompt, inner)}${' '.repeat(Math.max(0, inner - width(prompt)))} ${GOLD}│${RESET}\n`
    const status = `${DIM}● ${busy ? '工作中' : '就绪'} · session ${options.session} · ${turns} turns${RESET}`
    const cmds = `${DIM}/help /clear /exit${RESET}`
    const statusFill = Math.max(1, inner - width(status) - width(cmds))
    out += `${GOLD}│${RESET} ${status}${' '.repeat(statusFill)}${cmds} ${GOLD}│${RESET}\n`
    out += `${GOLD}└${'─'.repeat(cols - 2)}┘${RESET}`
    stdout.write(out)
  }

  push(`${DIM}输入消息后回车发送。/help 查看命令，/exit 退出。${RESET}`)
  if (!stdin.isTTY) {
    draw()
    stdin.setEncoding('utf8')
    for await (const chunk of stdin) {
      for (const ch of String(chunk)) {
        if (ch === '\n' || ch === '\r') {
          const task = input.trim()
          input = ''
          if (task === '/exit' || task === '/quit') return
          if (task === '/clear') { history.length = 0; draw(); continue }
          push(`${GOLD}▍YOU${RESET} ${task}`)
          busy = true; draw()
          const lines = await options.onLine(task)
          busy = false
          turns += 1
          push(`${GOLD}◆ ${APP_MARK}${RESET}`, GOLD)
          for (const line of lines) push(line)
          draw()
        } else if (ch === '\x7f') {
          input = input.slice(0, -1)
          draw()
        } else if (ch >= ' ') {
          input += ch
          draw()
        }
      }
    }
    return
  }

  stdin.setRawMode(true)
  stdin.resume()
  stdout.write(ALT_ON + HIDE_CURSOR)
  const onKey = (key: Buffer) => {
    const ch = key.toString('utf8')
    if (ch === '\x03') { cleanup(); process.exit(0) }
  }
  const cleanup = () => {
    stdin.removeListener('data', onData)
    if (stdin.isTTY) stdin.setRawMode(false)
    stdout.write(SHOW_CURSOR + ALT_OFF)
  }
  const onData = async (raw: Buffer) => {
    const ch = raw.toString('utf8')
    if (ch === '\x03') { cleanup(); process.exit(0); return }
    if (ch === '\r' || ch === '\n') {
      const task = input.trim()
      input = ''
      if (task === '/exit' || task === '/quit') { cleanup(); return }
      if (task === '/clear') { history.length = 0; draw(); return }
      if (task === '/help') {
        push(`${DIM}/help /clear /exit · Ctrl-C 中断${RESET}`); draw(); return
      }
      if (!task) { draw(); return }
      stdin.removeListener('data', onData)
      push(`${GOLD}▍YOU${RESET} ${task}`)
      busy = true; draw()
      try {
        const lines = await options.onLine(task)
        busy = false
        turns += 1
        push(`${GOLD}◆ ${APP_MARK}${RESET}`, GOLD)
        for (const line of lines) push(line)
      } catch (error: unknown) {
        busy = false
        push(`${DIM}${APP_NAME}: ${error instanceof Error ? error.message : String(error)}${RESET}`)
      }
      draw()
      stdin.on('data', onData)
      return
    }
    if (ch === '\x7f') { input = input.slice(0, -1); draw(); return }
    if (ch >= ' ') { input += ch; draw() }
  }
  stdin.on('data', onKey)
  stdin.on('data', onData)
  draw()
}
