/** ANSI chat frame: gold bordered panel with role markers and status line. @module */

const GOLD = '\x1b[38;2;214;163;79m'
const DIM = '\x1b[38;2;120;120;120m'
const BOLD = '\x1b[1m'
const RESET = '\x1b[0m'

export interface FrameOptions {
  readonly width?: number
  readonly profile?: string
  readonly model: string
  readonly tools: number
  readonly session: string
  readonly turns: number
}

function pad(text: string, width: number): string {
  const plain = text.replace(/\x1b\[[0-9;]*m/g, '')
  return text + ' '.repeat(Math.max(0, width - plain.length))
}

/** Top border with the product name and runtime metadata. */
export function renderHeader(options: FrameOptions): string {
  const width = options.width ?? 72
  const left = `${BOLD}${GOLD}C O R I D I S${RESET}`
  const right = `profile ${options.profile ?? 'cli'} · model ${options.model} · tools ${options.tools}`
  const visible = 13 + right.length + 2
  const fill = Math.max(2, width - visible)
  return `${left}${GOLD}${'─'.repeat(fill)}${RESET} ${DIM}${right}${RESET}`
}

/** A user message with a left bar, like the reference TUI. */
export function renderUser(text: string): string {
  return `${GOLD}▍${BOLD}YOU${RESET} ${text}`
}

/** An assistant message marker. */
export function renderAssistant(): string {
  return `${GOLD}◆${BOLD}C O R I D I S${RESET}`
}

/** Bottom status line: readiness, session date and turn count. */
export function renderStatus(session: string, turns: number): string {
  return `${DIM}● 就绪 · session ${session} · ${turns} turns${RESET}`
}

/** Input prompt; commands are listed on the same line. */
export function renderPrompt(): string {
  return `${GOLD}›${RESET} 输入消息，Enter 发送，${DIM}/help 查看命令${RESET} `
}
