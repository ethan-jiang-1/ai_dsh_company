# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（[章程](../README.md)「缺陷的通道」）。一文件一张 `BUG-<NNN+>-<slug>.md`（满 1000 自动升 4 位，`001–999` 保持 3 位），新卡与索引同次新增。多卡先聚类写批次计划再修；修复流程 = [bug-fix.md](../methods/bug-fix.md)。

**下一个缺陷号**：Next BUG ID = 1063；已分配 BUG-001..716、BUG-754..1062（717–753 历史预留）。本目录、[已修](../_archive/fixed_bugs/README.md)、[待修](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) 一起算，`backlog-liveness` 自动校对水位。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，挂起到 [suspended_bugs](../_archive/suspended_bugs/README.md)；改 `status` 为 `已修`/`待修`，补 `留痕：` 与 `## 修复证据`（缺一即 `fix-evidence` 红），修相对链接并更新两边清单。

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|

> 第六轮（2026-12-23，RE-51/RE-31 驱动只报不修）新立 64 张 BUG-999..1062（4 P0 + 60 P1）：见 [bug-hunt-round6](../research/bug-hunt-round6/README.md) 与 [修复计划](../research/bug-hunt-round6/2026-12-23-round6-fix-plan.md)。
> 已修与撤回见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md)，挂起见 [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md)，历史见 `pnpm backlog:history -- BUG-NNN+`。

## 第六轮修复交接（待授权，2026-12-23）

| 序 | 组 | 卡 | 留痕 | 状态 |
|---:|---|---|---|---|
| 1 | B1 秘密/分层/证据/配置门禁 | 1002(P0),1053..1056 | Note | 已修（5c2ef56d） |
| 2 | B2 安全/发布门禁 | 1057..1059,1062 | Note | 已修（c7e7a895） |
| 3 | B3 围栏与 FS 原语 | 999(P0),1009,1023,1024,1029 | Note | 已修（9fa8b887） |
| 4 | B4 Lease 与跨进程锁 | 1000(P0),1060 | Note | 已修（fc66eb77） |
| 5 | B5 收件箱/水位/路由 | 1001(P0),1014..1016 | Note | 已修（a3379f81） |
| 6 | B6 审批与授权绑定 | 1004..1007 | commit | 已修（64dcbf4e） |
| 7 | B7 委派/Workflow/培养 | 1003,1008,1010,1017..1022 | Note | 已修（c634a581） |
| 8 | B8 Run-Bundle/写闸 | 1025..1028,1030,1031 | commit | 已修（d92ac972） |
| 9 | B9 原型链收口 | 1032..1038,1050 | commit | 已修（c207605c） |
| 10 | B10 Lib 解析/边界 | 1039..1043 | commit | 已修（e56d8e91） |
| 11 | B11 Client 安全/地址 | 1011..1013,1044,1051 | commit | 已修（97374b60） |
| 12 | B12 Client 状态/迁移 | 1045..1049,1052,1061 | commit | 已修（0d7c53d8） |

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序；活跃状态 = `调查中` / `修复就绪` / `修复已落地` / `等人拍板`，出口 = `已修` / `待修`；严重级 = `P0` / `P1` / `P2`。模板节：`## 症状` / `## 运行面` / `## 复现`（围栏或行内命令）/ `## 根因与证据` / `## 失败类与同类排查` / `## 修复方案与范围` / `## 已修判定` / `## 修复证据`（已修必填：改动面 / 红 / 绿 / 提交）。

## 修复批次模板

| 组 | 卡 | 共同根因 | 修法 | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… | … | … | 1 | commit … |
