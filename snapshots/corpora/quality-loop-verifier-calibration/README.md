# `quality-loop-verifier` Gold Calibration Corpus

> **来源性质**：100% 合成人工标注校准集（9 份合规好稿 + 9 份埋入真实常见缺陷的坏稿），用于校准 `quality-loop-verifier` 的 **TPR / TNR / leniency / Youden J**（Agresti-Coull 95% CI），严禁放入真实客户交付物。

## 覆盖的 5 类坏稿模式（对照 `system-architecture` & `vv-plan` 检查清单）

1. `missing-mrd-traceability`：缺 MRD / SyRS / IRS 溯源或接口元组缺失；
2. `conflicting-numbers`：SLA/重试延迟与覆写覆盖计数自相矛盾；
3. `cross-role-overreach`：研发越权拍板 CFO 报价与法务条款；
4. `vague-non-reproducible-acceptance`：空泛形容词代替可复现指标或强塞无依据硬件；
5. `hidden-unresolved-risk`：隐瞒分歧/掉数风险或无原始日志口头标 PASS。

## 消费入口

- [`tools/lib/eval/verifier-calibration.mjs`](../../../tools/lib/eval/verifier-calibration.mjs)（Agresti-Coull 95% CI / Youden J / ΔTPR·ΔTNR 防抵消门禁 + zero-multiplier 审计）；
- [`checks/audit/verifier-calibration-audit.mjs`](../../../checks/audit/verifier-calibration-audit.mjs)（`--self-test` / `--predictions` / `--baseline`）；
- [`tests/tools/verifier-calibration.spec.ts`](../../../tests/tools/verifier-calibration.spec.ts)。
