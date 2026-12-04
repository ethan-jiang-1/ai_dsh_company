---
status: 已定性
opened: 2026-12-04
---

# ADR 脉络、否决记忆与渐进式披露机制调研（兼容 `vendor/dsh` 原生 SSOT 与本仓三边体系）

> 问题：本仓现行的 [docs/decisions.md](../../../../docs/decisions.md)（D36 纯路由台账）、[notes/](../../../../notes/README.md)（D79 双轴 + 三边体系）与 [_backlog/](../../../README.md)（五道门）能否可靠承载 ADR「选什么 + 为什么不选别的 + 重启条件」的长期技术脉络？如何在完整吸纳 `vendor/dsh` 原生 SSOT 哲学与兄弟仓 `ai_dsh_deep_research` 定案思路的前提下，全面适配本仓的 `Owns`/`Pin`/`Supersedes` 三边与 `pnpm notes:for`、`ledger-routing` 门禁、74 门封顶棘轮、`doc-budget` 5% headroom、`doc-taxonomy` 单向依赖、`nav-count-claims` 禁计数、`notes/rejected/` 零篇冷启动与 25 条纯归档 D 号现实？
> 消费者：[2026-12-04-adr-lineage-dsh-native-ssot.md](../../settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md)
> 产出的卡：[2026-12-04-adr-lineage-dsh-native-ssot.md](../../settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md)（已结归档，去向 = [ADR 原生 SSOT Note](../../../../notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md)）
> 结论：**完整吸纳 `vendor/dsh` 原生 SSOT 架构（拒绝平行分域 ADR 目录、自定义 `Domain:` 头与生成式 `INDEX.md`），并针对本仓 8 处机制与盘面现实做全套闭环设计**：① `notes/` 为唯一 ADR 正本，`docs/contracts/*` 与顶层合同原地挂靠本域核心 `implemented/` 与全部活跃 `rejected/`；② 从本仓真实历史考古中挖出 **5 篇首批 `notes/rejected/` 示范护栏**（Redis 协作锁、运行时自改 skill、DSH 账号/权限层、`worker-workflow` no-go、平行 ADR 目录/生成索引）并划清三类不入 `rejected/` 边界反例；③ `docs/decisions.md` 降维为按 6 域分节的跨切面宪法短锚，升级 `ledger-routing` 支持多域表并强制每条现行 D 号至少 1 条非冻结活载体链接（清偿 25 条纯归档 D 号且严守 `doc-taxonomy` 禁链 `_backlog/`）；④ 仓根新增 `.rgignore` 屏蔽 `/notes/archived/` 并升级 `pnpm notes:for <path>`（默认仅活跃、`Owns` 置顶、纳入 `rejected/` 与合同出链反查、`--archived` 按需展开），全仓入口统一写入「ADR 标准找法协议」；⑤ 不破 `73/74` 门禁封顶，将机械规则全部并入既有 owner 门禁（`notes-supersession`、`ledger-routing`、`gitignore-shape`、`backlog-liveness`），同时将「四出口负知识吐出闭环」融合进 `issue-to-note.md` 既有三问体系并校准三份核心技能与 4 处活面漂移。
> 归档：2026-12-04

## 本方向范围与约束

- 只读调研、本仓全盘量化考古、上游 `vendor/dsh/`（`dsh-v0.2.1-rc.5` @ `b830ec950f`，只读权威）一手核验、本仓历史 `notes/rejected/` 示范案挖掘，以及全部关联门禁（`ledger-routing`、`notes-supersession`、`gitignore-shape`、`backlog-liveness`、`doc-budget`、`doc-taxonomy`、`nav-count-claims`、`surface-coverage`、`command-refs`、`md-links`、`bare-path`）的耦合排雷；本轮调研材料保持只读冻结。
- 正式实施已由产出的问题卡 [2026-12-04-adr-lineage-dsh-native-ssot.md](../../settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md) 按 **Slice 1 → Slice 2 → Slice 3 → Slice 4** 垂直切片落地并结项归档。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-04-adr-lineage-and-progressive-disclosure.md](2026-12-04-adr-lineage-and-progressive-disclosure.md) | 本仓一手诊断与历史否决考古报告：全仓 370 篇 Note / 80 条 D 号 / 13 份合同定量盘点、25 条纯归档 D 号与 5 篇唯靠 `_backlog/issues/README.md` 吊命 Note 清单、5 篇历史 `notes/rejected/` 示范件深度考古与三类边界反例、4 处活面漂移实证 | 2026-12-04 |
| [2026-12-04-dsh-native-ssot-decision-architecture.md](2026-12-04-dsh-native-ssot-decision-architecture.md) | 本仓全面落地蓝图：`vendor/dsh` 与兄弟仓 SSOT 完整吸纳、本仓 8 处专属融合（含 25 条纯归档 D 号活载体映射、5 篇首批 `rejected/` 规格、`notes:for` 算法升级、并门判据与全部门禁防雷表、`doc-budget` 精确余量方案与四切片垂直执行计划） | 2026-12-04 |
