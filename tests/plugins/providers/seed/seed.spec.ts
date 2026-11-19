import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import test from 'node:test'
import {
  normalizeFrames,
  readUsage,
  SeedProvider,
  type ChatMessage,
} from '../../../../src/plugins/providers/seed/index.ts'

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

void test('readUsage 缺少计数字段时返回 undefined', () => {
  assert.equal(readUsage(undefined), undefined)
  assert.equal(readUsage({ total_tokens: 3 }), undefined)
})

const messages: ChatMessage[] = [
  { role: 'system', content: 'sys' },
  { role: 'user', content: 'hello' },
  { role: 'assistant', content: 'hi' },
]

/** 起一个本地临时端口，跑完用例后关闭全部连接。 */
async function withServer(
  handler: (req: IncomingMessage, res: ServerResponse, body: string) => void,
  run: (baseUrl: string) => Promise<void>,
) {
  const server = createServer((req, res) => {
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => { body += chunk })
    req.on('end', () => handler(req, res, body))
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

function sendFrames(res: ServerResponse, payloads: unknown[]) {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  for (const payload of payloads) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`)
  }
  res.end('data: [DONE]\n\n')
}

void test('seed provider 解析流式正文、推理内容与用量', async () => {
  await withServer((_req, res) => sendFrames(res, [
    { choices: [{ delta: { content: '你好' } }] },
    { choices: [{ delta: { reasoning_content: '思考' } }] },
    { choices: [], usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 } },
  ]), async (baseUrl) => {
    const provider = new SeedProvider({ baseUrl, apiKey: 'fake', model: 'doubao-seed' })
    const turn = await provider.chat(messages)
    assert.equal(turn.text, '你好')
    assert.equal(turn.reasoning, '思考')
    assert.deepEqual(turn.usage, { promptTokens: 7, completionTokens: 3, totalTokens: 10 })
  })
})

void test('多轮历史与流式开关按原样发送', async () => {
  let received: Record<string, unknown> = {}
  await withServer((_req, res, body) => {
    received = JSON.parse(body) as Record<string, unknown>
    sendFrames(res, [{ choices: [{ delta: { content: 'ok' } }] }])
  }, async (baseUrl) => {
    const provider = new SeedProvider({ baseUrl, apiKey: 'fake', model: 'doubao-seed' })
    await provider.chat(messages)
  })
  assert.equal(received.model, 'doubao-seed')
  assert.equal(received.stream, true)
  assert.deepEqual(received.messages, messages)
})

void test('取消信号中断进行中的流式请求', async () => {
  await withServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '部分' } }] })}\n\n`)
  }, async (baseUrl) => {
    const controller = new AbortController()
    const provider = new SeedProvider({ baseUrl, apiKey: 'fake', model: 'm' })
    setTimeout(() => controller.abort(), 20)
    await assert.rejects(provider.chat(messages, controller.signal))
  })
})

void test('非 200 响应抛错并附带状态码', async () => {
  await withServer((_req, res) => {
    res.writeHead(500, { 'content-type': 'application/json' })
    res.end('{}')
  }, async (baseUrl) => {
    const provider = new SeedProvider({ baseUrl, apiKey: 'fake', model: 'm' })
    await assert.rejects(provider.chat(messages), /500/)
  })
})
