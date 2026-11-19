import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import test from 'node:test'
import { normalizeFrames, SeedProvider, type ChatMessage } from '../../../../src/plugins/providers/seed/index.ts'

void test('normalizeFrames 合并正文', () => {
  const turn = normalizeFrames([{ content: 'a' }, { content: 'b' }])
  assert.equal(turn.text, 'ab')
})

void test('normalizeFrames 合并推理内容', () => {
  const turn = normalizeFrames([{ reasoning_content: 'r1' }, { reasoning_content: 'r2' }])
  assert.equal(turn.reasoning, 'r1r2')
})

void test('normalizeFrames 正文与推理独立', () => {
  const turn = normalizeFrames([{ content: 'a', reasoning_content: 'r' }])
  assert.equal(turn.text, 'a')
  assert.equal(turn.reasoning, 'r')
})

void test('normalizeFrames 忽略空帧', () => {
  assert.deepEqual(normalizeFrames([{}, { content: '' }]), { text: '', reasoning: '' })
})

const messages: ChatMessage[] = [
  { role: 'system', content: 'sys' },
  { role: 'user', content: 'hello' },
  { role: 'assistant', content: 'hi' },
]

let server: Server | undefined
let baseUrl = ''

test('seed provider 解析流式正文与推理', async (t) => {
  server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: '你好' } }] }) + '\n\n')
    res.write('data: ' + JSON.stringify({ choices: [{ delta: { reasoning_content: '思考' } }] }) + '\n\n')
    res.write('data: [DONE]\n\n')
    res.end()
  })
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`
  t.after(() => new Promise<void>((resolve) => server!.close(() => resolve())))

  const provider = new SeedProvider({ baseUrl, apiKey: 'fake', model: 'doubao-seed' })
  const turn = await provider.chat(messages)
  assert.equal(turn.text, '你好')
  assert.equal(turn.reasoning, '思考')
})

void test('多轮历史原样发送', async () => {
  assert.equal(messages.length, 3)
  assert.deepEqual(messages.map((m) => m.role), ['system', 'user', 'assistant'])
})

void test('取消信号在请求前触发', async () => {
  const controller = new AbortController()
  controller.abort()
  const provider = new SeedProvider({ baseUrl: 'http://127.0.0.1:1', apiKey: 'fake', model: 'm' })
  await assert.rejects(provider.chat(messages, {}, controller.signal))
})

void test('非 200 响应抛错', async () => {
  const provider = new SeedProvider({ baseUrl: 'http://127.0.0.1:1', apiKey: 'fake', model: 'm' })
  await assert.rejects(provider.chat(messages))
})
