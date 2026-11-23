import assert from 'node:assert/strict'
import test from 'node:test'
import { runAgent, type ToolRecord } from '../../src/app/agent.ts'
import type { ChatMessage, SeedTurn } from '../../src/plugins/providers/seed/index.ts'

type Turn = Partial<SeedTurn> & { text: string }

/** Scripted model: replays one turn per request and records what it received. */
function scripted(turns: Turn[], seen: ChatMessage[][] = []) {
  return async (messages: readonly ChatMessage[]): Promise<SeedTurn> => {
    seen.push([...messages])
    const turn = turns.shift()
    if (turn === undefined) throw new Error('unexpected model request')
    return { reasoning: '', toolCalls: [], ...turn }
  }
}

const call = (id: string, name: string, args: unknown) => ({
  id,
  name,
  arguments: JSON.stringify(args),
})

void test('模型直接回答时不执行工具', async () => {
  const seen: ChatMessage[][] = []
  const result = await runAgent('你好', {
    chat: scripted([{ text: '你好，有什么需要？' }], seen),
    execute: async () => assert.fail('不应执行工具'),
  })
  assert.equal(result.answer, '你好，有什么需要？')
  assert.equal(result.steps, 1)
  assert.equal(seen[0].at(-1)?.content, '你好')
})

void test('工具结果回填后模型给出最终答案', async () => {
  const seen: ChatMessage[][] = []
  const result = await runAgent('湛江天气', {
    chat: scripted([
      { text: '', toolCalls: [call('c1', 'weather', { location: '湛江' })] },
      { text: '湛江 23°C 多云' },
    ], seen),
    execute: async (c) => ({ location: c.args.location, temperature: 23 }),
  })
  assert.equal(result.answer, '湛江 23°C 多云')
  assert.equal(result.steps, 2)
  const toolMessage = seen[1].find((message) => message.role === 'tool')
  assert.equal(toolMessage?.toolCallId, 'c1')
  assert.match(toolMessage?.content ?? '', /湛江/)
})

void test('同一步的多个工具调用逐个执行', async () => {
  const names: string[] = []
  const result = await runAgent('对比', {
    chat: scripted([
      { text: '', toolCalls: [call('c1', 'weather', {}), call('c2', 'websearch', { query: 'x' })] },
      { text: '完成' },
    ]),
    execute: async (c) => {
      names.push(c.name)
      return { ok: true }
    },
  })
  assert.deepEqual(names, ['weather', 'websearch'])
  assert.equal(result.answer, '完成')
})

void test('工具失败作为观察交给模型，不中断循环', async () => {
  const records: ToolRecord[] = []
  const result = await runAgent('查', {
    chat: scripted([
      { text: '', toolCalls: [call('c1', 'websearch', { query: 'x' })] },
      { text: '搜索不可用' },
    ]),
    execute: async () => {
      throw new TypeError('websearch requires a non-empty query')
    },
    onTool: (record) => records.push(record),
  })
  assert.equal(result.answer, '搜索不可用')
  assert.match(String((records[0].result as { error: string }).error), /non-empty query/)
})

void test('参数不是 JSON 对象时记录错误', async () => {
  const records: ToolRecord[] = []
  await runAgent('查', {
    chat: scripted([
      { text: '', toolCalls: [{ id: 'c1', name: 'websearch', arguments: 'not json' }] },
      { text: '结束' },
    ]),
    execute: async () => assert.fail('不应执行'),
    onTool: (record) => records.push(record),
  })
  assert.match(String((records[0].result as { error: string }).error), /JSON/)
})

void test('超过步数上限时用最后一轮无工具请求收尾', async () => {
  const toolsGiven: unknown[] = []
  const seen: ChatMessage[][] = []
  const chat = scripted([
    { text: '', toolCalls: [call('c1', 'websearch', { query: 'a' })] },
    { text: '', toolCalls: [call('c2', 'websearch', { query: 'b' })] },
    { text: '仅根据已获得的结果作答。' },
  ], seen)
  const result = await runAgent('循环', {
    maxSteps: 2,
    chat: (messages, tools) => {
      toolsGiven.push(tools.length)
      return chat(messages)
    },
    tools: [{ name: 'websearch', description: '', parameters: {} }],
    execute: async () => ({ ok: true }),
  })
  assert.equal(result.answer, '仅根据已获得的结果作答。')
  assert.deepEqual(toolsGiven, [1, 1, 0])
  assert.match(seen.at(-1)?.at(-1)?.content ?? '', /预算已用尽/)
})

void test('history 作为后续轮次的上下文', async () => {
  const seen: ChatMessage[][] = []
  const first = await runAgent('第一问', {
    chat: scripted([{ text: '第一答' }], seen),
    execute: async () => ({ ok: true }),
  })
  await runAgent('第二问', {
    chat: scripted([{ text: '第二答' }], seen),
    execute: async () => ({ ok: true }),
    history: first.messages,
  })
  assert.deepEqual(seen[1].map((message) => message.content), ['第一问', '第一答', '第二问'])
})

void test('取消信号传入模型请求', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(runAgent('取消', {
    chat: async (_messages, _tools, signal) => {
      signal?.throwIfAborted()
      return { text: '', reasoning: '', toolCalls: [] }
    },
    execute: async () => ({ ok: true }),
    signal: controller.signal,
  }), /abort/i)
})

void test('工具超时按错误观察处理', async () => {
  const result = await runAgent('超时', {
    chat: scripted([
      { text: '', toolCalls: [call('c1', 'websearch', { query: 'x' })] },
      { text: '工具超时' },
    ]),
    execute: async () => {
      throw new Error('timed out after 200 ms')
    },
  })
  assert.equal(result.answer, '工具超时')
  assert.equal(result.messages.at(-2)?.role, 'tool')
})
