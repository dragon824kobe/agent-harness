# `src/core/agent` 模块依赖图

本目录是 `deepseek-ai/deepseek-harness` 仓库 `packages/core/agent/src/` 的展开快照，共 8 个 `.ts` 文件，按课堂要求扁平放置，未嵌套多级目录。底座阶段只作接口阅读与后续接线的参照，未参与运行。

## 文件职责

| 文件 | 职责 |
| --- | --- |
| `index.ts` | 公共入口：注册 `AgentRegistry` 服务，重导出其余模块 |
| `types.ts` | Agent、模型选择、回合边界等公共类型 |
| `runtime-types.ts` | 运行时选项、取消原因、逐步决策类型 |
| `dispatch.ts` | Agent 事件分发与上下文装配 |
| `projection.ts` | 回合边界投影定义 |
| `model-selection.ts` | 模型选择投影与安装逻辑 |
| `consumed-work.ts` | 已消费工作量的判定 |
| `archive-admission.ts` | 归档准入钩子 |

## 依赖关系图

实线表示运行时导入（含 `index.ts` 的重导出），虚线表示仅类型导入。

```mermaid
graph TD
  index["index.ts<br/>公共入口"]
  types["types.ts"]
  runtime["runtime-types.ts"]
  dispatch["dispatch.ts"]
  projection["projection.ts"]
  model["model-selection.ts"]
  consumed["consumed-work.ts"]
  archive["archive-admission.ts"]

  index -->|值导入| archive
  index -->|值导入| projection
  index -->|重导出| runtime
  index -->|重导出| types
  index -->|重导出| model
  index -->|重导出| consumed
  index -->|重导出| dispatch
  index -.->|类型| types
  index -.->|类型| runtime

  archive -.->|类型| types
  dispatch -.->|类型| types
  projection -.->|类型| types
  model -.->|类型| runtime
  model -.->|类型| types
  runtime -.->|类型| types
```

`index.ts` 同时承担两类角色：它真实 `import` 了 `archive-admission.ts` 与 `projection.ts` 的值，并 `export * from` / `export { ... } from` 其余六个文件。区分两者，才能判断改动哪个文件会触发运行时行为变化。

## 对外依赖列表

| 依赖 | 使用文件 | 类型 | 说明 |
| --- | --- | --- | --- |
| `@deepseek-ai/cordis` | `index.ts` 等 5 个文件 | 运行时 / 类型 | `Context`、`Service`、`FiberState`、`symbols` |
| `@deepseek-ai/dsh-scope` | `index.ts`、`dispatch.ts`、`runtime-types.ts` | 运行时 / 类型 | `scopeTarget`、`Scoped` |
| `@deepseek-ai/dsh-session` | `index.ts`、`consumed-work.ts`、`types.ts` 等 | 类型 | Session 与事件类型 |
| `@deepseek-ai/dsh-session-projection` | `index.ts`、`projection.ts`、`model-selection.ts` | 类型 | `ProjectionDefinition`、`ProjectionHandle` |
| `@deepseek-ai/dsh-system-prompt` | `dispatch.ts`、`runtime-types.ts` | 类型 | `AssembleContext` |
| `@deepseek-ai/dsh-llm`（含 `/brand`、`/types`） | `model-selection.ts`、`types.ts` | 运行时 / 类型 | 模型与消息类型 |
| `@deepseek-ai/dsh-brand` | `projection.ts` | 运行时 | `brandNumber` |
| `@deepseek-ai/dsh-typert-protocol` | `types.ts` | 类型 | `TypertContext`、`TypertLookup` |
| `@deepseek-ai/dsh-util-values` | `types.ts` | 类型 | `JsonValue` |
| `@deepseek-ai/dsh-workspace`（含 `/types`） | `archive-admission.ts`、`types.ts` | 类型 | `SessionActivity` |
| `zod` | `projection.ts`、`model-selection.ts` | 运行时 | 投影配置校验 |
| `node:async_hooks` | `index.ts` | 运行时 | `AsyncLocalStorage` |
| `node:util/types` | `index.ts` | 运行时 | `isPromise` |

## Cordis 服务依赖

`index.ts` 中的 `AgentRegistry` 声明了 `static inject = ['sessionProjections']`，并在初始化时调用 `this.ctx.sessionProjections.register(turnBoundaryProjectionDefinition)`。该服务不由本目录定义，也不通过 `import` 引入，属于**按名字解析的 Cordis 服务依赖**：即使只出现类型层面的引用，运行时仍必须由上游插件提供，否则注册会失败。

## 底座阶段的安装状态

- 已通过 pnpm 使用已发布的 `cordis` 核心包。
- 未安装可选的 Loader、`include` 插件，也未安装完整 DSH 应用。
- 上表 `@deepseek-ai/*` 依赖目前没有全部落地，因此 `tsconfig.json` 的 `include` 暂不包含 `src/core/`。
