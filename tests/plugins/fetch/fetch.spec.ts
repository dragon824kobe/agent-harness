import assert from 'node:assert/strict'
import { createServer, type Server, type ServerResponse } from 'node:http'
import test from 'node:test'
import { defineFetch, fetchSpec, parseFetchRequest } from '../../../src/plugins/fetch/index.ts'
import { MAX_CHARS, pageTitle, readableText } from '../../../src/plugins/fetch/backends/http.ts'

const PAGE = `<html><head><title>Cursor Changelog &amp; Notes</title>
<script>window.tracker = 'noise'</script></head>
<body><nav>menu</nav><h1>2.4 发布</h1><p>新增后台 Agent。</p><p>修复索引。</p></body></html>`

async function serve(handler: (path: string, res: ServerResponse) => void) {
  const server: Server = createServer((req, res) => handler(req.url ?? '', res))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}

void test('工具 schema 只暴露 url', () => {
  assert.deepEqual(Object.keys(fetchSpec().parameters.properties), ['url'])
})

void test('parseFetchRequest 拒绝相对地址与非 http 协议', () => {
  assert.throws(() => parseFetchRequest({ url: '' }), TypeError)
  assert.throws(() => parseFetchRequest({ url: '/changelog' }), TypeError)
  assert.throws(() => parseFetchRequest({ url: 'file:///etc/passwd' }), TypeError)
  assert.throws(() => parseFetchRequest({}), TypeError)
})

void test('readableText 丢弃脚本与标签，保留段落边界', () => {
  const text = readableText(PAGE)
  assert.ok(!text.includes('tracker'))
  assert.ok(!text.includes('<'))
  assert.ok(text.includes('新增后台 Agent。'))
  assert.ok(text.includes('\n'))
})

void test('pageTitle 解码实体', () => {
  assert.equal(pageTitle(PAGE), 'Cursor Changelog & Notes')
})

void test('本地端口返回标题与正文', async () => {
  const site = await serve((_path, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(PAGE)
  })
  try {
    const page = await defineFetch().run({ url: `${site.origin}/changelog` })
    assert.equal(page.url, `${site.origin}/changelog`)
    assert.equal(page.title, 'Cursor Changelog & Notes')
    assert.ok(page.text.includes('2.4 发布'))
    assert.equal(page.truncated, false)
  } finally {
    await site.close()
  }
})

void test('超过上限的正文被截断并标记', async () => {
  const body = `<html><head><title>长文</title></head><body><p>${'段落'.repeat(MAX_CHARS)}</p></body></html>`
  const site = await serve((_path, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(body)
  })
  try {
    const page = await defineFetch().run({ url: `${site.origin}/long` })
    assert.equal(page.text.length, MAX_CHARS)
    assert.equal(page.truncated, true)
  } finally {
    await site.close()
  }
})

void test('非 2xx 响应返回错误', async () => {
  const site = await serve((_path, res) => {
    res.writeHead(404, { 'content-type': 'text/html' })
    res.end('<p>not found</p>')
  })
  try {
    await assert.rejects(() => defineFetch().run({ url: `${site.origin}/missing` }), /404/)
  } finally {
    await site.close()
  }
})
