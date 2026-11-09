# 课堂操作提示词清单（按老师截图顺序）

> 来源：10 张老师电脑操作截图。用于把「底座」之后的步骤接着在 Claude Code / Codex 面板里复现。
> 当前 `agent-harness` 已按 P1–P8 全部落地，见「已复刻产物」一列。

## 环境与前置状态

- 服务器：阿里云 ECS Ubuntu 22.04，`8.148.182.225`，VS Code Remote-SSH 别名 `aliyun-win`。
- AI 编码助手：VS Code 已装 `anthropic.claude-code`；服务器上有 Claude Code `2.1.318` 与 `claude-code-router` `1.0.73`，模型经 `http://127.0.0.1:3456` 路由到 DeepSeek。
- 老师截图里的模型显示 `GPT-6.1 Sol High / Sol Light`，面板标题为 `Codex`，状态栏为 `Claude Code`。
- 老师项目窗口标题：`agent-harness [SSH: 4090]`；本机对应为 `agent-harness [SSH: aliyun-win]`。
- 前置状态（截图 4 中 AI 的上一轮回复）：项目通过 pnpm 使用已发布的 Cordis 核心包，有 `vendor/cordis` 目录；尚未安装可选的 Loader、`include` 插件，也未安装完整 DSH 应用。

## 提示词逐条

### P1 · 增加开发流程（截图 2，16:14）

```
增加开发流程：
1. 每次改动前，帮我 commit 一个检查点
```

已复刻产物：`AGENTS.md` 的「开发流程」小节；仓库已 `git init` 并提交首个检查点 `efd41b9`。

### P2 · Cordis 教程文档（截图 3，14:57）

```
docs 写一个关于 cordis 的教程文档，使用案例驱动：构建具备较高并发和持续网络信息爬取能力的 agent，你需要结合这个场景，撰写最简单的代码实例，每个代码示例配合简短的文字描述
```

已复刻产物：`docs/cordis-tutorial.md`（Context / Plugin / Service、模型插件、依赖组合、并发限流、增量去重、最小测试，每例配说明）。

### P3 · 最小测试案例（截图 4，15:12）

```
在 tests 里面测试 cordis，案例：构建一个带 llm 请求 + websearch 的最小测试案例
```

已复刻产物：`tests/cordis.spec.ts`，6 个 `node:test` 用例，`# pass 6 / # fail 0`；覆盖注册与 `inject` 等待、LLM→搜索→去重链路、并发上限、插件卸载清理。

### P4 · 澄清接口边界（截图 5，15:12）

AI 追问：

```
这个案例是否需要调用真实 LLM 和真实搜索服务？我会优先使用项目现有的 LLM 配置；搜索服务可使用无需密钥的公开搜索接口。
```

老师回答：

```
本地模拟接口，只验证 Cordis 组合
```

已复刻产物：`LlmService` / `WebSearchService` 全部为本地模拟；测试期间替换 `globalThis.fetch` 并断言零调用。老师当时运行的命令为 `./.local/node/bin/node --env-file-if-exists=.env --import t...`。

### P5 · 先建需求文档骨架（截图 6，15:17）

```
docs 下创建项目产品需求，你先创建，然后我一步步让你补充
```

已复刻产物：`docs/project-requirements.md` 骨架，含填写状态表与 1–9 节框架，其中 3、5、6、7 节留待补充。

### P6 · 补充项目需求正文（截图 7，15:20）

```
项目需求：我们希望实现一个 agent 深度网络信息爬取和事件逻辑归因的项目，具体来说，比如爬取相关新闻信息，并通过数据爬取、分析、和因果推理等手段，实现新闻事件的溯源。再比如，可以根据用户模糊的需求，进行海量网站数据的并发爬取，并最终沉淀为一套可扩展使用的数据资产，或用户指定的数据报表等。
```

已复刻产物：`docs/project-requirements.md` 第 1 节（目标）与第 2 节（典型场景），含 2.3 两个场景的共用底座关系。

### P7 · 复制 DeepSeek Harness 核心（截图 8，15:27）

```
参考 https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/core 把 agent agent-loop session scope system-prompt tools 的核心接口和 cordis 核心调用 copy 到 src/core 下，然后每个模块，需要展开其 src 内部的 ts 代码，不要嵌套多级，例如: src/core/agent/**/*.ts，你先完成copy任务，然后等我下个命令
```

已复刻产物：`src/core/` 下 6 个模块共 36 个 `.ts` + `vendor/cordis/` 9 个 `.ts`，扁平展开；`src/core/agent/` 恰好 8 个 `.ts`。

### P8 · 画依赖图（截图 9）

```
帮我给 core/agent 里面画出来，agent 里面各个模块的依赖关系图，然后提供一个对外依赖的列表
```

已复刻产物：`src/core/agent/README.md`（Mermaid 依赖图、运行时导入与类型依赖区分、对外依赖表、`sessionProjections` 服务依赖说明）。老师截图里 AI 回复「已核对 8 个文件，`index.ts` 是公共入口……`sessionProjections` 虽然仅以类型导入，仍是 Cordis 的必需服务依赖」，与本目录一致。

### P9 · 模型配置占位（截图 10）

`.env.example` 原文：

```
# 预留给后续模型插件；当前空插件组合不会读取或发送这些值。
LLM_API_KEY=
LLM_BASE_URL=https://api.deepseek.com
# 填写所选提供方支持的模型名称。
LLM_MODEL=
```

已复刻产物：根目录 `.env.example` + 本地 `.env`（`LLM_MODEL=deepseek-chat`，密钥留空，`.env` 已加入 `.gitignore`）。

## 底座复刻后的运行命令

```bash
cd /root/agent-harness
./.local/node/bin/node --env-file-if-exists=.env --import tsx --test tests/cordis.spec.ts
./.local/node_modules/.bin/pnpm test
./.local/node/bin/node ./.local/node_modules/typescript/bin/tsc -p tsconfig.json --noEmit
```

## 后续可继续输入的提示词方向

底座完成之后，按老师「先完成 copy 任务，然后等我下个命令」的节奏，下一条通常是把 `src/core/` 的接口接到真实运行链上，例如：给 `src/core/agent` 补最小可运行的注册入口、把本地模拟 `LlmService` 换成 DeepSeek 请求、把 `WebSearchService` 换成真实搜索源，并同步更新 `tests/cordis.spec.ts`。
