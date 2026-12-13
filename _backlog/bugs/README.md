# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN>-<slug>.md`，新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 681；已分配 BUG-001..680。本目录、[已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) `watermark.maxPrunedBugId` 一起算，取最大号加一（单调不复用已剪枝旧号）；编号在本文件维护并由 `backlog-liveness` 自动校对水位，Agent 直接读本行即可，无需打开 `ledger.json`。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-669](BUG-669-cultivation-selection-shadowed-by-message-quotes.md) | P1 | 修复就绪 | 划选助手回复入口被官方 `message-quotes` 独占截断，真实 Web 完全不可达 |
| [BUG-670](BUG-670-inline-coaching-defer-fails-without-scene.md) | P1 | 修复就绪 | 无现场打开一句话立规矩浮层时，点击「先记一笔」按钮可点却报正文空 |
| [BUG-671](BUG-671-tuning-a-role-stale-ui-and-missing-non-ceo.md) | P1 | 修复就绪 | `tuning-a-role` 滞后 Dec-10 专页且仅挂 CEO，非 CEO 答无设置页并泄路径 |
| [BUG-672](BUG-672-workspace-fence-allows-entire-pack-root.md) | P1 | 修复就绪 | 读围栏放行整个 `packRoot`（含 `src/`/`lib/`）而非仅 `content/` 与 `presets/` |
| [BUG-673](BUG-673-en-self-role-defer-regex-mismatch.md) | P1 | 修复就绪 | 英文版对当前角色点击 `Note it for later` 因 `/自己/` 正则失配必报错 |
| [BUG-674](BUG-674-compliance-guard-only-checks-vpeng-impersonation.md) | P1 | 修复就绪 | `compliance-guards` 仅拦 `vp-eng` 冒名拉人，其余四席 VP 均可用职能名拉 `subagent` |
| [BUG-675](BUG-675-org-roster-parser-fail-opens-vacant-and-solo-ceo.md) | P1 | 修复就绪 | `parseOrgRosterDirectReports` 对 `org.md` 空缺/移除标注及单人 CEO 全员 fail-open 放行 |
| [BUG-676](BUG-676-cultivation-fails-after-working-directory-cd.md) | P1 | 修复就绪 | 会话 `working_directory` `cd` 进工作区子目录后，全部 `/cultivation` 与 `cultivation_propose` 失效 |
| [BUG-677](BUG-677-secondary-corrupt-v99-workspace-bypasses-write-gate.md) | P1 | 修复就绪 | 次工作区 `bundle.json` 损坏或为 `v99` 时，`/deliverables audit` 与 `/company-settings set` 绕过停写闸门写入 |
| [BUG-678](BUG-678-workspace-fence-allows-writes-to-readonly-roots-and-omits-apply-patch.md) | P1 | 修复就绪 | `workspace-fence` 对只读白名单根同时放行 `write`/`edit` 且漏掉 `apply_patch` |
| [BUG-679](BUG-679-subagent-chat-title-stale-snapshot-locale-and-double-inject-leak.md) | P1 | 修复就绪 | `registerSubagentChatTitle` 冷启标题永不随投影刷新且双重嵌套 `slots.inject` 在重挂时抛错 |
| [BUG-680](BUG-680-verdict-hash-tool-breaks-after-cd-and-bypasses-secondary-write-gate.md) | P1 | 修复就绪 | `quality_loop_verdict_hash` 在 `cd` 后失效，且绕过次工作区停写闸门与文件名校验 |

### 修复交接（2026-12-13 批次）

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-672 / BUG-678 | `workspace-fence` 读写未分流、放行整棵 `packRoot` 且漏 `apply_patch` | 读写分流（写限 `anchor`）、包根收窄为 `content/`+`presets/`、补 `apply_patch`（含 `compliance-guards`）与探针口径 | 1 | 进行中（`workspace-fence` + `compliance-guards`） |
| B | BUG-676 / BUG-677 / BUG-680 | 可变 `workingDirectory` 代替不可变盘根，且写入口漏次盘 `bundle.json` 闸门 | 抽不可变盘根锚点 + `targetWorkspaceWriteBlockReason`；接入培养/交付/设置/`verdict-hash`（限 verdict 路径）/`deliverables/presented` | 2 | 待组 A 完成 |
| C | BUG-674 / BUG-675 | `compliance-guards` 只拦 `vp-eng` 且 `org.md` 裸正则对空缺/单人 CEO fail-open | 通用子代理禁冒名扩至全部公司作用域角色；结构化解析 `org.md`（识别 `Count=0`/空缺并去默认回退） | 3 | 待组 B 完成 |
| D | BUG-670 / BUG-673 | `InlineCoachingOverlay` `handleDefer` 缺正文回落且用 `/自己/` 匹配双语报错 | 无现场/明细时回落 `expectation`；消费 `useSessions` 识别自角色并兼容双语回落 | 4 | 待组 C 完成 |
| E | BUG-669 / BUG-679 | `message-quotes` 独占截断划选槽；`subagent-chat-title` 双重 `inject` + 非响应式快照 | `key:'quote', priority:-1` 共存组件 + 选区前校验；去外层 `inject` + `useSessions` 订阅 | 5 | 待组 D 完成 |
| F | BUG-671 | `tuning-a-role` 滞后 Dec-10 专页且只挂 `ceo` | 升层 `presets/_shared/cultivation/skills/` 挂 6 高管（控预算）、同步双语入口与回放/真模型验证 | 6 | 待组 E 完成 |

> 本页仅登记活跃缺陷卡、单调编号水位与建卡模板（受 `doc-budget` 活跃索引上限约束）；已修与撤回缺陷清单见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md)，挂起缺陷见 [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md)，历史批次记录与已剪枝 L2 原文按需运行 `pnpm backlog:history -- BUG-NNN`。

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

批次 = 本轮选择一起修的子集，不是所有活跃卡。先写这张表，再逐卡修；修复进行中可在本页「活跃清单」下暂记本轮交接，全批结案迁入归档池后随卡移出本页（不长期累积历史流水），本表只是模板，卡仍是每 bug 的合同。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… / BUG-… | … | … | 1 | 同一命令 / commit … |

一个组一个根因；一张卡只进一个组；组内一提交可服务多卡，但每卡的 `## 已修判定` 与 `## 修复证据` 必须各自成立。**一个共享机制决定一篇批次 Note（多机制可伞 Note 分节）；独立机械修复用 commit。**
