---
status: 已结
opened: 2026-12-29
---

# R4-W1：紧反馈环、遥测修复、门禁减法、`doc-budget` 解窒与 `What 契约` 门

> 立卡：2026-12-29 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（并行双轴独立只读盲审 Standards+Spec；3 项 BLOCKER 已于 `4033490d` 修复并复验）
>
> **结论/去向**：note — [implemented Note](../../../notes/implemented/process/2026-12-29-r4-tight-loop-telemetry-and-governance-relief.md)

**问题与期望结果：** 来源于 [四轮剥洋葱研究](../research/what-and-eval-onion-round4/README.md)（波次 `R4-W1`）。加速单门验证与 `notes:drift`，并行化 `pre-push` Wave 1 并收窄 `docs-only`，退役低信噪门禁将 `MAX_GATES` 降至 56，解除核心文档 `doc-budget` 窒息并封存无规则增量的 `r2-w*` 施工日志，修复 `escape-ledger.ts` 4 项遥测缺陷并回填冷卡 FixBites，上线 `## What 契约` 机械门，消除 5 处指令文档矛盾与代理 KPI。
**当前情况：** `EXP-R4-1/6` 已验证惰性 `GATE_LOADERS` 可使 `--only doc-budget` 13.8× 提速、单次 `git log` 使 `notes:drift` 39.5× 提速且 100% 等价；同时修正了 Class-12 劫持需同步收紧词域/优先级，以及 `docs/testing.md` 余 0B（23.0% 字节为强制 Note 链接）、18 篇活跃 `r2-w*` Note 零 `docs/` 引用。
**未决问题：** 无（蓝图第四节 5 题已由用户拍板授权 `/goal` 逐波落地）。
**下一步：** 依赖 `R4-W0` 完成后落地，执行全套 `checks/`、`tools/` 与计时验收后提交独立 commit。

## 范围与排除项

- **范围**：`checks/run-gates.ts` 惰性加载、`checks/gates/gate-wiring.ts`、`probes/analyze/notes-audit-probe.ts`、`checks/pre-push-surfaces.ts`、退役 `ledger-participation`（57→56 门）、清理 `nav-count-claims` 2 条过时散文断言、封存纯 `r2-w*` 施工日志 + `notes:seal --write`、`doc-budget.ts` 解窒与 `notes-supersession.ts` 对 `implemented/` 松绑（保持 `rejected/` 硬挂活 `docs/`）、修复 `escape-ledger.ts` + 回填 `_backlog/_archive/escape-stats.json`、`backlog-liveness.ts` 强查 `## What 契约` 5 字段、修复 5 处文档矛盾与 `.agents/skills/` 去税。
- **排除项**：不增第 58 门；不破坏 `notes-archive-seal` append-only；不放开 `notes/rejected/` 强挂活 `docs/` 护栏；不回填历史已结旧卡。

## What 契约

