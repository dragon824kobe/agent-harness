# agent-harness · Dragon

联网检索与网页阅读的终端 Agent。把「模型请求」「网页搜索」「正文抓取」组合成一个可替换后端、
可按配置增删工具的采集服务，并以命令行 TUI 交互。

课程中期检查成果：web-search 与 web-fetch 两个工具、多后端融合链、preset 插件管理、命令行 TUI。

## 能力

| 能力 | 说明 |
| --- | --- |
| `websearch` | 统一契约 `SearchBackend`（`name` + `search(request, signal)`）屏蔽各家接口差异；count 归一（1–50）、URL 去重、摘要可开关 |
| 多后端融合 | `FallbackSearchBackend` 按优先级依次尝试，失败降级并对故障后端冷却跳过；全部失败才抛汇总错误 |
| 检索后端 | 360（HTML 解析，中文资讯覆盖好）、Bing（HTML）、Serper（Google SERP）、Tavily（Search API） |
| `fetch` | 抓取网页并抽取正文：按 `charset` 解码、剥离 `script/style`、返回标题/正文/发布时间 |
| `weather` | 天气工具（wttr 后端），失败时由 Agent 自动改走检索 |
| preset | 声明式 YAML 列出会话启用的插件，Core 只做最小解析；用户配置优先、内置模板兜底 |
| TUI | 命令行聊天界面：备用屏幕、品牌横幅、消息区、状态行，工具调用以紧凑单行 trace 呈现 |

## 快速开始

```bash
# 安装命令
ln -sf /root/agent-harness/dragon /usr/local/bin/dragon

# 交互聊天（推荐现场演示）
dragon

# 单次任务：回答走 stdout，工具 trace 走 stderr
./dragon prompt "查一下湛江今天的天气实况和未来七天预报，数据要有来源"

# 查看融合链实际优先级
./dsh backends
```

## 测试与检查

```bash
npm test                    # 全量定向测试，80 项
npm run typecheck           # 主工程类型检查
npm run typecheck:plugins   # 插件工程类型检查
```

当前状态：`# tests 80`、`# pass 80`、`# fail 0`，类型检查 0 错误。

覆盖范围：websearch 四个后端（so360 / bing / serper / tavily）、融合链（优先级、降级、冷却、取消）、
`fetch` 正文抽取、`weather`、preset 解析、TUI trace 折叠、seed provider 与工具调用。

## 目录

```
agent-harness/
├── dragon / dsh                 启动脚本（dragon 为聊天入口，dsh 为诊断入口）
├── presets/standard/agent.cordis.yml   会话插件清单（preset）
├── src/
│   ├── main.ts                  CLI：参数解析、后端装配、agent 装配
│   ├── app/                     brand、env、preset 装配、agent、runtime
│   │   └── tui/                 screen（备用屏幕与折行）、shell（读键与渲染）、index（trace）
│   ├── core/                    agent、agent-loop、session、scope、tools、preset
│   └── plugins/
│       ├── websearch/           tool-spec、types、index，backends/{so360,bing,serper,tavily,fusion}
│       ├── fetch/               index，backends/http
│       ├── weather/             index，backends/wttr
│       ├── providers/seed/      模型 provider
│       └── tool-executor-native/
├── tests/                       *.spec.ts，node --test 运行
├── docs/                        websearch、search/backends、tui、presets、tool-memory
└── vendor/cordis/               Cordis 核心源码副本（供阅读）
```

## 设计要点

- **接口稳定、实现可变**：调用方只依赖 `SearchBackend`，新增后端不改工具层。
- **故障隔离**：融合链让任一检索供应商不可用都不中断 Agent；失败后端冷却若干次调用后自动重试。
- **配置与代码分离**：工具组合写在 preset，增删工具不需要改动 Core。
- **测试覆盖失败路径**：401、403、404、取消信号、全部后端失败都有用例。

## 文档

- `docs/websearch.md`：web-search 工具契约与用法
- `docs/search/backends.md`：四个后端与融合链设计
- `docs/tui.md`：命令行界面与 trace 渲染
- `docs/presets.md`：preset 格式与装配流程
- `docs/tool-memory.md`：检索质量反馈的设计草案

## 约定

详见 `AGENTS.md`：中文表达专业简洁；代码与注释遵循 DeepSeek Harness 风格；依赖装在 `.local/` 下；
测试文件命名 `*.spec.ts`。
