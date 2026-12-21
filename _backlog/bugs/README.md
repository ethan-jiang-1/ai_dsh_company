# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN+>-<slug>.md`（满 1000 自动升 4 位，历史 `001–999` 保持 3 位），新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 926；已分配 BUG-001..716、BUG-754..925（717–753 历史预留、尚未建卡）。历史 `BUG-001..999` 保持 3 位不重命名，满 1000 起自然升 4 位 `BUG-1000+`（全仓门禁与排序按数值兼容 3+ 位）。本目录、[已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) `watermark.maxPrunedBugId` 一起算，取最大号加一（单调不复用已剪枝旧号）；编号在本文件维护并由 `backlog-liveness` 自动校对水位，Agent 直接读本行即可，无需打开 `ledger.json`。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-925](BUG-925-fix-evidence-inline-eval-blacklist-misses-version-flag.md) | P1 | 调查中 | fix-evidence 的 INLINE_EVAL_FLAG 黑名单漏 --version——tsx --version 被当红/绿证据放行 |
| [BUG-924](BUG-924-safe-company-workspace-id-preferred-branch-skips-duty-path-check.md) | P1 | 调查中 | safeCompanyWorkspaceId 的 preferred 分支不按 workspaceId 回查 path——duty-workspace 的 workspaceId 被放行 |
| [BUG-923](BUG-923-dist-freshness-missing-manual-sha-skips-manual-check-and-prints-false-pass.md) | P1 | 调查中 | dist-freshness 缺 manualSha256 时跳过手册校验并印「manual sha 一致」假绿 |
| [BUG-922](BUG-922-subagent-view-attention-tab-uses-leadid-duplicate-and-wrong-jump.md) | P1 | 调查中 | 子代理主视图下 AttentionTab 用 leadId 重建本会话待办——两行重复、去处理跳 lead 根 |
| [BUG-921](BUG-921-hub-consult-provider-default-timeout-cancels-30min-duty-turn.md) | P1 | 调查中 | Hub consult 的 provider 默认 120s 超时 cancel 掉 30 分钟预算的值班回合 |
| [BUG-918](BUG-918-workspace-inside-dsh-home-allows-model-write-to-host-methods.md) | P1 | 调查中 | workspace 选在 DSH_HOME 之内时 validateCompanyHome 通过、围栏放行写 host 权威 methods/identity |
| [BUG-919](BUG-919-restore-record-file-bypasses-company-write-gate-on-revoke-recovery.md) | P1 | 调查中 | restoreRecordFile 缺 assertCompanyWritesAllowed——写闸 block 时 recoverPendingRevoke 仍改记录 |
| [BUG-920](BUG-920-company-node-certification-malformed-credentials-leaks-api-key-line.md) | P1 | 调查中 | company-node-certification 的 parse(credentials) 无 try/catch——malformed YAML 把 API key 行打到 stderr |
| [BUG-897](BUG-897-ledger-archive-audit-true-swallowed-by-dir-veto.md) | P1 | 调查中 | archive 审计 true 被遗留 dirVeto 吞掉——成功回执但 presentedOf 仍 false |
| [BUG-898](BUG-898-lead-session-pulse-live-projection-drops-summary-merge.md) | P1 | 调查中 | lead live 投影缺 companySessionPulse 时不回落 summary——present 后索引不重读 |
| [BUG-899](BUG-899-company-frames-drop-follow-snapshot-hasmore.md) | P1 | 调查中 | companyFrames 丢 follow 快照 hasMore——窗口外审批/问询静默消失 |
| [BUG-900](BUG-900-requirements-check-layers-split-diverges-from-validate-product-type-layers.md) | P1 | 调查中 | layers 空白/分号：validateProductTypeLayers 过、checkRequirements 判未知层 |
| [BUG-901](BUG-901-prd-check-source-quoted-flow-list-diverges-from-requirements-check.md) | P1 | 调查中 | source 引号 flow 列表：/req check 过、/prd check 判红 |
| [BUG-902](BUG-902-prd-check-accepts-legacy-verification-enum-on-headings-prd.md) | P1 | 调查中 | headings PRD 接受旧 verification 的 demo/review 枚举 |
| [BUG-903](BUG-903-bound-collaboration-inbox-excludes-seen-notice-ids-from-byte-budget.md) | P2 | 调查中 | boundCollaborationInbox 字节预算漏 seenNoticeIds/outboundConsults |
| [BUG-904](BUG-904-derive-four-buckets-needs-owner-duplicates-with-attention-question.md) | P2 | 调查中 | 同 duty ≥2 needs-owner + question → 三行重复、actionableCount 多算 |
| [BUG-905](BUG-905-pick-self-seat-session-returns-undefined-for-cwd-less-match.md) | P2 | 调查中 | pickSelfSeatSession 在 self 行 cwd 缺失时返回 undefined |
| [BUG-906](BUG-906-blank-mainview-falls-back-to-other-workspace-company-session.md) | P1 | 调查中 | blank mainView 被过滤后回落到另一工作区的公司会话 |
| [BUG-907](BUG-907-rotate-seats-credentials-lock-never-takes-over-dead-pid-stale-lock.md) | P1 | 调查中 | withCredentialsLockSync 不接管死 PID stale lock——rotate-seats 卡 5s 后失败 |
| [BUG-908](BUG-908-hub-notice-outbox-dedupkey-reuses-stale-hub-url-entry.md) | P1 | 调查中 | hub-notice-outbox 同 dedupKey 换 hubUrl 仍保留旧 URL 条目 |
| [BUG-909](BUG-909-shipped-shape-scrub-dev-paths-fail-open-on-unclosed-comment.md) | P1 | 调查中 | scrubDevPaths 未闭合 /* + 后文 */ 判成注释内、静默改写 |
| [BUG-910](BUG-910-spec-duplicates-scans-only-spec-ts.md) | P1 | 调查中 | spec-duplicates 只扫 .spec.ts——.test.ts / .spec.tsx 复制不红 |
| [BUG-911](BUG-911-classify-docker-impact-misses-container-entry-dependencies.md) | P1 | 调查中 | classifyDockerImpact 漏容器入口直接依赖（team.ts / repository-layout.ts） |
| [BUG-912](BUG-912-startup-options-watch-keeps-watchers-when-workspace-becomes-unsyncable.md) | P2 | 调查中 | StartupOptionsWatch 不可同步时 early return 不 forget watcher |
| [BUG-913](BUG-913-project-context-sessions-grandchild-of-archived-subagent-remains-candidate.md) | P2 | 调查中 | projectContextSessions 只查直接 parentId——已归档子代理的孙代仍在候选 |
| [BUG-914](BUG-914-validate-delivery-rules-typeerror-on-null-document-rule.md) | P2 | 调查中 | validateDeliveryRules 遇 documents:{sow:null} 抛 TypeError |
| [BUG-915](BUG-915-delivery-check-drafts-prefix-allows-traversal-relative-paths.md) | P2 | 调查中 | delivery-check 只查 drafts/ 前缀——drafts/../../ 穿越通过 |
| [BUG-916](BUG-916-duty-shell-consult-ensures-session-after-abort.md) | P2 | 调查中 | DutyShell.consult 已 abort 仍先 ensure 值班会话 |
| [BUG-917](BUG-917-hub-server-wait-for-message-does-not-treat-sent-as-terminal.md) | P2 | 调查中 | hub-server waitForMessage isTerminal 不含 sent——notice wait 等到超时 |

