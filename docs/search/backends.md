# Web Search 后端扩展方案

## 现有接入

`websearch` 是唯一对模型暴露的工具名。后端各自实现 `SearchBackend` 契约（`name` + `search(request, signal)`），返回统一的 `SearchResponse`。工具层负责 `count` 归一（1–50）、URL 去重和正文开关，后端只做"查询 → 统一结果列表"。

已实现后端：

| 后端 | 位置 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| deepseek | `backends/deepseek.ts` | Bearer | DeepSeek Chat 兼容接口 |
| bing | `backends/bing.ts` | 无 | HTML 抓取，离线环境兜底 |
| serper | `backends/serper.ts` | `X-API-KEY` | Google SERP，`organic[]` |
| tavily | `backends/tavily.ts` | Bearer | Tavily Search，`results[]` |

## Serper / Tavily 的接入边界

本次只新增两个后端文件与对应测试、文档，**不改**工具接口、应用配置和路由逻辑。两个新后端与既有后端实现同一 `SearchBackend` 接口，任何人可在应用组装处替换后端，模型侧无感知。

wire 差异在各自文件内部消化：
- Serper：`POST https://google.serper.dev/search`，header `X-API-KEY`，body `{q, num}`，读 `organic[].{title,link,snippet}`；
- Tavily：`POST https://api.tavily.com/search`，header `Authorization: Bearer`，body `{query, max_results, search_depth}`，读 `results[].{title,url,content}`。

测试用本地临时 HTTP 端口与假密钥校验请求格式和字段映射，不请求真实服务、不需要真实 key。

## 动态后端优先级（后续方案）

目标：根据"检索质量"和"工具调用精准程度"动态调整后端优先级，例如短时间内命中率高、响应快的后端排前面。

设计要点：
1. 保留单一 `websearch` 入口，由插件选择后端；工具接口、应用配置、路由逻辑保持不变。
2. 引入轻量反馈工具：Agent 判断哪些结果真正有用，只把"有用"且 URL 确实来自该次结果的反馈记入统计。
3. 每个 Agent 分别保存各后端最近 50 条明确反馈，以及最近 50 次请求的可用性；质量占排序分 85%，可用性占 15%；每第 10 次搜索给其他可用后端一次机会，避免一直只用一家。
4. 统计先保存在插件内存，重启清空；更持久的方案见 `docs/tool-memory.md`。
5. 关键限制：这里只衡量当前 Agent 的实际使用效果，不是搜索引擎的客观质量排名；权重是待实测的初始值。

"有用"依赖 Agent 判断，程序只能核对反馈 URL 是否确实来自该次结果，不能自动证明它支持结论——因此这套统计是经验，不是事实。
