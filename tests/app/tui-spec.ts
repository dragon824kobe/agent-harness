import assert from 'node:assert/strict'
import test from 'node:test'
import {
  displayWidth,
  fill,
  renderChat,
  styleLine,
  tail,
  truncate,
  wrapText,
  type FrameState,
} from '../../src/app/tui/screen.ts'
import { measure, wheelStep } from '../../src/app/tui/shell.ts'
import { MASCOTS, type Mascot } from '../../src/app/brand.ts'
import { stripAnsi } from './helpers.ts'

const state = (over: Partial<FrameState> = {}): FrameState => ({
  name: 'daodaodragon',
  model: 'deepseek-chat',
  status: '就绪',
  spinner: '⠋',
  busy: false,
  progress: '',
  live: '',
  input: '',
  hint: '输入消息…',
  scroll: 0,
  history: [],
  ...over,
})

const widths = (frame: { lines: readonly string[] }) => frame.lines.map(displayWidth)

void test('displayWidth 忽略颜色码，只量可见字符', () => {
  assert.equal(displayWidth('\x1b[38;2;77;107;254mDAODAODRAGON\x1b[0m'), 12)
  assert.equal(displayWidth('\x1b[1m\x1b[0m'), 0)
})

void test('displayWidth 把全角、韩文与 emoji 记为两列', () => {
  assert.equal(displayWidth('中文'), 4)
  assert.equal(displayWidth('（注）'), 6)
  assert.equal(displayWidth('한국'), 4)
  assert.equal(displayWidth('😀'), 2)
  assert.equal(displayWidth('·'), 1)
})

void test('truncate 与 tail 不撕裂颜色码', () => {
  const cut = truncate('\x1b[31m中文字符串测试\x1b[0m', 7)
  assert.equal(displayWidth(cut), 7)
  assert.ok(cut.endsWith('…'))
  assert.ok(tail('abcdefghij', 5).endsWith('ghij'))
})

void test('wrapText 优先在空格处断行，避免把英文单词拆开', () => {
  const lines = wrapText('search the web and read the page', 12)
  assert.ok(lines.every((line) => displayWidth(line) <= 12))
  assert.ok(lines.every((line) => !line.startsWith(' ')))
  assert.equal(lines.join(' ').replace(/\s+/g, ' '), 'search the web and read the page')
})

void test('wrapText 对中文按列硬折，并保留空行', () => {
  const lines = wrapText('中文按列折行', 4)
  assert.deepEqual(lines.map(displayWidth), [4, 4, 4])
  assert.deepEqual(wrapText('a\n\nb', 10), ['a', '', 'b'])
})

void test('styleLine 渲染标题、列表、粗体与行内代码', () => {
  assert.ok(styleLine('## 本周进展').includes('\x1b[1m'))
  assert.ok(styleLine('## 本周进展').includes('本周进展'))
  assert.ok(!styleLine('## 本周进展').includes('#'))
  assert.equal(stripAnsi(styleLine('- 一条要点')), '• 一条要点')
  assert.equal(stripAnsi(styleLine('这是 **重点** 内容')), '这是 重点 内容')
  assert.ok(styleLine('这是 **重点** 内容').includes('\x1b[1m'))
  assert.ok(styleLine('用 `websearch` 查询').includes('\x1b[38;2;77;107;254m'))
})

void test('fill 补齐到固定列宽', () => {
  assert.equal(displayWidth(fill('中文', 10)), 10)
  assert.equal(displayWidth(fill('中文字符串', 4)), 4)
})

void test('每行都恰好等于终端宽度', () => {
  for (const cols of [24, 40, 72, 96]) {
    const frame = renderChat(state({
      history: [
        { role: 'user', text: '你好，这是一条很长的中文消息，用于测试自动换行是否与边框对齐。' },
        { role: 'assistant', text: '## 标题\n- 一条要点\n一段包含 `代码` 与 **粗体** 的说明文字。' },
      ],
    }), { cols, rows: 24 })
    assert.deepEqual([...new Set(widths(frame))], [cols], `cols=${cols}`)
    assert.equal(frame.lines.length, 24, `rows for cols=${cols}`)
  }
})

void test('光标落在输入行文本之后', () => {
  const empty = renderChat(state(), { cols: 60, rows: 20 })
  assert.deepEqual(empty.caret, { row: 19, col: 5 })
  const typed = renderChat(state({ input: '你好ab' }), { cols: 60, rows: 20 })
  assert.deepEqual(typed.caret, { row: 19, col: 11 })
})

void test('超长输入显示末尾，光标停在右边界内', () => {
  const frame = renderChat(state({ input: '很长'.repeat(40) }), { cols: 40, rows: 20 })
  assert.ok(frame.caret.col <= 39)
  assert.ok(stripAnsi(frame.lines.at(-2) ?? '').includes('很长'))
})

