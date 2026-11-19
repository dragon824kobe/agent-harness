# TUI 视觉规范与命令设计

仍通过应用组装入口接入。设计基于当前 TypeScript Core，并对齐产品需求。

最新目标视觉规范见 TUI 视觉规范：Codex CLI 风格，以用户提供的截图为依据。本文保留功能、交互与当前实现说明；规范为准。

## 1. 命令

命令入口：

| 命令 | 用途 |
| --- | --- |
| `dsh` | 进入交互式聊天，连续多轮对话。 |
| `dsh prompt "任务内容"` | 执行一次任务，输出答案后退出。 |
| `dsh prompt "整理官方公告" > report.md` | 将最终答案保存到文件；进度和错误写入 stderr。 |
| `dsh --help` | 查看命令说明。 |
| `dsh --config /path/config.json` | 指定用户配置文件。 |

`--help` 采用 Codex 风格的 Usage、Commands、Arguments、Options 分区，使用缩进与对齐列，选项名称左对齐、值保持同行；交互终端中标题加粗并加下划线，命令与选项加粗，重定向时输出纯文本。

两种执行模式使用同一套 Agent、模型配置和工具。后续接入 PTC（由模型编写程序组织工具调用）时，两种模式共用该链路，展示一次完整的 Agent 任务：可以直接回答，也可以执行多步工具调用后回答。

交互模式复用当前会话；每次 `prompt` 调用创建独立会话。当前 Core 的 Session 仅保存在内存中；设计要求两种模式一般支持记录与查阅，暂不提供退出后恢复对话。

可直接运行根目录脚本 `./dsh`、`./dsh --help` 或 `./dsh prompt "任务"`。它使用项目本地 Node 和 tsx，不依赖 build。

`pnpm dsh` 通过 tsx 直接执行 `src/main.ts`，无需 build；`pnpm dev` 保留为等价入口。源码运行：`pnpm dsh`。
