# TUI 视觉规范与命令设计

仍通过应用组装入口接入。设计基于当前 TypeScript Core，并对齐产品需求。

最新目标视觉规范见 TUI 视觉规范：Codex CLI 风格，以用户提供的截图为依据。本文保留功能、交互与当前实现说明；规范为准。

## 1. 命令

命令入口：

| 命令 | 用途 |
| --- | --- |
| `daodaodragon` | 进入交互式聊天，连续多轮对话。 |
| `daodaodragon prompt "任务内容"` | 执行一次任务，输出答案后退出。 |
| `daodaodragon prompt "整理官方公告" > report.md` | 将最终答案保存到文件；进度和错误写入 stderr。 |
| `daodaodragon --help` | 查看命令说明。 |
| `daodaodragon --config /path/config.yml` | 指定 preset 文件，替代 `~/.daodaodragon/agent.cordis.yml`。 |

交互模式内置命令：

| 输入 | 作用 |
| --- | --- |
| `/exit`、`/quit` | 退出。 |
| `/clear` | 清空会话上下文，下一轮重新开始。 |
| `/help` | 查看内置命令。 |
| `Ctrl-C` | 中断当前任务，保留上下文继续对话。 |

每轮把模型正文实时写入 stdout，工具调用轨迹写在 stderr；`prompt` 模式重定向时只留最终答案。

`--help` 采用 Codex 风格的 Usage、Commands、Arguments、Options 分区，使用缩进与对齐列，选项名称左对齐、值保持同行；交互终端中标题加粗并加下划线，命令与选项加粗，重定向时输出纯文本。

两种执行模式使用同一套 Agent、模型配置和工具：`runAgent` 依次执行「模型请求 → 工具调用 → 结果回填」，直到模型不再请求工具或达到步数上限。模型经 seed 适配器（火山方舟兼容接口）流式返回；工具由 preset 决定，默认启用 `websearch`、`fetch` 与 `weather`。

交互模式复用内存中的消息历史；每次 `prompt` 调用创建独立会话。会话暂不落盘，退出后无法恢复。

可直接运行根目录脚本 `./daodaodragon`、`./daodaodragon --help` 或 `./daodaodragon prompt "任务"`。它使用项目本地 Node 和 tsx，不依赖 build。

`pnpm daodaodragon` 通过 tsx 直接执行 `src/main.ts`，无需 build。

把脚本软链到 PATH 后，任意目录输入 `daodaodragon` 即可打开聊天界面：

```bash
ln -sf /root/agent-harness/daodaodragon /usr/local/bin/daodaodragon
```

脚本用 `readlink -f` 解析自身路径，并按绝对路径加载 tsx，因此在任何工作目录下都能启动。
