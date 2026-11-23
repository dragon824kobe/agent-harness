/** ANSI frame renderer: measures visible width so every line ends on the same column. @module */

export const GOLD = '\x1b[38;2;214;163;79m'
export const DIM = '\x1b[38;2;125;125;125m'
export const BOLD = '\x1b[1m'
export const RESET = '\x1b[0m'

/** One escape sequence or one code point; slicing on these never splits an escape. */
const TOKEN = /\x1b\[[0-9;]*[A-Za-z]|[\s\S]/gu

const COMBINING = /^[̀-ͯ​-‏⃐-⃿︀-️]$/

/** Code points a terminal draws two cells wide: East Asian wide forms, Hangul and emoji. */
function isWide(code: number): boolean {
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0x303e) ||
    (code >= 0x3041 && code <= 0x33ff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0xa000 && code <= 0xa4cf) ||
    (code >= 0xa960 && code <= 0xa97f) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe10 && code <= 0xfe19) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1f64f) ||
    (code >= 0x1f900 && code <= 0x1f9ff) ||
    (code >= 0x20000 && code <= 0x3fffd)
  )
}

function tokenWidth(token: string): number {
  if (token.startsWith('\x1b[')) return 0
  if (COMBINING.test(token)) return 0
  return isWide(token.codePointAt(0) ?? 0) ? 2 : 1
}

/** Visible columns of `text`: escape sequences and combining marks take none. */
export function displayWidth(text: string): number {
  let n = 0
  for (const token of text.match(TOKEN) ?? []) n += tokenWidth(token)
  return n
}

/** Keep the head of `text`, marking the cut with an ellipsis. */
export function truncate(text: string, max: number): string {
  if (max <= 0) return ''
  if (displayWidth(text) <= max) return text
  const budget = max - 1
  let out = ''
  let used = 0
  for (const token of text.match(TOKEN) ?? []) {
    const width = tokenWidth(token)
    if (used + width > budget) break
    out += token
    used += width
  }
  return `${out}${RESET}…`
}

/** Keep the tail of `text`, so a long input line shows what was typed last. */
export function tail(text: string, max: number): string {
  if (max <= 0) return ''
  if (displayWidth(text) <= max) return text
  const budget = max - 1
  const kept: string[] = []
  let used = 0
  for (const token of (text.match(TOKEN) ?? []).reverse()) {
    const width = tokenWidth(token)
    if (used + width > budget) break
    kept.unshift(token)
    used += width
  }
  return `…${kept.join('')}`
}

/** Hard-wrap by visible width, carrying escape sequences across line breaks. */
export function wrapText(text: string, max: number): string[] {
  const limit = Math.max(1, max)
  const lines: string[] = []
  for (const raw of text.split('\n')) {
    if (raw === '') {
      lines.push('')
      continue
    }
    let line = ''
    let used = 0
    for (const token of raw.match(TOKEN) ?? []) {
      const width = tokenWidth(token)
      if (used + width > limit) {
        lines.push(line)
        line = ''
        used = 0
      }
      line += token
      used += width
    }
    lines.push(line)
  }
  return lines
}

/** Fit `content` into exactly `columns` display cells. */
export function pad(content: string, columns: number): string {
  const shown = truncate(content, columns)
  return shown + ' '.repeat(Math.max(0, columns - displayWidth(shown)))
}

export interface ScreenLine {
  readonly text: string
  readonly color?: string
}

export interface FrameState {
  readonly mark: string
  readonly profile: string
  readonly model: string
  readonly tools: number
  readonly session: string
  readonly turns: number
  readonly input: string
  readonly busy: boolean
  readonly history: readonly ScreenLine[]
}

export interface FrameSize {
  readonly cols: number
  readonly rows: number
}

/** Top border: title on the left, runtime facts on the right, rule in between. */
function borderTop(state: FrameState, cols: number): string {
  const head = `┌─${state.mark} ─`
  const meta = ` profile ${state.profile} · model ${state.model} · tools ${state.tools} `
  const plain = (text: string) => displayWidth(text)
  if (plain(head) + plain(meta) + 1 > cols) {
    if (plain(head) + 2 > cols) return `${GOLD}┌${'─'.repeat(Math.max(0, cols - 2))}┐${RESET}`
    const shown = truncate(meta, cols - plain(head) - 1)
    const fill = Math.max(0, cols - plain(head) - plain(shown) - 1)
    return `${GOLD}${head}${'─'.repeat(fill)}${RESET}${DIM}${shown}${RESET}${GOLD}┐${RESET}`
  }
  return `${GOLD}${head}${'─'.repeat(cols - plain(head) - plain(meta) - 1)}${RESET}${DIM}${meta}${RESET}${GOLD}┐${RESET}`
}

/** Status row: state on the left, key hints on the right when they still fit. */
function statusRow(state: FrameState, inner: number): string {
  const left = `${DIM}● ${state.busy ? '工作中' : '就绪'} · session ${state.session} · ${state.turns} turns${RESET}`
  const right = `${DIM}/help /clear /exit${RESET}`
  const gap = inner - displayWidth(left) - displayWidth(right)
  return gap < 1 ? left : `${left}${' '.repeat(gap)}${right}`
}

function promptRow(state: FrameState, inner: number): string {
  if (state.busy) return `${DIM}思考中…${RESET}`
  return `${GOLD}›${RESET} ${tail(state.input, inner - 2)}`
}

/**
 * Render one full frame. Every line measures exactly `cols` cells, so the border
 * stays closed whatever the terminal width, the language of the text, or the
 * length of the input.
 */
export function renderFrame(state: FrameState, size: FrameSize): string {
  const cols = Math.max(12, Math.trunc(size.cols))
  const rows = Math.max(6, Math.trunc(size.rows))
  const inner = cols - 4
  const bodyRows = rows - 5

  const body = state.history.flatMap((line) =>
    wrapText(line.text, inner).map((text) => `${line.color ?? ''}${text}`))
  const visible = body.slice(Math.max(0, body.length - bodyRows))

  const out: string[] = [borderTop(state, cols)]
  for (const content of visible) out.push(`${GOLD}│${RESET} ${pad(content, inner)} ${GOLD}│${RESET}`)
  for (let i = visible.length; i < bodyRows; i += 1) {
    out.push(`${GOLD}│${' '.repeat(inner + 2)}│${RESET}`)
  }
  out.push(`${GOLD}├${'─'.repeat(cols - 2)}┤${RESET}`)
  out.push(`${GOLD}│${RESET} ${pad(promptRow(state, inner), inner)} ${GOLD}│${RESET}`)
  out.push(`${GOLD}│${RESET} ${pad(statusRow(state, inner), inner)} ${GOLD}│${RESET}`)
  out.push(`${GOLD}└${'─'.repeat(cols - 2)}┘${RESET}`)
  return out.join('\n')
}
