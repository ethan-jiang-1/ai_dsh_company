---
topic: 用户故事第二轮 28 张缺陷卡（BUG-1184..1211）系统化扫描、根因聚类与 5 批修复计划
intent: 记录用户 2026-12-27 授权系统化扫描并分批修复 _backlog/bugs 全部 28 张缺陷卡后的盘点、批次划分、每批红→绿→独立盲审→归档闭环判据与执行台账
---

# 用户故事第二轮 28 张缺陷卡 · 系统化扫描与 5 批修复计划（2026-12-27）

> **授权**：用户 2026-12-27：「`_backlog/bugs` 开始准备系统化扫描一下这些BUG，最好是一批一批来修，因为批量修复容纳每一批容量越大越多成本越低。你好好规划一下，然后 setup goal 来推进，需要高质量的修复。」
> **覆盖**：本批 28 张全部触 company-pack 公开行为（client UI / lib 判据）→ 按 [policy §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家) 属**材料性**；用户本轮明确要求「分批修复」即授权覆盖，无需逐张请示。每张卡仍须过「复现红 → 根因确认 → 同批修复 → 独立盲审 → 归档」。
> **输入源**：[bugs 目录](../../bugs/README.md) 的 BUG-1184..1211（22 P1 + 6 P2），研究题名页 [README](README.md) / [缺陷总表](2026-12-27-defect-tally.md)。
> **纪律**：一次只开一批；每批卡逐张有独立 `## 修复证据`（改动面 / 红 / 绿 / 提交），同批共享一条红→绿命令时也逐卡对到自己的判据；多卡批必须无历史上下文只读子代理独立盲审（[bug-fix §6](../../methods/bug-fix.md#6-review-and-close)）；`vendor/dsh/` 零字节改动。

## 1. 盘点（每卡一行：机制假设，不是症状）

| 卡 | 级 | 面 | 机制假设 | 红循环载体 | 组 |
|---|---|---|---|---|---|
| [1184](../../_archive/fixed_bugs/BUG-1184-attention-tab-skips-current-lead-session-history.md) | P1 | client | `AttentionTab.scanTargets` 漏当前 lead 会话（`historyCandidates` 过滤 `id !== currentSessionId`），follow 50-message 窗口外的 pending 失明 | `tests/client/tabs/attention-tab.spec.ts` | B1-a |
| [1186](../../_archive/fixed_bugs/BUG-1186-attention-false-all-clear-during-history-scan.md) | P1 | client | `AttentionBoundaries` 无 loading 态 → pageHistory 在途落「暂无待你拍板」全清空态 | 同上 | B1-a |
| [1187](../../_archive/fixed_bugs/BUG-1187-attention-events-window-copy-1000-vs-follow-50.md) | P1 | client | `eventsTruncated` 把「内存 1000 事件窗」与「follow 50 消息快照窗」混成同一句边界文案 | 同上 | B1-a |
| [1196](../../_archive/fixed_bugs/BUG-1196-attention-badge-drops-catalog-only-subagent-todo.md) | P1 | client | `computeMerged` 的 cwd 只查 `sessionCwdOf(byId, jumpTo)`，catalog-only 子会话无 byId 行被当外盘丢掉 | `tests/client/wiring/attention-source.spec.ts` | B1-b |
| [1197](../../_archive/fixed_bugs/BUG-1197-hq-unknown-workspace-boundary-collapses-to-exact-zero.md) | P1 | client | HQ `historyScan` 把 `historyCandidates ok:false` 压成 `total:0` → 绝对空态 + 精确 0 角标 | `tests/client/ux/company-hq.spec.ts` | B1-b |
| [1193](../../_archive/fixed_bugs/BUG-1193-signoff-empty-localized-reason-shadows-english.md) | P2 | client | `resolveSignoffReason` 的候选判据 `!== undefined` 把空串当有效 → 遮住 en fallback | `tests/client/ux/signoff-card.spec.ts` | B2-a |
| [1203](../../_archive/fixed_bugs/BUG-1203-signoff-empty-line-leading-colon-in-summary.md) | P2 | lib | `parseSignoffReason` 在 `sepIndex <= 0` 分支把带前导分隔符的 body 当 summary | `tests/lib/accounting/signoff.spec.ts` | B2-a |
| [1200](../../_archive/fixed_bugs/BUG-1200-attention-rows-leak-request-signoff-markup-and-ignore-displayreason.md) | P1 | client | attention observers 的 `rawReason` 优先于 `displayReason`，且未走 signoff 解析 → 泄漏 `[metric]/[stance]`、EN 仍中文 | `tests/client/wiring/attention-observers.spec.ts` | B2-b |
| [1201](../../_archive/fixed_bugs/BUG-1201-board-decision-card-breaks-recommended-option-contract.md) | P1 | client | `BoardDecisionCard` 无 recommended 三件套（预选 / strip 后缀 / review 回映） | `tests/client/ux/board-decision-card.spec.ts` | B2-c |
| [1202](../../_archive/fixed_bugs/BUG-1202-board-decision-card-has-no-skip-path-for-question-batches.md) | P1 | client | 多题批 `allAnswered = answeredCount === drafts.length`，无 skip 态 → 只答一题 submit 永远灰 | 同上 | B2-c |
| [1189](../../_archive/fixed_bugs/BUG-1189-hq-multinode-inbox-stale-after-workspace-switch.md) | P1 | client | `charterScopeKey` 变化的 effect 不先清 `collaborationInbox`/`interfaceCards`/`collaborationPulse` → 旧盘条目跨盘残留 | `tests/client/ux/company-hq.spec.ts` | B3-a |
| [1198](../../_archive/fixed_bugs/BUG-1198-hq-rules-role-filter-survives-scope-switch.md) | P1 | client | scope reset effect 漏 `rulesFilterRole` → 新盘被旧角色筛选遮空 | 同上 | B3-a |
| [1194](../../_archive/fixed_bugs/BUG-1194-multinode-suggest-signoff-runs-in-main-session-not-self-seat.md) | P1 | client | multi-node self 席位动作 `triggerInlineEnact`/`runBucketAction` 仍默认 `primaryId`，不是 `selfSessionId` | 同上 | B3-a |
| [1190](../../_archive/fixed_bugs/BUG-1190-company-charter-truncation-silent.md) | P1 | client | `CharterLoadState` 没带 `companyRes.eof` → 200 行截断仍当完整底牌 | 同上 | B3-b |
| [1195](../../_archive/fixed_bugs/BUG-1195-corrupt-collaboration-inbox-silently-renders-empty-buckets.md) | P1 | client | 用宽松 `parseCollaborationInbox` 折 EMPTY，未消费 `parseCollaborationInboxResult` 的失败 → 坏 JSON 静默空桶 | 同上 | B3-b |
| [1191](../../_archive/fixed_bugs/BUG-1191-hq-bucket1-fromseat-raw-role-id.md) | P2 | client | bucket1 `fromSeat` 直接渲染裸 role id，没走 `isRoleId/roleText` | 同上 | B3-c |
| [1185](../../_archive/fixed_bugs/BUG-1185-seat-terminal-unavailable-shown-as-done.md) | P1 | client | `authoritativeTreeSeatStatus` 对非 running 只排 `FAILURE_TERMINALS` → `unavailable` 被兜成 done | `tests/client/ux/company-hub-tabs.spec.ts` / `delegation-invariants.spec.ts` | B3-d |
| [1208](../../_archive/fixed_bugs/BUG-1208-preset-chip-silently-drops-selection-on-selectable-session.md) | P1 | client | `CuratedPresetSeatController.select` 先 `stage` 再因 `!blank` clear → current 改而 RPC 没发（缺 `agentPresetSelectable` 分支） | `tests/client/preset-picker/*.spec.ts` | B4-a |
| [1210](../../_archive/fixed_bugs/BUG-1210-missing-agentpresets-composed-fallback-hides-role-chip.md) | P1 | client | `load()` 只读 `presetOfSession`，无 `agentPresets.composed` fallback → `current:''` chip 不渲染 | 同上 | B4-a |
| [1209](../../_archive/fixed_bugs/BUG-1209-empty-curated-roster-renders-blank-settings-section.md) | P2 | client | `CuratedPresetSettingsSection` 只在 `status==='ready'` 渲染 settingsEmpty → unavailable 空 ul | 同上 | B4-a |
| [1192](../../_archive/fixed_bugs/BUG-1192-strategy-wiki-blur-swallows-next-click.md) | P1 | client | wiki `onBlur` autosave 同步 `setBusy(true)` 把同级 select disabled → blur 先于 mousedown 吞掉第一次点击 | `tests/client/startup/strategy-panel.spec.ts` | B4-b |
| [1211](../../_archive/fixed_bugs/BUG-1211-strategy-wiki-save-aba-guard-unlocks-new-save.md) | P1 | client | save finally 只用 session-id 相等判当前 → A→B→A 的旧 save 解掉新 save 的 busy | 同上 | B4-b |
| [1188](../../_archive/fixed_bugs/BUG-1188-catalog-ledgered-misses-dated-slug-basename-match.md) | P1 | lib | `ledgered` 直接 `ledgerSlugs.has(slug)`，没走 BUG-546 的基名双向匹配 → 日期前缀 slug 误标未入台账 | `tests/lib/deliverables/deliverables-catalog.spec.ts` | B5-a |
| [1205](../../_archive/fixed_bugs/BUG-1205-list-form-meta-parses-to-zero-fields.md) | P1 | lib/client | `parseMeta` 行 regex 不认 `- 字段: 值` 列表式（双实现同病）；`??` 兜底把空串当 present | `tests/lib/deliverables/*` + `tests/tools/*` | B5-a |
| [1199](../../_archive/fixed_bugs/BUG-1199-deliverables-highlight-rescrolls-on-every-render.md) | P2 | client | `highlightedTarget` 从不消费；scroll effect 依赖每次新 identity 的 `filtered` → 每次重渲染重新 scrollIntoView | `tests/client/tabs/deliverables-tab-states.spec.ts` | B5-b |
| [1204](../../_archive/fixed_bugs/BUG-1204-motion-dossier-citations-drop-after-240-line-preview.md) | P1 | client | citations 只从 `data.finalPreview`（240 行）抽 → 截断后引用静默丢 | `tests/client/ux/company-resources.spec.ts` | B5-c |
| [1206](../../_archive/fixed_bugs/BUG-1206-role-profile-recent-motions-claims-nonparticipants.md) | P1 | client | `/全员|all/` 把历史 `全员五人` 匹配给现六人（含 CMO） → 5 条假参与 | 同上 | B5-d |
| [1207](../../_archive/fixed_bugs/BUG-1207-role-profile-recent-motions-uses-file-order-not-date.md) | P2 | client | 近期动议取 ledger 文件序 `.slice(-8).reverse()`，没按 `row.date` 降序 | 同上 | B5-d |

## 2. 五批划分（按共享机制聚类；批内组仍按组各自落 commit）

| 批 | 组 | 卡 | 共同机制 / 根因 | 修法（范围） | 序 |
|---|---|---|---|---|---|
| **B1 注意力边界与覆盖** | a | 1184, 1186, 1187 | AttentionTab 的扫描目标/在途态/窗口文案三处同一「覆盖判据」 | scanTargets 补当前 lead；`AttentionBoundaries` 增 loading；拆「消息窗截断」与「事件内存窗」两种边界文案 | 1 |
| | b | 1196, 1197 | 共享 attention 源与 HQ 都缺「未知 cwd / catalog-only 子会话」的解析与边界 | `computeMerged` cwd 回退父会话；HQ `historyScan` 携 workspaceUnknown → 边界话术/角标不报绝对 0 | 1 |
| **B2 signoff/question 展示契约** | a | 1193, 1203 | signoff reason 解析的边界判据（空串/空 line） | 空串不进候选；`sepIndex===0` 时剥前导分隔符 | 2 |
| | b | 1200 | attention approval 行绕过 signoff 解析，raw reason 优先 displayReason | signoff approval 走 displayReason + `parseSignoffReason`（无 raw 标记泄漏、EN 英文） | 2 |
| | c | 1201, 1202 | BoardDecisionCard 与 vendor ask_user_question 契约分裂 | recommended 三件套（预选/strip/回映）；skip 态与提交判据 | 2 |
| **B3 HQ 跨 scope 状态、错误态与席位判据** | a | 1189, 1198, 1194 | scope 切换只重发读、不清旧 state / self 席位动作默认 primary | 切 scope 先清三 state + filter；self 席位动作统一传 `selfSessionId` | 3 |
| | b | 1190, 1195 | 读失败/截断的边界事实没进 UI 判据 | `CharterLoadState` 带 eof 截断提示；`parseCollaborationInboxResult` 失败设 inboxProblem 且不渲染空桶 | 3 |
| | c | 1191 | bucket1 `fromSeat` 没走 roleText | `isRoleId ? roleText : raw` | 3 |
| | d | 1185 | terminal→seat 状态映射缺白名单 | 只有明确成功终态才 done；unavailable → unknown | 3 |
| **B4 客户端状态机（preset picker / StrategyPanel）** | a | 1208, 1210, 1209 | preset picker store 的 selectable/composed/空 roster 状态分支缺失 | selectable 走 `agentPresets.select`；composed fallback；unavailable 文案 | 4 |
| | b | 1192, 1211 | StrategyPanel autosave 的 busy 状态机（blur 抢点击 / ABA） | 不让 blur autosave 禁掉同级；save 用 generation token | 4 |
| **B5 成品与档案室（catalog / resources）** | a | 1188, 1205 | deliverables meta/ledger 判据（slug 归一、列表式 meta） | 基名匹配；list-form 解析 + 空串兜底修正（双实现同步） | 5 |
| | b | 1199 | deliverables focus 状态未消费 + 依赖 identity 抖动 | 一次性消费 / 去重；滚动只一次 | 5 |
| | c | 1204 | citations 只抽 240 行 preview | 从 full final 抽 citations；preview 仍截断 | 5 |
| | d | 1206, 1207 | 角色档案「近期参与动议」参与匹配过宽 + 文件序当时间序 | `全员五人` 不匹配现六人；按 date 降序取 8 | 5 |

**为什么 5 批而不是 28 张逐张**：同一批共用一套读码 / 复现 / 验证 / 盲审上下文，固定成本（读合同、跑门禁、盲审派发）只付一次；28 张 → 5 次独立盲审。批内按机制再分 2–4 组，一组一个 fix commit，绝不把无关卡塞进同一 commit 充数。
**顺序**：B1 共享 attention 判据（1186/1187 的边界对象被 1197 复用）→ B2 signoff/question 文案契约 → B3 HQ 状态与席位（与 B1 共用 company-hq.tsx 但无依赖）→ B4 两个 client 状态机 → B5 deliverables/resources。P1 优先，P2 搭同机制车。

## 3. 每批闭环硬判据

1. **红**：把探针证据落成 `tests/` 真 spec（带 `BUG-nnn` 的 `it`/`describe` 标题 + `// 负例留证 2026-12-27：… BUG-nnn` 行），在未修代码上实跑同一命令得到非零退出；红日志存 `runtime/reports/r9/`（gitignored）。
2. **翻修复就绪**：该批卡 frontmatter `status: 修复就绪` + 状态行镜像（「授权：用户 2026-12-27」记在卡头）；此时四节证据已在卡上。`pnpm verify` 绿。
3. **修**：按最小根因修；实现修复后同一条命令转绿；跑受影响面 spec + `pnpm typecheck` + `pnpm lint` + `pnpm dup` + `pnpm verify`（`pnpm test` 在批末）。
4. **修复提交**：代码 + 回归测试一起提交，得 `FIX_SHA`；若盲审后修补，用新 commit 或 amend 后重取，保证归档卡引用的 sha 是 HEAD 祖先且日期 ≥ opened。
5. **独立盲审**：无历史上下文只读子代理看 `git show FIX_SHA` + 卡 + 复现（仅许 `runtime/tmp/` 临时文件、零改仓），每条 finding 要命令+输出；blocker 清零或修复复验通过后才归档。卡头写 `审查：agent（独立盲审 <sha>）— PASS（blocker 0…）`。
6. **归档提交**：卡 `status: 已修` + 状态行 `状态：已修（<FIX_SHA>）` + `授权：` + `审查：` + `留痕：commit <FIX_SHA>` + `## 修复证据` 四行；`git mv` 到 `_backlog/_archive/fixed_bugs/`；同步 `bugs/README.md` 活跃表与 `fixed_bugs/README.md` 倒序表 + 计数；跑 `pnpm exec tsx tools/repo/bug-coverage.ts --write`；`pnpm verify` 绿后提交。
7. **台账回填**：本文件 §5 与 `bugs/README.md` 修复交接表的证据列；每批一条收尾简报（改动面 / 红绿 / 盲审 / 资产增量）。

## 4. 预算与停止条件

- **预算**：5 批；每批 ≤ 1 次独立盲审 + 必要复验（≤ 2 轮）。goal 轮次上限 40。
- **停止**：① 预算耗尽 → 自评收口，报已完成/未完成；② 输入源空（28 张全部归档 `已修`）→ 收口报告；③ 真卡住（根因被证伪 / 验收不绿 / 需人裁决）→ 停该批，报阻塞与证据，不硬修。
- **禁止**：改 `vendor/dsh/`；降格验收；未盲审归档多卡批；把无关卡并进一个 fix commit；`--no-verify`。

## 5. 执行台账（逐批回填）

| 批 | 修复 commit | 归档 commit | 红→绿命令（逐卡见卡内证据） | 盲审 |
|---|---|---|---|---|
| B1 | 首修 d75b884a；盲审 blocker 修复 5ae9de73 | d3d391ae | 逐卡见卡内 `## 修复证据`（红→绿同一命令）；4 套 124 用例、typecheck/lint 绿 | PASS（首轮 3 blocker → 修复后 BLOCKER=0；2 条非阻断留痕） |
| B2 | ab74f2f8 | 623b9a5e | 逐卡见卡内 `## 修复证据`；8 套 163 用例、typecheck/lint 绿 | PASS（BLOCKER=0；3 条非阻断留痕） |
| B3 | 首修 2bc55151；盲审 blocker 修复 8a4e7ea1 | 0d180663 | 逐卡见卡内 `## 修复证据`；3 套 84 用例、typecheck/lint 绿 | PASS（首轮 1 blocker → 修复后 BLOCKER=0；4 条非阻断留痕） |
| B4 | 首修 5f3bb0bd；盲审 blocker 修复 689ce295 | e539a722 | 逐卡见卡内 `## 修复证据`；3 套 55 用例、typecheck/lint 绿 | PASS（首轮 3 blocker → 修复后 BLOCKER=0；2 条非阻断留痕） |
| B5 | 首修 ed4fb82d；盲审 blocker 修复 9c3118a0 | 7fb46e18 | 逐卡见卡内 `## 修复证据`；6 套 84 用例、typecheck/lint 绿 | PASS（首轮 1 blocker → 修复后 BLOCKER=0；4 条非阻断留痕） |

**收口（2026-12-27）**：B1–B5 五批全部完成，28/28 张卡 `已修` 归档至 `_backlog/_archive/fixed_bugs/`；每批修复提交 → 独立盲审（首轮 blocker 全部修复后复验 BLOCKER=0）→ 归档提交 → 台账回填；最终 `pnpm verify` ALL PASS、`pnpm test` 绿。
