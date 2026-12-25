# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（[章程](../README.md)「缺陷的通道」）。一文件一张 `BUG-<NNN+>-<slug>.md`（满 1000 自动升 4 位，`001–999` 保持 3 位），新卡与索引同次新增。多卡先聚类写批次计划再修；修复流程 = [bug-fix.md](../methods/bug-fix.md)。

**下一个缺陷号**：Next BUG ID = 1184；已分配 BUG-001..716、BUG-754..1183（717–753 历史预留）。本目录、[已修](../_archive/fixed_bugs/README.md)、[待修](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) 一起算，`backlog-liveness` 自动校对水位。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，挂起到 [suspended_bugs](../_archive/suspended_bugs/README.md)；改 `status` 为 `已修`/`待修`，补 `留痕：` 与 `## 修复证据`（缺一即 `fix-evidence` 红），修相对链接并更新两边清单。

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-1181-window-restart-selfcheck-composer-not-ready.md](BUG-1181-window-restart-selfcheck-composer-not-ready.md) | P2 | 调查中 | 窗口 `--restart` 后真页面自检 composerReady=false → 不交付（重跑 `--detach` 可过） |
| [BUG-1182-debt-ceiling-metric-list-misses-new-exemption-meta.md](BUG-1182-debt-ceiling-metric-list-misses-new-exemption-meta.md) | P1 | 调查中 | R8-F3 新增两个 static-audit 豁免元数据族未同步 debt-ceiling metric 清单 → `pnpm test` 红 |
| [BUG-1183-cultivation-bad-frontmatter-fixture-stale-after-strict-envelope.md](BUG-1183-cultivation-bad-frontmatter-fixture-stale-after-strict-envelope.md) | P1 | 调查中 | R8-F4 收紧 frontmatter 后 cultivation 旧负例夹具被拒 → `pnpm test` 红 |

> 第八轮（2026-12-24，48 张 `BUG-1133..1180`：6 P0 + 42 P1，48/48 已全部修复并归档至 [fixed_bugs](../_archive/fixed_bugs/README.md)）：修复计划与记录见 [归档研究题名页](../_archive/research/bug-hunt-round8/README.md)。
> 第七轮（2026-12-23，70 张 `BUG-1063..1132`：12 P0 + 58 P1，已修归档）：见 [bug-hunt-round7](../_archive/research/bug-hunt-round7/README.md) 与 [计划与聚类](../_archive/research/bug-hunt-round7/2026-12-23-round7-bug-hunt-plan.md)。
> 第六轮（2026-12-23，64/64 已修归档）：见 [bug-hunt-round6](../_archive/research/bug-hunt-round6/README.md)；历史见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md) / [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md) / `pnpm backlog:history -- BUG-NNN+`。

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序；活跃状态 = `调查中` / `修复就绪` / `修复已落地` / `等人拍板`，出口 = `已修` / `待修`；严重级 = `P0` / `P1` / `P2`。模板节：`## 症状` / `## 运行面` / `## 复现`（围栏或行内命令）/ `## 根因与证据` / `## 失败类与同类排查` / `## 最低层下沉`（最低能看见它的层 + 现有载体；真浏览器独有就写明） / `## 修复方案与范围` / `## 已修判定` / `## 修复证据`（已修必填：改动面 / 红 / 绿 / 提交）。

## 修复批次模板

| 组 | 卡 | 共同根因 | 修法 | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… | … | … | 1 | commit … |
