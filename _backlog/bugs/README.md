# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN+>-<slug>.md`（满 1000 自动升 4 位，历史 `001–999` 保持 3 位），新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 947；已分配 BUG-001..716、BUG-754..946（717–753 历史预留、尚未建卡）。历史 `BUG-001..999` 保持 3 位不重命名，满 1000 起自然升 4 位 `BUG-1000+`（全仓门禁与排序按数值兼容 3+ 位）。本目录、[已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) `watermark.maxPrunedBugId` 一起算，取最大号加一（单调不复用已剪枝旧号）；编号在本文件维护并由 `backlog-liveness` 自动校对水位，Agent 直接读本行即可，无需打开 `ledger.json`。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-926](BUG-926-r5-credentials-gate-blind-to-fs-read-aliases.md) | P1 | 调查中 | R5 凭据门禁只按源码名认 fs 读调用：`readFileSync as rf` 别名零违规 |
| [BUG-927](BUG-927-r5-credentials-taint-lost-inside-any-block-with-local-decl.md) | P1 | 调查中 | R5 taint 在含任意局部声明的 block 内失效（`shadowed.size===0` 全局闸） |
| [BUG-928](BUG-928-r5-credentials-gate-file-level-literal-early-return.md) | P1 | 调查中 | R5 门禁文件级早退：源码无完整 `.credentials.yaml` 字面量就整文件不扫 |
| [BUG-929](BUG-929-r5-credentials-gate-read-callee-list-too-narrow.md) | P1 | 调查中 | R5 只认 5 个 fs 读 callee：`createReadStream` / `fsp.open` 读凭据零违规 |
| [BUG-930](BUG-930-delivery-mode-bad-quote-silently-falls-back-to-productized.md) | P1 | 调查中 | meta 标量坏引号被折成未声明：`deliveryMode` 静默回落 productized 跳过交付闸门 |
| [BUG-931](BUG-931-attention-subagent-view-ownasks-jumpto-wrong-session-after-bug-922.md) | P1 | 调查中 | 子代理主视图：follow 跟 lead，ownAsks 却把 jumpTo 写成子代理 → 点去处理跳错会话 |
| [BUG-932](BUG-932-hub-notice-outbox-remove-and-attempt-still-dedupkey-only.md) | P2 | 调查中 | outbox 的 remove/attempt 仍只按 dedupKey：同 key 多 hubUrl 时投递 B 成功删掉 A |
| [BUG-933](BUG-933-duty-shell-queued-consult-abort-not-observed.md) | P2 | 调查中 | DutyShell 排队中的 consult 被 abort 后仍等队头（最长 30min） |
| [BUG-934](BUG-934-cultivation-correct-suggest-missing-length-limits.md) | P2 | 调查中 | `correct`/`suggest` 缺 500/16000 长度上限，超长期望可 adopt 成 SKILL.md |
| [BUG-935](BUG-935-cultivation-verify-overwrites-corrupt-verification-history.md) | P2 | 调查中 | `verify` 覆盖 corrupt 的 verificationHistory，损坏告警消失、旧串丢失 |
| [BUG-936](BUG-936-pulse-counts-subagent-retry-depth-exceeded-as-delegation.md) | P2 | 调查中 | `subagent_retry` depth-exceeded 被记为一次委派并造带 callId 的假席位 |
| [BUG-937](BUG-937-org-roster-short-responsibility-cell-misread-as-vacancy.md) | P2 | 调查中 | org.md 短职责格被当状态格（Hiring and finance）→ 在编 CFO 判空缺、具名委派被拒 |
| [BUG-938](BUG-938-attention-source-cwd-arrival-same-key-keeps-stale-cross-workspace.md) | P2 | 调查中 | attention-source：cwd 迟到但 key 不变 → 跨工作区 live attention 留角标（≤15s） |
| [BUG-939](BUG-939-requirements-check-ac-number-parent-section-mismatch-undetected.md) | P2 | 调查中 | `/req check` 不校验 AC 编号与所在 REQ 小节一致，`/prd check` 判红 |
| [BUG-940](BUG-940-requirements-check-layers-do-not-scope-indexed-documents.md) | P2 | 调查中 | `layers:` 不约束被索引文档：范围外 SyRS 照进 definitions/counts |
| [BUG-941](BUG-941-deliverables-catalog-counts-never-validated-or-recomputed.md) | P2 | 调查中 | catalog 的 counts 从不校验/重算：篡改后 entries 未变就永久保留假数 |
| [BUG-942](BUG-942-requirements-parse-header-closing-delimiter-not-anchored.md) | P2 | 调查中 | `parseHeader` 闭合 `---` 不锚行尾：`---junk` 被 `/req check` 当合法头 |
| [BUG-943](BUG-943-pick-self-seat-session-prefers-cwd-less-row-over-exact-cwd-match.md) | P2 | 调查中 | `pickSelfSeatSession` 把 cwd 缺失行与精确匹配同权 → 无 cwd 的较新行赢，采纳跨区错投 |
| [BUG-944](BUG-944-migrate-team-apply-reports-copied-when-destination-exists.md) | P2 | 调查中 | `migrate-team --apply` 目标已存在仍报 applied N；实际 0 个文件被拷 |
| [BUG-945](BUG-945-filesystem-isinside-treats-dotdot-prefixed-names-as-outside.md) | P2 | 调查中 | `isInside` 的 `startsWith('..')` 把界内 `..notes.md` 判越界，读写删围栏全拒 |
| [BUG-946](BUG-946-attention-empty-state-still-claims-all-clear-when-follow-stream-errored.md) | P2 | 调查中 | AttentionTab 流断时仍显示空态「暂无待你拍板」（hasBoundary 无 streamError 维） |

