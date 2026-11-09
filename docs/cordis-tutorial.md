# 用 Cordis 组装并发、持续运行的爬虫 Agent

本教程围绕本项目的真实场景展开：从多个新闻站点持续采集事件报道，先由模型把模糊主题拆成检索式，再并发抓取、去重，最后沉淀为数据资产。目标不是写一个一次性脚本，而是把能力拆成可替换、可组合、可卸载的插件。

示例基于 `cordis` 4.0.0-rc.12，只保留最小实现；完整可运行版本见 `tests/cordis.spec.ts`。

## 一、场景拆解

采集链路可以写成三行：

```ts
const queries = await llm.ask(topic)                       // 规划
const batches = await Promise.all(queries.map(search))     // 并发发现
const hits = dedupe(batches.flat())                        // 去重后沉淀
```

真正上规模时，难点不在这三行，而在它们的工程约束：

| 约束 | 具体问题 | 本教程的处理 |
| --- | --- | --- |
| 可替换 | 换模型、换搜索源、加解析器不改调用方 | 能力注册为服务 |
| 可组合 | 采集依赖模型与搜索，顺序不能写死 | `inject` 声明依赖 |
| 有上限 | 海量站点不能无限并发 | 限流服务 |
| 可持续 | 进程长期运行，定时采集、热更新、干净退出 | 插件生命周期 + `effect` |

并发本身由标准 JS 原语完成，Cordis 不提供调度器；它负责的是服务如何被找到、按什么顺序就绪、以及如何卸载。

## 二、三个概念

`Context` 是依赖容器与生命周期边界；`Service` 是挂到容器上的具名能力；`Plugin` 是安装这些能力的函数或对象。

```ts
import { Context, Service } from 'cordis'

class WebSearchService extends Service {
  constructor(ctx: Context) {
    super(ctx, 'websearch')
  }

  async search(query: string): Promise<string[]> {
    return [`https://news.example/${encodeURIComponent(query)}`]
  }
}

const searchPlugin = (ctx: Context) => {
  new WebSearchService(ctx)
}
```

`super(ctx, 'websearch')` 在构造时就把实例注册到当前上下文，之后持有同一上下文的代码都能通过 `ctx.websearch` 或 `ctx.get('websearch')` 取到它，不必层层传参。

```ts
const ctx = new Context()
const fiber = ctx.plugin(searchPlugin)
await fiber

console.log(ctx.get('websearch')) // WebSearchService
await fiber.dispose()
console.log(ctx.get('websearch')) // undefined
```

`ctx.plugin()` 返回 fiber，即这次安装的生命周期句柄。服务随所属 fiber 自动注销，这是后文「持续运行」能干净退出的基础。

## 三、例 1：把模型请求做成服务

模型服务只负责「给定主题，产出检索式」，不关心结果如何抓取。配置由 `ctx.plugin` 的第二个参数传入。

```ts
interface LlmPlan {
  queries: string[]
}

class LlmService extends Service {
  constructor(ctx: Context, private readonly plan: LlmPlan) {
    super(ctx, 'llm')
  }

  async ask(topic: string): Promise<string[]> {
    return this.plan.queries.map((query) => `${topic} ${query}`)
  }
}

const llmPlugin = (ctx: Context, config: LlmPlan) => {
  new LlmService(ctx, config)
}
```

调用方只依赖 `ask` 的签名。接入真实模型时改写 `ask` 内部实现即可，抓取侧代码不动。需要校验配置时，可以给插件加 `Config` 标准 schema，Cordis 会在启动前校验。

## 四、例 2：用 `inject` 组合服务

采集服务同时依赖模型、搜索与限流器。声明 `inject` 后，框架会等到依赖就绪再启动它，安装顺序因此无关紧要。

```ts
type AgentContext = Context & {
  llm: LlmService
  websearch: WebSearchService
  limiter: LimiterService
  crawlerAgent: CrawlerAgentService
}

class CrawlerAgentService extends Service {
  constructor(ctx: Context) {
    super(ctx, 'crawlerAgent')
  }

  async collect(topic: string): Promise<string[]> {
    const ctx = this.ctx as AgentContext
    const queries = await ctx.llm.ask(topic)
    const batches = await ctx.limiter.map(queries, (query) => ctx.websearch.search(query))
    return batches.flat()
  }
}

const agentPlugin = {
  name: 'crawler-agent',
  inject: ['llm', 'websearch', 'limiter'] as string[],
  apply(ctx: Context) {
    new CrawlerAgentService(ctx)
  },
}
```

自定义服务名不在 `Context` 的索引签名里，因此需要 `AgentContext` 做类型收窄、`as string[]` 让 `inject` 通过类型检查；运行期只按字符串匹配服务名。

```ts
const ctx = new Context() as AgentContext

