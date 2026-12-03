# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN>-<slug>.md`，新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 448；已分配 BUG-001..447。本目录与 [已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 一起算，取已分配最大号加一；编号在本文件维护。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

**活跃缺陷 16 张**（2026-12-04 `679701f5` 管理者友好新界面多视角探索测试立案：`BUG-432..447`，只报不修，含 1 P0 / 11 P1 / 4 P2）：

- [BUG-432](BUG-432-pending-questions-shadow-settlement-leaks-answered-asks.md)（`P0` · `调查中` · 2026-12-04）— `pendingQuestions()` 读不存在的 `tool/result.data.callId` 与影子事件 `user-questions/answered`，导致所有已答问询永久滞留待办（真机观察窗已复现）。
- [BUG-433](BUG-433-company-session-pulse-clears-timed-question-on-pending-result.md)（`P1` · `调查中` · 2026-12-04）— `companySessionPulse` 在 120s 定时 `ask_user_question` 超时 `tool/result(pending: true)` 时提前清零 `pendingSignoffs` 且漏增 `revision`。
- [BUG-434](BUG-434-company-session-pulse-missing-real-delegation-tools.md)（`P1` · `调查中` · 2026-12-04）— `companySessionPulse` `DELEGATION_SPAWN_TOOLS` 漏掉 7 个真实委派工具并混入 3 个幽灵名。
- [BUG-435](BUG-435-company-session-pulse-counts-blocked-aborted-delegations.md)（`P1` · `调查中` · 2026-12-04）— 被合规守卫拦截或中途取消的委派 `tool/call` 仍永久递增 `delegationCount`。
- [BUG-436](BUG-436-approval-asked-never-cleared-on-turn-end-after-crash.md)（`P1` · `调查中` · 2026-12-04）— `companySessionPulse` 与 `pendingApprovals` 未在 `turn/end` 清算 `approval/asked`，中断恢复后永久卡死。
- [BUG-437](BUG-437-stage-derivation-flickers-casual-chat-on-pending-question.md)（`P1` · `调查中` · 2026-12-04）— `deriveCompanySessionStage` 把任意 `pendingSignoffs > 0` 升格为 `initiative`，轻聊问询时界面闪现错态。
- [BUG-438](BUG-438-cross-session-attention-includes-archived-sessions.md)（`P1` · `调查中` · 2026-12-04）— 跨会话待办历史扫描 `historyCandidates` 未排除已归档会话，点击「进入会话」触发 `clearArchivedCurrent` 踢出空白屏。
- [BUG-439](BUG-439-strategy-button-leaks-into-non-company-sessions.md)（`P1` · `调查中` · 2026-12-04）— `StrategyButton` 缺公司角色守卫，向非公司 `standard` 会话泄漏策略按钮。
- [BUG-440](BUG-440-sidebar-signal-hover-contrast-and-a11y-role-img.md)（`P1` · `调查中` · 2026-12-04）— 侧栏阶段信号与浅色悬停卡 `Tag[tone=info]` 未达 WCAG 对比度，且信号徽标缺 `role="img"` 致读屏失声。
- [BUG-441](BUG-441-narrow-composer-left-slot-overflow-and-height-mismatch.md)（`P1` · `调查中` · 2026-12-04）— `390px` 窄屏与窄分栏下输入框左槽 `.tools` 在敲 `/` 或推进态双控件时水平溢出卡片。
- [BUG-442](BUG-442-five-vp-presets-still-force-heavy-charter-journal-on-light-chat.md)（`P1` · `调查中` · 2026-12-04）— 除 CEO 外其余 5 位高管 persona 仍强制每场直聊起手读 `CHARTER` + 3 篇日记并收尾写日记。
- [BUG-443](BUG-443-behavior-eval-corpus-contradicts-live-ceo-delegation-and-draft-rules.md)（`P1` · `调查中` · 2026-12-04）— 行为评估语料 `ceo-no-ghostwriting-cmo*` 与 `ceo-product-def-two-piece*` 与现行 CEO 委派/文档规则矛盾致合规律必红。
- [BUG-444](BUG-444-multi-workspace-missing-deliverables-index-shows-false-error.md)（`P2` · `调查中` · 2026-12-04）— 多工作区下非启动工作区缺 `kb/deliverables-index.json`，HQ「台账与成品」误报红字「成品目录暂不可读」（真机观察窗已复现）。
- [BUG-445](BUG-445-non-ceo-role-identity-lost-on-stage-and-hq-menu-dead-end.md)（`P2` · `调查中` · 2026-12-04）— 非 CEO 直聊进入推进/成品态后侧栏丢失角色身份，且空闲非 CEO 菜单「在总部查看进展」跳往 HQ 却被隐藏。
- [BUG-446](BUG-446-hq-leaks-standard-sessions-and-active-delegations-zero-immediately.md)（`P2` · `调查中` · 2026-12-04）— HQ 未过滤非公司 `standard` 会话（污染计数且可启动非公司培养会话）及 `activeDelegations` 异步派发后毫秒归零。
- [BUG-447](BUG-447-manager-copy-pluralization-scope-and-a11y-gaps.md)（`P2` · `调查中` · 2026-12-04）— 管理者文案与双语细节残留（英文单复数错、策略空态作用域写错、中文夹杂 `veto`/旧黑话、按钮无障碍名缺失）。

