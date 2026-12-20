# _archive/ · 归档总枢（L0 / L1 / L2 三层物理代谢）

> 本页只作归档总枢与制度入口，不直接铺陈逐卡清单；各子池由各自 `README.md` 自持 L0 索引。
> 完整契约与命令规范见 [AGENTS.md](AGENTS.md)；L1 冷账由 [ledger.json](ledger.json) 与 [escape-stats.json](escape-stats.json) 读写分离承接（仅供门禁/工具解析并受 `.rgignore` 屏蔽，Agent 禁整读 JSON，查历史走 `pnpm backlog:history`）。

## 子池导航（L0 热池与豁免池）

| 子池 | 索引入口 | 策略 | 说明 |
|---|---|---|---|
| **settled_issues/** | [settled_issues/README.md](settled_issues/README.md) | L0 热窗（最新 60） | 已有结论的问题卡（超出入 L1/L2） |
| **fixed_bugs/** | [fixed_bugs/README.md](fixed_bugs/README.md) | L0 热窗（最新 60） | 已修复与撤回的缺陷卡（门牌 = [fixed_bugs/AGENTS.md](fixed_bugs/AGENTS.md)；超出入 L1/L2） |
| **research/** | [research/README.md](research/README.md) | 默认全保留（opt-in 剪枝） | 归档研究题名索引与冻结材料（`--prune-research` 才入 L1/L2） |
| **suspended_bugs/** | [suspended_bugs/README.md](suspended_bugs/README.md) | 豁免常驻 | 已查明但暂不修复、仍占编号的待修缺陷（BUG-212） |
| **suspended_issues/** | [suspended_issues/README.md](suspended_issues/README.md) | 豁免常驻 | 用户明确叫停、待明确重启决定的问题 |
| **legacy/** | [legacy/README.md](legacy/README.md) | 豁免常驻 | 2026-09-28 一次性退役旧文本（`suspended.md`、`polish.md`） |

## 冷账与按需回溯（L1 / L2）

- **L1 冷账（机器只读索引）**：[ledger.json](ledger.json)（紧致 epoch 元数据、`bugIntervals`、`nonFixedBugIds`、`postRatchetBugIntervals`、`settledIssues`、`research` slug 与 `watermark`）；[escape-stats.json](escape-stats.json)（按天单行的 90d 逃逸统计桶）。仅供门禁与 CLI 读取，Agent 请用下方 `pnpm backlog:history` 查询。
- **L2 回溯**：运行 `pnpm backlog:history -- --list` 查看剪枝批次，运行 `pnpm backlog:history -- <BUG-NNN+|stem|slug>` 从对应 `parentSha` 还原完整原文；制度总则见 [`../README.md`](../README.md)。

## 退役约束

卡离开活跃区时，同一次改动守住下面三条（[Note](../../notes/implemented/process/2026-12-11-archive-index-links-stay-resolvable.md)；[archive-index.spec.ts](../../tests/repo/docs/archive-index.spec.ts) 点名违规）：

1. 卡放进对应子池，并在该子池 `README.md` 登记相对链接；根总枢只链子池 `README.md` 与 `AGENTS.md`，保证全树可从本页 BFS 到达。
2. 归档区内总枢、6 个子池 `README.md` 与题名页的相对链接必须可解析；仅冻结研究题名页 `research/<slug>/README.md` 在目标已由 L1 `ledger.json` 合法剪枝时允许跨域指向 L1/L2，不得写成 `../_archive/`（多一层，目标不存在）。
3. 非索引正文按冻结层原样保留，当时指向 `notes/`、`docs/`、`vendor/`、`runtime/` 的出链允许腐烂，不在守卫范围；已剪枝出盘的卡片严禁手删或绕过 `pnpm backlog:gc`。
