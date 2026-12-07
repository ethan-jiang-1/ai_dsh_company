---
status: 调研中
opened: 2026-12-07
---

# DSH 0.2.2 升级后测试、探针、检测、日志与 E2E 能力借鉴盘点

> 问题：在 `vendor/dsh` 升级至 `dsh-v0.2.2-rc.5`（`9c2670d3bc`）后，全面对比本仓（`ai_dsh_company`）现有验证/探针/日志/E2E 体系与新版 `vendor/dsh` 上游工具链，梳理哪些新增或尚未吃透的能力值得借鉴进来提升插件研发质量与效率，哪些明确不搬。
> 消费者：用户 2026-12-07 直接委托的只读调研（本轮仅落研究材料，不改业务代码、测试、门禁或配置，待 Owner 审阅选型后再决定是否立卡）。
> 产出的卡：—

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-07-dsh-022-testing-probe-observability-survey.md](2026-12-07-dsh-022-testing-probe-observability-survey.md) | 一轮全景盘点：本仓现状防线 vs `vendor/dsh`（`0.2.2-rc.5`）四大域全量武器库、ROI 矩阵与明确不搬边界 | 2026-12-07 |
| [2026-12-07-detective-qa-escape-forensics-and-optimal-selection.md](2026-12-07-detective-qa-escape-forensics-and-optimal-selection.md) | 二轮侦探 QA 深挖与最优收敛：解剖 562 例真实逃逸缺陷与 `BUG-581..596` 案发现场，反推 DSH 原生「核心侦探 8 件套」、16/16 反事实拦截回测表与二次剪枝 | 2026-12-07 |
