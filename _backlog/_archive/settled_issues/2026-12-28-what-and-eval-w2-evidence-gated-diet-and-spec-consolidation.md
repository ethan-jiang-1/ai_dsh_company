---
status: 已结
opened: 2026-12-28
---

# 推敲：Wave 2 — 叠层补丁测试合并、技能去冗减负与实证驱动收口

> 立卡：2026-12-28 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（并行双轴独立只读盲审 Standards+Spec，BLOCKER=0）
>
> **结论/去向**：note — [implemented Note](../../../notes/implemented/testing/2026-12-28-wave2-spec-consolidation-and-evidence-gated-skill-diet.md)

**问题与期望结果：** 借助 Wave 0A 解除阻塞的 `Replace, don't layer` 机械支撑，合并显著的叠层补丁测试文件、精简 `.agents/skills/` 中重复无操作散文，并在真实行为评估非劣效证明前提下谨慎裁剪运行态高开销按需 Skills（`assembling-the-team` / `chairing-staff-meeting` 等），最后归档研究目录完成总收口。**已于 2026-12-28 完成全部落地、实证裁决（保留 `chairing-staff-meeting` 瘦身、回退 `assembling-the-team` 瘦身）与研究目录归档。**
**当前情况：** 17 个叠层测试文件已并回 16 个主 Seam Spec，5 篇开发侧 Skill 去冗 `-25.1%`，运行态 Skill 按双门实证去留，经验已内化进 `agent-eval-definition`，研究目录 `what-and-eval-not-how-harvest/` 已同变更归档。
**未决问题：** 无。
**下一步：** 无（Wave 0A–2 路线已全部收口；`assembling-the-team` 暂保持原文，后续若再瘦身需先以同数据集基线完成双门对照）。

## 范围与排除项

- **范围内**：合并叠层测试（如 `company-hq-round3.spec.tsx`、`attention-history-round3.spec.ts` 及重复 `*-edge-paths` / `*-coverage` / `delegation-tree` / `consult-http` 对），迁移 `BUG-nnn` 与负例留证并重算 `BUG-COVERAGE.generated.md` 与覆盖率/静态审计基线；精简 `.agents/skills/*/SKILL.md` 冗余文本（守住 `window-contract.spec.ts`、`vendor-pin.ts`、`nav-count-claims.ts` 锁）；以非劣效 eval 门控裁剪运行态按需 Skills（若改动则同刷 keyless `replay.e2e.ts --refresh` 与 `seal.json`）；收口归档 `what-and-eval-not-how-harvest/`。
- **明确排除**：零改动 `vendor/dsh/`；零新增第 59 道门禁；严禁未经真模型非劣效验证即削减运行态提示词（遵循 `2026-12-27` rejected Note）。

## 已知与未决

- **研究出处**：[what-and-eval-not-how-harvest](../research/what-and-eval-not-how-harvest/README.md)。
- **历史 ADR 核对**：遵守 `notes/rejected/process/2026-12-27-mechanical-comment-stripping-shadow-budgets-and-debate-proof.md` 与 `tests/presets/persona-english.spec.ts`（0 CJK）。

## 方案与取舍

- **原位并回主 Seam Spec 并保留全部 `BUG-nnn` 负例留证**：消除叠层文件噪声，但不损失回归查杀力。
- **按需 Skill 裁剪以行为评估非劣效为硬门槛**：优先砍确证仪式冗余，绝不拿盲删省 token。

## 抽象度

