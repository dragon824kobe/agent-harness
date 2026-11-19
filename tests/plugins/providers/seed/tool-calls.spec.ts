import assert from 'node:assert/strict'
import { createServer, type ServerResponse } from 'node:http'
import test from 'node:test'
import {
  collectToolCalls,
  normalizeFrames,
  SeedProvider,
  toWireMessages,
  type ChatMessage,
} from '../../../../src/plugins/providers/seed/index.ts'

void test('流式工具调用按 index 拼接参数片段', () => {
  const calls = collectToolCalls([
    { tool_calls: [{ index: 0, id: 'c1', function: { name: 'websearch', arguments: '{"query":' } }] },
    { tool_calls: [{ index: 0, function: { arguments: '"湛江"}' } }] },
  ])
  assert.deepEqual(calls, [{ id: 'c1', name: 'websearch', arguments: '{"query":"湛江"}' }])
})

void test('同一步的多个工具调用保持顺序', () => {
  const calls = collectToolCalls([
    { tool_calls: [{ index: 1, id: 'c2', function: { name: 'weather', arguments: '{}' } }] },
    { tool_calls: [{ index: 0, id: 'c1', function: { name: 'websearch', arguments: '{}' } }] },
  ])
  assert.deepEqual(calls.map((call) => call.id), ['c1', 'c2'])
})

void test('缺少 id 时补出稳定标识', () => {
  const calls = collectToolCalls([{ tool_calls: [{ index: 2, function: { name: 'x', arguments: '' } }] }])
  assert.equal(calls[0].id, 'call_2')
})

void test('正文与工具调用在同一轮共存', () => {
  const turn = normalizeFrames([
    { content: '我查一下' },
    { tool_calls: [{ index: 0, id: 'c1', function: { name: 'weather', arguments: '{}' } }] },
  ])
  assert.equal(turn.text, '我查一下')
  assert.equal(turn.toolCalls.length, 1)
})

void test('tool 消息回填 tool_call_id，assistant 消息带回 tool_calls', () => {
  const messages: ChatMessage[] = [
    { role: 'user', content: '查天气' },
    { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'weather', arguments: '{"location":"湛江"}' }] },
    { role: 'tool', content: '{"temperature":23}', toolCallId: 'c1' },
  ]
  assert.deepEqual(toWireMessages(messages), [
    { role: 'user', content: '查天气' },
    {
      role: 'assistant',
      content: '',
      tool_calls: [{ id: 'c1', type: 'function', function: { name: 'weather', arguments: '{"location":"湛江"}' } }],
    },
    { role: 'tool', content: '{"temperature":23}', tool_call_id: 'c1' },
  ])
})

async function withSse(
  frames: unknown[],
  run: (baseUrl: string) => Promise<void>,
) {
  const server = createServer((_req, res: ServerResponse) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    for (const frame of frames) res.write(`data: ${JSON.stringify(frame)}\n\n`)
    res.end('data: [DONE]\n\n')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`
  try {
    await run(baseUrl)
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

void test('流式请求按增量回调正文', async () => {
  await withSse([
    { choices: [{ delta: { content: '湛江' } }] },
    { choices: [{ delta: { content: '多云' } }] },
  ], async (baseUrl) => {
    const deltas: string[] = []
    const provider = new SeedProvider({ baseUrl, apiKey: 'fake', model: 'm' })
    const turn = await provider.chat([{ role: 'user', content: '天气' }], {
      onText: (delta) => deltas.push(delta),
    })
    assert.deepEqual(deltas, ['湛江', '多云'])
    assert.equal(turn.text, '湛江多云')
  })
})

void test('请求体携带工具声明', async () => {
  let body: Record<string, unknown> = {}
  const server = createServer((req, res) => {
    let raw = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => { raw += chunk })
    req.on('end', () => {
      body = JSON.parse(raw) as Record<string, unknown>
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`
  try {
    const provider = new SeedProvider({ baseUrl, apiKey: 'fake', model: 'm' })
    await provider.chat([{ role: 'user', content: 'x' }], {
      tools: [{ name: 'weather', description: 'd', parameters: { type: 'object' } }],
    })
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
  assert.deepEqual(body.tools, [
    { type: 'function', function: { name: 'weather', description: 'd', parameters: { type: 'object' } } },
  ])
})
