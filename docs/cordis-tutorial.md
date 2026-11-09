# 用 Cordis 组装可并发、可持续抓取的 Agent

本教程以「爬虫 Agent」为案例驱动：目标不是写一个脚本，而是把抓取能力拆成可替换、可组合、可卸载的插件。每个例子只保留最小实现，配合一段说明；完整可运行版本见 `tests/cordis.spec.ts`。

## 场景与目标

假设需要从多个新闻站点持续采集事件报道，再由模型归纳事件脉络。需求有两层：一是**高并发**，多个检索式同时抓取；二是**可持续**，进程长期运行且新能力（换模型、换搜索源、加解析器）不改动已有代码。

Cordis 用「上下文 + 插件 + 服务」解决第二层问题，并发本身仍由 `Promise.all` 等标准手段完成。

## 三个概念

`Context` 是依赖容器，服务按名字挂在上下文上；`Service` 是向上下文注册的能力；`Plugin` 是安装服务的函数或对象，可通过 `inject` 声明依赖顺序。

```ts
import { Context, Service } from 'cordis'

class WebSearchService extends Service {
  constructor(ctx: Context) {
    super(ctx, 'websearch')
  }

  async search(query: string): Promise<string[]> {
    return [`${query} 的结果`]
  }
}
```

`super(ctx, 'websearch')` 完成注册，之后任意持有同一上下文的代码都可以通过 `ctx.websearch` 调用它，无需传递实例。

```ts
const searchPlugin = (ctx: Context) => {
  new WebSearchService(ctx)
}
```

## 例 1：把模型请求做成插件

模型服务只负责「给定主题，产出检索式」，不关心结果如何抓取。

```ts
class LlmService extends Service {
  constructor(ctx: Context) {
    super(ctx, 'llm')
  }

  async plan(topic: string): Promise<string[]> {
    return [`${topic} 溯源`, `${topic} 时间线`]
  }
}

const llmPlugin = (ctx: Context) => {
  new LlmService(ctx)
}
```

这样替换真实模型时只需改写 `plan`，抓取侧代码不变。底座阶段的本地模拟接口同理。

## 例 2：用 `inject` 组合两个服务

采集服务依赖模型与搜索，声明依赖后由框架保证安装顺序。自定义服务名需要先把上下文收窄成交集类型，才能在类型层面访问 `ctx.llm`。

```ts
type AgentContext = Context & {
  llm: LlmService
  websearch: WebSearchService
}

class CrawlerAgentService extends Service {
  constructor(ctx: Context) {
    super(ctx, 'crawlerAgent')
  }

  async collect(topic: string) {
    const ctx = this.ctx as AgentContext
    const queries = await ctx.llm.plan(topic)
    const batches = await Promise.all(queries.map((q) => ctx.websearch.search(q)))
    return batches.flat()
  }
}

const agentPlugin = {
  name: 'crawler-agent',
  inject: ['llm', 'websearch'],
  apply(ctx: Context) { new CrawlerAgentService(ctx) },
}

const ctx = new Context()
await ctx.plugin(llmPlugin)
await ctx.plugin(searchPlugin)
await ctx.plugin(agentPlugin)
```

`Promise.all` 让多个检索式并发执行；Cordis 负责的是这些服务如何被找到、按什么顺序就绪、以及如何卸载。

## 例 3：并发限流

海量站点不能无限并发。限流器独立成服务，抓取侧只改一行调用。

```ts
class LimiterService extends Service {
  constructor(ctx: Context, private readonly limit: number) {
    super(ctx, 'limiter')
  }

  async map<T, R>(items: T[], task: (item: T) => Promise<R>): Promise<R[]> {
    const output = new Array<R>(items.length)
    let cursor = 0
    const workers = Array.from({ length: this.limit }, async () => {
      while (cursor < items.length) {
        const index = cursor++
        output[index] = await task(items[index])
      }
    })
    await Promise.all(workers)
    return output
  }
}
```

把 `Promise.all` 换成 `ctx.limiter.map` 即可，吞吐上限由 `limit` 控制，其余逻辑不动。

## 例 4：持续运行与增量去重

长期运行时，同一 URL 会被反复发现。用集合记录已见地址，只把新增结果交给下游。

```ts
const seen = new Set<string>()

function admit(hit: { url: string }): boolean {
  if (seen.has(hit.url)) return false
  seen.add(hit.url)
  return true
}
```

真实项目中 `seen` 应换成持久化存储，但服务的注册、依赖与调用方式保持一致。

## 例 5：可重复验证的最小测试

底座阶段不接入真实模型与真实搜索，测试只验证「组合是否正确」。

```bash
./.local/node/bin/node --env-file-if-exists=.env --import tsx --test tests/cordis.spec.ts
```

测试断言三件事：服务被正确注册；`collect` 先请求模型再并发搜索并去重；全程没有 `fetch` 调用。项目约定要求显式指定测试文件，不默认执行全量 `pnpm test`。

## 从底座到完整 Agent

当前仓库只完成底座：`src/core/` 是 DeepSeek Harness 核心接口快照，`vendor/cordis/` 是其 Cordis 源码副本，二者供阅读与后续接线，尚未参与运行。下一步依次替换本地模拟服务、接入限流与持久化、再补充事件归因逻辑。
