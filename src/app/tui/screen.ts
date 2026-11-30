/** Chat-style terminal renderer: measured widths, inline markdown, caret placement. @module */
import { MASCOTS, type Mascot } from '../brand.ts'

export const ACCENT = '\x1b[38;2;77;107;254m'
export const DIM = '\x1b[38;2;138;140;152m'
export const BOLD = '\x1b[1m'
export const RESET = '\x1b[0m'

/** One escape sequence or one code point; slicing on these never splits an escape. */
const TOKEN = /\x1b\[[0-9;]*[A-Za-z]|[\s\S]/gu
const COMBINING = /^[̀-ͯ​-‏︀-️]$/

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
  let out = ''
  let used = 0
  for (const token of text.match(TOKEN) ?? []) {
    const width = tokenWidth(token)
    if (used + width > max - 1) break
    out += token
    used += width
  }
  return `${out}${RESET}…`
}

/** Keep the tail of `text`, so a long input line shows what was typed last. */
export function tail(text: string, max: number): string {
  if (max <= 0) return ''
  if (displayWidth(text) <= max) return text
  const kept: string[] = []
  let used = 0
  for (const token of (text.match(TOKEN) ?? []).reverse()) {
    const width = tokenWidth(token)
    if (used + width > max - 1) break
    kept.unshift(token)
    used += width
  }
  return `…${kept.join('')}`
}

/**
 * Hard-wrap by visible width, carrying escape sequences across line breaks.
 * Latin text breaks at the last space when that leaves a usable remainder;
 * CJK is broken anywhere because it carries no spaces.
 */
export function wrapText(text: string, max: number): string[] {
  const limit = Math.max(1, max)
  const lines: string[] = []
  for (const raw of text.split('\n')) {
    if (raw === '') {
      lines.push('')
      continue
    }
    let line: string[] = []
    let used = 0
    for (const token of raw.match(TOKEN) ?? []) {
      const width = tokenWidth(token)
      if (used + width > limit && line.length > 0) {
        const space = line.lastIndexOf(' ')
        const rest = space > 0 ? line.slice(space + 1) : []
        if (space > 0 && displayWidth(rest.join('')) <= limit / 2) {
          lines.push(line.slice(0, space).join('').replace(/ +$/, ''))
          line = rest
          used = displayWidth(line.join(''))
        } else {
          lines.push(line.join('').replace(/ +$/, ''))
          line = []
          used = 0
        }
      }
      line.push(token)
      used += width
    }
    lines.push(line.join('').replace(/ +$/, ''))
  }
  return lines
}

/** Fit `content` into exactly `columns` display cells. */
export function fill(content: string, columns: number): string {
  const shown = truncate(content, columns)
  return shown + ' '.repeat(Math.max(0, columns - displayWidth(shown)))
}

