import assert from 'node:assert/strict'
import test from 'node:test'
import {
  displayWidth,
  pad,
  renderFrame,
  tail,
  truncate,
  wrapText,
  type FrameState,
} from '../../src/app/tui/screen.ts'
import { measure } from '../../src/app/tui/shell.ts'

const ESCAPES = /\x1b\[[0-9;]*[A-Za-z]/g

const state = (over: Partial<FrameState> = {}): FrameState => ({
  titles: ['D A O D A O D R A G O N', 'DAODAODRAGON'],
  mark: 'DAODAODRAGON',
  profile: 'cli',
  model: 'deepseek-chat',
  tools: 3,
  session: '2026-11-23',
  turns: 2,
  input: '',
  hint: '输入消息，Enter 发送，/help 查看命令',
  busy: false,
  history: [],
  ...over,
})

/** Render and report the visible width of every line. */
function lineWidths(text: string): number[] {
  return text.split('\n').map(displayWidth)
}

/** A line that lost the tail of an escape sequence renders as stray characters. */
function hasBrokenEscape(text: string): boolean {
  const starts = (text.match(/\x1b\[/g) ?? []).length
  const complete = (text.match(ESCAPES) ?? []).length
  return starts !== complete
}

void test('displayWidth 忽略颜色码，只量可见字符', () => {
  assert.equal(displayWidth('\x1b[38;2;214;163;79mDAODAODRAGON\x1b[0m'), 12)
  assert.equal(displayWidth('\x1b[1m\x1b[0m'), 0)
})

void test('displayWidth 把全角、韩文与 emoji 记为两列', () => {
  assert.equal(displayWidth('中文'), 4)
  assert.equal(displayWidth('（注）'), 6)
  assert.equal(displayWidth('한국'), 4)
  assert.equal(displayWidth('😀'), 2)
  assert.equal(displayWidth('·'), 1)
})

void test('truncate 截断时保留颜色码完整', () => {
  const text = '\x1b[31m中文字符串测试\x1b[0m'
  const out = truncate(text, 7)
  assert.equal(displayWidth(out), 7)
  assert.ok(!hasBrokenEscape(out))
  assert.ok(out.endsWith('…'))
})

void test('tail 保留输入末尾', () => {
  const out = tail('abcdefghij', 5)
  assert.equal(displayWidth(out), 5)
  assert.ok(out.endsWith('ghij'))
})

void test('wrapText 按可见宽度换行且不撕裂颜色码', () => {
  const lines = wrapText('\x1b[31m中文abcdef\x1b[0m', 6)
  assert.deepEqual(lines.map(displayWidth), [6, 4])
  assert.ok(!hasBrokenEscape(lines.join('\n')))
})

void test('wrapText 保留空行', () => {
  assert.deepEqual(wrapText('a\n\nb', 10), ['a', '', 'b'])
})

void test('pad 补齐到固定列宽', () => {
  assert.equal(displayWidth(pad('中文', 10)), 10)
  assert.equal(displayWidth(pad('中文字符串', 4)), 4)
})

void test('不同终端宽度下每行都恰好等宽', () => {
  for (const cols of [12, 20, 40, 78, 120]) {
    const frame = renderFrame(state({
      history: [{ text: '你好，这是一条很长的中文消息，用于测试自动换行是否与边框对齐。' }],
    }), { cols, rows: 24 })
    const widths = new Set(lineWidths(frame))
    assert.deepEqual([...widths], [cols], `cols=${cols}`)
  }
})

void test('行数严格等于终端高度', () => {
  for (const rows of [6, 10, 30]) {
    const frame = renderFrame(state(), { cols: 40, rows })
    assert.equal(frame.split('\n').length, rows, `rows=${rows}`)
  }
})

void test('历史超过可视高度时只保留尾部', () => {
  const history = Array.from({ length: 50 }, (_, i) => ({ text: `第 ${i} 行` }))
  const frame = renderFrame(state({ history }), { cols: 40, rows: 10 })
  assert.equal(frame.split('\n').length, 10)
  assert.ok(frame.includes('第 49 行'))
  assert.ok(!frame.includes('第 0 行'))
})

void test('窄终端下丢弃右侧快捷键而不是溢出', () => {
  const narrow = renderFrame(state(), { cols: 24, rows: 10 })
  assert.deepEqual([...new Set(lineWidths(narrow))], [24])
  assert.ok(!narrow.includes('/help /clear /exit'))
  const wide = renderFrame(state(), { cols: 78, rows: 10 })
  assert.ok(wide.includes('/help /clear /exit'))
})

void test('超长输入显示末尾并保持边框', () => {
  const frame = renderFrame(state({ input: '很长的输入'.repeat(20) }), { cols: 40, rows: 10 })
  assert.deepEqual([...new Set(lineWidths(frame))], [40])
  assert.ok(frame.includes('很长的输入'))
})

void test('忙碌状态替换输入行', () => {
  const frame = renderFrame(state({ busy: true }), { cols: 40, rows: 10 })
  assert.ok(frame.includes('思考中…'))
  assert.ok(!frame.includes('›'))
})

void test('边框横线首尾闭合', () => {
  const lines = renderFrame(state(), { cols: 40, rows: 8 }).split('\n')
  assert.ok(lines[0].startsWith('\x1b[38;2;214;163;79m┌'))
  assert.ok(lines[0].endsWith('┐\x1b[0m'))
  assert.ok(lines.at(-1)?.endsWith('┘\x1b[0m'))
})

void test('全角乱码字符也不会撑破边框', () => {
  const frame = renderFrame(state({ history: [{ text: '（Ａ）한국😀中文' }] }), { cols: 30, rows: 10 })
  assert.deepEqual([...new Set(lineWidths(frame))], [30])
})

void test('标题优先用字母分隔，空间不足时退回紧凑形式', () => {
  const wide = renderFrame(state(), { cols: 78, rows: 10 })
  assert.ok(wide.includes('D A O D A O D R A G O N'))
  const narrow = renderFrame(state(), { cols: 40, rows: 10 })
  assert.ok(narrow.includes('DAODAODRAGON'))
  assert.ok(!narrow.includes('D A O'))
  assert.ok(!narrow.includes('profile'))
})

void test('空输入时显示占位提示，输入后隐藏', () => {
  const empty = renderFrame(state(), { cols: 60, rows: 10 })
  assert.ok(empty.includes('输入消息，Enter 发送，/help 查看命令'))
  const typed = renderFrame(state({ input: '你好' }), { cols: 60, rows: 10 })
  assert.ok(!typed.includes('Enter 发送'))
  assert.ok(typed.includes('›\x1b[0m 你好'))
})

void test('带颜色的行闭合自己的转义序列', () => {
  const frame = renderFrame(state({ history: [{ text: '▍YOU', color: '\x1b[38;2;214;163;79m' }] }), {
    cols: 40,
    rows: 10,
  })
  assert.ok(!hasBrokenEscape(frame))
})

void test('measure 预留一列并夹紧范围', () => {
  assert.deepEqual(measure(undefined, undefined), { cols: 78, rows: 30 })
  assert.deepEqual(measure(200, 50), { cols: 78, rows: 50 })
  assert.deepEqual(measure(40, 20), { cols: 39, rows: 20 })
  assert.deepEqual(measure(4, 2), { cols: 12, rows: 6 })
})
