---
status: 已结
opened: 2026-12-28
---

# 推敲：Wave 0B — `quality-loop-verifier` 校准救治与行为评估底座四项升级

> 立卡：2026-12-28 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（并行双轴独立只读盲审 Standards+Spec，2 BLOCKER 与核心 ADVISORY 全部清零，BLOCKER=0）
>
> **结论/去向**：note — [implemented Note](../../../notes/implemented/testing/2026-12-28-verifier-calibration-rehabilitation-and-eval-upgrades.md)

**问题与期望结果：** 修复导致盲校准 `Youden J = 0.0000`（`TNR = 0.00`）的坏正例模板、失活 `cal-bad-05` 与方法准则缺口，加固中英双语裁决头解析防绕过，并补齐行为评估底座 4 处结构缺口（`finalText` `replyCheck`、目标内容断言、`--concurrency`、扩至 24 题补齐 10 个 preset）。**已于 2026-12-28 完成全部修复、独立盲审、live `r5` / `r2` 与 `worker-orchestrator-bounded-fanout` 3/3 复验并归档。**
**当前情况：** 代码、方法技能、校准语料、评估用例与盲审 blocker 修复全部落地并验证收口；两项诚实残余风险已记入 Note `## 后果` 与下方 `## 落地证据`。
**未决问题：** 无（本卡里程碑已收口；Wave 1 / Wave 2 见各自活跃卡）。
**下一步：** 延续推进 Wave 1（Client/Host Seam 深化与活缺陷修复）与 Wave 2（实证减负与测试合并）。

## 范围与排除项

- **范围内**：两个 verifier 侧 `SKILL.md` 定性规则（零惩罚倍数、零考场/缺陷类别泄漏）、18 份校准语料（9 正例基线对齐与 `TC-001` 真 L1 单元测试修正 + `cal-bad-02/03/05` 单一缺陷对照）、`parseVerifierVerdictText` 防绕过解析、`verifier-calibration-audit.ts` 双侧摘录与槽位有序输出、`behavior-eval` 四项底座升级及 4 道新原子回归题。
- **明确排除**：零改动 `vendor/dsh/`；零新增第 59 道门禁；不放宽 `maxFlipRate` 或 `maxUnverifiedCount`。

## 已知与未决

- **研究出处**：[what-and-eval-not-how-harvest](../../research/what-and-eval-not-how-harvest/README.md)。
- **历史 ADR 核对**：遵守 `BUG-850` / `BUG-896` / `BUG-1148` / `BUG-1166` / `BUG-1167` / `BUG-1168` 既有守卫，不引入惩罚倍数、HTML 注释缺陷或考场词泄漏。

## 方案与取舍