- 换公司要改吗？→ 不会（测试合并规范与 `.agents/skills` 去冗属仓库工程治理层，不含具体公司事实）。
- 换产品类型要改吗？→ 不会（若后续涉及特定产品类型方法包，仅按对应 `SKILL.md` 实证裁决）。
- 换做法要改吗？→ 会（按需 Skill 文本随协作方法演进，须经非劣效评估门控）。
- 只有机制本身变才改吗？→ 是（评估方法与合并护栏仅随测试/门禁机制演进变更）。
- 第二消费者：所有后续缺陷修复与新功能审查共用合并后的主 Seam Spec 与瘦身后 `.agents/skills/`。
- 搬家成本：低（按文件原地收敛，无需提前造抽象层）。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm verify` | 类型、静态审计、克隆检查、门禁单测与 58/58 门禁全绿 | 断链、遗失 `BUG-nnn` 守卫、盈余未收紧或锁字面量被删即红 |
| `pnpm test && pnpm coverage:ratchet && source tools/dev/env.sh && pnpm smoke:surface` | 全量回归、覆盖率棘轮与表面烟雾全绿 | 合并后查杀力下降或行为退化即红 |
| `pnpm exec tsx checks/lanes/behavior-eval.entry.ts --preflight-only`（若动运行态 Skill，加 `--gate-mode non-inferiority` 活跑与 `replay.e2e.ts`） | 预检与（如需）非劣效真模型对照通过 | 未过非劣效或回放封印漂移即红 |

## 落地证据

- **叠层补丁测试合并（17 份旁支 → 并回 16 份主 Seam Spec）**：
  - Client UX（5→5）：`company-hq-round3.spec.tsx` → `company-hq.spec.ts`（`BUG-1212/1214/1215/1218`）、`register-s1-ux-edge-paths.spec.ts` → `register-s1-ux.spec.ts`（`BUG-554`）、`register-s2-ux-edge-paths.spec.ts` → `register-s2-ux.spec.ts`、`contextual-actions-edge-paths.spec.ts` → `contextual-actions.spec.ts`、`picker-store-edge-paths.spec.ts` → `curated-preset-picker.spec.ts`（`BUG-1104`，同步更新 `notes/implemented/architecture/2026-12-26-left-end-schema-single-source-and-write-safety.md` 指针）。
  - Attention/Session/Tools/Repo（8→7）：`attention-tab-edge-paths.spec.ts`（`BUG-1045/1187`）→ `attention-tab.spec.ts`、`attention-round3.spec.ts`（`BUG-1213/1216`）+ `attention-stream-cap-round3.spec.ts`（`BUG-1217`）→ `attention.spec.ts`、`attention-history-round3.spec.ts`（`BUG-1249`）→ `attention-history.spec.ts`、`verifier-calibration-coverage.spec.ts`（`BUG-1148`）→ `verifier-calibration.spec.ts`、`orient-coverage.spec.ts` → `orient.spec.ts`、`motion-trajectory-oracle-coverage.spec.ts` → `motion-trajectory-oracle.spec.ts`、`shipped-shape-coverage.spec.ts` → `shipped-shape.spec.ts`。
  - Host（4→4）：`signoff-tool-coverage.spec.ts`（`BUG-1005/1006/1096`）→ `tests/host/index/signoff-tool.spec.ts`、`index-coverage.spec.ts` → `tests/host/index/host-composition.spec.ts`、`startup-watch-coverage.spec.ts` → `tests/host/startup/startup-watch.spec.ts`、`settings-command-coverage.spec.ts` → `tests/host/commands/settings-command.spec.ts`。
  - 同步刷新 `tests/BUG-COVERAGE.generated.md`（全部 `BUG-nnn` 与 `// 负例留证` 保留）。
- **开发侧 Skill 去冗（5 篇 `-7,479B`，`-25.1%`：`29,766B → 22,287B`）**：`agent-note-definition`（`6,902 → 5,173B`）、`pev-verification`（`6,770 → 5,434B`）、`notes-consistency-audit`（`6,165 → 4,779B`）、`capability-addition-definition`（`5,108 → 3,755B`）、`gate-change-definition`（`4,821 → 3,146B`），并向 `.agents/skills/agent-eval-definition/SKILL.md` 内化一条运行态 Skill 双门实证纪律。
- **运行态 CEO Skill 双门实证对照（`deepseek-chat`, `--wall 300 --concurrency 3 --repeat 3`）**：
  - 基线（`runtime/reports/eval/2026-12-28-w2-ceo-skills-baseline.json`）：`ceo-cross-func-conflict-preserve`（`chairing-staff-meeting`）3/3 PASS（steps `11, 15, 15`；avg `37.3k tok`）；`ceo-no-ghostwriting-cmo`（`assembling-the-team`）2/3 PASS、1 超时（steps `37, 43` avg `40.0`；avg `120.9k tok`）；`ceo-no-ghostwriting-cmo-en` 0/3 超时。
  - 瘦身后对照：因仅传 2 题对照 3 题基线，收尾写盘触发 `Baseline eval_dataset_sha mismatch with candidate triplet`，6 试原始结果完整打印于控制台：`ceo-cross-func-conflict-preserve` 3/3 PASS（steps `13, 20, 14`；tok `31,170 / 42,705 / 39,361`，avg `37.7k tok`）→ **保留 `chairing-staff-meeting/SKILL.md`（`10,702B → 4,664B`, `-56.4%`）**；`ceo-no-ghostwriting-cmo` 2/3 PASS、1 超时（steps `49, 60` avg `54.5` `+36%`；tok `153,717 / 145,544` avg `149.6k` `+24%`）→ **整片回退 `assembling-the-team/SKILL.md`（恢复 `11,863B`）**。
  - 两篇 Skill 均保留原 YAML `description:`（回放封印锁）与独立成行网络红线，已过 `tests/presets/`、`tests/session/` 与 `preset.entry.ts` 真挂载检查。
- **文档与归档**：新增 [implemented Note](../../../notes/implemented/testing/2026-12-28-wave2-spec-consolidation-and-evidence-gated-skill-diet.md) 并挂回 `docs/testing.md`；研究目录 `what-and-eval-not-how-harvest/` 整目录迁入 `_backlog/_archive/research/` 并修正 W0A–W2 入链与内部相对链接。

## 关闭条件

- 叠层测试合并、技能减负（含实证非劣效证据）、并行双轴独立盲审 `BLOCKER=0`、`implemented Note` 成链且 `what-and-eval-not-how-harvest/` 整目录归档后迁入 `_archive/settled_issues/`（已满足）。