> 第四轮（2026-12-22，用户委托只报不修）新立 21 张 BUG-926..946（6 P1 + 15 P2）：见 [bug-hunt-round4 研究计划与实跑记录](../research/bug-hunt-round4/2026-12-22-round4-bug-hunt-plan.md)。
>
> 本页仅登记活跃缺陷卡、单调编号水位与建卡模板（受 `doc-budget` 活跃索引上限约束）；已修与撤回缺陷清单见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md)，挂起缺陷见 [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md)，历史批次记录与已剪枝 L2 原文按需运行 `pnpm backlog:history -- BUG-NNN+`。

## 第四轮修复交接（2026-12-22，用户已授权全部）

> 批次表 = 修法的唯一记录；每卡仍是每 bug 的合同。计划与实跑记录 = [第四轮修复计划](../research/bug-hunt-round4/2026-12-22-round4-fix-plan.md)。

| 序 | 组 | 卡 | 共同机制 / 修法 | 状态 |
|---|---|---|---|---|
| 1 | G1 R5 凭据门禁 | 926、927、928、929 | R5 static gate 文本启发式：符号别名 / block taint / 文件早退 / callee 名单 | 待修 |
| 2 | G2 Attention 投影回咬 | 931、938、943、946 | follow 归 lead 但 ownAsks 归 sub / cwd key / pickSelfSeat 精确优先 / streamError 空态 | 待修 |
| 3 | G3 文档判据双投影 | 930、939、940、941、942 | metaScalarField.problem / AC 编号 / layers / counts / header 锚 | 待修 |
| 4 | G4 cultivation 边界 | 934、935 | 长度上限 / corrupt verificationHistory | 待修 |
| 5 | G5 delegation 状态 | 936、937 | subagent_retry 误计 / org 短职责格 | 待修 |
| 6 | G6 hub outbox / duty 队列 | 932、933 | BUG-908/916 同类残留 | 待修 |
| 7 | G7 tools / fs 边界 | 944、945 | migrate-team copied / isInside `..foo` | 待修 |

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