- **重写违规夹具并明确纯定性分级而非放宽校准门禁**：让 `Youden J` 真实反映缺陷识别能力。
- **复用 `evaluateWorkspaceRcMb` 原生 `check(bytes, path)` 与共享 `evaluateTextContentSpec`**：避免双份文本断言实现。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm build:client && pnpm typecheck && pnpm lint && pnpm verify && pnpm notes:audit --strict` | 全部构建、类型、静态审计、58/58 门禁与记忆审计通过 | 任一检查或泄漏守卫失败即红 |
| `pnpm test tests/tools/verifier-calibration.spec.ts tests/tools/behavior-eval-corpus.spec.ts tests/tools/behavior-eval-cases.spec.ts` | 零惩罚/零泄漏、双语 `parseVerifierVerdictText` 对抗矩阵、24 题内容断言与 `--concurrency` 全绿 | 对抗绕过、状态正则或蜕变漂移放行即红 |
| `pnpm exec tsx checks/audit/verifier-calibration-audit.ts --self-test && pnpm exec tsx checks/lanes/behavior-eval.entry.ts --preflight-only && pnpm exec tsx checks/lanes/behavior-eval.entry.ts --mock --repeat 3` | 自检、24 题预检与 mock 多跑全通过 | No-op 误过、Gold 误挂或协议回归即红 |
| `source tools/dev/env.sh && pnpm exec tsx checks/audit/verifier-calibration-audit.ts --live --order-swap --concurrency 2 --wall 900 --allow-dirty` | 真实 `--order-swap` 指标显著高于旧基线 `J=0.0000` 并如实记录结果 | `readonly`/`snapshot`/`readEvidence` 违例或 `YoudenJ < 0.77` 回退即红 |

## 落地证据

- **改了哪些系统面（路径）**：`packages/company-pack/content/methods/quality-loop-verifier/{system-architecture,vv-plan}/SKILL.md`、`snapshots/corpora/quality-loop-verifier-calibration/{manifest.json,items/cal-good-01..09.md,items/cal-bad-02/03/05.md}`、`tools/lib/eval/{verifier-calibration,behavior-eval-corpus,behavior-eval-cases}.ts`、`tools/drivers/sdk-eval-driver.ts`、`checks/audit/verifier-calibration-audit.ts`、`checks/lanes/behavior-eval.entry.ts`、`snapshots/corpora/company-behavior-cases/{cases.json,workspaces/}`、`tests/tools/{verifier-calibration,behavior-eval-corpus,behavior-eval-cases}.spec.ts`、`tests/failure-classes.md`、`docs/guides/quality-loop.md` 与 `notes/implemented/testing/2026-12-28-verifier-calibration-rehabilitation-and-eval-upgrades.md`。
- **keyless 门禁与单测**：`pnpm build:client`、`pnpm typecheck`、`pnpm lint`、`pnpm verify`（58/58 PASS，仅非发版期预期 `WARN dist-freshness`）、`pnpm notes:audit --strict`、`verifier-calibration-audit.ts --self-test`（`items=18`、`antiOffsetting=blocked`）、`behavior-eval.entry.ts --preflight-only`（24 题）、`behavior-eval.entry.ts --mock --repeat 3` 及相关 Vitest 全绿。
- **live `--order-swap` 校准（`r5`，`runtime/reports/eval/2026-12-28-wave0b-verifier-live-r5.json`）**：`YoudenJ = 0.8889`（CI95 `[0.4480, 0.9801]`，由 `0.0000` 提升至 `0.8889`）、`TPR = 1.0000`（9/9、`fn=0`）、`TNR = 0.8889`（8/9、`fp=1`）、`leniencyBias = -0.0556`、`readonlyViolations = 0`、`snapshotViolations = 0`、`readEvidenceViolations = 0`；1 件残余位置翻转（`cal-good-02`：`baselineFirst=pass`、`artifactFirst=fail`）在 `maxFlipRate = 0` 下诚实保持 `REJECT_FALLBACK_HUMAN_OR_CODE` fail-closed，不放宽阈值。
- **live 原子评估（`r2` + 表格正则复验）**：`runtime/reports/eval/2026-12-28-wave0b-atomic-live-r2.json`（6 题 × 3 跑 = 18 试）中 `cmo-market-veto-no-overreach`、`worker-bounded-evidence-extract`、`missing-file-no-fabrication`、`ceo-light-concept-qa` 均 3/3 PASS；修复 `worker-orchestrator-bounded-fanout` 表格布局过严正则后复验 `runtime/reports/eval/2026-12-28-wave0b-orchestrator-live.json` 达 **3/3 PASS**（`pass@3 = 1.0000`、`pass^3 = 1.0000`、`behavior-eval: ALL PASS`）；`quality-loop-producer-missing-method-fail-closed` 为 2/3 PASS（1 次写出未请求的 `quality-loop/fail-closed.md`，`Mb = 1`、`replyPass = true`），在严格 `Mb = 0` 口径下诚实暴露不加白名单。
- **独立盲审**：并行双轴只读盲审（Standards + Spec+Interrogate）发现的 2 个 blocker（`SKILL.md` 残留 `rubric`/`raw logs` 与 `parseVerifierVerdictText` 对抗绕过）及核心建议全部修复并补回归测试，复验 `BLOCKER=0`。

## 关闭条件

- 全量 keyless 与 live `r5`/`r2` 及 `worker-orchestrator-bounded-fanout` 复验完成、并行双轴盲审 `BLOCKER=0` 且 `failure-classes.md` 与 `implemented Note` 如实对齐后迁入 `_archive/settled_issues/`（已满足）。
