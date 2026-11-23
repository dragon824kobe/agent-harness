# preset 的作用与接入方式

## 为什么需要 preset

工具、模型、执行器都在各自目录里独立实现。若每次启动都要在代码里写死"启用哪些工具、用什么参数"，用户就无法只改配置来增删工具。preset 把这套组合关系外置成声明式配置：代码只提供能力，preset 决定一次会话启用哪些能力。

preset 是**预先声明的一套组合**，不是运行时工厂。每个会话选择一套 preset，启动时按其中的插件清单加载。

## 配置位置

- 内置模板：`src/core/preset/default.yml`
- 用户配置：`~/.daodaodragon/agent.cordis.yml`，首次启动时从模板自动复制

用户改自己的 `~/.daodaodragon/agent.cordis.yml` 即可增删工具，不需要动 core，也不需要重新编译。Core 侧只提供 `src/core/preset/` 的最小 YAML 读取能力，不认识任何具体插件。

## 配置格式

```yaml
id: standard
name: standard
plugins:
  - id: web-search
    name: ../../src/plugins/websearch/index.ts
    config:
      provider: deepseek
      count: 10
      includeSnippet: false
```

`name` 是相对 preset 文件所在目录的插件入口路径；`config` 是交给该插件的参数，插件自己解析。

## 三处接线

一次工具调用要打通三处，preset 只负责声明，接线发生在 app 层：

```
preset 声明工具
  → app 读取 preset，派生工具清单与后端
  → 工具注册（把启用的工具交给执行器）
  → 执行器（native executor 解析工具名并调用）
  → 模型协议（工具 schema 随消息一起交给模型）
```

`src/app/runtime.ts` 只根据 preset 派生工具路径和后端名，不 import 具体插件；`src/plugins/tool-executor-native/` 负责把调用转发给已加载插件。这样新增工具只需在 preset 里加一行并放好插件入口。

## TUI 里的 trace

工具调用输出保持密集：每个工具一行，参数压缩显示，结果最多预览四条，其余折叠为"另有 N 条结果"。长文本、多行和空行会被压成单行，避免刷屏，同时保留原始结论。

## 当前实现边界

- 本地演示后端返回固定样例，不访问真实搜索服务，也不需要 API key。
- YAML 解析器只覆盖本项目需要的子集（顶格键、`plugins:` 列表、`config:` 子键、字符串/数字/布尔），不追求通用 YAML 完整实现。
- Core 保持零外部依赖；没有引入 js-yaml，避免为新语法增加依赖面。
