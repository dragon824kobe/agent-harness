import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import test from 'node:test'
import { DeepSeekSearchBackend } from '../../../src/plugins/websearch/backends/deepseek.ts'
import { clampCount, createWebSearch, toolSpec } from '../../../src/plugins/websearch/index.ts'
import { parseRequest } from '../../../src/plugins/websearch/tool-spec.ts'
import type { SearchBackend, SearchResponse } from '../../../src/plugins/websearch/types.ts'

function fixedBackend(response: SearchResponse): SearchBackend {
  return {
    name: 'fixed',
    async search(request, signal) {
      signal?.throwIfAborted()
      return { results: response.results.slice(0, request.count) }
    },
  }
}

function sample(n: number): SearchResponse {
  return {
    results: Array.from({ length: n }, (_, i) => ({
      title: `title ${i}`,
      url: `https://example.com/${i}`,
      snippet: `snippet ${i}`,
      source: 'fixed',
    })),
  }
}

void test('工具 schema 只暴露 query 与 count', () => {
  const spec = toolSpec()
  assert.deepEqual(Object.keys(spec.parameters.properties), ['query', 'count'])
})

void test('clampCount 默认为 10', () => {
  assert.equal(clampCount(undefined), 10)
  assert.equal(clampCount('x'), 10)
})

void test('clampCount 下界为 1', () => {
  assert.equal(clampCount(0), 1)
  assert.equal(clampCount(-5), 1)
})

void test('clampCount 上界为 50', () => {
  assert.equal(clampCount(51), 50)
  assert.equal(clampCount(1000), 50)
})

void test('clampCount 取整', () => {
  assert.equal(clampCount(3.9), 3)
})

void test('parseRequest 接受合法请求', () => {
  assert.deepEqual(parseRequest({ query: 'abc', count: 5 }), { query: 'abc', count: 5 })
})

void test('parseRequest 拒绝空查询', () => {
  assert.throws(() => parseRequest({ query: '   ' }), TypeError)
})

void test('parseRequest 拒绝非对象', () => {
  assert.throws(() => parseRequest(null), TypeError)
})

void test('Unicode 查询原样保留', () => {
  const q = '爬虫 事件溯源 — 中文'
  assert.equal(parseRequest({ query: q }).query, q)
})

void test('Unicode 超长查询不截断', () => {
  const q = '事件'.repeat(500)
  assert.equal(parseRequest({ query: q }).query.length, 1000)
})

void test('invoke 返回 provider 与 query', async () => {
  const out = await createWebSearch(fixedBackend(sample(3))).invoke({ query: 'x', count: 3 })
  assert.equal(out.provider, 'fixed')
  assert.equal(out.query, 'x')
})

void test('invoke 按 URL 去重', async () => {
  const dup: SearchResponse = { results: [...sample(1).results, ...sample(1).results] }
  const out = await createWebSearch(fixedBackend(dup)).invoke({ query: 'x', count: 10 })
  assert.equal(out.results.length, 1)
})

void test('invoke count=1', async () => {
  const out = await createWebSearch(fixedBackend(sample(5))).invoke({ query: 'x', count: 1 })
  assert.equal(out.results.length, 1)
})

void test('invoke count=5', async () => {
  const out = await createWebSearch(fixedBackend(sample(10))).invoke({ query: 'x', count: 5 })
  assert.equal(out.results.length, 5)
})

void test('invoke count=10', async () => {
  const out = await createWebSearch(fixedBackend(sample(20))).invoke({ query: 'x', count: 10 })
  assert.equal(out.results.length, 10)
})

void test('invoke count=50', async () => {
  const out = await createWebSearch(fixedBackend(sample(60))).invoke({ query: 'x', count: 50 })
  assert.equal(out.results.length, 50)
})

void test('默认关闭正文时移除 snippet', async () => {
  const out = await createWebSearch(fixedBackend(sample(2))).invoke(
    { query: 'x', count: 2 },
    { includeSnippet: false },
  )
  assert.ok(out.results.every((r) => !('snippet' in r)))
})

void test('显式开启正文时保留 snippet', async () => {
  const out = await createWebSearch(fixedBackend(sample(2))).invoke(
    { query: 'x', count: 2 },
    { includeSnippet: true },
  )
  assert.ok(out.results.every((r) => 'snippet' in r))
})

void test('取消信号触发时拒绝', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    createWebSearch(fixedBackend(sample(2))).invoke(
      { query: 'x', count: 2 },
      undefined,
      controller.signal,
    ),
  )
})

let server: Server | undefined
let baseUrl = ''

test('本地 HTTP 端口返回统一结果列表', async (t) => {
  server = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ hits: [
      { title: 'A', url: 'https://a.test', content: 'a body', source: 'deepseek' },
      { title: 'B', url: 'https://b.test', content: 'b body' },
    ] }))
  })
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`
  t.after(() => new Promise<void>((resolve) => server!.close(() => resolve())))

  const backend = new DeepSeekSearchBackend({ baseUrl, apiKey: 'fake' })
  const out = await backend.search({ query: 'x', count: 10 })
  assert.equal(out.results.length, 2)
  assert.equal(out.results[0].source, 'deepseek')
})

void test('超时后端返回错误', async () => {
  const slow: SearchBackend = {
    name: 'slow',
    async search(_request, signal) {
      await new Promise((resolve) => setTimeout(resolve, 200))
      signal?.throwIfAborted()
      return { results: [] }
    },
  }
  const controller = new AbortController()
  setTimeout(() => controller.abort(), 20)
  await assert.rejects(
    createWebSearch(slow).invoke({ query: 'x', count: 10 }, undefined, controller.signal),
  )
})
