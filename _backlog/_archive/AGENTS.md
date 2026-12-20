# _backlog/_archive/AGENTS.md · 归档池三层物理代谢契约

> **定位**：`_backlog/_archive/` 是冻结历史证据层与三层物理代谢系统（L0 / L1 / L2），不是散装死文件堆，也不是活跃任务队列或实施授权源。
> 本文件定义子池边界、L0/L1/L2 分层契约、GC 操作与联动门禁；总背压制度见 [`../README.md`](../README.md)，归档总枢见 [`README.md`](README.md)，设计决策见 [代谢 Note](../../notes/implemented/process/2026-12-13-backlog-archive-metabolism.md)。

## 一、三层架构与池分类

| 层级 / 子池 | 位置与载体 | 保留 / 剪枝策略 | 是否入 L1/L2 |
|---|---|---|---|
| **L0 活跃热池（fixed_bugs）** | `fixed_bugs/`（含 `已修` 与撤回 `已结`） | 仅保留最新 60 张卡 + 活文档引用钉住卡（>120 张时门禁非阻塞 `WARN`） | 是（超出由 GC 迁入 L1+L2） |
| **L0 活跃热池（settled_issues）** | `settled_issues/` | 仅保留最新 60 张卡 + 活文档引用钉住卡（>120 张时门禁非阻塞 `WARN`） | 是（超出由 GC 迁入 L1+L2） |
| **L0 活跃热池（research）** | `research/<slug>/` | 默认全保留；仅显式 `--prune-research` 按 30 天热窗剪枝 | 仅 opt-in |
| **L0 豁免池（suspended_bugs）** | `suspended_bugs/` | 全量常驻盘上（已查明待修缺陷，编号仍占坑） | 否（永不剪枝） |
| **L0 豁免池（suspended_issues）** | `suspended_issues/` | 全量常驻盘上（用户明确叫停待重启问题） | 否（永不剪枝） |
| **L0 豁免池（legacy）** | `legacy/`（`suspended.md`、`polish.md`） | 全量常驻盘上（2026-09-28 一次性退役旧文本） | 否（永不剪枝） |
| **L1 冷账** | `_backlog/_archive/ledger.json` + `_backlog/_archive/escape-stats.json` | 闭式读写分离＋机器只读：`ledger.json` 紧致排版（无 `pinnedOut`、`research` 仅存 slug）供热门禁零解析；`escape-stats.json` 每天一行存 90d 逃逸统计；两者受 `.rgignore` 屏蔽，Agent 禁整读 JSON | 唯一冷索引 |
| **L2 原文** | Git 历史提交树（各 epoch `parentSha`） | 完整保留被剪枝卡原文，由 `pnpm backlog:history` 只读按需还原 | — |

- `fixed_bugs/` 内部对「真 `已修`」与「撤回/非缺陷 `status: 已结`」的准入红线，另见 [`fixed_bugs/AGENTS.md`](fixed_bugs/AGENTS.md)。

## 二、分池索引与账本铁律

1. **分池自持索引**：`_archive/README.md` 仅作三层总枢，链接各子池与本门牌；`fixed_bugs/`、`settled_issues/`、`research/`、`suspended_bugs/`、`suspended_issues/`、`legacy/` 各自独占 `${pool}/README.md` 盘上清单，不再把逐卡链接堆回总表。
2. **单一写者、读写分离与机器只读边界**：`ledger.json` 与 `escape-stats.json`（Schema 均由 [`../../tools/lib/repo/backlog-ledger.ts`](../../tools/lib/repo/backlog-ledger.ts) 唯一封闭定义）严禁手改或手删已入账卡；唯一合法变更入口是 `pnpm backlog:gc -- --apply`。热路径门禁仅读 `ledger.json`，审计路径独占读取 `escape-stats.json`；仓根 `.rgignore` 默认屏蔽 `/_backlog/_archive/`，**Agent 日常严禁直接整读两份 JSON**（查水位看 [`../bugs/README.md`](../bugs/README.md)，查历史走 `pnpm backlog:history`）。
3. **L0 / L1 互斥非重**：已记录在 `ledger.json` 某 epoch 的 BUG 编号、settled issue stem 或 research slug，不得同时滞留在对应归档热池磁盘上；`escape-stats.json` 累计已修卡数与 `ledger.json` 已剪枝已修数须严格守恒。
4. **`Next BUG ID` 单调水位**：[`../bugs/README.md`](../bugs/README.md) 维护的下一个缺陷号必须严格大于 `max(盘上最大 BUG 号, ledger.watermark.maxPrunedBugId)`，严禁回退或复用已剪枝旧号。
5. **活跃区边界与 Pin 解耦**：[`../issues/README.md`](../issues/README.md)、[`../bugs/README.md`](../bugs/README.md) 与 [`../research/README.md`](../research/README.md) 受 `doc-budget` 活跃索引上限（≤16KB，不设下限）约束，不再堆积历史流水；活跃 `notes/implemented/` 与 `notes/rejected/` 禁止直连可剪枝单卡或研究目录（`notes-format` 强制，改写逻辑 ID + `pnpm backlog:history` 回溯）。
6. **研究题跨池断链边界**：`research/<slug>/README.md` 历史题名页可能引用已被剪枝的 `fixed_bugs/` / `settled_issues/` 卡片——只有当目标路径可通过 `ledger.json` 证明已合法入账时，索引守卫才予放行；6 个子池根 `README.md` 与总枢 `README.md` 仍要求所有相对链接 100% 盘上可达。

## 三、标准操作命令

- 预览剪枝计划（只读 dry-run）：`pnpm backlog:gc`
- 落地剪枝（需 `_backlog/_archive/` 干净已提交）：`pnpm backlog:gc -- --apply`
- 列出所有冷账 epoch 与水位：`pnpm backlog:history -- --list`
- 回溯任意 BUG / settled issue / research 原文：`pnpm backlog:history -- <BUG-NNN+ | NNN+ | stem | slug | 仓内路径>`（研究材料子文件加 `--file <rel>`）
- 剪枝后刷新具名守卫生成物：`pnpm exec tsx tools/repo/bug-coverage.ts --write`

## 四、联动门禁与消费方（修改时须同批核对）

- 活状态与冷账/水位/触发器：`checks/lib/backlog-liveness.ts`、`checks/gates/backlog-liveness.ts`
- 具名守卫与载体 BUG 解析：`checks/gates/guard-red-record.ts`、`checks/gates/company-root-carriers.ts`
- 自动退役旧路径豁免：`checks/gates/retired-path.ts`
- 归档可达性守卫：[`../../tests/repo/docs/archive-index.spec.ts`](../../tests/repo/docs/archive-index.spec.ts)
- 覆盖率棘轮与逃逸统计：`tools/lib/repo/bug-coverage.ts`、`tools/lib/repo/escape-ledger.ts`、`checks/audit/escape-rate-audit.ts`
