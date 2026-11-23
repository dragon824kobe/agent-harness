# websearch 接口设计（对齐稿）

状态：已实现，2026-11-16 课堂复刻。接口核对日期：2026-11-16。

本文对齐产品需求和插件约定。目标是为 Agent 提供可追溯来源的网页搜索结果，先接入 DeepSeek，后续能替换为其他搜索服务。搜索负责发现候选来源；页面正文由 `fetch` 工具读取；证据核验和因果分析由 Agent 完成。

## 1. 建议的职责边界

使用一个稳定的模型工具名 `websearch`，工具本身不绑定 DeepSeek。应用组装时传入搜索后端，后端负责请求厂商接口并转换结果。

```
应用 setup(ctx)
├── 选择聊天模型 Provider
├── 选择工具执行器（独立插件）
└── 挂载 WebSearch 插件（传入 DeepSeekSearchBackend）

模型 → AgentLoop → 工具执行器 → websearch → SearchBackend.search()
                                      └── DeepSeek HTTP Search API
```

模型 Provider 与搜索后端独立：例如聊天模型使用 Seed，搜索仍可使用 DeepSeek。搜索实现放在 `src/plugins/websearch/`，不放进 `src/plugins/providers/deepseek/`，后者专门负责模型协议。

第一版通过一个 TypeScript 接口实现可替换性，不新增搜索服务注册中心、自动发现或抽象基类。插件持有一个后端实例；将来增加后端时，实现同一接口并在 `setup` 中选择即可。

这里的「支持多种接入」指部署时可选择不同后端，并非一次查询同时访问多个引擎。如果需要让模型逐次选择引擎，或跨引擎并发检索、合并去重，应另行确定路由与结果归并规则。

## 2. 目录结构

以下为当前实现，新增后端时按同一层次扩展：

```
src/plugins/websearch/
├── index.ts              # 工具规格、参数归一、去重与调用入口
├── types.ts              # 公共契约，声明 tools 与 schema 的工具
├── tool-spec.ts          # 工具名、参数校验、模型侧工具绑定
└── backends/
    ├── bing.ts           # 无密钥 HTML 抓取，默认后端
    └── deepseek.ts       # 检索接口，需要 SEARCH_API_KEY

src/plugins/fetch/
├── index.ts              # fetch 工具规格与参数校验
└── backends/http.ts      # 抓取与 HTML→纯文本归约

tests/plugins/websearch/
└── deepseek.spec.ts      # 参数校验、范围、去重与本地 HTTP 端口协议测试

docs/
└── websearch.md          # 本设计文档
```

后端选择由 `SEARCH_PROVIDER` 决定：默认 `bing`，配置 `SEARCH_API_KEY` 后可切到 `deepseek`。新增后端时增加 `backends/<name>.ts` 并在 `src/app/env.ts` 的配置读取中登记，仅在某个后端确实需要独立配置时才新增子目录，不提前空洞化。

天气类时效查询由独立工具 `weather`（`src/plugins/weather/`）承担：它走 wttr.in 返回结构化实况与预报，不需要密钥，与 `websearch` 一样由 preset 声明、按工具名调用。

页面正文由独立工具 `fetch`（`src/plugins/fetch/`）承担：输入一个 http(s) 地址，输出页面标题与可读正文（上限 6000 字，超出标记 `truncated`）。它去掉脚本、样式与标签，把段落边界保留为换行，使模型读得动 changelog、release notes 和新闻正文。二者配合的顺序是 `websearch` 找候选、`fetch` 读具体来源。

`includeSnippet` 默认开启：Bing 摘要开头常带 `6 小时之前`、`2024年8月9日` 这类时效前缀，是搜索层唯一可靠的时间信号。Bing 的 `qft`／`filters` 日期过滤参数在无 cookie 的抓取通道下被忽略，实测三组参数返回完全相同的结果，因此不提供时间范围参数。

## 3. 最小公共契约

以下是待讨论的最小集合，不是最终 API：

```ts
export interface SearchRequest {
  query: string
  count: number
}
```

`SearchResult` 至少包含可追溯来源：`title`、`url`、`snippet`、`source`。`SearchBackend.search()` 只返回统一结果列表，provider 与 query 由公共工具补充，后续引擎无需重复处理。

## 4. 测试策略

测试仅访问本地临时 HTTP 端口，使用固定假密钥和响应；工具测试默认 `count=10`，协议测试覆盖 `count=1/5/50`、Unicode 查询长度边界、默认关闭和显式开启正文的情况。取消测试使用默认 30 秒超时，超时测试覆盖为 200 毫秒。不调用真实模型或搜索服务。
