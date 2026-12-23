---
status: 已定性
opened: 2026-12-23
---

# 根治重复 Bug 漏网：7 轮 Bug Hunt 历史复盘 × pstack FAQ 04 深度消化

> 问题：为什么在经历 8 波防线/测试/首提质量建设与 58 道门禁之后，7 轮全仓 bug hunt 仍每轮抓出 21–70 个缺陷（且 P0 攀升至 12 个）？外部资料 `pstack/_faq_on_digested/04_stop-recurring-agentic-bugs` 及其底层技能有哪些真正对症本仓、哪些需要深度适配、哪些与既定否决护栏冲突？立 risk issue 前应把根因与取舍彻底挖透。
> 消费者：用户 2026-12-23 委托（先在 `_backlog/research/` 做透研究与消化，并由 Owner 自我质询拍板落地为可执行的 risk issue）。
> 产出的卡：[确定性防逃逸与破壁盲审（P0 · 已结）](../../_archive/settled_issues/2026-12-23-risk-deterministic-bug-escape-and-fix-bite-prevention.md) · [L1 结构减熵与旧双轨清零（P1 · 已结）](../../_archive/settled_issues/2026-12-23-risk-l1-structural-subtraction-and-legacy-deletion.md) · [L4 行为评测去污染与活基线（P2 · 已结）](../../_archive/settled_issues/2026-12-23-risk-l4-behavior-eval-decontamination-and-baseline.md)
> 结论：历史 8 波防线效果有限的根本原因不是规则不够多，而是存量结构熵过高（~70k LOC 源码含手写解析器、31 文件永久直连 FS 白名单、233 处旧兼容与 2 个超级大文件）叠加单上下文修复回咬（4.6 blocker/批）和门禁/模拟假绿；经 Owner 自我质询砍掉易造新债的复杂自定义 AST 启发式、日历到期日表演、新常驻规则表与过度 L4 平台后，拆成 3 张可独立关闭的 Risk Issue 按 P0→P1→P2 推进。

## 研究摘要（给进入 risk issue 讨论前的核心判断）

1. **双轨实证**：第 2–7 轮全部 `264` 张卡（含 `263` 已修 + `1` 撤回）**100% 属于确定性代码/状态/解析/FS/门禁/工具轨道（L1–L3）**，`0` 次提交触碰 `presets/` 或 `content/`；同时 `tools/lib/repo/escape-ledger.ts` 误把 `prd-gate` / `compliance-guards` / `delegation` 等确定性 TS 缺陷归入失败类 13，掩盖了真实轨道分布，而真正概率性的 **L4 行为评测自 2026-12-04（`0/3` 失败）起处于休眠/失明状态**。
2. **历史 8 波防线为何边际递减**：58 道结构门禁中 **46.6%–53.4%（27–31 道）守簿记/文档/backlog 形状**，仅 4–5 道直接守 `packages/company-pack/src/` 运行时代码；所有豁免与棘轮（`hostDirectFsAllowlist` 31 文件、`clientRawSlotRegisterAllowlist` 34 处、`frozenHeaderReadAllowlist` 13 处、`intentional-fallback:` 138 处、233 处旧双轨兼容、`debt-ceiling.spec.ts` 上百条松弛空档）**零到期日**；「14 天禁第 3 个局部补丁」只停在 L5 散文，导致 `packages/company-pack/src/host/cultivation/cultivation.ts`（17 波 / 48 卡）与 `packages/company-pack/src/client/ux/company-hq.tsx`（10 波 / 69 卡）反复打补丁。
3. **修复回咬与盲审自然实验**：第 2–7 轮出现 **22+ 处直接修复回咬**与 **28+ 条不完整修复/同类遗漏链**；第六轮跳过盲审的 B8–B11（24 卡）直接长出第七轮 12 张回归/遗漏卡（含 2 P0），而第七轮 8/8 批强制盲审在归档前拦截 **37 个 blocker（4.6/批）**。
4. **pstack FAQ 04 最终保留的核心杠杆**：经 Owner 自我质询去伪存真后，保留 ① 双轨硬切分与修正逃逸归因；② L1 物理减熵（换 `ReadonlyMap`、删手写解析器与死双轨、烧空三大白名单、拆深热区）与 2-strike 熔断打前提；③ 零膨胀 L2 收紧（`--strict-surplus`、收紧 `debt-ceiling.spec.ts`、封死 `src/` 全量 `as never`、显式错误码谓词）；④ 不可跳过 + 实跑破壁盲审（`interrogate`）与通用元门禁/差分/3 组定向 PBT；⑤ 极瘦版 L4 去污染与活基线恢复。
5. **明确不照搬与亲手否决的红线**：严守 6 份 `notes/rejected/` 与 `docs/policy.md` §P0/§P2/§P3，并额外砍掉 4 项易造新债的初版提议（复杂 AST 启发式规则、日历到期日表演、新常驻对照表文档与 30 门大改、过度建设异厂商裁判与三臂消融）。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-23-historical-defenses-and-bug-hunt-forensics.md](2026-12-23-historical-defenses-and-bug-hunt-forensics.md) | 本仓 `BUG-001..1132` 与 8 波历史防线的定量取证、R2–R7 缺陷分类/回咬/盲审对照、58 门与源码热点审计，以及历史努力效果有限的 6 个结构性前提失效 | 2026-12-23 |
| [2026-12-23-pstack-04-digestion-and-adoption-matrix.md](2026-12-23-pstack-04-digestion-and-adoption-matrix.md) | `pstack` FAQ 04 与 11 个原生技能的逐层拆解、适配/改造/否决矩阵，以及本仓《规则 ↔ 强制器对照表》现状快照 | 2026-12-23 |
| [2026-12-23-owner-self-interrogation-and-final-decisions.md](2026-12-23-owner-self-interrogation-and-final-decisions.md) | Owner 自我质询：砍掉 4 项易造新债的初版建议，拍板长期正确的 3 张正交 Risk Issue 边界与 P0→P1→P2 推进顺序 | 2026-12-23 |
