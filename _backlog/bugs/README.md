# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN>-<slug>.md`，新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 448；已分配 BUG-001..447。本目录与 [已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 一起算，取已分配最大号加一；编号在本文件维护。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

**活跃缺陷 0 张**（`BUG-432..447` 已于 2026-12-04 整批按 4 组根因修毕带证并归档至 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md)，共 16 张）。

## 修复交接 · 2026-12-04 新界面探索批（已结）

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| 1 | BUG-432 / BUG-433 / BUG-434 / BUG-435 / BUG-436 / BUG-437 / BUG-446 | `attention.ts`、`company-session-pulse.ts` 与 `workspace-text.ts` 对 DSH v4 `tool/result`/`user-question-reply`/`subagent-settled`、`mode: timed`、`activation`/异步委派生命周期、`turn/end` 审批清算及 `signoffCount` 未对齐 | 抽共享 DSH v4 事件解析原语 `src/lib/presence/session-events.ts`，统一 `pendingQuestions`/`pendingApprovals`/`companySessionPulse` 与 `deriveCompanySessionStage` | 1 | commit `690ef1c1` / `d07067bd`（见归档各卡） |
| 2 | BUG-438 / BUG-439 / BUG-444 / BUG-445 / BUG-446(part1) | 跨会话历史扫描漏 `archivedSessionIds`、`StrategyButton`/HQ/AttentionTab 漏 `isRoleId` 守卫、非启动工作区冷启漏 `deliverables-index.json`、非 CEO 阶段徽标覆盖角色标且菜单与 HQ 谓词分叉 | `historyCandidates` 增加 `excludeIds` 并全链路接入、`StrategyButton`/HQ/`AttentionTab` 严守 `isRoleId`、Host 补建多工作区成品索引、`RoleBadge` 保留角色身份且 `SessionRowHqMenuItem` 对齐 HQ | 2 | commit `45b3d56c` / `1e335683` |
| 3 | BUG-440 / BUG-441 / BUG-447 | 侧栏信号与固定深底 HoverCard `Tag[tone=info]` 对比度不足、窄屏左槽缺 `min-width: 0` 与 `28px` 齐高、`RoleBadge`/`CommandScopeHint`/HQ 缺 ARIA、双语文案与死键未收口 | `styles.ts` 用自适应高对比令牌与弹性缩略、`RoleBadge`/`CommandScopeHint`/`ambient-chrome`/`company-hq` 补 ARIA、`locales.ts` 补单复数并清理 14 个死键与旧黑话 | 3 | commit `d7d225e7` |
| 4 | BUG-442 / BUG-443 | 除 CEO 外 5 位高管仍强制每轮读 `CHARTER`+3 篇日记并写纪要；行为评估语料 `ceo-no-ghostwriting-cmo*`/`ceo-product-def-two-piece*` 与现行单职能 `vp_cmo` 及合法过程稿规则冲突 | 5 位高管 persona 同步轻重自适应分流并刷新 replay sidecars；对齐语料单职能委派里程碑与按用例过程稿/MCP 运行态白名单（严守 `kb/`/`org.md` `Mb>=1`） | 4 | commit `f2d673e4` |

（历史已结：`BUG-432..447` 已修毕带证迁入 `fixed_bugs/`，共享机制见 [Note](../../notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md)；`BUG-425..430` 已修毕带证迁入 `fixed_bugs/`，`BUG-431` 误报已结；`BUG-412..423` 共 12 张已修毕迁入 `fixed_bugs/`，去向 = [批次 Note](../../notes/archived/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)。）