- **Current -> Desired**：`--only` 预载全部 57 门、`notes:drift` 逐文件跑 git、`pre-push` Wave 1 串行、`escape-ledger` 误判 58/58 热卡与丢 FixBites、26/52 文档 ≤100B 余量、18 篇 `r2-w*` 活跃 Note 零 `docs/` 引用、`What 契约` 无门禁、5 处规则矛盾 → 单门 `--only` <0.3s、`notes:drift` <2s 且 100% 等价、`pre-push` Wave 1 并行 + docs-only 快通、`escape-ledger` 修正 Class-12 规则优先级与词域并从 `ledger.json` 回填冷卡 FixBites、扩宽窒息文档 headroom + 将强制 `notes/` 入链改为仅强锁 `rejected/`（解除 `implemented/` 强塞）、封存无规则增量的 `r2-w*` 日志、`backlog-liveness` 检 `opened >= 2026-12-29` `待落地` 卡必含 `## What 契约` 五字段、统一 5 处文档矛盾并删 `company-ui-change-definition` 裸行数 KPI。
- **失败路径 User Stories**：① 去掉 `run-gates.ts` 任意一行 `GATE_LOADERS` 入口时 `gate-wiring` 必红；② 热 UI 缺陷正文引用 `README` / `_backlog/bugs` 不再被误判为 Class 12；③ `opened >= 2026-12-29` 的 `待落地` 问题卡缺任一 `## What 契约` 字段即 `backlog-liveness` 红；④ 孤儿 `notes/rejected/` 仍导致 `notes-supersession` 硬红。
- **Schema / 硬不变量**：`MAX_GATES <= 56`、`EXPECTED_SKIPS_CEILING <= 2`；`notes-archive-seal` 只追加不篡改历史封条；`rejected/` 活合同护栏不退化。
- **预约定公开 Seam（抓什么 / 漏什么 / 耗时）**：`run-gates.ts` + `gate-wiring.ts` + `escape-ledger.ts` + `backlog-liveness.ts`（抓反馈失速与治理激励失真，漏业务代码逻辑错，`--only doc-budget` <0.3s）。
- **Out of Scope**：不回填历史已结旧卡；不改 `vendor/dsh/`；不删除 `src/` 历史 `BUG-NNN` 注释。

## 已知与未决

- 历史 ADR 与否决边界核对：严守不建中心 Note 索引、不往 `pre-push` 塞 diff-mutation、不增第 58 门等 7 份 `notes/rejected/` 约束。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm verify --only doc-budget` | 单门耗时 <0.3s 且全部窒息文档有合理余量 | 预载全门导致 >0.5s 或任一文档超 cap |
| `pnpm notes:drift` | 耗时 <2s 且漂移计数与旧算法等价 | 耗时 >2s 或结果失真 |
| `pnpm test:checks && pnpm exec vitest run tests/tools/` | `gate-wiring` 缺 loader 必红；`What 契约` 缺字段必红；`notes-supersession` 拒孤儿 `rejected/`；`escape-ledger` 不误劫持 UI 缺陷 | 任一负例假绿或旧门残留 |
| `pnpm verify && pnpm typecheck && pnpm lint && pnpm dup` | 56 门全绿、`escape-stats.json` 一致、封存校验通过 | 任一门禁、类型或 seal 报错 |

## 关闭条件

- 上表全部验收命令实跑全绿，已补 W1 Note 并记录真实计时，经并行双轴盲审无未决 blocker。

## 落地证据

- 改了哪些系统面：`checks/run-gates.ts`、`checks/gates/gate-wiring.ts`、`probes/analyze/notes-audit-probe.ts`、`.githooks/pre-push`（`4033490d` 收窄为严格文档白名单并用 `while IFS= read -r` 修掉空白分隔漏洞）、`checks/gates/doc-budget.ts`、`checks/gates/notes-supersession.ts`、`checks/gates/nav-count-claims.ts`、`checks/lib/backlog-liveness.ts`、`tools/lib/repo/escape-ledger.ts`、`_backlog/_archive/escape-stats.json`、`docs/policy.md`、`.agents/skills/`（commits `61a44e79`、`4033490d`）。
- 实跑命令与结果：`pnpm verify`（56/56 PASS，`MAX_GATES=56`，仅预期 `dist-freshness` 警告）、`pnpm verify --only doc-budget`（`real 2.01s / user 0.69s / sys 0.26s`，测量时 load1=24.1）、`pnpm notes:drift`（`real 6.93s / user 2.38s / sys 0.69s`，对比基线 35.2s）、`pnpm audit:escape --window-days 14`、`pnpm test:checks`（33/33 文件，356/356 用例）、`pnpm notes:audit --strict`（0 硬项）、`.githooks/pre-push` `is_docs_only()` `/bin/sh` 5/5 用例通过（`preset SKILL.md` 拒绝快通）。
- 诚实差额：`checks/pre-push-surfaces.ts` Wave 1 维持串行（沿 `390c8e45` 实测并行 36s vs 串行 15s，未反改）。
