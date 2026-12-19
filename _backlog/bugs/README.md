# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN>-<slug>.md`，新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 797；已分配 BUG-001..716、BUG-754..796（717–753 本轮预留、尚未建卡）。本目录、[已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) `watermark.maxPrunedBugId` 一起算，取最大号加一（单调不复用已剪枝旧号）；编号在本文件维护并由 `backlog-liveness` 自动校对水位，Agent 直接读本行即可，无需打开 `ledger.json`。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-773](BUG-773-hub-docs-deleted-doc-resurrected-by-owner-bridge.md) | P1 | 调查中 | Hub 共享文档删除后被 owner bridge 推回复活 |
| [BUG-774](BUG-774-hub-docs-409-silently-overwrites-local-edit.md) | P1 | 调查中 | Hub docs 409 冲突后静默覆盖本地 owner 编辑 |
| [BUG-775](BUG-775-multi-node-four-buckets-drop-escalation-attention.md) | P1 | 调查中 | 多节点四桶丢掉 escalation 待办与角标 |
| [BUG-776](BUG-776-collaboration-inbox-over-2mib-clears-all-four-buckets.md) | P1 | 调查中 | inbox 超 2 MiB 读上限后四桶整面清空 |
| [BUG-777](BUG-777-last-notice-seq-stale-after-hub-seq-epoch-change.md) | P1 | 调查中 | Hub 序号回退后 lastNoticeSeq 跳过所有新通知 |
| [BUG-778](BUG-778-owner-answer-lost-when-requester-session-offline.md) | P1 | 调查中 | owner-answer 会话离线仍推进水位，回答永久丢失 |
| [BUG-779](BUG-779-duty-session-id-shared-collapses-consult-rows.md) | P1 | 调查中 | 共享 dutySessionId 折叠待答并把 duty-correct 发错 consult |
| [BUG-780](BUG-780-signoff-request-matching-takes-first-same-slug.md) | P1 | 调查中 | 同交付多条签字请求只匹配第一条 |
| [BUG-781](BUG-781-outbound-signoff-request-not-tracked-receipt-discarded.md) | P1 | 调查中 | 请求方无 outbound 签字记录，signoff-receipt 被丢弃 |
| [BUG-782](BUG-782-request-signoff-bypasses-corrupt-seat-table-gate.md) | P1 | 调查中 | request-signoff 绕过损坏 collaboration.json 席位闸 |
| [BUG-783](BUG-783-pulse-refresh-timeout-overridden-unbounded-stacked-fetches.md) | P1 | 调查中 | 脉搏刷新 5s 超时被长期 signal 覆盖，请求堆积 |
| [BUG-784](BUG-784-pulse-inflight-refresh-reenables-after-optout.md) | P1 | 调查中 | opt-out 后旧 refresh 写回 enabled:true 快照 |
| [BUG-785](BUG-785-node-entry-seed-merge-drops-pulse-opt-in.md) | P1 | 调查中 | 容器重启 seed merge 丢弃 pulseOptIn |
| [BUG-786](BUG-786-pulse-opt-in-result-contradicts-written-config.md) | P1 | 调查中 | opt-in pull 失败：返回 false 但 config 已 true |
| [BUG-787](BUG-787-pulse-optout-hub-failure-leaves-hub-optin-enabled.md) | P1 | 调查中 | pulse off Hub 失败后 Hub 仍 opt-in、仍可读 |
| [BUG-788](BUG-788-relay-owner-answer-never-updates-needs-owner-inbox.md) | P1 | 调查中 | owner-answer-relay 迟答不清 needs-owner inbox |
| [BUG-789](BUG-789-one-oversized-shared-doc-blocks-all-hub-docs-sync.md) | P1 | 调查中 | 一个超限文档阻塞全部 Hub docs 同步 |
| [BUG-790](BUG-790-pulse-snapshot-stays-enabled-after-hub-403-404.md) | P1 | 调查中 | /pulse 403/404 后旧快照仍 enabled 且 UI 展示 |
| [BUG-791](BUG-791-critical-hub-notices-lost-on-transient-failure-no-retry-outbox.md) | P1 | 调查中 | 关键异步通知 5xx 后无 outbox/重试，永久丢失 |
| [BUG-792](BUG-792-interface-card-not-backfilled-for-pre-existing-adopted-rules.md) | P1 | 调查中 | 已有 adopted 规矩不回填 interface.md |
| [BUG-793](BUG-793-corrupt-inbox-resets-notice-seq-and-replays-owner-answers.md) | P1 | 调查中 | inbox 损坏/未知版本把 lastNoticeSeq 归零并重放旧 owner-answer |
| [BUG-794](BUG-794-request-signoff-slug-whitespace-truncates-line.md) | P2 | 调查中 | request-signoff 的 slug 含空格被静默截断、line 被吞 |
| [BUG-795](BUG-795-outbound-suggestions-by-seat-only-keeps-latest.md) | P2 | 调查中 | outboundBySeat 每席只保留最后一条建议，早先状态消失 |
| [BUG-796](BUG-796-hub-docs-pull-ignores-writeTextInside-false.md) | P2 | 调查中 | hub-docs 拉取忽略 writeTextInside 的 false，静默不落盘 |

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