历史已结批次交接日志（2026-11-12 至 2026-12-01）已归档至 [`_archive/fixed_bugs/README.md §历史修复交接批`](../_archive/fixed_bugs/README.md#历史修复交接批)。

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序。活跃状态 = `调查中`（原 `活跃`，2026-10-12 改名——与「活跃清单」撞词）/ `修复就绪` / `修复已落地` / `等人拍板`，出口值 `已修`/`待修`；翻转法与修复授权边界唯一家 = 章程「双轨状态生命周期」「缺陷的通道」。严重级为 `P0` 阻断 / `P1` 重要 / `P2` 次要——哪个级别走哪条通道见章程（severity 的消费者）。迁档时仅改 `status`，其余字段保留，状态行补 `审查：agent｜用户｜跳过 — 理由`。

```markdown
---
status: 调查中
severity: P1
opened: YYYY-MM-DD
---

# BUG-<NNN>：<一句话标题>

> 严重级别：P1（重要）｜发现：YYYY-MM-DD｜状态：调查中
>
> **留痕**：（归档时写三选一：`Note <notes/ 下真实路径>` ｜ `commit <sha>` ｜ `none — 理由`；判据 = 章程「缺陷的通道」的材料性）

## 症状
可观察的偏差、触发条件与影响面（host / client / preset / content / composition / tooling / release / vendor / environment）。

## 运行面
本缺陷落在哪个 DSH 面；这决定复现命令与证据档。面不明 = 还没到 `修复就绪`。

## 复现
最小、确定、可复跑的一条命令（**放进围栏或行内 code**；裸行不算）；修复前必须真红。贴命令与关键输出（脱敏）。

## 根因与证据
假设（可多条）→ 确认证据（会话日志 / `--dump-config` / bundle / git 历史 / 对照实验 / 真挂载）。未确认的假设留在卡上，不写成事实；翻 `修复就绪` 前必须已确认。

## 失败类与同类排查
本缺陷代表哪类失败（见 [failure classes](../../tests/failure-classes.md)）；同类调用点/载体扫了什么、结论是什么；不扫写理由。

## 修复方案与范围
根因修法（不是症状补丁）、改动面、明确不改的面、vendor 边界、材料性判断与留痕建议。

## 已修判定
修成什么算修好；可点名验证搭载的工作（其验证随那次运行给出真实答案才动）。翻转到 `修复就绪` 前必须写好——该翻转即门票且授权（限 P1/P2 修复型；排除项见[章程](../README.md)「缺陷的通道」，此处不列）。`修复就绪`/`修复已落地` 缺这一节 = `pnpm verify` 红（门禁查形状，不查判据写得对不对）。

## 修复证据
（`status: 已修` 且 `opened` ≥ 2026-11-14 必填；缺一即 `pnpm verify` 红——判据唯一家 = [章程](../README.md)「缺陷的通道」）

- 改动面：`path/to/changed`（存在，或在证据提交里被删除/重命名；不落在 `_backlog/`、`notes/`、`vendor/`）
- 红：还原什么 → 哪条断言红（实跑过的命令与结果；命令须可解析且非空操作：pnpm 脚本在 package.json、npx bin 在本地、路径存在；`sh -c`/`git` 不算）
- 绿：接回什么 → 哪条断言绿（同一命令）
- 提交：commit <sha>（红→绿所在提交；门禁对账：该提交必须真改到改动面）
```

`2026-11-15` 前的卡沿用旧节名（`根因（假设）` / `暴露的失败类` / `修复关联`），不追改；新卡按本模板。旧卡若要从 `调查中` 翻 `修复就绪`，先按新节名补齐——旧节名只在归档历史里保留。

## 修复批次模板（多卡同轮）

批次 = 本轮选择一起修的子集，不是所有活跃卡。先写这张表，再逐卡修；批次记录写进上方「修复交接」节（按日期加节），本表只是模板，卡仍是每 bug 的合同。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… / BUG-… | … | … | 1 | 同一命令 / commit … |

一个组一个根因；一张卡只进一个组；组内一提交可服务多卡，但每卡的 `## 已修判定` 与 `## 修复证据` 必须各自成立。**一个共享机制决定一篇批次 Note（多机制可伞 Note 分节）；独立机械修复用 commit。**
