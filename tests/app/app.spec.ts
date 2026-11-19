import assert from 'node:assert/strict'
import test from 'node:test'
import { mountPreset } from '../../src/app/preset.ts'
import { parsePreset } from '../../src/core/preset/index.ts'
import { planFromPreset } from '../../src/app/runtime.ts'
import { createExecutor } from '../../src/plugins/tool-executor-native/index.ts'
import { foldText, renderTrace } from '../../src/app/tui/index.ts'

const TEMPLATE = `id: standard
name: standard
plugins:
  - id: web-search
    name: ../../src/plugins/websearch/index.ts
    config:
      provider: deepseek
      count: 10
`

void test('foldText 折叠长文本', () => {
  assert.ok(foldText('x'.repeat(100), 10).endsWith('…'))
})

void test('foldText 压缩空白与换行', () => {
  assert.equal(foldText('a\n b  c'), 'a b c')
})

void test('renderTrace 单行显示工具名与耗时', () => {
  const line = renderTrace({ name: 'web-search', args: { query: '湛江天气' }, elapsedMs: 382 })
  assert.match(line, /● web-search/)
  assert.match(line, /382 ms/)
})

void test('renderTrace 最多预览四条结果', () => {
  const trace = {
    name: 'web-search',
    args: {},
    elapsedMs: 1,
    results: ['1', '2', '3', '4', '5', '6'],
  }
  const out = renderTrace(trace)
  assert.match(out, /另有 2 条结果/)
})

void test('planFromPreset 派生后端', () => {
  const preset = parsePreset(TEMPLATE)
  const plan = planFromPreset(preset, 'src/app')
  assert.equal(plan.backend, 'deepseek')
})

void test('createExecutor 拒绝未启用工具', async () => {
  const exec = createExecutor([])
  await assert.rejects(exec.execute({ name: 'web-search', args: {} }))
})

void test('createExecutor 返回已启用工具', async () => {
  const exec = createExecutor([{ id: 'web-search', name: 'x' }])
  const out = await exec.execute({ name: 'web-search', args: { q: 'a' } }) as { name: string }
  assert.equal(out.name, 'web-search')
})

void test('createExecutor 尊重取消信号', async () => {
  const exec = createExecutor([{ id: 'web-search', name: 'x' }])
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(exec.execute({ name: 'web-search', args: {} }, controller.signal))
})
