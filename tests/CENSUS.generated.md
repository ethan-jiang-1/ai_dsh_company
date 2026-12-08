# 测试资产盘子（生成物，勿手改）

> 生成 = `pnpm exec tsx tools/repo/test-census.ts --write`；一致性门 = `tests/repo/budget/test-census.spec.ts`（不一致即红）。
> 数据源 = `tools/lib/core/asset-lanes.ts`（登记 + lane）+ 盘上目录计数；失败类词表 = `tests/failure-classes.md`。

## 汇总

| 指标 | 数量 |
|---|---|
| 冒烟 | 20 |
| 探针 | 6 |
| 结构门禁 | 72 |
| keyless spec 文件 | 344 |
| 门禁自测（tests/checks） | 20 |
| fast lane | 4 |
| surface lane | 6 |
| weekly lane | 12 |
| 未分类失败类 | 0 |
| 无消费者资产 | 0 |

## 失败类分布

| 失败类 | 资产数 |
|---|---|
| 会话持久化 | 7 |
| 配置组合 | 5 |
| client UI | 3 |
| 文档指针 | 3 |
| 模型可见文本 | 3 |
| 工具定义 | 2 |
| Agent行为合规 | 1 |
| 子进程并发 | 1 |
| 导出形态 | 1 |

## 字段（v2）

`shape` = example | generator | model | meta（当前默认 example）；`replaceBy` / `retireWhen` = 替代资产 / 退役条件（— = 未排期）。`消费者` = 自动调度 lane 数 + 代码/夹具引用与 CLI/docs 脚本路径引用文件数。

## 冒烟

| 资产 | kind | lane | 失败类 | shape | 消费者 |
|---|---|---|---|---|---|
| workflow-contract | classic | fast + surface + weekly | 工具定义 | example | 3 |
| present-catalog | classic | fast + surface + weekly | 会话持久化 | example | 4 |
| company-root-process | classic | fast + surface + weekly | 子进程并发 | example | 4 |
| snapshot-motion | classic | fast + weekly | 会话持久化 | example | 3 |
| client-load | browser | surface + weekly | client UI | example | 13 |
| preset | classic | surface + weekly | 配置组合 | example | 18 |
| replay | classic | surface + weekly | 会话持久化 | example | 18 |
| company-entry | classic | weekly | 配置组合 | example | 2 |
| install-lifecycle | classic | weekly | 配置组合 | example | 2 |
| isolation-matrix | classic | weekly | 配置组合 | example | 2 |
| ui-scene | browser | weekly | client UI | example | 21 |
| channel-matrix | classic | 手动（要真实全局 dsh + 网络 + 已导出 _dist；发布前手动跑 --channel all） | 配置组合 | example | 1 |
| release | classic | 手动（分钟级构建 + pack；由 release --verify 调度，不进每周 sweep） | 导出形态 | example | 15 |
| probe | model | 手动（真模型连通档（~6s；仅验挂载/回话/人格），按角色/preset 改动触发） | 模型可见文本 | example | 8 |
| delegation | model | 手动（真模型 1 条 prompt（升 pin 或委托边界改动时）） | 工具定义 | example | 6 |
| behavior-eval | model | 手动（真模型 ~$1–3/repeat=3（--mock 支持无 key 闭环）；按行为判据/preset 职责/delegation 改动验收触发） | Agent行为合规 | model | 7 |
| attention-e2e | model | 手动（真模型 + 多用户并发 lane，人工在场时跑） | 模型可见文本 | example | 1 |
| human-loop-e2e | model | 手动（真模型 + 真浏览器 ~$1–2，人工在场时跑） | 模型可见文本 | example | 1 |
| entry-probe | model | 手动（真模型认证档；入口链文档改动后手动跑） | 文档指针 | example | 1 |
| generative | classic | weekly | 文档指针 | generator | 5 |

## 探针（调试面，不进自动 lane）

| 资产 | 域 | 失败类 | shape | 消费者 |
|---|---|---|---|---|
| ask-latency-probe | analyze | 会话持久化 | example | 2 |
| diagnose-probe | analyze | 会话持久化 | example | 3 |
| explore-evidence-probe | analyze | 会话持久化 | example | 3 |
| notes-audit-probe | analyze | 文档指针 | example | 3 |
| orient-probe | analyze | 会话持久化 | example | 6 |
| cdp-probe | browser-visual | client UI | example | 18 |
