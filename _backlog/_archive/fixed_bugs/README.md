# fixed_bugs/ · 已修复缺陷卡（L0 热池）

从 [`../../bugs/`](../../bugs/README.md) 迁入；迁卡边界见 [AGENTS.md](AGENTS.md)。本页独占本目录 L0 活卡索引（共 185 张）；L1 冷账见 [../ledger.json](../ledger.json)，L2 原文回溯运行 `pnpm backlog:history -- BUG-NNN+`。归档总枢见 [`../README.md`](../README.md)，制度见 [`../../README.md`](../../README.md)。

## L0 热池清单（按编号倒序）

| BUG | 状态 | opened | 标题 |
|---|---|---|---|
| [BUG-1257](BUG-1257-sidebar-tree-cleanup-leaves-roving-tabindex.md) | 已修 | 2026-12-27 | BUG-1257：sidebar-tree-keyboard 的 dispose 只清 data-* 标记，不还原 tabIndex 0/-1 → HMR 后树行仍可 Tab 但无处理器 |
| [BUG-1255](BUG-1255-instance-guard-localstorage-gettitem-throws.md) | 已修 | 2026-12-27 | BUG-1255：instance-guard 的 localStorage getItem 无 try/catch：SecurityError 会从 startInstanceGuard 抛出 → apply 失败 |
| [BUG-1254](BUG-1254-huddle-ribbon-live-region-timer.md) | 已修 | 2026-12-27 | BUG-1254：huddle-ribbon 的 role=status/aria-live 包里含每秒重渲染的计时器 → 读屏每秒念一次 |
| [BUG-1253](BUG-1253-sidebar-tree-keyboard-arrow-semantics.md) | 已修 | 2026-12-27 | BUG-1253：侧栏树键盘 ←/→ 语义错：leaf 的 ← 跳到平级上一行，展开行的 → 跳到下一行而不是首个子项 |
| [BUG-1252](BUG-1252-subagent-chat-title-root-overridden.md) | 已修 | 2026-12-27 | BUG-1252：subagent-chat-title 把所有 subagentchat 页签（含根会话）都改名：根会话显示「成员对话」 |
| [BUG-1250](BUG-1250-coaching-scene-clipped-double-brace.md) | 已修 | 2026-12-27 | BUG-1250：coaching.sceneClipped 用了双大括号 {{limit}}：翻译后显示字面量 {6000} |
| [BUG-1248](BUG-1248-recent-drafts-cap-eight-silent.md) | 已修 | 2026-12-27 | BUG-1248：listRecentMotionDrafts 截在 8 条却打印「8 份草稿」：无 capped、最老动议的过程稿先被丢 |
| [BUG-1247](BUG-1247-tasks-action-count-ignores-stream-overlay.md) | 已结 | 2026-12-27 | BUG-1247：TasksAction 头的「任务板 (N)」只读 agentTeam 投影，不含 follow 流 overlay → 与看板数不一致 |
| [BUG-1246](BUG-1246-delegation-flow-terminal-failure-shows-idle.md) | 已修 | 2026-12-27 | BUG-1246：DelegationFlowPanel 的 stateOf 忽略 terminal 失败：failed/interrupted 节点给 idle 状态点 |
| [BUG-1245](BUG-1245-seat-running-overrides-explicit-failed.md) | 已修 | 2026-12-27 | BUG-1245：authoritative tree 的 running 盖掉 presence 行明确的 failed：遇阻标签与「一键重派」消失 |
| [BUG-1244](BUG-1244-seat-unknown-mode-coerced-to-continuable.md) | 已修 | 2026-12-27 | BUG-1244：mergeExecutiveSeats 把 presence 行的 unknown mode 强制成 continuable → 错显示「推门直聊」/错 mode |
| [BUG-1243](BUG-1243-company-data-stream-window-not-session-scoped.md) | 已修 | 2026-12-27 | BUG-1243：useCompanyData 的 streamWindow 未按会话归属：切换会话首帧把旧会话任务/活动并进新会话 |
| [BUG-1242](BUG-1242-ops-headline-ignores-active-delegations.md) | 已修 | 2026-12-27 | BUG-1242：本案现场顶部在有 seat 时无视 activeDelegations：在跑的工作流被说成「已交稿 / 暂无在途协同」 |
| [BUG-1241](BUG-1241-composed-preset-fallback-cached-forever.md) | 已结 | 2026-12-27 | BUG-1241（非缺陷/撤回：原诊断被证伪；保留防御性护栏） |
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
| [BUG-1256](BUG-1256-attention-count-includes-completions.md) | 已修 | 2026-12-27 | BUG-1256：「待你拍板」计数把 completion 通知也算进去：1 条完成通知 → 显示「1 项待你拍板」 |
| [BUG-1251](BUG-1251-guide-pending-cta-lands-on-wrong-subview.md) | 已修 | 2026-12-27 | BUG-1251：今日案头「立即处理」只 openTab(company-ops) 不选 attention 子视图 → 落在别的子视图上 |
| [BUG-1249](BUG-1249-subagent-history-targets-unbounded.md) | 已修 | 2026-12-27 | BUG-1249：subagentHistoryTargets 只限深度不限总量：无 cap/capped 计数，可拉起 N 次 pageHistory |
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
| [BUG-1207](BUG-1207-role-profile-recent-motions-uses-file-order-not-date.md) | 已修 | 2026-12-27 | BUG-1207：角色档案的「近期参与动议」取 ledger 文件顺序的末 8 条而非按日期 → 列表非单调、丢更新的动议 |
| [BUG-1206](BUG-1206-role-profile-recent-motions-claims-nonparticipants.md) | 已修 | 2026-12-27 | BUG-1206：角色档案把 5 个「全员五人」历史动议算成 CMO 参与 |
| [BUG-1205](BUG-1205-list-form-meta-parses-to-zero-fields.md) | 已修 | 2026-12-27 | BUG-1205：列表式 meta.md 解析为 0 字段：成品无日期/类型/摘要 |
| [BUG-1204](BUG-1204-motion-dossier-citations-drop-after-240-line-preview.md) | 已修 | 2026-12-27 | BUG-1204：动议卷宗的「附卷溯源」只从 240 行预览抽 → 截断后的引用被静默丢掉 |
| [BUG-1199](BUG-1199-deliverables-highlight-rescrolls-on-every-render.md) | 已修 | 2026-12-27 | BUG-1199：highlightedTarget 从不清理 → 每次重渲染都 scrollIntoView 抢滚动 |
| [BUG-1188](BUG-1188-catalog-ledgered-misses-dated-slug-basename-match.md) | 已修 | 2026-12-27 | BUG-1188：成品目录把「已入台账」的日期前缀 slug 误标「未入台账」 |
| [BUG-1211](BUG-1211-strategy-wiki-save-aba-guard-unlocks-new-save.md) | 已修 | 2026-12-27 | BUG-1211：StrategyPanel wiki 保存 A→B→A 的 finally 解掉新 save 的 busy（ABA） |
| [BUG-1210](BUG-1210-missing-agentpresets-composed-fallback-hides-role-chip.md) | 已修 | 2026-12-27 | BUG-1210：无 agentPresets.composed fallback → 无 preset 记录的会话看不到角色 chip |
| [BUG-1209](BUG-1209-empty-curated-roster-renders-blank-settings-section.md) | 已修 | 2026-12-27 | BUG-1209：空 roster 让设置「公司角色」渲染空 ul，无 empty 文案 |
| [BUG-1208](BUG-1208-preset-chip-silently-drops-selection-on-selectable-session.md) | 已修 | 2026-12-27 | BUG-1208：非 blank 但可选角色的会话点 chip 静默丢选择：显示 CFO 实际 CEO |
| [BUG-1192](BUG-1192-strategy-wiki-blur-swallows-next-click.md) | 已修 | 2026-12-27 | BUG-1192：改完 wiki 立刻点 productType，第一次点击被 blur 自动保存的 disabled 吞掉 |
| [BUG-1195](BUG-1195-corrupt-collaboration-inbox-silently-renders-empty-buckets.md) | 已修 | 2026-12-27 | BUG-1195：collaboration-inbox 坏 JSON 静默当空，四桶无告警 |
| [BUG-1194](BUG-1194-multinode-suggest-signoff-runs-in-main-session-not-self-seat.md) | 已修 | 2026-12-27 | BUG-1194：多节点「提建议/请求签字」用主视图会话而非 self 席位 → proposerRole 记错 |
| [BUG-1191](BUG-1191-hq-bucket1-fromseat-raw-role-id.md) | 已修 | 2026-12-27 | BUG-1191：多节点四桶第 1 桶 fromSeat 显示裸 `ceo` 而非本地化角色标签 |
| [BUG-1190](BUG-1190-company-charter-truncation-silent.md) | 已修 | 2026-12-27 | BUG-1190：company.md 读至 200 行上限（eof=false）无截断提示，半份底牌当完整 |
| [BUG-1189](BUG-1189-hq-multinode-inbox-stale-after-workspace-switch.md) | 已修 | 2026-12-27 | BUG-1189：多节点四桶收件箱跨盘不立即清空：旧盘待答项挂在新盘 HQ |
| [BUG-1185](BUG-1185-seat-terminal-unavailable-shown-as-done.md) | 已修 | 2026-12-27 | BUG-1185：delegation terminal=unavailable 的席位被显示成 done/已交稿 |
| [BUG-1198](BUG-1198-hq-rules-role-filter-survives-scope-switch.md) | 已修 | 2026-12-27 | BUG-1198：HQ 规矩 role 筛选跨 scope 残留 → 新盘有规矩却「暂无」 |
| [BUG-1202](BUG-1202-board-decision-card-has-no-skip-path-for-question-batches.md) | 已修 | 2026-12-27 | BUG-1202：BoardDecisionCard 无 ask_user_question 的跳过路，多题批必须全答 |
| [BUG-1201](BUG-1201-board-decision-card-breaks-recommended-option-contract.md) | 已修 | 2026-12-27 | BUG-1201：BoardDecisionCard 破坏 (Recommended) 契约：不预选、后缀进答案 |
| [BUG-1200](BUG-1200-attention-rows-leak-request-signoff-markup-and-ignore-displayreason.md) | 已修 | 2026-12-27 | BUG-1200：待拍板行泄漏 request_signoff 内部标记并忽略 displayReason（EN 仍中文） |
| [BUG-1203](BUG-1203-signoff-empty-line-leading-colon-in-summary.md) | 已修 | 2026-12-27 | BUG-1203：signoff line 为空时 summary 留着前导全角冒号 |
| [BUG-1193](BUG-1193-signoff-empty-localized-reason-shadows-english.md) | 已修 | 2026-12-27 | BUG-1193：signoff displayReason 的 zh 空串遮住 en fallback |
| [BUG-1197](BUG-1197-hq-unknown-workspace-boundary-collapses-to-exact-zero.md) | 已修 | 2026-12-27 | BUG-1197：HQ 把 historyCandidates ok:false 压成 0：绝对「没有待办」+ 精确 0 角标 |
| [BUG-1196](BUG-1196-attention-badge-drops-catalog-only-subagent-todo.md) | 已修 | 2026-12-27 | BUG-1196：只有 subagentCatalog 的待办被合并角标源丢掉（角标 0，页签 1） |
| [BUG-1187](BUG-1187-attention-events-window-copy-1000-vs-follow-50.md) | 已修 | 2026-12-27 | BUG-1187：边界文案说 1000 事件，follow 快照在 50 条消息处已截 |
| [BUG-1186](BUG-1186-attention-false-all-clear-during-history-scan.md) | 已修 | 2026-12-27 | BUG-1186：AttentionTab 历史扫描在途时先渲染「暂无待你拍板」全清态 |
| [BUG-1184](BUG-1184-attention-tab-skips-current-lead-session-history.md) | 已修 | 2026-12-27 | BUG-1184：AttentionTab 不扫当前 lead 会话的 page history，follow 窗口外旧的待答问询消失 |
| [BUG-1183](BUG-1183-cultivation-bad-frontmatter-fixture-stale-after-strict-envelope.md) | 已修 | 2026-12-25 | BUG-1183：R8-F4 收紧 frontmatter 后，cultivation 的旧负例夹具被整条拒 → `pnpm test` 红 |
| [BUG-1182](BUG-1182-debt-ceiling-metric-list-misses-new-exemption-meta.md) | 已修 | 2026-12-25 | BUG-1182：R8-F3 新增两个 static-audit 豁免元数据族，未同步 debt-ceiling 的 metric 清单 → `pnpm test` 红 |
| [BUG-1181](BUG-1181-window-restart-selfcheck-composer-not-ready.md) | 已修 | 2026-12-25 | BUG-1181：窗口 `--restart` 后真页面自检 `composerReady=false` → 不交付（cdp-probe 未选工作区） |
| [BUG-1180](BUG-1180-script-triggers-ignores-ctx-root-module-level-snapshot.md) | 已修 | 2026-12-24 | BUG-1180：script-triggers 忽略 ctx.root——模块级 import.meta.url 快照，空树仍报 ×19 |
| [BUG-1179](BUG-1179-ci-flake-audit-or-true-swallows-verdict.md) | 已修 | 2026-12-24 | BUG-1179：ci.yml 两处 flake-audit … // true 丢弃审计判词——「全跳」vitest 套件实测 exit 0 |
| [BUG-1178](BUG-1178-refactor-drift-hashes-fallback-only-stderr-exit-zero.md) | 已修 | 2026-12-24 | BUG-1178：refactor-drift-audit --hashes 指纹退回标题只写 stderr、exit 0，stdout 产物与真指纹不可区分 |
| [BUG-1177](BUG-1177-hotspot-mutants-have-no-automatic-channel.md) | 已修 | 2026-12-24 | BUG-1177：9 个 hotspot 历史回归变异体零自动通道——MUTATION_FULL 从未被任何脚本 / CI / hook 设置 |
| [BUG-1176](BUG-1176-audits-without-execution-channel-and-no-op-circuit-breaker.md) | 已修 | 2026-12-24 | BUG-1176：8 个审计脚本没有任何执行通道，escape-rate-audit --max-circuit-breakers 是空转加固 |
| [BUG-1175](BUG-1175-static-audit-exemption-governance-covers-15-of-335.md) | 已修 | 2026-12-24 | BUG-1175：static-audit 豁免治理只覆盖 15/335 条——7 张棘轮图与 no-unknown-casts-baseline.json 零 reason / expiresAt / approver |
| [BUG-1174](BUG-1174-replay-scene-liveness-empty-or-symlink-scenes-ok-zero.md) | 已修 | 2026-12-24 | BUG-1174：replay-scene-liveness 在场景目录为空或全为软链时 ok(×0)，fail-closed 责任外推给 EXPECTED_SKIPS |
| [BUG-1173](BUG-1173-tracked-portability-exempts-whole-snapshots-tree.md) | 已修 | 2026-12-24 | BUG-1173：tracked-portability 的 ALLOW_PREFIXES 整树豁免 snapshots/，且 scanned 无零断言 |
| [BUG-1172](BUG-1172-tracked-secrets-max-bytes-padding-bypass.md) | 已修 | 2026-12-24 | BUG-1172：tracked-secrets / tracked-token 的 MAX_BYTES = 2MB 静默跳过 → 把文件填充到 2MB 即可绕过密钥扫描 |
| [BUG-1171](BUG-1171-eleven-gates-false-green-on-empty-skeleton.md) | 已修 | 2026-12-24 | BUG-1171：11 道门禁在「目录骨架 + 零 tracked 文件」的树上假绿（含 tracked-secrets / tracked-token 两道安全门） |
| [BUG-1170](BUG-1170-coverage-ratchet-bootstrap-bypasses-existing-baseline.md) | 已修 | 2026-12-24 | BUG-1170：coverage-ratchet --bootstrap 无「基线已存在」守卫，把 597 处真回退变成 PASS / exit 0 |
| [BUG-1169](BUG-1169-coverage-ratchet-summary-flag-skips-tests-without-provenance.md) | 已修 | 2026-12-24 | BUG-1169：coverage-ratchet --summary <任意 json> 零测试执行即 PASS——棘轮可被一个 flag 静默关闭 |
| [BUG-1168](BUG-1168-neutralartifactpathformethod-dead-mapping-in-production.md) | 已修 | 2026-12-24 | BUG-1168：neutralArtifactPathForMethod 是死映射——生产永远传 name@version，spec 只测裸名 |
| [BUG-1167](BUG-1167-calibration-gold-set-contradicts-its-own-rationale.md) | 已修 | 2026-12-24 | BUG-1167：校准集 9 份坏稿里 2 份的缺陷在验证侧 checklist 无对应 check-id、1 份引用另一方法包、1 份把「隐瞒的风险」用 HTML 注释自曝 |
| [BUG-1166](BUG-1166-blind-calibration-prompt-baseline-names-planted-defects.md) | 已修 | 2026-12-24 | BUG-1166：盲校准提示词的 baseline 行自带答案提示，泄漏守卫只拦标签词 → verifier 的 TPR / Youden J 被系统性高估 |
| [BUG-1165](BUG-1165-cultivation-actions-throw-at-unprotected-ui-call-sites.md) | 已修 | 2026-12-24 | BUG-1165：cultivation-actions 把拒绝实现成 throw，4 处 UI 调用点无 try/catch → 脏 id 让点击处理函数抛未捕获异常 |
| [BUG-1164](BUG-1164-parsemotionledger-silently-drops-all-dash-data-rows.md) | 已修 | 2026-12-24 | BUG-1164：parseMotionLedger 把「全 - 单元格的数据行」当分隔行静默丢弃，不进 badRows |
| [BUG-1163](BUG-1163-verdict-preamble-not-covered-by-body-sha256.md) | 已修 | 2026-12-24 | BUG-1163：裁决头行之前的内容不计入 body-sha256 → 完整性缺口 |
| [BUG-1162](BUG-1162-cultivation-reject-reason-yaml-truncation-and-field-loss.md) | 已修 | 2026-12-24 | BUG-1162：/cultivation reject 的理由未经 YAML 标量校验写入 frontmatter → # 开头整条丢失、块标量指示符让字段消失 |
| [BUG-1161](BUG-1161-rotating-log-backupsafe-disables-rotation-unbounded-growth.md) | 已修 | 2026-12-24 | BUG-1161：rotating-log 的 backupSafe 把「<log>.1 是软链」从安全轮转变成永不轮转 + 无界追加 |
| [BUG-1160](BUG-1160-for-each-agent-pendingreconcile-dead-code-in-reconcile-path.md) | 已修 | 2026-12-24 | BUG-1160：for-each-agent 的 pendingReconcile 兜底在 reconcile 路径被 reconciling 短路 → 重挂期间到达的 「tools/change」 静默丢弃 |
| [BUG-1159](BUG-1159-parsemeta-bad-quote-keeps-raw-value-and-siblings-ignore-problems.md) | 已修 | 2026-12-24 | BUG-1159：parseMeta 坏引号改为「保留原文」→ slug 变带引号垃圾串，两个兄弟消费者不消费 problems |
| [BUG-1158](BUG-1158-model-visible-tool-output-has-no-credential-redaction.md) | 已修 | 2026-12-24 | BUG-1158：模型可见的工具输出完全没有凭据脱敏（URL_SHIELD 原样保留 URL userinfo） |
| [BUG-1157](BUG-1157-sanitizehostpath-lookbehind-leaks-ansi-and-prefixed-host-paths.md) | 已修 | 2026-12-24 | BUG-1157：sanitizeHostPath 的前视断言让 ANSI 彩色 / - 前缀 / 词字符前缀的宿主绝对路径完全漏脱敏 |
| [BUG-1156](BUG-1156-canonicaljson-deep-nesting-stack-overflow-drops-tool-result.md) | 已修 | 2026-12-24 | BUG-1156：no-progress-gate 的 canonicalJson 深嵌套栈溢出 → post-execute 抛错，已提交副作用的工具结果被静默丢弃 |
| [BUG-1155](BUG-1155-parseheader-parseprdheader-drift-hard-red-on-valid-yaml.md) | 已修 | 2026-12-24 | BUG-1155：parseHeader / parsePrdHeader 换原语后 layer:PRD（无空格）与缩进键从「通过」变「缺头」硬红 |
| [BUG-1154](BUG-1154-client-strict-scalar-vs-host-lenient-two-conclusions.md) | 已修 | 2026-12-24 | BUG-1154：同一份 company.md，client（strictScalar）与 host（宽松）结论相反 |
| [BUG-1153](BUG-1153-company-identity-column-anchor-and-colon-whitespace-drift.md) | 已修 | 2026-12-24 | BUG-1153：parseCompanyIdentity 换用严格原语后 company:Acme / 缩进键整份身份作废 → HQ 静默回退出厂词标 |
| [BUG-1152](BUG-1152-two-frontmatter-detectors-disagree-in-one-module.md) | 已修 | 2026-12-24 | BUG-1152：markdown-shape-core 内 splitFrontmatter（宽松）与 frontmatterEndOffset（已修）判据分裂 → frontmatter 内的 json 围栏被当权威账本 |
| [BUG-1151](BUG-1151-bootstrap-producttype-frontmatter-short-circuit-skips-seeds.md) | 已修 | 2026-12-24 | BUG-1151：bootstrap parseProductTypeFromText 有 frontmatter 即短路 → productType 静默丢失、装配种子被跳过 |
| [BUG-1150](BUG-1150-session-diagnose-child-edges-narrower-than-session-evidence.md) | 已修 | 2026-12-24 | BUG-1150：summarizeSessionTree 的子代来源比 session-evidence.childLinks 窄 → 未链接子会话被静默丢弃，判官对其写盘不可见 |
| [BUG-1149](BUG-1149-feedback-trace-redaction-misses-cli-jwt-multword-userinfo.md) | 已修 | 2026-12-24 | BUG-1149：feedback-trace 脱敏仍漏 4 类格式，且 findUnsanitizedLeaks 对它们全盲 |
| [BUG-1148](BUG-1148-verifier-calibration-audit-budget-exhaustion-counts-unverified-as-tp.md) | 已修 | 2026-12-24 | BUG-1148：校准审计墙钟预算耗尽把坏半集整体记 unverified → 计入 TP → qualified + exit 0 |
| [BUG-1147](BUG-1147-live-pending-cwd-never-populated-cross-workspace-bleed.md) | 已修 | 2026-12-24 | BUG-1147：LivePending.cwd 永不填充 → 工作区过滤对 byId 缺席会话 fail-open，别盘活体待办泄进本盘 |
| [BUG-1146](BUG-1146-subagent-history-invalidation-key-omits-address.md) | 已修 | 2026-12-24 | BUG-1146：子代理历史扫描的失效键只编 target.id，漏 parentSessionId / mode → catalog 迟到后用过期地址扫历史 |
| [BUG-1145](BUG-1145-attention-question-content-key-collides-after-summary-fold.md) | 已修 | 2026-12-24 | BUG-1145：attention 跨源去重用 160 字折叠后的 what 当键 → 两条不同挂起问询被静默抵消 |
| [BUG-1144](BUG-1144-release-stamp-writes-dirty-false-and-no-flag-allowlist.md) | 已修 | 2026-12-24 | BUG-1144：release --stamp 无条件写 manifest.dirty = false 且全脚本零 flag 校验 → 脏树可拿到 READY |
| [BUG-1143](BUG-1143-prune-runtime-unregistered-days-zero-and-substring-protection.md) | 已修 | 2026-12-24 | BUG-1143：prune-runtime --prune-unregistered 删除集无年龄门槛，保护只靠 tracked markdown 的子串巧合 |
| [BUG-1142](BUG-1142-parsemeta-twin-diverges-on-quotes-comments-frontmatter.md) | 已修 | 2026-12-24 | BUG-1142：parseMeta 双实现分裂——带引号值 / 行内 # 注释 / frontmatter 上两侧结论相反 |
| [BUG-1141](BUG-1141-company-root-carriers-blind-to-createRequire-and-dynamic-import.md) | 已修 | 2026-12-24 | BUG-1141：company-root-carriers 只认静态 import 的 fs 绑定 → createRequire / 动态 import() 写盘逃逸「未登记公司盘写入口」 |
| [BUG-1140](BUG-1140-metaproblemsof-twin-diverges-on-impossible-dates.md) | 已修 | 2026-12-24 | BUG-1140：metaProblemsOf 双实现分裂——不可能日历日期上产品面板判红、仓库审计与索引判绿 |
| [BUG-1139](BUG-1139-dev-process-lease-holder-sigterm-without-liveness-check.md) | 已修 | 2026-12-24 | BUG-1139：dev-process 用过期 lease 文件合成 holder 并直接 SIGTERM → PID 复用时误杀无关进程 |
| [BUG-1138](BUG-1138-ui-golden-shape-check-only-non-empty.md) | 已修 | 2026-12-24 | BUG-1138：UI 金样形状判据只查「非空」→ 每页签文本改成 x 门禁仍绿 |
| [BUG-1137](BUG-1137-snapshots-contract-data-unlocked-and-refresh-flags-unbanned.md) | 已修 | 2026-12-24 | BUG-1137：契约数据面（UI 金样 / replay 夹具 / 评测语料）零写锁且刷新开关无封禁 → 回归网可被一条命令洗白 |
| [BUG-1136](BUG-1136-roster-consistency-first-match-regex-shadow-false-green.md) | 已修 | 2026-12-24 | BUG-1136：roster-consistency 用正则取首处匹配 → canonical 清单被注释遮蔽时新增角色静默漏检 |
| [BUG-1135](BUG-1135-gate-wiring-checks-imports-not-call-table.md) | 已修 | 2026-12-24 | BUG-1135：gate-wiring 只查 import 接线、不查 GATE_MODULES 调用表 → 门禁可被静默摘掉仍报「零静默哑弹」 |
| [BUG-1134](BUG-1134-fix-evidence-archive-cache-forgeable-passes-without-reading-cards.md) | 已修 | 2026-12-24 | BUG-1134：runtime/cache/verify/fix-evidence.v2.json 可伪造 → 「已修卡证据」门禁零读卡 PASS |
| [BUG-1133](BUG-1133-backlog-liveness-archive-cache-forgeable-skips-archive-pools.md) | 已修 | 2026-12-24 | BUG-1133：runtime/cache/verify/backlog-liveness.v4.json 可伪造 → 归档池整体跳过，盲审硬闸被零痕迹绕过 |
| [BUG-1132](BUG-1132-converge-rewrite-refs-skips-nested-notes-implemented.md) | 已修 | 2026-12-23 | BUG-1132：tools/repo/converge.ts rewriteRefs 非递归扫描 notes/implemented/，漏改全部子目录 Note |
| [BUG-1131](BUG-1131-feedback-trace-export-misses-pem-basic-cookie.md) | 已修 | 2026-12-23 | BUG-1131：feedback-trace.ts 导出 fail-closed 门漏检 PEM 私钥、Authorization Basic 与 Cookie/Set-Cookie |
| [BUG-1130](BUG-1130-redact-diag-text-leaks-env-and-json-tokens.md) | 已修 | 2026-12-23 | BUG-1130：redactDiagText 与 dev-tab-diag/client.js 漏脱敏 *_TOKEN=、access_token= 与 JSON token 键 |
| [BUG-1129](BUG-1129-team-and-node-entry-env-token-export-stale-left.md) | 已修 | 2026-12-23 | BUG-1129：team.ts writeTokenEnvFile 与 node-entry.ts 残留 export/空白/制表符前缀旧 token（BUG-1060 同类） |
| [BUG-1128](BUG-1128-team-ensure-profiles-link-dangling-symlink-eexist.md) | 已修 | 2026-12-23 | BUG-1128：tools/dev/team.ts ensureProfilesLink() 对悬空软链永远报 EEXIST 无法启动 |
| [BUG-1127](BUG-1127-team-stop-registers-close-after-await-hub-close.md) | 已修 | 2026-12-23 | BUG-1127：tools/dev/team.ts stop() 在 await hubServer.close() 后才挂 close 监听，致 10s 挂起与 SIGKILL |
| [BUG-1126](BUG-1126-team-launcher-owns-base-lsof-pid-reuse-kill.md) | 已修 | 2026-12-23 | BUG-1126：tools/dev/team.ts launcherOwnsBase 回退 lsof 判定过宽，PID 复用时可误杀无关进程 |
| [BUG-1125](BUG-1125-restore-local-empties-volumes-before-rollback-trap.md) | 已修 | 2026-12-23 | BUG-1125：restore-local.sh 在注册 ERR 回滚 trap 前清空活卷且 rollback() 在 set -e 下中途中断 |
| [BUG-1124](BUG-1124-session-store-key-drifts-from-vendor-project-key.md) | 已修 | 2026-12-23 | BUG-1124：sessionStoreKey() 与 vendor/dsh projectKey() 严重漂移，导致 6 处评测/审计静默丢失会话 |
| [BUG-1123](BUG-1123-s4-backup-restore-rejects-every-real-backup-symlink.md) | 已修 | 2026-12-23 | BUG-1123：backup-local.sh + restore-local.sh 100% 拒绝每一份真实 S4 备份（node-entry.ts 建软链） |
| [BUG-1122](BUG-1122-audits-fail-open-on-corrupt-zstd-and-contradictory-ok.md) | 已修 | 2026-12-23 | BUG-1122：authorship/quality-loop 审计在损坏 .jsonl.zstd/空目标下 fail-open 退出 0，且 3 门禁 fail 后仍打 ok |
| [BUG-1121](BUG-1121-retired-path-misses-untracked-and-fail-substring.md) | 已修 | 2026-12-23 | BUG-1121：retired-path.ts 漏扫未跟踪配置文件且任何含 'FAIL ' 的行整行跳过规则 A |
| [BUG-1120](BUG-1120-seed-integrity-rule4-missing-and-substring-rule3.md) | 已修 | 2026-12-23 | BUG-1120：seed-integrity.ts 规则④从未实现且规则③仅做 basename 子串匹配 |
| [BUG-1119](BUG-1119-replay-scene-liveness-missing-dir-emits-ok.md) | 已修 | 2026-12-23 | BUG-1119：replay-scene-liveness.ts 在 snapshots/replay/ 缺失时输出 ok() 而非 skip()/fail() |
| [BUG-1118](BUG-1118-preset-row-deps-misses-dynamic-import-and-experimental.md) | 已修 | 2026-12-23 | BUG-1118：preset-row-deps.ts src-dep-mirror 漏检动态/副作用 import、require 且未扫 src 实验包 |
| [BUG-1117](BUG-1117-company-static-audit-r4-r5-trivial-bypasses.md) | 已修 | 2026-12-23 | BUG-1117：company-static-audit.ts R4/R5 存在多处等价语法绕过（catch return/export fs/带参 Map） |
| [BUG-1116](BUG-1116-cordis-health-timeout-infinity-nan-and-var-bypass.md) | 已修 | 2026-12-23 | BUG-1116：cordis-health.ts cordis-tool-timeout 被 Infinity/NaN、简写 { timeoutMs } 与变量描述符绕过 |
| [BUG-1115](BUG-1115-pack-shape-trailing-slash-bypasses-closure.md) | 已修 | 2026-12-23 | BUG-1115：pack-shape.ts findPackClosureProblems 被尾斜杠 lib/types/ 与 lib/types/. 绕过 |
| [BUG-1114](BUG-1114-company-static-audit-unknown-flags-exit-zero.md) | 已修 | 2026-12-23 | BUG-1114：company-static-audit.ts 静默忽略拼错或未知 CLI flag，带违规仍退出 0 |
| [BUG-1113](BUG-1113-company-root-carriers-strip-comments-erases-live-code.md) | 已修 | 2026-12-23 | BUG-1113：company-root-carriers.ts 字符串内 /*…*/ 经正则 stripComments 抹除整段活代码致盲 3 项写闸 |
| [BUG-1112](BUG-1112-security-scan-ignores-exit-code-and-loose-manifest.md) | 已修 | 2026-12-23 | BUG-1112：security-scan.ts 无视 realRest 退出码且 MANIFEST 允许空对象与未登记额外文件 |
| [BUG-1111](BUG-1111-repo-closed-git-errors-fail-open-four-gates-green.md) | 已修 | 2026-12-23 | BUG-1111：repo-closed.ts safeGitlinks 与 runCheckIgnore 吞掉 git 错误返回空集，致 4 道门禁假绿 |
| [BUG-1110](BUG-1110-company-identity-unanchored-frontmatter-closing-fence.md) | 已修 | 2026-12-23 | BUG-1110：parseCompanyIdentity frontmatter 闭合 --- 未锚定行尾，放行损坏围栏 ---corrupt |
| [BUG-1109](BUG-1109-subagent-chat-title-ignores-parent-and-cold-catalog.md) | 已修 | 2026-12-23 | BUG-1109：subagentChatTitleFromSnapshot 忽略 ?parent= 参数、跨父遍历且跳过冷父会话 catalog |
| [BUG-1108](BUG-1108-client-tasks-and-contextual-actions-null-payload-crash.md) | 已修 | 2026-12-23 | BUG-1108：TasksAction 与 AssistantCultivateAction 对远程载荷缺 isRecord/数组守卫导致 TypeError 崩溃 |
| [BUG-1107](BUG-1107-client-four-cold-prototype-chain-misses.md) | 已修 | 2026-12-23 | BUG-1107：客户端 4 处冷路径原型链漏网（context-wiring / roles / DelegationCard / title-state） |
| [BUG-1106](BUG-1106-company-guide-drops-corrupt-catalog-error.md) | 已修 | 2026-12-23 | BUG-1106：CompanyGuideHub 静默吞掉损坏 deliverables-index.json 解析失败 |
| [BUG-1105](BUG-1105-client-index-identity-viewer-seats-cross-workspace-bleed.md) | 已修 | 2026-12-23 | BUG-1105：registerSidebarIdentity 切盘在途期间未重置 identityStore 与 viewerSeatsStore 造成跨盘路由串扰 |
| [BUG-1104](BUG-1104-picker-store-seat-controller-load-unhandled-rejection.md) | 已修 | 2026-12-23 | BUG-1104：CuratedPresetSeatController.load 未捕获 remote.list() 拒绝（与同文件 settings controller 不一致） |
| [BUG-1103](BUG-1103-cultivation-compose-picksession-unhandled-rejection-deadlock.md) | 已修 | 2026-12-23 | BUG-1103：CultivationCompose pickSession 漏 try/catch/finally 致 readPreview 拒绝后提交按钮永久锁死 |
| [BUG-1102](BUG-1102-cultivation-actions-double-colon-and-arg-smuggling.md) | 已修 | 2026-12-23 | BUG-1102：cultivation-actions.ts validateContextToken 未禁 :: 且 verify/revoke/dutyCorrect 漏校参数 |
| [BUG-1101](BUG-1101-cultivation-context-picker-cross-workspace-stale-error.md) | 已修 | 2026-12-23 | BUG-1101：CultivationContextPicker 切盘失败时残留上一工作区成品列表仍可点击关联 |
| [BUG-1100](BUG-1100-company-stream-drops-history-hasmore.md) | 已修 | 2026-12-23 | BUG-1100：company-stream.ts 丢弃 history 帧 hasMore 标志导致全站页签静默虚报完整历史 |
| [BUG-1099](BUG-1099-workspace-fence-guard-skips-duty-without-preset.md) | 已修 | 2026-12-23 | BUG-1099：workspace-fence.ts evaluateFenceGuard 在缺失 preset 时跳过 duty-* 会话（与同文件异步分支不对称） |
| [BUG-1098](BUG-1098-tool-output-sanitizer-proto-key-leak-and-cycle-crash.md) | 已修 | 2026-12-23 | BUG-1098：tool-output-sanitizer.ts sanitizeJsonValue 丢失 __proto__、漏脱敏对象键路径且遇环崩溃 |
| [BUG-1097](BUG-1097-verdict-hash-tool-check-unscoped-and-sync-dos.md) | 已修 | 2026-12-23 | BUG-1097：verdict-hash-tool.ts check 分支漏 VERDICT_REL_RE 范围校验且无大小上限同步读盘 |
| [BUG-1096](BUG-1096-signoff-tool-post-hitl-gate-and-inbox-race.md) | 已修 | 2026-12-23 | BUG-1096：signoff-tool.ts 等待 HITL 审批后未复检写闸且并发调用互相覆写收件箱与签字记录 |
| [BUG-1095](BUG-1095-for-each-agent-reentrant-leak-and-guard-teardown.md) | 已修 | 2026-12-23 | BUG-1095：for-each-agent.ts 重入 attach 泄漏 fiber 且 readAgentPreset 瞬时抛错会卸载安全守卫 |
| [BUG-1094](BUG-1094-company-team-mode-async-inject-overwrites-explicit-false.md) | 已修 | 2026-12-23 | BUG-1094：company-team-mode.ts 与异步 sessionProjections 注入竞态，覆写用户显式 team/mode=false |
| [BUG-1093](BUG-1093-presented-of-unanchored-regex-and-prototype-reads.md) | 已修 | 2026-12-23 | BUG-1093：presented-ledger.ts presentedOf 使用未锚定正则致跨路径别名并无 Object.hasOwn 读 JSON 对象 |
| [BUG-1092](BUG-1092-governance-export-mkdir-before-gate-and-methods-symlink.md) | 已修 | 2026-12-23 | BUG-1092：governance-export.ts 写闸前创建 .dsh-company 且拷贝 methodsSource 未做软链与特殊文件检查 |
| [BUG-1091](BUG-1091-cultivation-migrate-profile-symlink-and-write-gate-bypass.md) | 已修 | 2026-12-23 | BUG-1091：migrateLegacyMethodLayers 漏检 <profile> 隔离软链子目录且绕过 assertCompanyWritesAllowed |
| [BUG-1090](BUG-1090-duty-draft-write-relative-cwd-split.md) | 已修 | 2026-12-23 | BUG-1090：dutyDraftWriteProblem 按 dutyWorkspace 而非会话实时 cwd 解析相对 file_path 导致越界写 |
| [BUG-1089](BUG-1089-prd-gate-findindex-ancestor-dsh-company-bypass.md) | 已修 | 2026-12-23 | BUG-1089：prd-gate.ts 用 findIndex 定位 .dsh-company，祖先目录同名时完全绕过 present 质量门禁 |
| [BUG-1088](BUG-1088-write-gate-ownerless-lease-block-wiped-by-guard-owner.md) | 已修 | 2026-12-23 | BUG-1088：lease.ts 无 owner 写闸封锁被 unblockCompanyWrites(guardOwner) 静默清空引发脑裂写 |
| [BUG-1087](BUG-1087-hub-server-poll-write-amp-timing-and-url-crash.md) | 已修 | 2026-12-23 | BUG-1087：hub-server.ts 长轮询每 25ms 执行 SQLite 写事务、sameSecret 泄露 token 长度且 new URL 未捕获 |
| [BUG-1086](BUG-1086-startup-watch-nested-wiki-never-recovers-and-omits-template.md) | 已修 | 2026-12-23 | BUG-1086：startup-watch.ts 监控多层缺失 wiki 目录时永远失明且 sameOptions 漏比 wikiTemplate |
| [BUG-1085](BUG-1085-hub-seat-sync-skips-ok-wipes-remote-seats.md) | 已修 | 2026-12-23 | BUG-1085：hub-seat-sync.ts 未校验 payload.ok === true，{ ok: false, seats: [] } 清空全部远程席位 |
| [BUG-1084](BUG-1084-hub-pulse-sync-skips-envelope-ok-validation.md) | 已修 | 2026-12-23 | BUG-1084：hub-pulse-sync.ts 未校验 JSON 信封对象与 ok === true，null 崩溃且 { ok: false } 清零脉冲 |
| [BUG-1083](BUG-1083-host-observability-redact-gaps-and-recent-nan.md) | 已修 | 2026-12-23 | BUG-1083：host-observability.ts redactLogText 漏脱敏多种凭证且 recent(NaN) 倾倒全部日志环 |
| [BUG-1082](BUG-1082-duty-shell-no-cancel-dispose-bypass-and-listener-leak.md) | 已修 | 2026-12-23 | BUG-1082：duty-shell.ts 超时/中止不取消底层 turn 致同线程并发、忽视 dispose 且泄漏 watchOwnerAnswer 监听 |
| [BUG-1081](BUG-1081-consult-http-missing-disconnect-abort-propagation.md) | 已修 | 2026-12-23 | BUG-1081：consult-http.ts 与 duty-host.ts 未传递请求断开 AbortSignal，3 次断连即可占满并发槽 |
| [BUG-1080](BUG-1080-resolve-physical-path-ignores-dangling-symlink.md) | 已修 | 2026-12-23 | BUG-1080：resolvePhysicalPath 吞掉悬空软链 ENOENT 回退词法路径，绕过 dutyDraftWriteProblem |
| [BUG-1079](BUG-1079-hub-docs-get-with-text-drops-deleted-flag.md) | 已修 | 2026-12-23 | BUG-1079：hub-docs.ts getHubDocWithText 丢弃 doc.deleted 并硬编码 deleted: false（BUG-967 遗漏） |
| [BUG-1078](BUG-1078-hub-docs-blocked-pull-ignored-in-filter-split-brain.md) | 已修 | 2026-12-23 | BUG-1078：hub-docs.ts needsPullRoots 在 .filter() 内置位 blockedPull 后仍拉取到 dutyRoot 造成双盘脑裂 |
| [BUG-1077](BUG-1077-rotating-log-symlink-follow-toctou-and-indexof.md) | 已修 | 2026-12-23 | BUG-1077：rotating-log.ts 跟随叶/父软链追加任意文件、轮转存在 ENOENT 竞态且 indexOf 截错工作区 |
| [BUG-1076](BUG-1076-hub-store-leaks-claim-token-on-read-endpoints.md) | 已修 | 2026-12-23 | BUG-1076：HubStore.messageView 在 GET /messages 与 GET /messages/:id 明文泄露 claimToken 击穿 fencing |
| [BUG-1075](BUG-1075-text-clip-infinity-returns-empty-string.md) | 已修 | 2026-12-23 | BUG-1075：shared/text.ts clip(text, Infinity) 回归返回空字符串而非原串 |
| [BUG-1074](BUG-1074-yaml-scalar-unescape-corrupts-unicode-hex-nul.md) | 已修 | 2026-12-23 | BUG-1074：yaml-scalar.ts unescapeQuotedScalar 静默将 \uXXXX / \xXX / \0 剥除反斜杠且 problem 为 null |
| [BUG-1073](BUG-1073-markdown-shape-core-frontmatter-accepts-arbitrary-prose.md) | 已修 | 2026-12-23 | BUG-1073：markdown-shape-core.ts frontmatterEndOffset 放宽后将 --- 之间任意多段散文判为 frontmatter |

