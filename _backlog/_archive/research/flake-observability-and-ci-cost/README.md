---
status: 已定性
opened: 2026-12-24
---

# Flake 可观测性、等待面与 CI 成本治理：借鉴与本仓设计研究

> 问题：对照兄弟仓 ai_dsh_assitant 的 flake 治理方案，结合本仓测试/车道/CI 实测盘面，厘清直接吸纳、改形吸纳、明确不抄与新发现缺口，收敛可拆卡落地的最小设计
> 消费者：[2026-12-24-flake-observability-wait-and-ci-cost-governance.md](../../settled_issues/2026-12-24-flake-observability-wait-and-ci-cost-governance.md)（源自用户 2026-12-24 委托评估 `ai_dsh_assitant/_backlog/issues/261224-flake-observability-and-quarantine.md`）
> 产出的卡：[2026-12-24-flake-observability-wait-and-ci-cost-governance.md](../../settled_issues/2026-12-24-flake-observability-wait-and-ci-cost-governance.md)
> 结论：全量需求收敛至单一落地卡（S1 CI 缓存闭环与四工作流失败现场上传 → S2 零侵占观测与 `--repeat` 诊断 → S3 活体并发 flake 与等待簇收敛 → S4 3× 暖机复测与 CI 成本收账 → S5 文档/Note/盲审收口），不拆多卡、不建 `.skip` quarantine、守住 `vitest run` 与 §P2 硬顶。
> 归档：2026-12-24

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-24-flake-observability-and-ci-cost-audit.md](2026-12-24-flake-observability-and-ci-cost-audit.md) | 双仓对照、本仓实测盘面（本地并发 flake + 等待面普查 + CI 缓存失效与现场黑洞取证）、借鉴矩阵与待决选型 | 2026-12-24 |
