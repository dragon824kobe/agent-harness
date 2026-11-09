import assert from 'node:assert/strict'
import test from 'node:test'
import { Context, Service } from 'cordis'

interface LlmPlan {
  queries: string[]
}

interface SearchHit {
  title: string
  url: string
}

type AgentContext = Context & {
  llm: LlmService
  websearch: WebSearchService
  crawlerAgent: CrawlerAgentService
}

/** 本地模拟的模型服务：不读取网络，只记录请求并返回预设检索式。 */
class LlmService extends Service {
  readonly calls: Array<{ prompt: string; model: string }> = []

  constructor(ctx: Context, private readonly plan: LlmPlan) {
    super(ctx, 'llm')
  }

  async ask(prompt: string): Promise<LlmPlan> {
    this.calls.push({ prompt, model: process.env.LLM_MODEL ?? 'local-mock' })
    return this.plan
  }
}

/** 本地模拟的搜索服务：按检索式返回固定结果集。 */
class WebSearchService extends Service {
  readonly calls: string[] = []

  constructor(ctx: Context, private readonly dataset: Record<string, SearchHit[]>) {
    super(ctx, 'websearch')
  }

  async search(query: string): Promise<SearchHit[]> {
    this.calls.push(query)
    return this.dataset[query] ?? []
  }
}

/** 一次采集 = 模型生成检索式 → 并发搜索 → 按 URL 去重。 */
class CrawlerAgentService extends Service {
  constructor(ctx: Context) {
    super(ctx, 'crawlerAgent')
  }

  async collect(topic: string): Promise<SearchHit[]> {
    const ctx = this.ctx as AgentContext
    const plan = await ctx.llm.ask(topic)
    const batches = await Promise.all(plan.queries.map((query) => ctx.websearch.search(query)))
    const seen = new Set<string>()
    const hits: SearchHit[] = []
    for (const hit of batches.flat()) {
      if (seen.has(hit.url)) continue
      seen.add(hit.url)
      hits.push(hit)
    }
    return hits.sort((a, b) => a.url.localeCompare(b.url))
  }
}

const dataset: Record<string, SearchHit[]> = {
  '事件 溯源': [
    { title: '报道 A', url: 'https://news.example/a' },
    { title: '报道 B', url: 'https://news.example/b' },
  ],
  '事件 时间线': [
    { title: '报道 B', url: 'https://news.example/b' },
    { title: '报道 C', url: 'https://news.example/c' },
  ],
}

async function compose(plan: LlmPlan) {
  let llm!: LlmService
  let websearch!: WebSearchService
  let crawlerAgent!: CrawlerAgentService

  const ctx = new Context() as AgentContext

  const llmPlugin = (c: Context) => { llm = new LlmService(c, plan) }
  const searchPlugin = (c: Context) => { websearch = new WebSearchService(c, dataset) }
  const agentPlugin = {
    name: 'crawler-agent',
    inject: ['llm', 'websearch'] as string[],
    apply(c: Context) {
      crawlerAgent = new CrawlerAgentService(c)
    },
  }

  await ctx.plugin(llmPlugin)
  await ctx.plugin(searchPlugin)
  await ctx.plugin(agentPlugin)

  return { ctx, llm, websearch, crawlerAgent }
}

test('Cordis 把模型与搜索插件组合成 crawlerAgent 服务', async () => {
  const { ctx, llm, websearch, crawlerAgent } = await compose({ queries: [] })
  assert.equal(llm.name, 'llm')
  assert.equal(websearch.name, 'websearch')
  assert.equal(crawlerAgent.name, 'crawlerAgent')
  assert.ok(Array.isArray(llm.calls))
  assert.ok(Array.isArray(websearch.calls))
  for (const name of ['llm', 'websearch', 'crawlerAgent']) {
    assert.ok(ctx.get(name), `${name} 应注册到 Context`)
  }
})

test('collect 先请求 LLM 生成检索式，再并发搜索并按 URL 去重', async () => {
  const plan: LlmPlan = { queries: ['事件 溯源', '事件 时间线'] }
  const { ctx, llm, websearch } = await compose(plan)

  const hits = await ctx.crawlerAgent.collect('某新闻事件溯源')

  assert.deepEqual(llm.calls.map((call) => call.prompt), ['某新闻事件溯源'])
  assert.deepEqual(websearch.calls, plan.queries)
  assert.deepEqual(hits.map((hit) => hit.url), [
    'https://news.example/a',
    'https://news.example/b',
    'https://news.example/c',
  ])
})

test('模型名取自 .env，未配置时回退到本地模拟值', async () => {
  const { llm } = await compose({ queries: [] })
  await llm.ask('检查配置')
  const expected = process.env.LLM_MODEL ?? 'local-mock'
  assert.equal(llm.calls[0].model, expected)
  assert.ok(expected.length > 0)
})

test('空检索式不触发搜索，且全程不调用 fetch', async () => {
  const originalFetch = globalThis.fetch
  let networkCalls = 0
  globalThis.fetch = (async () => {
    networkCalls += 1
    throw new Error('测试禁止访问网络')
  }) as typeof fetch

  try {
    const { ctx, llm, websearch } = await compose({ queries: [] })
    const hits = await ctx.crawlerAgent.collect('空任务')
    assert.deepEqual(hits, [])
    assert.deepEqual(websearch.calls, [])
    assert.equal(llm.calls.length, 1)
    assert.equal(networkCalls, 0)
  } finally {
    globalThis.fetch = originalFetch
  }
})
