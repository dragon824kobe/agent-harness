# 项目需求：深度网络信息爬取与事件逻辑归因 Agent

> 本文档按课堂要求先建框架，后续逐步补充。当前阶段只完成「底座」，不实现完整业务。

## 1. 目标

实现一个具备深度网络信息爬取与事件逻辑归因能力的 Agent。给定模糊需求后，Agent 能自主规划检索、并发采集多源网页、沉淀结构化数据，并输出可复用的数据资产或用户指定的数据报表。

## 2. 典型场景

### 2.1 新闻事件溯源

爬取相关新闻信息，通过数据爬取、分析与因果推理等手段，还原事件的时间线与传播路径，实现新闻事件的溯源。

### 2.2 模糊需求下的海量并发采集

用户只给出宽泛主题，Agent 自行拆解为检索式，对海量网站做并发爬取，最终沉淀为一套可扩展使用的数据资产，或生成用户指定的数据报表。

## 3. 能力分解

| 能力 | 说明 | 底座阶段状态 |
| --- | --- | --- |
| 需求理解与检索规划 | 由 LLM 把主题拆成检索式 | 本地模拟 `LlmService` |
| 网页搜索 | 按检索式发现候选页面 | 本地模拟 `WebSearchService` |
| 并发抓取 | 受控并发，避免压垮目标站点 | 教程给出限流器示例 |
| 增量去重 | 长期运行只处理新增 URL | 教程给出 `admit` 示例 |
| 插件编排 | 服务注册、依赖注入、热替换 | Cordis 组合已跑通 |
| 数据沉淀 | 结构化存储与报表生成 | 未开始 |
| 事件归因 | 时间线重建与因果推理 | 未开始 |

## 4. 约束

- 遵循 `AGENTS.md`：中文表达专业简洁；代码与注释遵循 DeepSeek Harness 风格；实现保持最小。
- 依赖用 pnpm 管理，工具装在 `.local/` 下，优先使用本地工具。
- 测试放在 `tests/`，命名 `*-spec.ts`，使用 `node:test`，显式指定文件运行。
- 底座阶段不请求真实 LLM 与真实搜索服务，只用本地模拟接口验证组合正确性。

## 5. 底座交付清单

- `AGENTS.md`：项目约定与开发流程。
- `docs/cordis-tutorial.md`：案例驱动的 Cordis 教程。
- `docs/project-requirements.md`：本文档。
- `tests/cordis.spec.ts`：LLM 请求 + Web Search 的最小测试案例。
- `src/core/`：从 `deepseek-ai/deepseek-harness` 的 `packages/core` 展开的核心接口快照。
- `src/core/agent/README.md`：`agent` 模块依赖关系图与对外依赖列表。
- `vendor/cordis/`：Cordis 核心源码副本，供阅读与后续接线。
- `.env.example`：模型插件预留配置。

## 6. 验收方式

```bash
./.local/node/bin/node --env-file-if-exists=.env --import tsx --test tests/cordis.spec.ts
```

期望 4 个用例全部通过、0 失败，且测试期间不发生任何真实网络请求。