**按根因聚类（2026-12-04 新界面探索批，已由用户授权整批按根因聚类自主修复）**：
- **组 1 · 会话事件契约与待办/脉搏投影**（`BUG-432` + `BUG-433` + `BUG-434` + `BUG-435` + `BUG-436` + `BUG-437` + `BUG-446`）：`attention.ts` 与 `company-session-pulse.ts` 对真实 DSH v4 事件形状、timed 问询、异步委派工具集、失败拦截与 `turn/end` 结算未对齐；
- **组 2 · 跨会话隔离、归档过滤与多工作区一致性**（`BUG-438` + `BUG-439` + `BUG-444` + `BUG-445`）：归档会话漏入跨会话待办、非公司 `standard` 会话穿透策略按钮与 HQ、非启动工作区缺成品索引、非 CEO 跨面谓词/身份错位；
- **组 3 · 视觉对比度、窄屏几何、无障碍与双语文案**（`BUG-440` + `BUG-441` + `BUG-447`）：浅/深色信号与固定深底 HoverCard 对比度、`390px` 输入框左槽溢出、WAI-ARIA 标注与管理者术语/单复数收口；
- **组 4 · 全员高管轻重分流与真模型评估语料对齐**（`BUG-442` + `BUG-443`）：其余 5 位高管直聊轻重分流同步，以及 Eval 语料与生产委派/草稿规则对齐。

## 修复交接 · 2026-12-04 新界面探索批

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| 1 | BUG-432 / BUG-433 / BUG-434 / BUG-435 / BUG-436 / BUG-437 / BUG-446 | `attention.ts`、`company-session-pulse.ts` 与 `workspace-text.ts` 对 DSH v4 `tool/result`/`user-question-reply`/`subagent-settled`、`mode: timed`、`activation`/异步委派生命周期、`turn/end` 审批清算及 `signoffCount` 未对齐 | 抽共享 DSH v4 事件解析原语 `src/lib/presence/session-events.ts`，统一 `pendingQuestions`/`pendingApprovals`/`companySessionPulse` 与 `deriveCompanySessionStage` | 1 | `tests/client/wiring/attention.spec.ts` + `tests/host/delegation/company-session-pulse.spec.ts`（见各卡修复证据） |
| 2 | BUG-438 / BUG-439 / BUG-444 / BUG-445 / BUG-446(part1) | 跨会话历史扫描漏 `archivedSessionIds`、`StrategyButton`/HQ 漏 `isRoleId` 守卫、非启动工作区冷启漏 `deliverables-index.json`、非 CEO 阶段徽标覆盖角色标且菜单与 HQ 谓词分叉 | `historyCandidates` 增加 `excludeIds` 并全链路接入、`StrategyButton`/HQ 严守 `isRoleId`、Host 补建多工作区成品索引、`RoleBadge` 保留角色身份且 `SessionRowHqMenuItem` 对齐 HQ | 2 | `tests/client/ux/company-hq.spec.ts` + `session-chrome.spec.ts` + `strategy-panel.spec.ts` + `tests/host/index/` |
| 3 | BUG-440 / BUG-441 / BUG-447 | 侧栏信号与固定深底 HoverCard `Tag[tone=info]` 对比度不足、窄屏左槽缺 `min-width: 0` 与 `28px` 齐高、`RoleBadge`/`CommandScopeHint`/HQ 缺 ARIA、双语文案与死键未收口 | `styles.ts` 用自适应高对比令牌与弹性截断、`RoleBadge`/`CommandScopeHint`/`ambient-chrome`/`company-hq` 补 ARIA、`locales.ts` 补单复数并清理 14 个死键与旧黑话 | 3 | `tests/client/ui/client-css.spec.ts` + `role-badge.spec.ts` + `command-scope-hint.spec.ts` + `ui-scene.entry.mjs` |
| 4 | BUG-442 / BUG-443 | 除 CEO 外 5 位高管仍强制每轮读 `CHARTER`+3 篇日记并写纪要；行为评估语料 `ceo-no-ghostwriting-cmo*`/`ceo-product-def-two-piece*` 与现行单职能 `vp_cmo` 及合法过程稿规则冲突 | 5 位高管 persona 同步轻重自适应分流并刷新 replay sidecars；对齐语料单职能委派里程碑与过程稿/`playwright-mcp` 白名单（严守 `kb/`/`org.md` `Mb>=1`） | 4 | `tests/presets/presets.spec.ts` + `preset.entry.mjs` + `replay.e2e.mjs` + `tests/tools/behavior-eval-corpus.spec.ts` |

（历史已结：`BUG-425..430` 均已修毕带证迁入 `fixed_bugs/`，`BUG-431` 误报已结；`BUG-412..423` 共 12 张已修毕迁入 `fixed_bugs/`，去向 = [批次 Note](../../notes/archived/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)。）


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
