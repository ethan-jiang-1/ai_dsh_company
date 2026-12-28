---
status: 推敲中
opened: 2026-12-28
---

# 推敲：Wave 2 — 叠层补丁测试合并、技能去冗减负与实证驱动收口

> 立卡：2026-12-28 ｜ 状态：推敲中 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否
>
> **结论/去向**：note — 待落地后在 `notes/implemented/testing/` 新建并成链

**问题与期望结果：** 借助 Wave 0A 解除阻塞的 `Replace, don't layer` 机械支撑，合并显著的叠层补丁测试文件、精简 `.agents/skills/` 中重复无操作散文，并在真实行为评估非劣效证明前提下谨慎裁剪运行态高开销按需 Skills（`assembling-the-team` / `chairing-staff-meeting` 等），最后归档研究目录完成总收口。
**当前情况：** 前置工具阻塞（`coverage-baseline.ts --drop`、`company-static-audit.ts --prune`、`live-pointer-paths.spec.ts`）已在 `dc31cba0` 解阻；待 Wave 1 完成后实施。
**未决问题：** 运行态按需 Skills 的裁剪幅度必须以 Wave 0B 升级后的真模型行为评估非劣效结果为唯一准绳，不得盲删。
**下一步：** Wave 1 完成后逐组盘点叠层 spec、技能冗余与实证预算，分步验证落地并最终归档研究题。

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

## 关闭条件

- 叠层测试合并、技能减负（含实证非劣效证据）、并行双轴独立盲审 `BLOCKER=0`、`implemented Note` 成链且 `what-and-eval-not-how-harvest/` 整目录归档后迁入 `_archive/settled_issues/`。
