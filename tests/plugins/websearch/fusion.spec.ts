import assert from 'node:assert/strict'
import test from 'node:test'
import { FallbackSearchBackend } from '../../../src/plugins/websearch/backends/fusion.ts'
import type { SearchBackend, SearchResponse } from '../../../src/plugins/websearch/types.ts'

function ok(name: string): SearchBackend {
  return {
    name,
    async search(): Promise<SearchResponse> {
      return { results: [{ title: name, url: `https://${name}.test`, snippet: 's', source: name }] }
    },
  }
}

function broken(name: string): SearchBackend {
  return {
    name,
    async search(): Promise<SearchResponse> { throw new Error(`${name} down`) },
  }
}

void test('priority 暴露配置顺序', () => {
  const chain = new FallbackSearchBackend({ backends: [ok('serper'), ok('bing')] })
  assert.deepEqual(chain.priority, ['serper', 'bing'])
})

void test('首选后端成功即返回', async () => {
  const chain = new FallbackSearchBackend({ backends: [ok('serper'), ok('bing')] })
  const out = await chain.search({ query: 'x', count: 5 })
  assert.equal(out.results[0].source, 'serper')
})

void test('首选失败降级到下一个', async () => {
  const chain = new FallbackSearchBackend({ backends: [broken('serper'), ok('bing')] })
  const out = await chain.search({ query: 'x', count: 5 })
  assert.equal(out.results[0].source, 'bing')
})

void test('全部失败抛出汇总错误', async () => {
  const chain = new FallbackSearchBackend({ backends: [broken('a'), broken('b')] })
  await assert.rejects(chain.search({ query: 'x', count: 5 }), /all search backends failed/)
})

void test('失败后端在冷却期内被跳过', async () => {
  let bingCalls = 0
  const bing: SearchBackend = {
    name: 'bing',
    async search() { bingCalls += 1; return { results: [{ title: 'b', url: 'https://b.test', snippet: '', source: 'bing' }] } },
  }
  const chain = new FallbackSearchBackend({ backends: [broken('serper'), bing], coolDownCalls: 3 })
  await chain.search({ query: '1', count: 5 })
  await chain.search({ query: '2', count: 5 })
  assert.equal(bingCalls, 2)
})

void test('尊重取消信号', async () => {
  const controller = new AbortController()
  controller.abort()
  const chain = new FallbackSearchBackend({ backends: [ok('serper')] })
  await assert.rejects(chain.search({ query: 'x', count: 5 }, controller.signal))
})
