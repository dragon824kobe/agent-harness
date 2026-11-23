# daodaodragon

联网检索与网页阅读的终端 Agent：用 Cordis 把「模型请求」「网页搜索」「正文抓取」组合成一个可扩展的采集服务，并保留 DeepSeek Harness 核心接口快照作为后续接线参照。

课堂当前进度为**底座搭建**，不实现完整业务；真实 LLM、真实搜索、限流落地、事件归因与报表留待后续步骤。

## 目录

```
agent-harness/
├── AGENTS.md                     项目约定：文字、代码风格、依赖、测试、开发流程
├── CLAUDE.md -> AGENTS.md        供 Claude Code 读取同一份约定
├── daodaodragon                  启动脚本：软链到 PATH 后全局可用
├── .env.example                  模型插件预留配置
├── docs/
│   ├── cordis-tutorial.md        案例驱动的 Cordis 教程
│   ├── project-requirements.md  项目需求
│   └── classroom-prompts.md     课堂操作提示词清单（按老师截图顺序）
├── tests/
│   └── cordis.spec.ts           LLM 请求 + Web Search 的最小测试案例
├── src/core/
│   ├── agent/                   DeepSeek Harness agent 模块（8 个 ts + 依赖图 README）
│   ├── agent-loop/              agent-loop 模块展开
│   ├── session/                 session 模块展开
│   ├── scope/                   scope 模块展开
│   ├── system-prompt/           system-prompt 模块展开
│   └── tools/                   tools 模块展开
├── vendor/cordis/               Cordis 核心源码副本（供阅读）
└── .local/                      本地 Node 与依赖，不入库
```

`src/core/` 与 `vendor/cordis/` 是从 `deepseek-ai/deepseek-harness` 展开的接口快照，按「每个模块展开其 `src` 内部 ts 代码、不嵌套多级」的要求扁平放置；底座阶段不参与编译与运行。

## 快速开始

```bash
# 安装全局命令：之后任意目录输入 daodaodragon 即可打开聊天界面
ln -sf /root/agent-harness/daodaodragon /usr/local/bin/daodaodragon

# 依赖已随底座装好；此处仅列出等价命令
pnpm install

# 按项目约定显式运行指定测试文件
./.local/node/bin/node --env-file-if-exists=.env --import tsx --test tests/cordis.spec.ts

# 类型检查（只覆盖 tests/）
pnpm typecheck
```

期望输出：`# tests 4`、`# pass 4`、`# fail 0`。

## 设计要点

- 服务按名字注册到 `Context`，采集逻辑只依赖 `ctx.llm` / `ctx.websearch`，替换实现不动调用方。
- `inject: ['llm', 'websearch']` 由 Cordis 保证依赖安装顺序。
- 并发用 `Promise.all`；去重按 URL；长期运行需要把集合换成持久化存储。
- 测试全程使用本地模拟接口，并断言没有发生 `fetch` 调用。

## 约定

详见 `AGENTS.md`。要点：中文表达专业简洁；代码与注释遵循 DeepSeek Harness 风格；依赖用 pnpm，工具装在 `.local/` 下；测试命名 `*-spec.ts`，显式指定文件运行，不默认执行全量 `pnpm test`；每次改动前先 commit 一个检查点。
