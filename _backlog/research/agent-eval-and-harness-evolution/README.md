---
status: 已定性
opened: 2026-11-29
---

# agent-eval-and-harness-evolution：产品 Agent 行为评估与演化卫生体系调研（RE-01/02/04 × DSH 原生）

> 问题：在 2026-11-29 测试资产整备 Wave 1–4 补齐研发侧测试底座之后，对照外部研究线（`RE-01` 测试策略 / `RE-02` Harness 控制面 / `RE-04` 生产级 Agent 评测工程）与 `vendor/dsh`（`dsh-v0.2.1-rc.5`）原生能力，本仓在「产品 Agent 行为评估」与「长期规则/工具面演化卫生」上还缺什么？如何零造轮子、以 `/goal` 可推进的长远波次收口？
> 消费者：[Eval Wave 1（已结）](../../_archive/settled_issues/2026-11-29-eval-wave1-diet-and-minefield-oracle.md) · [Eval Wave 2（已结）](../../_archive/settled_issues/2026-11-29-eval-wave2-dsh-sdk-eval-harness.md) · [Eval Wave 3（已结）](../../_archive/settled_issues/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md) · [Eval Wave 4](../../issues/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md)
> 产出的卡：[Eval Wave 1（已结）](../../_archive/settled_issues/2026-11-29-eval-wave1-diet-and-minefield-oracle.md) · [Eval Wave 2（已结）](../../_archive/settled_issues/2026-11-29-eval-wave2-dsh-sdk-eval-harness.md) · [Eval Wave 3（已结）](../../_archive/settled_issues/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md) · [Eval Wave 4](../../issues/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md)
> 结论：本仓研发侧 Harness 已达 L2+，但产品侧多角色 Agent 评估仍处 L0.5（全员 `n=1` + 隐藏重试、共享可变排练场、喂答案提示词、`probe --full` 空壳正则、无 `pass^k`/条件 NFR/三元组锁、50+ 工具面过胖且缺规则代谢）。核心解法是先将铁律内化进 `docs/testing.md` / `docs/policy.md` / `tests/failure-classes.md` / `.agents/skills/agent-eval-definition/`（决策记忆见 [Eval Wave 0 宪章内化 Note](../../../notes/implemented/2026-11-29-agent-eval-constitution-and-dsh-native-roadmap.md)），再复用 `vendor/dsh` 原生载体（`dsh-sdk-client`、`sandbox-local`、`captureWorkspaceSnapshot`、`dsh-tools.guard/restrict`、`dsh-session-query/stats/telemetry`、`dsh-feedback`、`dsh-llm-mock-server`）分 4 个依赖递增的 `/goal` 波次落地。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-11-29-re01-02-04-gap-audit-and-dsh-fit.md](2026-11-29-re01-02-04-gap-audit-and-dsh-fit.md) | 对照 `RE-01` / `RE-02` / `RE-04` 实测盘点本仓强项与 8 项结构性缺口，明确为何不重复造轮子与四波次顺序 | 2026-11-29 |
| [2026-11-29-dsh-native-eval-primitives.md](2026-11-29-dsh-native-eval-primitives.md) | `vendor/dsh`（`dsh-v0.2.1-rc.5`）原生评估/隔离/观测/反馈载体逐包核查清单、复用映射与反面警示 | 2026-11-29 |
