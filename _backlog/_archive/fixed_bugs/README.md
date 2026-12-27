# fixed_bugs/ · 已修复缺陷卡（L0 热池）

从 [`../../bugs/`](../../bugs/README.md) 迁入；迁卡边界见 [AGENTS.md](AGENTS.md)。本页独占本目录 L0 活卡索引（共 60 张）；L1 冷账见 [../ledger.json](../ledger.json)，L2 原文回溯运行 `pnpm backlog:history -- BUG-NNN+`。归档总枢见 [`../README.md`](../README.md)，制度见 [`../../README.md`](../../README.md)。

## L0 热池清单（按编号倒序）

| BUG | 状态 | opened | 标题 |
|---|---|---|---|
| [BUG-1257](BUG-1257-sidebar-tree-cleanup-leaves-roving-tabindex.md) | 已修 | 2026-12-27 | BUG-1257：sidebar-tree-keyboard 的 dispose 只清 data-* 标记，不还原 tabIndex 0/-1 → HMR 后树行仍可 Tab 但无处理器 |
| [BUG-1256](BUG-1256-attention-count-includes-completions.md) | 已修 | 2026-12-27 | BUG-1256：「待你拍板」计数把 completion 通知也算进去：1 条完成通知 → 显示「1 项待你拍板」 |
| [BUG-1255](BUG-1255-instance-guard-localstorage-gettitem-throws.md) | 已修 | 2026-12-27 | BUG-1255：instance-guard 的 localStorage getItem 无 try/catch：SecurityError 会从 startInstanceGuard 抛出 → apply 失败 |
| [BUG-1254](BUG-1254-huddle-ribbon-live-region-timer.md) | 已修 | 2026-12-27 | BUG-1254：huddle-ribbon 的 role=status/aria-live 包里含每秒重渲染的计时器 → 读屏每秒念一次 |
| [BUG-1253](BUG-1253-sidebar-tree-keyboard-arrow-semantics.md) | 已修 | 2026-12-27 | BUG-1253：侧栏树键盘 ←/→ 语义错：leaf 的 ← 跳到平级上一行，展开行的 → 跳到下一行而不是首个子项 |
| [BUG-1252](BUG-1252-subagent-chat-title-root-overridden.md) | 已修 | 2026-12-27 | BUG-1252：subagent-chat-title 把所有 subagentchat 页签（含根会话）都改名：根会话显示「成员对话」 |
| [BUG-1251](BUG-1251-guide-pending-cta-lands-on-wrong-subview.md) | 已修 | 2026-12-27 | BUG-1251：今日案头「立即处理」只 openTab(company-ops) 不选 attention 子视图 → 落在别的子视图上 |
| [BUG-1250](BUG-1250-coaching-scene-clipped-double-brace.md) | 已修 | 2026-12-27 | BUG-1250：coaching.sceneClipped 用了双大括号 {{limit}}：翻译后显示字面量 {6000} |
| [BUG-1249](BUG-1249-subagent-history-targets-unbounded.md) | 已修 | 2026-12-27 | BUG-1249：subagentHistoryTargets 只限深度不限总量：无 cap/capped 计数，可拉起 N 次 pageHistory |
| [BUG-1248](BUG-1248-recent-drafts-cap-eight-silent.md) | 已修 | 2026-12-27 | BUG-1248：listRecentMotionDrafts 截在 8 条却打印「8 份草稿」：无 capped、最老动议的过程稿先被丢 |
| [BUG-1247](BUG-1247-tasks-action-count-ignores-stream-overlay.md) | 已结 | 2026-12-27 | BUG-1247：TasksAction 头的「任务板 (N)」只读 agentTeam 投影，不含 follow 流 overlay → 与看板数不一致 |
| [BUG-1246](BUG-1246-delegation-flow-terminal-failure-shows-idle.md) | 已修 | 2026-12-27 | BUG-1246：DelegationFlowPanel 的 stateOf 忽略 terminal 失败：failed/interrupted 节点给 idle 状态点 |
| [BUG-1245](BUG-1245-seat-running-overrides-explicit-failed.md) | 已修 | 2026-12-27 | BUG-1245：authoritative tree 的 running 盖掉 presence 行明确的 failed：遇阻标签与「一键重派」消失 |
| [BUG-1244](BUG-1244-seat-unknown-mode-coerced-to-continuable.md) | 已修 | 2026-12-27 | BUG-1244：mergeExecutiveSeats 把 presence 行的 unknown mode 强制成 continuable → 错显示「推门直聊」/错 mode |
| [BUG-1243](BUG-1243-company-data-stream-window-not-session-scoped.md) | 已修 | 2026-12-27 | BUG-1243：useCompanyData 的 streamWindow 未按会话归属：切换会话首帧把旧会话任务/活动并进新会话 |
| [BUG-1242](BUG-1242-ops-headline-ignores-active-delegations.md) | 已修 | 2026-12-27 | BUG-1242：本案现场顶部在有 seat 时无视 activeDelegations：在跑的工作流被说成「已交稿 / 暂无在途协同」 |
| [BUG-1241](BUG-1241-composed-preset-fallback-cached-forever.md) | 已结 | 2026-12-27 | BUG-1241：agentPresets.composed fallback 首次成功后永久缓存：之后 composition 变了也不重读 |
| [BUG-1240](BUG-1240-strategy-wiki-dir-named-auto-unsavable.md) | 已修 | 2026-12-27 | BUG-1240：wiki 目录名字面量叫 “auto” 永远存不进去（host 把 auto 解析成 null） |
| [BUG-1239](BUG-1239-preset-header-label-stale-on-roster-refresh.md) | 已修 | 2026-12-27 | BUG-1239：CuratedPresetHeaderLabel 只订阅 snapshot.status：roster 刷新后 name/description 不更新 |
| [BUG-1238](BUG-1238-board-stale-submission-feedback-after-edit.md) | 已修 | 2026-12-27 | BUG-1238：BoardDecisionCard 提交失败/未答完的提示不会随编辑清除（vendor updateDraft 会清 error） |
| [BUG-1237](BUG-1237-board-review-skipped-has-no-indicator.md) | 已修 | 2026-12-27 | BUG-1237：BoardDecisionCard 只读回看看不到「已跳过本题」——skipped 虽算了却只在最小化摘要用 |
| [BUG-1236](BUG-1236-strategy-panel-ignores-loaded-state.md) | 已修 | 2026-12-27 | BUG-1236：StrategyPanel 不看 face.loaded：首读前就渲染「自动」和「公司内容里还没有可选项」等假值 |
| [BUG-1235](BUG-1235-strategy-options-unreadable-false-invalid-copy.md) | 已修 | 2026-12-27 | BUG-1235：startup-options 读不到时把已存的 productType/deliveryMode 误报为「公司内容里已经没有这个值」 |
| [BUG-1234](BUG-1234-strategy-panel-single-pending-slot-drops-selection.md) | 已修 | 2026-12-27 | BUG-1234：StrategyPanel 的 pending 队列只有一个槽：一次保存未完成时连选两项，前一项被静默覆盖丢掉 |
| [BUG-1233](BUG-1233-cultivation-invalid-context-token-wrong-copy.md) | 已修 | 2026-12-27 | BUG-1233：非法 contextToken 复用 bodyEmpty 错误码 → 显示「正文不能为空」而非「背景引用不合法」 |
| [BUG-1232](BUG-1232-cultivation-zh-receipt-english-suffix.md) | 已修 | 2026-12-27 | BUG-1232：中文培养回执夹英文后缀：`(note: collaboration inbox update failed: …)` 未走 t() |
| [BUG-1231](BUG-1231-cultivation-empty-inbox-counts-open-as-handled.md) | 已修 | 2026-12-27 | BUG-1231：空收件箱把「待对方处理」的 open 建议算进「已处理」（共 N 条，已处理的在下面） |
| [BUG-1230](BUG-1230-cultivation-context-picker-lists-foreign-children.md) | 已修 | 2026-12-27 | BUG-1230：背景选择器列出 host 必然拒的子会话：不校验 parent===当前会话，HQ 工坊还拿错会话比对 |
| [BUG-1229](BUG-1229-cultivation-suggestion-highlight-never-shown.md) | 已修 | 2026-12-27 | BUG-1229：跨角色 suggestion 提交成功后「刚记下」高亮永不出现（只 inbox 行渲染 highlightId） |
| [BUG-1228](BUG-1228-cultivation-rejected-record-loses-expectation.md) | 已修 | 2026-12-27 | BUG-1228：「我提交的」里 rejected 记录丢 expectation（也丢 title / body） |
| [BUG-1227](BUG-1227-cultivation-journal-head-oldest-three.md) | 已修 | 2026-12-27 | BUG-1227：培养 journal 预览只读了最旧 3 篇的 head，面板展示的最近 3 条标题全退成文件名 |
| [BUG-1226](BUG-1226-cultivation-body-over-16000-wrong-copy.md) | 已修 | 2026-12-27 | BUG-1226：培养正文超过 16000 字时显示错的校验文案（复用 workTooLong → 2000 字「工作事实」提示） |
| [BUG-1225](BUG-1225-historical-all-hands-forms-no-match.md) | 已修 | 2026-12-27 | BUG-1225：BUG-1206 修后只认精确「全员五人 / 全员六人」：其它历史写法不再匹配任何角色 |
| [BUG-1224](BUG-1224-business-brief-leaks-drafts-path.md) | 已修 | 2026-12-27 | BUG-1224：一键外发业务摘要仍泄漏内部 drafts 路径 / 锚点（sanitize 只剥 .dsh-company 前缀） |
| [BUG-1223](BUG-1223-motion-final-full-eof-truncation-silent.md) | 已修 | 2026-12-27 | BUG-1223：readFinalFull 显式忽略 eof：final 超过 2000 行时引用/待补仍静默截断 |
| [BUG-1222](BUG-1222-citation-section-stops-at-fullwidth-punctuation.md) | 已修 | 2026-12-27 | BUG-1222：extractDraftCitations 的 section 不认全角「！」「？」，把后文吞成 section |
| [BUG-1221](BUG-1221-business-brief-swallows-text-after-path.md) | 已修 | 2026-12-27 | BUG-1221：formatBusinessBrief 把紧贴 .dsh-company 路径后的中文正文整段吞掉 |
| [BUG-1220](BUG-1220-recovery-card-uses-truncated-preview.md) | 已修 | 2026-12-27 | BUG-1220：缺料恢复卡仍只读 240 行 finalPreview：BUG-1204 的 finalFull 没接到 pendingSources |
| [BUG-1219](BUG-1219-role-recent-motions-date-pending-first.md) | 已修 | 2026-12-27 | BUG-1219：角色档案「近期参与动议」把 date-pending 排到最前，挤掉真正最新的动议 |
| [BUG-1218](BUG-1218-interface-card-truncation-silent.md) | 已修 | 2026-12-27 | BUG-1218：interface.md 读至 120 行上限（eof=false）被当「没有名片」静默丢卡，无截断边界 |
| [BUG-1217](BUG-1217-stream-attention-per-kind-cap-no-boundary.md) | 已修 | 2026-12-27 | BUG-1217：streamAttention 每类只留 5 条：第 6 条被截掉却没有任何 capped / 边界（同 BUG-320 的静默消失） |
| [BUG-1216](BUG-1216-present-completion-label-never-resolves.md) | 已修 | 2026-12-27 | BUG-1216：present 完成通知的 label 永远解析不到（还按旧参数形状读 title/slug/path） |
| [BUG-1215](BUG-1215-hq-session-list-includes-catalog-only-subagent.md) | 已修 | 2026-12-27 | BUG-1215：HQ 会话清单只按 origin 过滤 → 只在 subagentCatalog 里的子代理能进正式事项 / 当 primary |
| [BUG-1214](BUG-1214-multinode-self-actions-fallback-primary.md) | 已修 | 2026-12-27 | BUG-1214：multi-node 无 self 席位会话时 self 动作静默回落到 primaryId（同 BUG-1194 族） |
| [BUG-1213](BUG-1213-shared-history-ready-before-first-scan.md) | 已修 | 2026-12-27 | BUG-1213：共享 attention 历史源在首次扫描落地前就 `ready:true` → HQ 立刻当它已覆盖（空共享历史） |
| [BUG-1212](BUG-1212-hq-history-scan-inflight-false-all-clear.md) | 已修 | 2026-12-27 | BUG-1212：HQ 要务历史扫描在途时仍渲染「当前没有需要你拍板的事项」绝对空态（无 loading 边界） |
| [BUG-1211](BUG-1211-strategy-wiki-save-aba-guard-unlocks-new-save.md) | 已修 | 2026-12-27 | BUG-1211：StrategyPanel wiki 保存跨 A→B→A 后旧 promise 的 finally 把新保存的 busy 解掉（ABA） |
| [BUG-1210](BUG-1210-missing-agentpresets-composed-fallback-hides-role-chip.md) | 已修 | 2026-12-27 | BUG-1210：没有 agentPresets.composed fallback → 无记录 preset 的 blank session 完全看不到角色 chip |
| [BUG-1209](BUG-1209-empty-curated-roster-renders-blank-settings-section.md) | 已修 | 2026-12-27 | BUG-1209：空的/不可用的公司角色 roster 让设置「公司角色」渲染成空白段（连 `settingsEmpty` 文案都到不了） |
| [BUG-1208](BUG-1208-preset-chip-silently-drops-selection-on-selectable-session.md) | 已修 | 2026-12-27 | BUG-1208：非 blank 但仍可选角色的会话，点 preset chip 会静默丢选择 → 显示 CFO 但实际仍是 CEO |
| [BUG-1207](BUG-1207-role-profile-recent-motions-uses-file-order-not-date.md) | 已修 | 2026-12-27 | BUG-1207：角色档案的「近期参与动议」取 ledger 文件顺序的末 8 条而非按日期 → 列表非单调、丢更新的动议 |
| [BUG-1206](BUG-1206-role-profile-recent-motions-claims-nonparticipants.md) | 已修 | 2026-12-27 | BUG-1206：角色档案「近期参与动议」把 5 个 `全员五人` 历史动议算成 CMO 参与 → 8 条里 5 条是假的 |
| [BUG-1205](BUG-1205-list-form-meta-parses-to-zero-fields.md) | 已修 | 2026-12-27 | BUG-1205：列表式 meta.md（`- 一句话结论: …`）解析为 0 字段 → 成品无日期/类型/摘要，台账兜底也被空串压掉 |
| [BUG-1204](BUG-1204-motion-dossier-citations-drop-after-240-line-preview.md) | 已修 | 2026-12-27 | BUG-1204：动议卷宗的「附卷溯源」只从 240 行预览抽 → 截断后的引用被静默丢掉 |
| [BUG-1203](BUG-1203-signoff-empty-line-leading-colon-in-summary.md) | 已修 | 2026-12-27 | BUG-1203：parseSignoffReason 的 line 为空时把分隔符留在 summary 前面（`：折扣线特批…`） |
| [BUG-1202](BUG-1202-board-decision-card-has-no-skip-path-for-question-batches.md) | 已修 | 2026-12-27 | BUG-1202：BoardDecisionCard 没有 ask_user_question 的「跳过」路：多题批必须全答才能提交 |
| [BUG-1201](BUG-1201-board-decision-card-breaks-recommended-option-contract.md) | 已修 | 2026-12-27 | BUG-1201：BoardDecisionCard 破坏 DSH ask_user_question 的「(Recommended)」选项契约（不预选、后缀泄漏进答案） |
| [BUG-1200](BUG-1200-attention-rows-leak-request-signoff-markup-and-ignore-displayreason.md) | 已修 | 2026-12-27 | BUG-1200：待拍板行泄漏 request_signoff 的内部结构标记并忽略 displayReason（EN 界面仍中文） |
| [BUG-1199](BUG-1199-deliverables-highlight-rescrolls-on-every-render.md) | 已修 | 2026-12-27 | BUG-1199：成品目录 highlightedTarget 从不清理 → 任何一次重渲染都重新 scrollIntoView 抢回焦点的行 |
| [BUG-1198](BUG-1198-hq-rules-role-filter-survives-scope-switch.md) | 已修 | 2026-12-27 | BUG-1198：HQ 规矩库的 role 筛选跨主会话/工作区切换残留 → 新盘明明有规矩却显示「暂无已生效规矩」 |

## L1 冷账摘要

- 已剪枝 1157 张（区间：BUG-001..BUG-211、BUG-213..BUG-716、BUG-755..BUG-874、BUG-876..BUG-1197）；通过 [../ledger.json](../ledger.json) + `pnpm backlog:history -- BUG-NNN+` 按需还原 L2 原文。