/** Apply the inline markdown the model actually emits: headings, bullets, bold, code. */
export function styleLine(text: string): string {
  const heading = text.match(/^\s{0,3}(#{1,6})\s+(.*)$/)
  if (heading) return `${BOLD}${ACCENT}${heading[2]}${RESET}`
  if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(text)) return `${DIM}${'─'.repeat(32)}${RESET}`
  const bullet = text.match(/^(\s*)[-*]\s+(.*)$/)
  const body = bullet === null ? text : `${bullet[1]}• ${bullet[2]}`
  return body
    .replace(/\*\*([^*]+)\*\*/g, `${BOLD}$1${RESET}`)
    .replace(/`([^`]+)`/g, `${ACCENT}$1${RESET}`)
}

export interface ChatLine {
  readonly role: 'user' | 'assistant' | 'note'
  readonly text: string
}

export interface FrameState {
  readonly name: string
  readonly model: string
  readonly status: string
  readonly spinner: string
  readonly busy: boolean
  readonly progress: string
  /** Text streamed by the current turn, shown until the answer settles. */
  readonly live: string
  readonly input: string
  readonly hint: string
  /** Lines scrolled up from the newest message. */
  readonly scroll: number
  readonly history: readonly ChatLine[]
}

export interface FrameSize {
  readonly cols: number
  readonly rows: number
}

export interface Frame {
  readonly lines: readonly string[]
  /** 1-indexed terminal position of the caret. */
  readonly caret: { readonly row: number; readonly col: number }
  /** Scroll actually applied after clamping; the caller keeps its state in this range. */
  readonly scroll: number
  /** Largest useful scroll value; zero when everything already fits. */
  readonly maxScroll: number
}

/** Leading columns before the message text, and before the user's accent bar. */
/** Rows the header must leave for the two rules, the input, the hint and some talk. */
const HEADER_RESERVE = 6
const INDENT = '  '
const USER_PREFIX = `${INDENT}${ACCENT}▌${RESET} `

/** Render one message as wrapped lines; the user gets an accent bar, the agent plain text. */
function messageLines(line: ChatLine, width: number): string[] {
  const text = line.role === 'assistant' ? line.text.split('\n').map(styleLine).join('\n') : line.text
  if (line.role === 'user') {
    const hanging = INDENT + INDENT
    return wrapText(text, width - 4).map((part, i) => `${i === 0 ? USER_PREFIX : hanging}${part}`)
  }
  const styled = line.role === 'note' ? `${DIM}${text}${RESET}` : text
  return wrapText(styled, width - 2).map((part) => `${INDENT}${part}`)
}

/**
 * Header block: the mascot on the left, the name and status aligned to its eyes.
 * The largest drawing that fits both the width and the height budget wins; when
 * none fits, the header falls back to a single line of text.
 */
function header(state: FrameState, cols: number, rows: number): string[] {
  const name = `${BOLD}${ACCENT}${state.name}${RESET}`
  const full = `${name}${DIM} · ${state.model}${RESET}`
  const right = state.busy
    ? `${ACCENT}${state.spinner}${RESET} ${DIM}${truncate(state.progress, 24)}${RESET}`
    : `${ACCENT}●${RESET} ${DIM}${state.status}${RESET}`

  /** Name and status on one row; the model is dropped before the status is. */
  const caption = (lead: string, room: number) => {
    const both = room - displayWidth(lead) - displayWidth(right)
    if (both >= 1) return `${lead}${' '.repeat(both)}${right}`
    const status = room - displayWidth(name) - displayWidth(right)
    return status >= 1 ? `${name}${' '.repeat(status)}${right}` : lead
  }

  const plain = () => [fill(`${INDENT}${caption(full, cols - 2)}`, cols)]

  const beside = (mascot: Mascot, budget: number) => {
    const { art, width } = mascot
    const drawn = (raw: string) =>
      `${ACCENT}${raw}${' '.repeat(Math.max(0, width - displayWidth(raw)))}${RESET}`
    const gap = cols - (width + 2) - displayWidth(full) - displayWidth(right) - 1

    // Preferred: the name sits beside the drawing, level with the eyes.
    if (gap >= 1 && art.length + budget <= rows) {
      const at = Math.floor(art.length / 2)
      return art.map((raw, index) => {
        if (index !== at) return fill(drawn(raw), cols)
        const room = cols - (width + 2)
        return fill(`${drawn(raw)}  ${caption(full, room)}`, cols)
      })
    }

    // Otherwise the drawing keeps its full size and the name goes underneath.
    if (width + 2 <= cols && art.length + budget + 1 <= rows) {
      return [
        ...art.map((raw) => fill(drawn(raw), cols)),
        fill(`${INDENT}${caption(full, cols - 2)}`, cols),
      ]
    }
    return undefined
  }

  // Keep at least this many rows for rules, input, hint and a little conversation.
  for (const mascot of MASCOTS) {
    const rendered = beside(mascot, HEADER_RESERVE)
    if (rendered !== undefined) return rendered
  }
  return plain()
}

function inputRow(state: FrameState, cols: number): { text: string; caret: number } {
  const room = cols - 4
  if (state.input === '') {
    return { text: `${INDENT}${ACCENT}›${RESET} ${DIM}${truncate(state.hint, room)}${RESET}`, caret: 5 }
  }
  const caret = 5 + Math.min(displayWidth(state.input), room)
  return { text: `${INDENT}${ACCENT}›${RESET} ${tail(state.input, room)}`, caret }
}

function hintRow(busy: boolean, scroll: number, cols: number): string {
  const text = busy
    ? `${DIM}生成中… · 滚轮翻看 · Ctrl-C 中断${RESET}`
    : scroll > 0
      ? `${DIM}↑ 已上翻 ${scroll} 行 · 滚轮或 End 回到底部${RESET}`
      : `${DIM}Enter 发送 · 滚轮/PgUp 翻看 · /help 命令 · /exit 退出${RESET}`
  return fill(`${INDENT}${INDENT}${truncate(text, cols - 4)}`, cols)
}

/**
 * Render one frame. Every line measures exactly `cols` cells, so the layout stays
 * aligned whatever the terminal width, the language of the text or its length.
 */
export function renderChat(state: FrameState, size: FrameSize): Frame {
  const cols = Math.max(20, Math.trunc(size.cols))
  const rows = Math.max(8, Math.trunc(size.rows))
  const width = cols - 4
  const head = header(state, cols, rows)
  // Two rules, the input row and the hint row surround the scrolling body.
  const bodyRows = Math.max(1, rows - head.length - 4)

  const body: string[] = []
  for (const line of state.history) body.push(...messageLines(line, width))
  if (state.live !== '') body.push(...messageLines({ role: 'assistant', text: state.live }, width))

  const maxScroll = Math.max(0, body.length - bodyRows)
  const scroll = Math.min(Math.max(0, state.scroll), maxScroll)
  const from = Math.max(0, body.length - bodyRows - scroll)
  const visible = body.slice(from, from + bodyRows)

  // A thin scrollbar appears only while the conversation overflows the window.
  const bar = maxScroll > 0
  const bodyWidth = bar ? cols - 1 : cols
  const thumb = bar ? thumbRange(bodyRows, body.length, from) : undefined
  const cell = (index: number) => {
    if (thumb === undefined) return ''
    const on = index >= thumb.start && index < thumb.start + thumb.size
    return on ? `${ACCENT}█${RESET}` : `${DIM}│${RESET}`
  }

  const input = inputRow(state, cols)
  const lines: string[] = [
    ...head,
    fill(`${DIM}${'─'.repeat(cols)}${RESET}`, cols),
  ]
  for (let i = 0; i < bodyRows; i += 1) {
    const line = visible[i]
    lines.push((line === undefined ? ' '.repeat(bodyWidth) : fill(line, bodyWidth)) + cell(i))
  }
  lines.push(fill(`${DIM}${'─'.repeat(cols)}${RESET}`, cols))
  lines.push(fill(input.text, cols))
  lines.push(hintRow(state.busy, scroll, cols))

  // The caret stays visible while the answer streams, so typing never feels blind.
  return {
    lines,
    caret: { row: rows - 1, col: Math.min(input.caret, cols - 1) },
    scroll,
    maxScroll,
  }
}

/** Thumb geometry for a scrollbar `rows` tall, showing `rows` of `total`. */
function thumbRange(rows: number, total: number, from: number) {
  const size = Math.max(1, Math.min(rows, Math.round((rows * rows) / Math.max(total, 1))))
  const travel = rows - size
  const scrollable = Math.max(1, total - rows)
  return { size, start: Math.round((from / scrollable) * travel) }
}
