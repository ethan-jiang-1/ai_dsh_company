# 测试资产盘子（生成物，勿手改）

> 生成 = `node tools/repo/test-census.mjs --write`；一致性门 = `tests/repo/budget/test-census.spec.ts`（不一致即红）。
> 数据源 = `tools/lib/core/asset-lanes.mjs`（登记 + lane）+ 盘上目录计数；失败类词表 = `tests/failure-classes.md`。

## 汇总

| 指标 | 数量 |
|---|---|
| 冒烟 | 30 |
| 探针 | 8 |
| 结构门禁 | 75 |
| keyless spec 文件 | 309 |
| 门禁自测（tests/checks） | 12 |
| fast lane | 4 |
| surface lane | 6 |
| weekly lane | 21 |
| 未分类失败类 | 0 |
| 无消费者资产 | 8 |

## 失败类分布

| 失败类 | 资产数 |
|---|---|
| 配置组合 | 9 |
| 会话持久化 | 8 |
| 模型可见文本 | 6 |
| client UI | 5 |
| 子进程并发 | 3 |
| 文档指针 | 3 |
| 工具定义 | 2 |
| 导出形态 | 1 |
| 注册生命周期 | 1 |

## 字段（v2）

`shape` = example | generator | model | meta（当前默认 example）；`replaceBy` / `retireWhen` = 替代资产 / 退役条件（— = 未排期）。`消费者` = 自动调度 lane 数 + tests/checks/tools/probes/run 里引用该资产名的文件数。

## 冒烟

| 资产 | kind | lane | 失败类 | shape | 消费者 |
|---|---|---|---|---|---|
| workflow-contract | classic | fast + surface + weekly | 工具定义 | example | 3 |
| present-catalog | classic | fast + surface + weekly | 会话持久化 | example | 4 |
| company-root-process | classic | fast + surface + weekly | 子进程并发 | example | 3 |
| snapshot-motion | classic | fast + weekly | 会话持久化 | example | 3 |
| client-load | browser | surface + weekly | client UI | example | 8 |
| preset | classic | surface + weekly | 配置组合 | example | 9 |
| replay | classic | surface + weekly | 会话持久化 | example | 13 |
| company-entry | classic | weekly | 配置组合 | example | 2 |
| concurrent-home | classic | weekly | 子进程并发 | example | 1 |
| external-workspace | classic | weekly | 子进程并发 | example | 1 |
| interrupted-install | classic | weekly | 配置组合 | example | 1 |
| isolation-matrix | classic | weekly | 配置组合 | example | 1 |
| multi-install | classic | weekly | 配置组合 | example | 1 |
| permissions-recovery | classic | weekly | 配置组合 | example | 1 |
| profile-row | classic | weekly | 配置组合 | example | 1 |
| revoke-recovery | classic | weekly | 注册生命周期 | example | 1 |
| upgrade-while-running | classic | weekly | 配置组合 | example | 2 |
| client-error-chain | browser | weekly | client UI | example | 1 |
| multi-window-banner | browser | weekly | client UI | example | 1 |
| ui-scene | browser | weekly | client UI | example | 9 |
| channel-matrix | classic | 手动（要真实全局 dsh + 网络 + 已导出 _dist；发布前手动跑 --channel all） | 配置组合 | example | 1 |
| release | classic | 手动（分钟级构建 + pack；由 release --verify 调度，不进每周 sweep） | 导出形态 | example | 6 |
| probe | model | 手动（真模型档（连通 ~6s / 内容 --full 5–10min），按内容改动触发） | 模型可见文本 | example | 4 |
| delegation | model | 手动（真模型 1 条 prompt（升 pin 或委托边界改动时）） | 工具定义 | example | 4 |
| presence-e2e | model | 手动（真模型 ~$1，按在场/协作面验收触发） | 模型可见文本 | example | 0 |
| product-team-e2e | model | 手动（真模型 ~$1，按组队/判据面验收触发） | 模型可见文本 | example | 0 |
| attention-e2e | model | 手动（真模型 + 多用户并发 lane，人工在场时跑） | 模型可见文本 | example | 1 |
| human-loop-e2e | model | 手动（真模型 + 真浏览器 ~$1–2，人工在场时跑） | 模型可见文本 | example | 1 |
| entry-probe | model | 手动（真模型认证档；入口链文档改动后手动跑） | 文档指针 | example | 0 |
| generative | classic | weekly | 文档指针 | generator | 4 |

## 探针（调试面，不进自动 lane）

| 资产 | 域 | 失败类 | shape | 消费者 |
|---|---|---|---|---|
| ask-latency-probe | analyze | 会话持久化 | example | 0 |
| diagnose-probe | analyze | 会话持久化 | example | 0 |
| explore-evidence-probe | analyze | 会话持久化 | example | 1 |
| notes-audit-probe | analyze | 文档指针 | example | 0 |
| orient-probe | analyze | 会话持久化 | example | 3 |
| propose-sampler-probe | analyze | 模型可见文本 | example | 0 |
| session-log-export-probe | analyze | 会话持久化 | example | 0 |
| cdp-probe | browser-visual | client UI | example | 10 |
