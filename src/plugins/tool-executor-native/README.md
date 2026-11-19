# native tool executor

复用 Core 已有的工具声明转换、批处理和执行管线。插件只负责把 preset 声明的工具名解析为已加载的插件，并把调用交给 Core 执行。

- 入口：`src/plugins/tool-executor-native/index.ts`
- 契约：`createExecutor(plugins).execute({ name, args }, signal)`
- 未启用的工具直接拒绝，不读取网络，不加载真实模型。
