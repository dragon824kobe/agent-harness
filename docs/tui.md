# TUI 视觉规范与命令设计

仍通过应用组装入口接入。设计基于当前 TypeScript Core，并对齐产品需求。

界面采用聊天式布局：顶部一行标题与运行状态，正文按消息流排版，底部输入行与快捷键提示，不使用整框边框。

## 0. 界面

```
  ◆ daodaodragon · deepseek-chat                              ● 就绪 · 1 轮
────────────────────────────────────────────────────────────────────────────
  ▌ 最近一周 AI 编程助手有什么新进展？
  ## 本周进展

  更新集中在 GitHub Copilot 与 Claude Code，方向都是「多模型编排」。

  • **Copilot Fusion** 进入 Terminal-Bench 4.1 公开榜，解决率 71.2%
  • 用 `fetch` 读到的 changelog 正文，日期为 2026-11-17
────────────────────────────────────────────────────────────────────────────
  › 再详细说说 Fusion
    Enter 发送 · PgUp 翻看 · /help 命令 · /exit 退出
```

排版约束：

- 用户消息用强调色竖条 `▌` 起头，续行与正文左对齐；助手消息为纯文本，靠留白分隔。
- 助手正文做行内 Markdown 处理：`##` 标题加粗着色，`-` 列表转 `•`，`**粗体**` 与 `` `代码` `` 保留层级。表格不处理。
- 宽度按可见列计算，含 ANSI 色码、全角字符、韩文与 emoji；每行补齐到同一列宽。英文在空格处断行，中文按列硬折。
- 输入行始终显示光标，位置按已输入文本的可见宽度定位；输入超长时显示末尾。
- 忙碌时标题行右侧显示转圈与当前工具，正文实时追加流式文本；`PgUp`/`PgDn` 翻看历史。
- 重绘走「回到首行 + 逐行擦除」，不清屏，避免闪烁。管道运行时不做动画，只在每条消息边界输出一帧。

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
| `PgUp`、`PgDn` | 向上翻看历史、回到底部。 |
| `Ctrl-U` | 清空当前输入行。 |
| `Ctrl-C` | 退出交互模式。 |

交互模式下工具轨迹显示在标题行右侧的状态区，不写 stderr：全屏绘制期间写 stderr 会直接打进画面。`prompt` 模式仍把轨迹写 stderr，答案走 stdout，便于重定向。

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