void test('输入行空时显示占位提示', () => {
  const frame = renderChat(state(), { cols: 60, rows: 20 })
  assert.ok(stripAnsi(frame.lines.at(-2) ?? '').includes('输入消息…'))
})

void test('忙碌时显示转圈与进度，空闲时显示状态', () => {
  const head = (frame: { lines: readonly string[] }) => stripAnsi(frame.lines.join('\n'))
  const busy = renderChat(state({ busy: true, spinner: '⠹', progress: 'websearch · 243 ms' }), {
    cols: 70,
    rows: 20,
  })
  assert.ok(head(busy).includes('⠹ websearch'))
  const idle = renderChat(state({ status: '就绪 · 2 轮' }), { cols: 70, rows: 20 })
  assert.ok(head(idle).includes('就绪 · 2 轮'))
})

void test('吉祥物档位由大到小，每行都左右对称', () => {
  const [big, small] = MASCOTS as [Mascot, Mascot]
  assert.ok(big.art.length > small.art.length)
  assert.ok(big.width > small.width)
  for (const mascot of MASCOTS) {
    for (const line of mascot.art) {
      assert.ok(displayWidth(line) <= mascot.width)
      const padded = line + ' '.repeat(mascot.width - displayWidth(line))
      assert.equal(padded, [...padded].reverse().join(''), `不对称: ${line}`)
    }
  }
})

void test('宽高都够时画完整巨龙', () => {
  const big = MASCOTS[0] as Mascot
  const frame = renderChat(state(), { cols: 90, rows: big.art.length + 10 })
  const art = frame.lines.slice(0, big.art.length).map(stripAnsi)
  // 顶部双角与翼尖，中段躯干，底部云纹
  assert.ok(art[0]?.includes('█'))
  assert.ok(art.some((line) => line.includes('████')))
  assert.ok(art.at(-1)?.includes('▀'))
  // 躯干位于中线，三档都有竖直的身体
  const middle = art[Math.floor(art.length / 2)] ?? ''
  assert.ok(middle.trim().length > 0)
  assert.deepEqual([...new Set(widths(frame))], [90])
  const nameLine = frame.lines.findIndex((line) => stripAnsi(line).includes('daodaodragon'))
  assert.ok(nameLine > 0)
})

void test('巨龙放不下同行时名字落到龙身下方', () => {
  const big = MASCOTS[0] as Mascot
  const frame = renderChat(state(), { cols: 80, rows: big.art.length + 8 })
  const art = frame.lines.slice(0, big.art.length).map(stripAnsi)
  assert.ok(art.every((line) => !line.includes('daodaodragon')))
  const after = frame.lines.slice(big.art.length, big.art.length + 3).map(stripAnsi).join('\n')
  assert.ok(after.includes('daodaodragon'))
})

void test('终端够宽时小档与名字同行', () => {
  const small = MASCOTS[2] as Mascot
  const frame = renderChat(state(), { cols: 80, rows: small.art.length + 8 })
  const art = frame.lines.slice(0, small.art.length).map(stripAnsi)
  assert.ok(art.some((line) => line.includes('daodaodragon')))
})

void test('高度不够时退回中档', () => {
  const mid = MASCOTS[1] as Mascot
  const rows = mid.art.length + 6
  const frame = renderChat(state(), { cols: 80, rows })
  const art = frame.lines.slice(0, mid.art.length).map(stripAnsi)
  assert.ok(art.some((line) => line.includes('█')))
  assert.deepEqual([...new Set(widths(frame))], [80])
  assert.equal(frame.lines.length, rows)
})

void test('高度不够时收起吉祥物，保留名字与状态', () => {
  // 最小档 5 行 + 预算 6 行 = 11 行；10 行的窗口连它都放不下
  const size = { cols: 80, rows: 10 }
  const frame = renderChat(state(), size)
  const text = stripAnsi(frame.lines.join('\n'))
  assert.ok(!text.includes('███'))
  assert.ok(!text.includes('▄▄'))
  assert.ok(text.includes('daodaodragon'))
  assert.deepEqual([...new Set(widths(frame))], [size.cols])
  assert.equal(frame.lines.length, size.rows)
})

void test('窄终端把名字放在吉祥物下方，状态让位给名字而不是被截掉', () => {
  const frame = renderChat(state({ status: '就绪 · 3 轮' }), { cols: 34, rows: 20 })
  const text = stripAnsi(frame.lines.join('\n'))
  assert.ok(text.includes('██'))
  assert.ok(text.includes('daodaodragon'))
  assert.ok(text.includes('就绪 · 3 轮'))
  // 放不下完整「名字 · 模型」时先丢模型
  assert.ok(!text.includes('deepseek-chat'))
  assert.deepEqual([...new Set(widths(frame))], [34])
})

void test('流式文本实时出现在正文中', () => {
  const frame = renderChat(state({ busy: true, live: '正在整理答案…' }), { cols: 70, rows: 20 })
  assert.ok(stripAnsi(frame.lines.join('\n')).includes('正在整理答案…'))
})