> 本页仅登记活跃缺陷卡、单调编号水位与建卡模板（受 `doc-budget` 活跃索引上限约束）；已修与撤回缺陷清单见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md)，挂起缺陷见 [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md)，历史批次记录与已剪枝 L2 原文按需运行 `pnpm backlog:history -- BUG-NNN+`。

## 第三轮修复交接（2026-12-21，用户已授权全部）

> 批次表 = 修法的唯一记录；每卡仍是每 bug 的合同。计划与实跑记录 = [第三轮修复计划](../research/bug-hunt-round3/2026-12-21-round3-fix-plan.md)。

| 序 | 组 | 卡 | 共同机制 / 修法 | 状态 |
|---|---|---|---|---|
| 1 | G1 门禁与扫描盲区 | 909、910、911、923、925 | 五个 gate 判据 fail-open | 待修 |
| 2 | G2 文档判据双投影 | 900、901、902、914、915 | docs 三检查器的分词/引号/枚举/null/路径 | 待修 |
| 3 | G3 写闸 / 落点 / 凭据 | 918、919、920、924、907 | workspace 落点、restore 漏闸、凭据 parse、duty 落点、stale lock | 待修 |
| 4 | G4 ledger / inbox / outbox | 897、903、908 | veto 清理、字节预算漏桶、outbox dedupKey | 待修 |
| 5 | G5 client 投影 / 四桶 / 注意力 | 898、899、904、905、906、922 | merge、hasMore、needs-owner 去重、cwd、blank mainView、jumpTo | 待修 |
| 6 | G6 hub / duty 协议 | 916、917、921 | abort 先判、wait 终态、provider timeout 对齐 | 待修 |
| 7 | G7 生命周期 / 上下文 | 912、913 | watcher forget、祖先归档链 | 待修 |

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序。活跃状态 = `调查中`（原 `活跃`，2026-10-12 改名——与「活跃清单」撞词）/ `修复就绪` / `修复已落地` / `等人拍板`，出口值 `已修`/`待修`；翻转法与修复授权边界唯一家 = 章程「双轨状态生命周期」「缺陷的通道」。严重级为 `P0` 阻断 / `P1` 重要 / `P2` 次要——哪个级别走哪条通道见章程（severity 的消费者）。迁档时仅改 `status`，其余字段保留，状态行补 `审查：agent｜用户｜跳过 — 理由`。

```markdown
---
status: 调查中
severity: P1
opened: YYYY-MM-DD
---

# BUG-<NNN+>：<一句话标题>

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