const agentFiber = ctx.plugin(agentPlugin) // 依赖尚未就绪，先等待
await ctx.plugin(limiterPlugin, { limit: 2 })
await ctx.plugin(llmPlugin, { queries: ['溯源', '时间线'] })
await ctx.plugin(searchPlugin)
await agentFiber // 三个依赖齐备后才加载完成
```

先装依赖方、后装依赖，最终结果相同。这就是「组合」而非「硬编码顺序」。

## 五、例 3：并发限流

`Promise.all` 能一次发出全部请求，但海量站点会压垮对方，也会拖垮本机。把并发闸门做成独立服务：

```ts
class LimiterService extends Service {
  constructor(ctx: Context, private readonly limit: number) {
    super(ctx, 'limiter')
  }

  async map<T, R>(items: T[], task: (item: T) => Promise<R>): Promise<R[]> {
    const output = new Array<R>(items.length)
    let cursor = 0
    const worker = async () => {
      while (cursor < items.length) {
        const index = cursor++
        output[index] = await task(items[index])
      }
    }
    const size = Math.min(this.limit, items.length)
    await Promise.all(Array.from({ length: size }, worker))
    return output
  }
}

const limiterPlugin = (ctx: Context, config: { limit: number }) => {
  new LimiterService(ctx, config.limit)
}
```

固定 `limit` 个 worker 轮流取任务，结果按输入顺序回填。`collect` 里把 `Promise.all` 换成 `ctx.limiter.map`，吞吐上限由配置决定，其余逻辑不动；也可整服务替换成 `p-limit` 之类的实现。

## 六、例 4：持续运行与干净退出

长期采集靠定时器触发，但裸 `setInterval` 在热更新或退出时会残留。放到 `ctx.effect` 里，清理函数随插件卸载执行。

```ts
declare module 'cordis' {
  interface Events {
    'crawl/batch': (urls: string[]) => void
  }
}

const loopPlugin = {
  name: 'crawler-loop',
  inject: ['crawlerAgent'] as string[],
  apply(ctx: Context) {
    ctx.effect(() => {
      const timer = setInterval(async () => {
        const urls = await ctx.crawlerAgent.collect('某新闻事件')
        ctx.emit('crawl/batch', urls)
      }, 60_000)
      return () => clearInterval(timer)
    })
  },
}
```

`ctx.on('crawl/batch', handler)` 可挂多个消费者：写库、告警、推进时间线。事件名需在 `Events` 接口中声明，才有类型检查。调用 `(await ctx.plugin(loopPlugin)).dispose()` 后定时器立即停止，进程能自然退出。

## 七、例 5：增量去重

持续运行时同一 URL 会被反复发现。把「是否已见」收成一个服务，只让新增结果进入下游。

```ts
class SeenService extends Service {
  private readonly urls = new Set<string>()

  constructor(ctx: Context) {
    super(ctx, 'seen')
  }

  admit(url: string): boolean {
    if (this.urls.has(url)) return false
    this.urls.add(url)
    return true
  }
}
```

`admit` 第一次返回 `true`，重复返回 `false`。换成 SQLite 或对象存储时只改这个类，调用方与服务注册方式不变。

## 八、例 6：可验证的最小测试

底座阶段不接入真实模型与真实搜索，测试只验证组合是否正确：

```bash
./.local/node/bin/node --env-file-if-exists=.env --import tsx --test tests/cordis.spec.ts
```

测试断言三件事：服务按名注册到上下文；`collect` 先请求模型、再并发搜索并按 URL 去重；全程没有 `fetch` 调用。项目约定要求显式指定测试文件，不默认执行全量 `pnpm test`。

## 九、服务依赖关系

```mermaid
graph TD
  Context --> llm[llm：检索式规划]
  Context --> websearch[websearch：页面发现]
  Context --> limiter[limiter：并发闸门]
  Context --> seen[seen：增量去重]
  llm --> crawlerAgent[crawlerAgent：采集编排]
  websearch --> crawlerAgent
  limiter --> crawlerAgent
  crawlerAgent --> loop[crawler-loop：定时触发]
  crawlerAgent --> batch[crawl/batch 事件]
```

前四个是可替换的能力，`crawlerAgent` 是编排者，`crawler-loop` 只负责节奏。替换任一能力都不影响其余节点。

## 十、从教程到完整 Agent

当前仓库完成的是底座：`src/core/` 是 DeepSeek Harness 核心接口快照，`vendor/cordis/` 是其 Cordis 源码副本，供阅读与后续接线。下一步依次是：

1. 把本地模拟 `LlmService` 换成真实模型请求，`WebSearchService` 换成真实搜索源。
2. 用 `src/core/tools` 的工具协议把搜索与抓取暴露给模型，由模型决定调用顺序。
3. 把 `SeenService` 换成持久化存储，补上正文抓取、解析与数据资产落库。
4. 在 `crawlerAgent` 之上实现事件时间线重建与因果归因。
