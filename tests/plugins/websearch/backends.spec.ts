import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import test from 'node:test'
import { parseSerper, SerperBackend } from '../../../src/plugins/websearch/backends/serper.ts'
import { parseTavily, TavilyBackend } from '../../../src/plugins/websearch/backends/tavily.ts'

void test('parseSerper 映射 organic 字段', () => {
  const out = parseSerper({ organic: [{ title: 'A', link: 'https://a.test', snippet: 'body' }] })
  assert.deepEqual(out, [{ title: 'A', url: 'https://a.test', snippet: 'body', source: 'serper' }])
})

void test('parseSerper 容忍空响应', () => {
  assert.deepEqual(parseSerper({}), [])
})

void test('parseSerper 跳过缺失字段', () => {
  const out = parseSerper({ organic: [{ title: 1, link: null }] })
  assert.deepEqual(out, [{ title: '', url: '', snippet: '', source: 'serper' }])
})

void test('parseTavily 映射 results 字段', () => {
  const out = parseTavily({ results: [{ title: 'B', url: 'https://b.test', content: 'text', score: 0.9 }] })
  assert.deepEqual(out, [{ title: 'B', url: 'https://b.test', snippet: 'text', source: 'tavily' }])
})

void test('parseTavily 容忍空响应', () => {
  assert.deepEqual(parseTavily({}), [])
})

let server: Server | undefined
let baseUrl = ''
let seen: { method?: string; key?: string; body?: string } = {}

test('两个后端走本地端口并遵守 wire 格式', async (t) => {
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', () => {
      seen = {
        method: req.method,
        key: req.headers['x-api-key'] as string ?? req.headers.authorization as string,
        body,
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      if (req.url === '/serper') {
        res.end(JSON.stringify({ organic: [
          { title: 'S1', link: 'https://s1.test', snippet: 's' },
          { title: 'S2', link: 'https://s2.test', snippet: 's' },
        ] }))
      } else {
        res.end(JSON.stringify({ results: [
          { title: 'T1', url: 'https://t1.test', content: 't' },
          { title: 'T2', url: 'https://t2.test', content: 't' },
          { title: 'T3', url: 'https://t3.test', content: 't' },
        ] }))
      }
    })
  })
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`
  t.after(() => new Promise<void>((resolve) => server!.close(() => resolve())))

  const serper = new SerperBackend({ apiKey: 'fake-serper', baseUrl: `${baseUrl}/serper` })
  const sOut = await serper.search({ query: '中文 查询', count: 1 })
  assert.equal(sOut.results.length, 1)
  assert.equal(seen.method, 'POST')
  assert.equal(seen.key, 'fake-serper')
  assert.deepEqual(JSON.parse(seen.body ?? '{}'), { q: '中文 查询', num: 1 })

  const tavily = new TavilyBackend({ apiKey: 'fake-tavily', baseUrl: `${baseUrl}/tavily` })
  const tOut = await tavily.search({ query: 'hello', count: 2 })
  assert.equal(tOut.results.length, 2)
  assert.equal(seen.method, 'POST')
  assert.equal(seen.key, 'Bearer fake-tavily')
  assert.deepEqual(JSON.parse(seen.body ?? '{}'), { query: 'hello', max_results: 2, search_depth: 'basic' })
})

void test('Serper 非 200 抛错', async () => {
  const backend = new SerperBackend({ apiKey: 'x', baseUrl: 'http://127.0.0.1:1' })
  await assert.rejects(backend.search({ query: 'x', count: 5 }))
})

void test('Tavily 非 200 抛错', async () => {
  const backend = new TavilyBackend({ apiKey: 'x', baseUrl: 'http://127.0.0.1:1' })
  await assert.rejects(backend.search({ query: 'x', count: 5 }))
})

void test('Serper 尊重取消信号', async () => {
  const controller = new AbortController()
  controller.abort()
  const backend = new SerperBackend({ apiKey: 'x', baseUrl: 'http://127.0.0.1:1' })
  await assert.rejects(backend.search({ query: 'x', count: 5 }, controller.signal))
})

void test('Tavily 尊重取消信号', async () => {
  const controller = new AbortController()
  controller.abort()
  const backend = new TavilyBackend({ apiKey: 'x', baseUrl: 'http://127.0.0.1:1' })
  await assert.rejects(backend.search({ query: 'x', count: 5 }, controller.signal))
})