void test('历史超出可视高度时只显示尾部', () => {
  const history = Array.from({ length: 40 }, (_, i) => ({ role: 'assistant' as const, text: `第 ${i} 行` }))
  const frame = renderChat(state({ history }), { cols: 40, rows: 12 })
  assert.equal(frame.lines.length, 12)
  assert.ok(frame.lines.join('\n').includes('第 39 行'))
  assert.ok(!frame.lines.join('\n').includes('第 0 行'))
})

void test('scroll 上翻后显示更早的内容', () => {
  const history = Array.from({ length: 40 }, (_, i) => ({ role: 'assistant' as const, text: `第 ${i} 行` }))
  const frame = renderChat(state({ history, scroll: 10 }), { cols: 40, rows: 12 })
  assert.equal(frame.lines.length, 12)
  assert.ok(!frame.lines.join('\n').includes('第 39 行'))
  assert.ok(frame.lines.join('\n').includes('第 29 行'))
})

void test('用户消息带色条，续行与正文对齐', () => {
  const frame = renderChat(state({ history: [{ role: 'user', text: '第一行\n第二行' }] }), {
    cols: 40,
    rows: 12,
  })
  // 标题高度随吉祥物变化，按内容定位而不是写死行号
  const start = frame.lines.findIndex((line) => stripAnsi(line).includes('▌ 第一行'))
  assert.ok(start >= 0)
  const body = frame.lines.slice(start, start + 2).map((line) => stripAnsi(line).trimEnd())
  assert.equal(body[0], '  ▌ 第一行')
  assert.equal(body[1], '    第二行')
  assert.ok(frame.lines.slice(start, start + 2).every((line) => displayWidth(line) === 40))
})

void test('窄终端仍然闭合且不溢出', () => {
  const frame = renderChat(state({ history: [{ role: 'assistant', text: '（Ａ）한국😀中文' }] }), {
    cols: 24,
    rows: 10,
  })
  assert.deepEqual([...new Set(widths(frame))], [24])
})

void test('measure 预留一列并夹紧范围', () => {
  assert.deepEqual(measure(undefined, undefined), { cols: 89, rows: 30 })
  assert.deepEqual(measure(200, 50), { cols: 96, rows: 50 })
  assert.deepEqual(measure(40, 20), { cols: 39, rows: 20 })
  assert.deepEqual(measure(4, 2), { cols: 24, rows: 8 })
})

void test('滚轮码只认竖直方向', () => {
  assert.equal(wheelStep(64), 3)
  assert.equal(wheelStep(65), -3)
  // 修饰键（Shift/Alt/Ctrl）不影响方向
  assert.equal(wheelStep(64 + 4), 3)
  assert.equal(wheelStep(65 + 16), -3)
  // 横向滚轮、普通点击、拖拽都不滚动
  for (const code of [66, 67, 0, 1, 2, 32, 35]) assert.equal(wheelStep(code), undefined)
})

void test('滚动值被夹在有效范围内并回报', () => {
  const history = Array.from({ length: 60 }, (_, i) => ({ role: 'assistant' as const, text: `第 ${i} 行` }))
  const bottom = renderChat(state({ history }), { cols: 40, rows: 14 })
  assert.equal(bottom.scroll, 0)
  assert.ok(bottom.maxScroll > 0)

  const top = renderChat(state({ history, scroll: 10_000 }), { cols: 40, rows: 14 })
  assert.equal(top.scroll, top.maxScroll)

  const negative = renderChat(state({ history, scroll: -5 }), { cols: 40, rows: 14 })
  assert.equal(negative.scroll, 0)
})

void test('内容溢满时出现滚动条，放得下时不出现', () => {
  const long = Array.from({ length: 60 }, (_, i) => ({ role: 'assistant' as const, text: `第 ${i} 行` }))
  const overflowing = renderChat(state({ history: long }), { cols: 40, rows: 14 })
  assert.ok(overflowing.lines.some((line) => line.includes('█\x1b[0m')))
  assert.deepEqual([...new Set(widths(overflowing))], [40])

  const fitting = renderChat(state({ history: [{ role: 'assistant', text: '一行' }] }), {
    cols: 40,
    rows: 14,
  })
  assert.ok(!fitting.lines.join('\n').includes('\x1b[38;2;138;140;152m│'))
})

void test('滚动条滑块随上翻位置移动', () => {
  const history = Array.from({ length: 60 }, (_, i) => ({ role: 'assistant' as const, text: `第 ${i} 行` }))
  const thumbRow = (scroll: number) => {
    const frame = renderChat(state({ history, scroll }), { cols: 40, rows: 16 })
    const index = frame.lines.findIndex((line) => line.endsWith('\x1b[38;2;77;107;254m█\x1b[0m'))
    return index
  }
  const atBottom = thumbRow(0)
  const atTop = thumbRow(10_000)
  assert.ok(atTop < atBottom, `上翻后滑块应上移：top=${atTop} bottom=${atBottom}`)
})
