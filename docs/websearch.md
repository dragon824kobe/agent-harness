# websearch 接口设计（对齐稿）

状态：待讨论，未实现。接口核对日期：2026-11-16。

本文对齐产品需求和插件约定。目标是为 Agent 提供可追溯来源的网页搜索结果，先接入 DeepSeek，后续能替换为其他搜索服务。搜索负责发现候选来源；页面阅读、证据核验和因果分析分别由后续工具及 Agent 完成。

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

以下为计划新增，未表示文件已经存在：

```
src/plugins/websearch/
├── index.ts              # 配置、注册方法与对外入口
├── types.ts              # 公共契约，声明 tools 与 schema 的工具
├── tool-spec.ts          # 工具名、参数校验、输出 schema 与 render
└── backends/
    └── deepseek.ts       # 配置读取、HTTP 请求、响应与错误转换

tests/plugins/websearch/
├── tool-spec.ts          # 参数校验、输出投影与范围
└── deepseek.spec.ts      # 本地 HTTP 端口协议测试

docs/
└── websearch.md          # 本设计文档
```

新增后端时，增加 `backends/<name>.ts`，并同步 `README`，仅在某个后端确实需要独立配置时才新增子目录，不提前空洞化。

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