## 修复交接（第九轮，2026-12-27 用户授权全修）

> 授权：用户 2026-12-27 明确要求系统化扫描并「一批一批来修」→ 覆盖 28 张（全部触 company-pack 公开行为 = 材料性；授权已覆盖）。计划全文 = [round2 修复计划](../../research/user-story-e2e-round2/2026-12-27-round2-fix-plan.md)；每批按「红→翻修复就绪→修→修复提交→独立盲审→归档」闭环。

| 批 | 卡 | 共同根因（证据） | 修法 | 序 | 证据 |
|---|---|---|---|---|---|
| B1-a | 1184,1186,1187 | AttentionTab 扫描目标 / 在途态 / 窗口文案同一覆盖判据缺项 | scanTargets 补当前 lead；loading 边界；拆「消息窗截断」与「事件窗」文案 | 1 | commit 5ae9de73 |
| B1-b | 1196,1197 | 共享 attention 源 cwd 只看 byId；HQ 把 `ok:false` 压成 0 | `computeMerged` cwd 沿 catalog 父链；HQ 带 workspaceUnknown 边界 | 1 | commit 5ae9de73 |
| B2-a | 1193,1203 | signoff reason 解析的空串 / 空 line 边界判据 | 空串不进候选；`sepIndex===0` 剥前导分隔符 | 2 | commit ab74f2f8 |
| B2-b | 1200 | attention approval 行绕过 signoff 解析，raw reason 优先 displayReason | signoff approval 走 displayReason + parseSignoffReason | 2 | commit ab74f2f8 |
| B2-c | 1201,1202 | BoardDecisionCard 与 vendor ask_user_question 契约分裂 | recommended 三件套；skip 态 + 提交判据 | 2 | commit ab74f2f8 |
| B3-a | 1189,1198,1194 | scope 切换不清旧 state / self 席位动作默认 primary | 切 scope 先清三 state + filter；self 席位动作统一 `selfSessionId` | 3 | commit 8a4e7ea1 |
| B3-b | 1190,1195 | 读截断 / parse 失败的边界事实没进 UI 判据 | charter eof 截断提示；inbox parse 失败设 inboxProblem 且不渲染空桶 | 3 | commit 8a4e7ea1 |
| B3-c | 1191 | bucket1 fromSeat 没走 roleText | `isRoleId ? roleText : raw` | 3 | commit 8a4e7ea1 |
| B3-d | 1185 | terminal→seat 状态映射缺白名单 | 只有明确成功终态才 done；unavailable → unknown | 3 | commit 8a4e7ea1 |
| B4-a | 1208,1210,1209 | preset picker store 的 selectable / composed / 空 roster 分支缺失 | selectable 走 select RPC；composed fallback；unavailable 文案 | 4 | commit 689ce295 |
| B4-b | 1192,1211 | StrategyPanel autosave busy 状态机（blur 抢点击 / ABA） | blur autosave 不禁同级；save 用 generation token | 4 | commit 689ce295 |
| B5-a | 1188,1205 | deliverables meta/ledger 判据（slug 归一、列表式 meta） | 基名匹配；list-form 解析 + 空串兜底修正（双实现同步） | 5 | commit 9c3118a0 |
| B5-b | 1199 | deliverables focus 状态未消费 + 依赖 identity 抖动 | 一次性消费 / 去重；滚动只一次 | 5 | commit 9c3118a0 |
| B5-c | 1204 | citations 只抽 240 行 preview | 从 full final 抽 citations；preview 仍截断 | 5 | commit 9c3118a0 |
| B5-d | 1206,1207 | 角色档案参与匹配过宽 + 文件序当时间序 | `全员五人` 不匹配现六人；按 date 降序取 8 | 5 | commit 9c3118a0 |

## L1 冷账摘要

- 已剪枝 1032 张（区间：BUG-001..BUG-211、BUG-213..BUG-716、BUG-755..BUG-874、BUG-876..BUG-1072）；通过 [../ledger.json](../ledger.json) + `pnpm backlog:history -- BUG-NNN+` 按需还原 L2 原文。
