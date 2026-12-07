---
status: 已定性
opened: 2026-12-07
---

# DSH 0.2.2 升级后测试、探针、检测、日志与 E2E 能力借鉴盘点

> 问题：在 `vendor/dsh` 升级至 `dsh-v0.2.2-rc.5`（`9c2670d3bc`）后，全面对比本仓（`ai_dsh_company`）现有验证/探针/日志/E2E 体系与新版 `vendor/dsh` 上游工具链，梳理哪些新增或尚未吃透的能力值得借鉴进来提升插件研发质量与效率，哪些明确不搬。
> 消费者：用户 2026-12-07 委托的调研与 Owner 落地授权；[DSH 0.2.2 原生测试与观测能力借鉴落地卡](../../settled_issues/2026-12-07-dsh-022-native-testing-and-observability-harvest.md)。
> 产出的卡：[2026-12-07-dsh-022-native-testing-and-observability-harvest.md](../../settled_issues/2026-12-07-dsh-022-native-testing-and-observability-harvest.md)
> 结论：严选 5 组最高 ROI、零重包/零新门禁的 DSH `0.2.2-rc.5` 原生能力落地（真持久化冷灌 `--seeded` 与语义几何/ARIA 稳态、tool-testkit 真工具管道与状态机属性不变量、`pluginInventory`/`--dump-config-schema`/`startup-*.log`/`web boot: warning` 运行态真源、Node 24 纯内置多帧 Zstd/`sessionStats` 对拍/`client-ui-stats`、KV Cache 前缀确定性守卫），明确拒绝照搬内部脚手架与低 ROI 基础设施。
> 归档：2026-12-07

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-07-dsh-022-testing-probe-observability-survey.md](2026-12-07-dsh-022-testing-probe-observability-survey.md) | 一轮全景盘点：本仓现状防线 vs `vendor/dsh`（`0.2.2-rc.5`）四大域全量武器库、ROI 矩阵与明确不搬边界 | 2026-12-07 |
| [2026-12-07-detective-qa-escape-forensics-and-optimal-selection.md](2026-12-07-detective-qa-escape-forensics-and-optimal-selection.md) | 二轮侦探 QA 深挖与最优收敛：解剖 562 例真实逃逸缺陷与 `BUG-581..596` 案发现场，反推 DSH 原生「核心侦探 8 件套」、16/16 反事实拦截回测表与二次剪枝 | 2026-12-07 |
