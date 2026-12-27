---
topic: 用户故事第三轮 46 张缺陷卡（BUG-1212..1257）系统化扫描、根因聚类与 6 批修复计划
intent: 记录用户 2026-12-27 授权系统化扫描并分批修复 _backlog/bugs 全部 46 张缺陷卡后的盘点、批次划分、每批红→绿→独立盲审→归档闭环判据、预算与执行台账
---

# 用户故事第三轮 46 张缺陷卡 · 系统化扫描与 6 批修复计划（2026-12-27）

> **授权**：用户 2026-12-27：「`_backlog/bugs` 开始准备系统化扫描一下这些BUG, 最好是一批一批来修, 因为批量修复容纳每一批容量越大越多成本越低. 你好好规划一下, 然后setup goal来推进, 需要高质量的修复。」（本会话继续指令：「Continue」「继续」）
> **覆盖**：本批 46 张全部触 company-pack 公开行为（client UI / lib 判据 / host 回执）→ 按 [policy §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家) 属**材料性**；用户本轮明确要求「分批修复」即授权覆盖，无需逐张请示。每张卡仍须过「复现红 → 根因确认 → 同批修复 → 独立盲审 → 归档」。
> **输入源**：[bugs 目录](../../bugs/README.md) 的 BUG-1212..1257（21 P1 + 25 P2）、[缺陷总表](2026-12-27-defect-tally.md)、[story charters](2026-12-27-story-charters.md)、[探索记录](2026-12-27-exploration-log.md)、`probes/` 六套探针。
> **纪律**：一次只开一批；每批卡逐张有独立 `## 修复证据`（改动面 / 红 / 绿 / 提交），同批共享一条红→绿命令时也逐卡对到自己的判据；多卡批必须无历史上下文只读子代理独立盲审（[bug-fix §6](../../methods/bug-fix.md#6-review-and-close)）；`vendor/dsh/` 零字节改动。

## 1. 盘点（每卡一行：机制假设，不是症状）

| 卡 | 级 | 面 | 机制假设 | 红循环载体 | 组 |
|---|---|---|---|---|---|
| [1212](../../_archive/fixed_bugs/BUG-1212-hq-history-scan-inflight-false-all-clear.md) | P1 | client | `historyState` 初值 EMPTY、扫描 effect 不置 loading，在途走 `hq.pendingEmpty` + 精确 0 角标 | `tests/client/ux/company-hq.spec.ts` | B1-a |
| [1213](../../_archive/fixed_bugs/BUG-1213-shared-history-ready-before-first-scan.md) | P1 | client | 共享 attention 源 `ready = pageHistory !== undefined`（首轮未落地即 ready）→ HQ 跳过自己的扫描用空 boundary 下结论 | `tests/client/wiring/attention-source.spec.ts` + company-hq.spec | B1-a |
| [1218](../../_archive/fixed_bugs/BUG-1218-interface-card-truncation-silent.md) | P1 | client | interface 读 120 行 eof=false 被 `res.ok && res.eof ? parse : null` 当无卡，无截断边界 | `tests/client/ux/company-hq.spec.ts` | B1-a |
| [1216](../../_archive/fixed_bugs/BUG-1216-present-completion-label-never-resolves.md) | P2 | lib | `presentLabel` 读顶层 title/slug/path，vendor 真实形状是 `files[].path` | `tests/client/wiring/attention.spec.ts` | B1-b |
| [1217](../../_archive/fixed_bugs/BUG-1217-stream-attention-per-kind-cap-no-boundary.md) | P1 | lib/client | `streamAttention` 每类 `slice(-5)` 无 capped 字段/边界 | `tests/client/wiring/attention.spec.ts` + attention-tab.spec | B1-b |
| [1249](../../_archive/fixed_bugs/BUG-1249-subagent-history-targets-unbounded.md) | P2 | client | `subagentHistoryTargets` 只限深度不限总量，无总 cap/capped | `tests/client/contract/attention-history.spec.ts` | B1-b |
| [1214](../../_archive/fixed_bugs/BUG-1214-multinode-self-actions-fallback-primary.md) | P1 | client | multi-node `selfSessionId ?? primaryId` 回落；self 缺席仍打 primary | `tests/client/ux/company-hq.spec.ts` | B1-c |
| [1215](../../_archive/fixed_bugs/BUG-1215-hq-session-list-includes-catalog-only-subagent.md) | P2 | client | `sessionSummaryList` 只筛 `origin==='subagent'`，没用 `isSubagentEntry` | `tests/client/ux/company-hq.spec.ts` | B1-c |
| [1251](../../_archive/fixed_bugs/BUG-1251-guide-pending-cta-lands-on-wrong-subview.md) | P1 | client | guide CTA 只 `openEntry` → 不 `select('ops','attention')`；默认 subview 是 presence | `tests/client/ux/company-guide.spec.ts` | B1-d |
| [1256](../../_archive/fixed_bugs/BUG-1256-attention-count-includes-completions.md) | P1 | client | 待拍板计数 = 全部 attention items（含 completion），文案却说待拍板 | `tests/client/ux/company-guide.spec.ts` + session-chrome.spec | B1-d |
| [1219](../../_archive/fixed_bugs/BUG-1219-role-recent-motions-date-pending-first.md) | P1 | client | recentMotions 直接 `date.localeCompare` 降序，`date-pending` 排最前挤掉新动议 | `tests/client/ux/company-resources.spec.ts` | B2-a |
| [1225](../../_archive/fixed_bugs/BUG-1225-historical-all-hands-forms-no-match.md) | P2 | client | 参与判定只认精确「全员五人/六人」，旧写法（全员+交叉核对 等）谁都不匹配 | `tests/client/ux/company-resources.spec.ts` | B2-a |
| [1220](../../_archive/fixed_bugs/BUG-1220-recovery-card-uses-truncated-preview.md) | P1 | client | pendingSources 仍只读 `finalPreview`（240 行），BUG-1204 的 finalFull 没接线 | `tests/client/ux/company-resources.spec.ts` | B2-b |
| [1222](../../_archive/fixed_bugs/BUG-1222-citation-section-stops-at-fullwidth-punctuation.md) | P2 | client | `CJK_STOP_CHARS` 缺全角「！」「？」，section 吞后文 | `tests/client/ux/company-resources.spec.ts` | B2-b |
| [1223](../../_archive/fixed_bugs/BUG-1223-motion-final-full-eof-truncation-silent.md) | P1 | client | `readFinalFull` 两支都 `return text`：2000 行截断 eof 被忽略，无 warning | `tests/client/ux/company-resources.spec.ts` | B2-b |
| [1221](../../_archive/fixed_bugs/BUG-1221-business-brief-swallows-text-after-path.md) | P1 | client | `bundlePathRe = /[^\s)]+/` 不按 CJK 停，紧贴路径的正文被吞 | `tests/client/ux/company-resources.spec.ts` | B2-c |
| [1224](../../_archive/fixed_bugs/BUG-1224-business-brief-leaks-drafts-path.md) | P2 | client | sanitize 只剥 `.dsh-company` 前缀，`drafts/x.md#锚` 仍进外发 brief | `tests/client/ux/company-resources.spec.ts` | B2-c |
| [1226](../../_archive/fixed_bugs/BUG-1226-cultivation-body-over-16000-wrong-copy.md) | P2 | client | `validateBodyLimit` 复用 `code:'workTooLong'` → resolveDraftProblem 显示 2000 字文案 | `tests/client/cultivation/cultivation-actions.spec.ts` | B3-a |
| [1233](../../_archive/fixed_bugs/BUG-1233-cultivation-invalid-context-token-wrong-copy.md) | P2 | client | `validateContextToken` 复用 `code:'bodyEmpty'` → 显示「正文不能为空」 | `tests/client/cultivation/cultivation-actions.spec.ts` | B3-a |
| [1227](../../_archive/fixed_bugs/BUG-1227-cultivation-journal-head-oldest-three.md) | P1 | client | `names.slice(0, HEAD_LIMIT)` 取升序最旧 3 篇，面板展示最新 3 条 → 退成文件名 | `tests/client/cultivation/cultivation-data.spec.ts` | B3-b |
| [1228](../../_archive/fixed_bugs/BUG-1228-cultivation-rejected-record-loses-expectation.md) | P1 | client | mine 分支 rejected 只渲染 mineReason，不渲染 expectation/title/body | `tests/client/cultivation/cultivation-board.spec.ts` | B3-c |
| [1229](../../_archive/fixed_bugs/BUG-1229-cultivation-suggestion-highlight-never-shown.md) | P2 | client | highlightId 只传 Inbox；跨角色 suggestion 落 Mine 无高亮 | `tests/client/cultivation/cultivation-board-actions.spec.ts` | B3-c |
| [1231](../../_archive/fixed_bugs/BUG-1231-cultivation-empty-inbox-counts-open-as-handled.md) | P2 | client | handledCount 含 open mine → 空态说「已处理」同屏行写「待对方处理」 | `tests/client/cultivation/cultivation-board.spec.ts` | B3-c |
| [1230](../../_archive/fixed_bugs/BUG-1230-cultivation-context-picker-lists-foreign-children.md) | P1 | client | `projectContextSessions` 不校验 parent===当前会话；HQ 工坊 seat/main 会话 id 比错 | `tests/client/cultivation/cultivation-context-data.spec.ts` | B3-d |
| [1232](../../_archive/fixed_bugs/BUG-1232-cultivation-zh-receipt-english-suffix.md) | P2 | host | adopt/reject/duty-correct 的 catch 硬编码英文 `(note: …)` 后缀 | `tests/host/cultivation/cultivation-command.spec.ts` | B3-e |
| [1234](../../_archive/fixed_bugs/BUG-1234-strategy-panel-single-pending-slot-drops-selection.md) | P1 | client | `pendingCommitRef` 单槽覆盖：in-flight 时连选两项前一项丢 | `tests/client/startup/strategy-panel.spec.ts` | B4-a |
| [1235](../../_archive/fixed_bugs/BUG-1235-strategy-options-unreadable-false-invalid-copy.md) | P2 | client | optionsUnreadable 时用 EMPTY options 判 invalid → 假「公司内容里已经没有这个值」 | `tests/client/startup/strategy-panel.spec.ts` | B4-a |
| [1236](../../_archive/fixed_bugs/BUG-1236-strategy-panel-ignores-loaded-state.md) | P1 | client | StrategyPanel 不消费 face.loaded：未读即渲染「自动」值 + noOptions | `tests/client/startup/strategy-panel.spec.ts` | B4-a |
| [1240](../../_archive/fixed_bugs/BUG-1240-strategy-wiki-dir-named-auto-unsavable.md) | P2 | client+host | wiki 字段命令拼字符串，host 把字面 `auto` 当清空哨兵 → 目录 auto 存不进去 | `tests/client/startup/startup-handlers.spec.ts` + `tests/host/commands/settings-command.spec.ts` | B4-b |
| [1239](../../_archive/fixed_bugs/BUG-1239-preset-header-label-stale-on-roster-refresh.md) | P2 | client | header 订阅 selector 只返回 `snapshot.status`（Object.is）→ 同 status 的 roster 刷新不重渲染 | `tests/client/preset-picker/curated-preset-picker.spec.ts` | B4-c |
| [1241](../../_archive/fixed_bugs/BUG-1241-composed-preset-fallback-cached-forever.md) | P1 | client | `load()` 在 `presetOfSession === undefined` 才读 composed → 首次成功后永久缓存 | `tests/client/preset-picker/picker-store-edge-paths.spec.ts` | B4-c |
| [1237](../../_archive/fixed_bugs/BUG-1237-board-review-skipped-has-no-indicator.md) | P2 | client | review 展开态对 `skipped` 题无「已跳过本题」标记（只在最小化摘要用） | `tests/client/ux/board-decision-card.spec.ts` | B4-d |
| [1238](../../_archive/fixed_bugs/BUG-1238-board-stale-submission-feedback-after-edit.md) | P2 | client | `updateCurrentDraft` 不清 submission.error / showUnansweredHint → 过时提示残留 | `tests/client/ux/board-decision-card.spec.ts` | B4-d |
| [1242](../../_archive/fixed_bugs/BUG-1242-ops-headline-ignores-active-delegations.md) | P1 | client | activeCount 在任意 seat 存在时丢 `pulse.activeDelegations`；failed seat 抬头说暂无在途 | `tests/client/ux/company-hub-tabs.spec.ts` | B5-a |
| [1244](../../_archive/fixed_bugs/BUG-1244-seat-unknown-mode-coerced-to-continuable.md) | P2 | client | mergeExecutiveSeats 把 presence 行 unknown mode 强改 `continuable` | `tests/client/ux/company-hub-tabs.spec.ts` | B5-a |
| [1245](../../_archive/fixed_bugs/BUG-1245-seat-running-overrides-explicit-failed.md) | P1 | client | authStatus running 直接返回，不查 rowStatus=failed → 失败被盖、重派消失 | `tests/client/ux/company-hub-tabs.spec.ts` | B5-a |
| [1243](../../_archive/fixed_bugs/BUG-1243-company-data-stream-window-not-session-scoped.md) | P1 | client | `useCompanyData` events 只由 follow effect 在 paint 后重置 → 切会话首帧混入旧事件 | `tests/client/contract/company-data-lifecycle.spec.ts` | B5-b |
| [1247](../../_archive/fixed_bugs/BUG-1247-tasks-action-count-ignores-stream-overlay.md) | P2 | client | TasksAction 计数只读 agentTeam 投影，不看 stream overlay → 与看板数不一致 | `tests/client/ux/company-hub-tabs.spec.ts` | B5-b |
| [1246](../../_archive/fixed_bugs/BUG-1246-delegation-flow-terminal-failure-shows-idle.md) | P2 | client | `stateOf(node)` 忽略 terminal → failed/interrupted 节点给 idle 状态点 | `tests/client/ux/company-hub-tabs.spec.ts` | B5-c |
| [1248](../../_archive/fixed_bugs/BUG-1248-recent-drafts-cap-eight-silent.md) | P2 | client | `listRecentMotionDrafts` 截 8 无 capped；UI 只印「8 份草稿」 | `tests/client/ux/company-hub-tabs.spec.ts` | B5-d |
| [1250](../../_archive/fixed_bugs/BUG-1250-coaching-scene-clipped-double-brace.md) | P2 | client | `coaching.sceneClipped` 写成 `{{limit}}`，translate 只认 `{limit}` → 显示 `{6000}` | `tests/client/i18n/locales.spec.ts` | B6-a |
| [1252](../../_archive/fixed_bugs/BUG-1252-subagent-chat-title-root-overridden.md) | P1 | client | title slot 覆盖 root-session chat；fallback 只读 row.title 不读 summary.displayTitle | `tests/client/ux/subagent-chat-title.spec.ts` | B6-b |
| [1253](../../_archive/fixed_bugs/BUG-1253-sidebar-tree-keyboard-arrow-semantics.md) | P2 | client | ArrowLeft leaf 走 index-1（应父级）；ArrowRight expanded 走 index+1（应首子项） | `tests/client/wiring/sidebar-tree-keyboard.spec.ts` | B6-c |
| [1257](../../_archive/fixed_bugs/BUG-1257-sidebar-tree-cleanup-leaves-roving-tabindex.md) | P2 | client | cleanup 删 data-* 却不还原 syncRovingTabIndex 写出的 tabIndex | `tests/client/wiring/sidebar-tree-keyboard.spec.ts` | B6-c |
| [1254](../../_archive/fixed_bugs/BUG-1254-huddle-ribbon-live-region-timer.md) | P2 | client | aria-live 容器包住每秒重渲染的 elapsed → 读屏每秒播报 | `tests/client/ux/huddle-ribbon.spec.ts` | B6-d |
| [1255](../../_archive/fixed_bugs/BUG-1255-instance-guard-localstorage-gettitem-throws.md) | P2 | client | instance-guard check() 的 localStorage getItem 无 try/catch → SecurityError 逃出 apply | `tests/client/wiring/instance-guard.spec.ts` | B6-e |

## 2. 六批划分（按共享机制聚类；批内组仍按组各自落 commit）

| 批 | 组 | 卡 | 共同机制 / 根因 | 修法（范围） | 序 |
|---|---|---|---|---|---|
| **B1 注意力 / HQ 边界与判据** | a | 1212, 1213, 1218 | HQ 自己的读/扫描在途无 loading、共享源 ready 早于首轮扫描、与被读截断一样把「未读到」当「没有」 | historyState 增 loading；shared history ready 只在首轮 scan settled 后为真；interface eof=false 留前缀 + 截断边界 | 1 |
| | b | 1216, 1217, 1249 | stream attention 的输入形状 / 每类截断 / 历史目标无总 cap：都没把边界带出去 | presentLabel 读 `files[].path`（留旧形状兼容）；streamAttention 带 capped 进 boundary；subagent 目标总 cap + capped | 1 |
| | c | 1214, 1215 | HQ 的会话归属判据：self 席位会话缺席时回落 primary；正式会话清单不认 catalog-only 子代理 | 与 adopt/reject 同口径：无 self 会话拒绝不回落；`sessionSummaryList` 用 `isSubagentEntry` | 1 |
| | d | 1251, 1256 | 注意力入口/计数没和 attention 的语义对齐（子视图没选对；completion 混进「待拍板」） | CTA 先 select ops/attention；待拍板数只数 approval/question/escalation（同 HQ/角标） | 1 |
| **B2 卷宗资源（company-resources）** | a | 1219, 1225 | 角色档案参与史的两端：日期占位符当最大日期；历史合写只认两串精确标签 | 空/date-pending 日期排最后；全员类写法归一（历史五人仍只五人） | 2 |
| | b | 1220, 1222, 1223 | 卷宗读全文与抽取的边界（citations/pendingSources 都只吃 preview；eof 被 no-op；section 停表缺全角） | pendingSources 用 finalFull；eof=false 带 warning token；补全角「！？」 | 2 |
| | c | 1221, 1224 | `formatBusinessBrief` 的路径 token 边界（吞 CJK 正文 / 漏剥 drafts 相对路径与锚） | 路径字符集止于 CJK；统一清 drafts 相对路径 + `#锚` | 2 |
| **B3 培养（cultivation）** | a | 1226, 1233 | 校验错误码复用（16000 → workTooLong；非法 token → bodyEmpty）→ 文案指错 | 各自独立 code + zh/en 文案；`resolveDraftProblem` 对到真实 message | 3 |
| | b | 1227 | journal 预读取升序最旧 3 篇，展示取最新 3 篇 | 取最新 HEAD_LIMIT 与展示同源 | 3 |
| | c | 1228, 1229, 1231 | Cultivation Board 的展示/反馈口径：mine rejected 缺字段、跨角色高亮不进 Mine、空态 handled 计数含 open | mine 分支补 expectation/title/body；highlightId 传 Mine；handled 只数 processed/adopted | 3 |
| | d | 1230 | 背景选择器与 host 校验分裂：不校验 parent===caller；HQ 工坊 seat/main id 比错 | picker 只列 host 会接受的引用；统一会话 id 来源 | 3 |
| | e | 1232 | host 培养回执 catch 后缀硬编码英文 | 后缀走 t() 双侧文案 | 3 |
| **B4 启动策略 / preset / 立规矩** | a | 1234, 1235, 1236 | StrategyPanel 状态机：pending 单槽丢选择；optionsUnreadable 仍判 invalid；不看 face.loaded | pending 队列逐条 drain；unreadable 跳过 invalid；loaded=false 渲染 loading（无假值） | 4 |
| | b | 1240 | wiki 字段字面值 `auto` 与清空哨兵冲突 | 显式 clear 表达（如 `--clear` 子命令）或引用；auto 可存、清空仍可用 | 4 |
| | c | 1239, 1241 | preset picker 的订阅/缓存粒度：只按 status 选快照；composed 首次后永久缓存 | selector 返实际渲染依赖（name/desc）；每次 load 重读 composed 并对 sessionId 归属 | 4 |
| | d | 1237, 1238 | BoardDecisionCard 只读/提交反馈缺口：skipped 回看无标记；编辑不清 submission 过时提示 | skipped 回看标「已跳过本题」；任何 draft 修改清 error/hint | 4 |
| **B5 本案现场 / 共享数据流** | a | 1242, 1244, 1245 | seat 合并/抬头丢维度：有 seat 就丢 activeDelegations；unknown mode 造 continuable；running 盖 failed | activeCount 合并 activeDelegations/pending + failed 进抬头；unknown 保 unknown；failed 优先 running | 5 |
| | b | 1243, 1247 | 共享读模型的会话/stream overlay 归属判据分裂 | events 按 sessionId 归属（切会话首帧不得混旧事件）；TasksAction 用同一 overlay 计数 | 5 |
| | c | 1246 | DelegationFlowPanel `stateOf` 忽略 terminal | failed/interrupted/aborted → warning/danger，与 seat 状态同源 | 5 |
| | d | 1248 | recent drafts 截 8 无 capped／提示 | 返回 capped/剩余数并在 UI 显示「还有 N 份草稿」 | 5 |
| **B6 chrome / i18n / a11y** | a | 1250 | `{{limit}}` 双大括号占位符，translate 只认单层 | 改 `{limit}` + i18n 守卫识别 `{{` | 6 |
| | b | 1252 | title slot 覆盖 root-session chat；不读 displayTitle | root（sessionChatAddress）不覆盖 / 回退 displayTitle | 6 |
| | c | 1253, 1257 | 侧栏树键盘模型语义错 & dispose 不还原 roving tabindex | 按树结构找父/首子；cleanup 还原 tabIndex、清标记 | 6 |
| | d | 1254 | live region 包住每秒变化的 elapsed | elapsed 独立 aria-hidden，live 只播状态文本 | 6 |
| | e | 1255 | instance-guard check() 的 storage 读取无 try/catch（writeBeat 已有） | 同款降级：读失败 = 无 storage，不抛 | 6 |

**为什么 6 批而不是 46 张逐张**：每一批共用一套读码 / 复现 / 验证 / 独立盲审上下文，固定成本（读合同、跑门禁、盲审派发）只付一次；46 张 → 6 次独立盲审。批内按机制再分 3–5 组，一组一个 fix commit（可合并同文件同根因组），绝不把无关卡塞进同一 commit 充数。平均 7.7 张/批（上一轮 5.6 张/批），固定成本再摊薄。
**顺序**：B1 注意力/HQ 边界（1256/1251 的 attention 语义被后续消费）→ B2 卷宗 → B3 培养 → B4 启动/preset/立规矩 → B5 现场数据流（1247 依赖 stream overlay 的同一判据）→ B6 chrome/a11y。P1 优先，P2 搭同机制车。

## 3. 每批闭环硬判据

1. **红**：把探针证据落成 `tests/` 真 spec（带 `BUG-nnn` 的 `it`/`describe` 标题 + `// 负例留证 2026-12-27：… BUG-nnn` 行），在未修代码上实跑同一命令得到非零退出；红日志存 `runtime/reports/r10/`（gitignored）。
2. **翻修复就绪**：该批卡 frontmatter `status: 修复就绪` + 状态行镜像（加「授权：用户 2026-12-27」）；此时四节证据已在卡上。`pnpm verify` 绿。
3. **修**：按最小根因修；实现修复后同一条命令转绿；跑受影响面 spec + `pnpm typecheck` + `pnpm lint` + `pnpm dup` + `pnpm verify`（`pnpm test` 在批末）。
4. **修复提交**：代码 + 回归测试一起提交，得 `FIX_SHA`；若盲审后修补，用新 commit 或 amend 后重取，保证归档卡引用的 sha 是 HEAD 祖先且日期 ≥ opened。
5. **独立盲审**：无历史上下文只读子代理看 `git show FIX_SHA` + 卡 + 复现（仅许 `runtime/tmp/` 临时文件、零改仓），每条 finding 要命令+输出；blocker 清零或修复复验通过后才归档。卡头写 `审查：agent（独立盲审 <sha>）— PASS（blocker 0…）`。
6. **归档提交**：卡 `status: 已修` + 状态行 `状态：已修（<FIX_SHA>）` + `授权：` + `审查：` + `留痕：commit <FIX_SHA>` + `## 修复证据` 四行；`git mv` 到 `_backlog/_archive/fixed_bugs/`；同步 `bugs/README.md` 活跃表与 `fixed_bugs/README.md` 倒序表 + 计数；跑 `pnpm exec tsx tools/repo/bug-coverage.ts --write`（若适用）；更新研究材料里指向 `bugs/` 的相对链接为 `_archive/fixed_bugs/`；`pnpm verify` 绿后提交。
7. **台账回填**：本文件 §5 与 `bugs/README.md` 修复交接表的证据列；每批一条收尾简报（改动面 / 红绿 / 盲审 / 资产增量）。

## 4. 预算与停止条件

- **预算**：6 批；每批 ≤ 1 次独立盲审 + 必要复验（≤ 2 轮）；goal 轮次上限 60（另设 goal 内停止条件）。
- **停止**：① 预算耗尽 → 自评收口，报已完成/未完成；② 输入源空（46 张全部归档 `已修`）→ 收口报告；③ 真卡住（根因被证伪 / 验收不绿 / 需人裁决）→ 停该批，报阻塞与证据，不硬修。
- **禁止**：改 `vendor/dsh/`；降格验收；未盲审归档多卡批；把无关卡并进一个 fix commit；`--no-verify`。

## 5. 执行台账（逐批回填）

| 批 | 修复 commit | 归档 commit | 红→绿命令（逐卡见卡内证据） | 盲审 |
|---|---|---|---|---|
| B1 | 首修 09b64109；盲审补 3440e8cc | f4bfe53b | 逐卡见卡内证据；B1 8 套 91 用例绿、typecheck/lint/dup 绿、全量 pnpm test 5081 passed；盲审后首帧 loading 补修再复验 91 passed | PASS（首轮 BLOCKER=0，6 条非阻断；首帧 loading 补修 delta PASS BLOCKER=0） |
| B2 | 首修 b487f1fc；盲审 blocker 修复 71b54bc9 | f4bfe53b | 逐卡见卡内证据；company-resources 23 用例绿、typecheck/lint/dup 绿、全量 pnpm test 5086 passed（delta 后 5096） | PASS（首轮 4 blocker → 全修后 delta 复验 BLOCKER=0） |
| B3 | 首修 33ec9ffa；盲审 blocker 修复 889da077 | f269e7a4 | 逐卡见卡内证据；7 套 306 用例、typecheck/lint/dup 绿、全量 pnpm test 5096 passed | PASS（首轮 1 blocker → rejectLine 同族修后 delta 复验 BLOCKER=0） |
| B4 | 0a743349 | 0f0aee87 | 逐卡见卡内证据；5 套 96 用例 + 周边绿、typecheck/lint/dup 绿；1241 控制实跑 PASS（证伪 + 护栏） | PASS（独立盲审 BLOCKER=0；1241 前提被证伪） |
| B5 | 首修 85ef86c4；盲审 blocker 修复 c0a42586 | 19c638c0 | 逐卡见卡内证据；4 套 76 用例、typecheck/lint/dup 绿；1247 复核为死件（已结 非缺陷） | PASS（首轮 1 blocker → 1242 stale 扣减修后 delta BLOCKER=0） |
| B6 | 首修 5518851e；盲审 blocker 1253 修复 483b0388 | ddedbf86 | 逐卡见卡内证据；5 套 53 用例、typecheck/lint/dup 绿、全量 pnpm test 5120 passed | PASS（首轮 1 blocker：1253 真实 DOM 结构 → 修后 delta BLOCKER=0） |

## 6. 收口（2026-12-27）

- 46/46 张已归档至 `_backlog/_archive/fixed_bugs/`：**44 已修 + 2 已结（非缺陷/撤回：BUG-1241、BUG-1247）**。
- 6 批全部经过独立盲审：首轮 4 批各 1–4 个 blocker 全修并 delta 复验；B1/B4 首轮 0 blocker。最终 `pnpm verify` ALL PASS；全量 `pnpm test` 5120 passed。
- 两张证伪记录：BUG-1241（`load()` 用模块级纯 `presetOfSession`，composed 每次 load 重读，原诊断前提不成立；保留防御性护栏与回归测试）；BUG-1247（`TasksAction` 自 9992eabf W1 cleanup 后无生产注册，原症状不可达）。
