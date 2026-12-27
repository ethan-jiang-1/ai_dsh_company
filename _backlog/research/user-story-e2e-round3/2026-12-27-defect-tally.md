---
topic: 用户故事第三轮缺陷总表（BUG-1212..1257）：46 张、21 P1 + 25 P2
intent: 一页看全本轮抓到的缺陷与聚类，逐条可点回卡；只报不修
---

# 用户故事第三轮缺陷总表（2026-12-27）

**46 张 · 21 P1 + 25 P2 · 只报不修**（修复待用户授权）。6 个源簇：attention/HQ 边界 7 · resources 卷宗 7 · cultivation 培养 8 · startup/preset 8 · desk/host 8 · chrome/i18n/a11y 8。

| 卡 | 严重级 | 一句话 |
|---|---|---|

### attention / HQ 边界（BUG-1212..1218）

| [BUG-1212](../../_archive/fixed_bugs/BUG-1212-hq-history-scan-inflight-false-all-clear.md) | P1 | HQ 要务历史扫描在途时仍渲染「当前没有需要你拍板的事项」绝对空态（无 loading 边界） |
| [BUG-1213](../../_archive/fixed_bugs/BUG-1213-shared-history-ready-before-first-scan.md) | P1 | 共享 attention 历史源在首次扫描落地前就 `ready:true` → HQ 立刻当它已覆盖（空共享历史） |
| [BUG-1214](../../_archive/fixed_bugs/BUG-1214-multinode-self-actions-fallback-primary.md) | P1 | multi-node 无 self 席位会话时 self 动作静默回落到 primaryId（同 BUG-1194 族） |
| [BUG-1215](../../_archive/fixed_bugs/BUG-1215-hq-session-list-includes-catalog-only-subagent.md) | P2 | HQ 会话清单只按 origin 过滤 → 只在 subagentCatalog 里的子代理能进正式事项 / 当 primary |
| [BUG-1216](../../_archive/fixed_bugs/BUG-1216-present-completion-label-never-resolves.md) | P2 | present 完成通知的 label 永远解析不到（还按旧参数形状读 title/slug/path） |
| [BUG-1217](../../_archive/fixed_bugs/BUG-1217-stream-attention-per-kind-cap-no-boundary.md) | P1 | streamAttention 每类只留 5 条：第 6 条被截掉却没有任何 capped / 边界（同 BUG-320 的静默消失） |
| [BUG-1218](../../_archive/fixed_bugs/BUG-1218-interface-card-truncation-silent.md) | P1 | interface.md 读至 120 行上限（eof=false）被当「没有名片」静默丢卡，无截断边界 |

### resources 卷宗（BUG-1219..1225）

| [BUG-1219](../../_archive/fixed_bugs/BUG-1219-role-recent-motions-date-pending-first.md) | P1 | 角色档案「近期参与动议」把 date-pending 排到最前，挤掉真正最新的动议 |
| [BUG-1220](../../_archive/fixed_bugs/BUG-1220-recovery-card-uses-truncated-preview.md) | P1 | 缺料恢复卡仍只读 240 行 finalPreview：BUG-1204 的 finalFull 没接到 pendingSources |
| [BUG-1221](../../_archive/fixed_bugs/BUG-1221-business-brief-swallows-text-after-path.md) | P1 | formatBusinessBrief 把紧贴 .dsh-company 路径后的中文正文整段吞掉 |
| [BUG-1222](../../_archive/fixed_bugs/BUG-1222-citation-section-stops-at-fullwidth-punctuation.md) | P2 | extractDraftCitations 的 section 不认全角「！」「？」，把后文吞成 section |
| [BUG-1223](../../_archive/fixed_bugs/BUG-1223-motion-final-full-eof-truncation-silent.md) | P1 | readFinalFull 显式忽略 eof：final 超过 2000 行时引用/待补仍静默截断 |
| [BUG-1224](../../_archive/fixed_bugs/BUG-1224-business-brief-leaks-drafts-path.md) | P2 | 一键外发业务摘要仍泄漏内部 drafts 路径 / 锚点（sanitize 只剥 .dsh-company 前缀） |
| [BUG-1225](../../_archive/fixed_bugs/BUG-1225-historical-all-hands-forms-no-match.md) | P2 | BUG-1206 修后只认精确「全员五人 / 全员六人」：其它历史写法不再匹配任何角色 |

### cultivation 培养（BUG-1226..1233）

| [BUG-1226](../../_archive/fixed_bugs/BUG-1226-cultivation-body-over-16000-wrong-copy.md) | P2 | 培养正文超过 16000 字时显示错的校验文案（复用 workTooLong → 2000 字「工作事实」提示） |
| [BUG-1227](../../_archive/fixed_bugs/BUG-1227-cultivation-journal-head-oldest-three.md) | P1 | 培养 journal 预览只读了最旧 3 篇的 head，面板展示的最近 3 条标题全退成文件名 |
| [BUG-1228](../../_archive/fixed_bugs/BUG-1228-cultivation-rejected-record-loses-expectation.md) | P1 | 「我提交的」里 rejected 记录丢 expectation（也丢 title / body） |
| [BUG-1229](../../_archive/fixed_bugs/BUG-1229-cultivation-suggestion-highlight-never-shown.md) | P2 | 跨角色 suggestion 提交成功后「刚记下」高亮永不出现（只 inbox 行渲染 highlightId） |
| [BUG-1230](../../_archive/fixed_bugs/BUG-1230-cultivation-context-picker-lists-foreign-children.md) | P1 | 背景选择器列出 host 必然拒的子会话：不校验 parent===当前会话，HQ 工坊还拿错会话比对 |
| [BUG-1231](../../_archive/fixed_bugs/BUG-1231-cultivation-empty-inbox-counts-open-as-handled.md) | P2 | 空收件箱把「待对方处理」的 open 建议算进「已处理」（共 N 条，已处理的在下面） |
| [BUG-1232](../../_archive/fixed_bugs/BUG-1232-cultivation-zh-receipt-english-suffix.md) | P2 | 中文培养回执夹英文后缀：`(note: collaboration inbox update failed: …)` 未走 t() |
| [BUG-1233](../../_archive/fixed_bugs/BUG-1233-cultivation-invalid-context-token-wrong-copy.md) | P2 | 非法 contextToken 复用 bodyEmpty 错误码 → 显示「正文不能为空」而非「背景引用不合法」 |

### startup / preset（BUG-1234..1241）

| [BUG-1234](../../_archive/fixed_bugs/BUG-1234-strategy-panel-single-pending-slot-drops-selection.md) | P1 | StrategyPanel 的 pending 队列只有一个槽：一次保存未完成时连选两项，前一项被静默覆盖丢掉 |
| [BUG-1235](../../_archive/fixed_bugs/BUG-1235-strategy-options-unreadable-false-invalid-copy.md) | P2 | startup-options 读不到时把已存的 productType/deliveryMode 误报为「公司内容里已经没有这个值」 |
| [BUG-1236](../../_archive/fixed_bugs/BUG-1236-strategy-panel-ignores-loaded-state.md) | P1 | StrategyPanel 不看 face.loaded：首读前就渲染「自动」和「公司内容里还没有可选项」等假值 |
| [BUG-1237](../../_archive/fixed_bugs/BUG-1237-board-review-skipped-has-no-indicator.md) | P2 | BoardDecisionCard 只读回看看不到「已跳过本题」——skipped 虽算了却只在最小化摘要用 |
| [BUG-1238](../../_archive/fixed_bugs/BUG-1238-board-stale-submission-feedback-after-edit.md) | P2 | BoardDecisionCard 提交失败/未答完的提示不会随编辑清除（vendor updateDraft 会清 error） |
| [BUG-1239](../../_archive/fixed_bugs/BUG-1239-preset-header-label-stale-on-roster-refresh.md) | P2 | CuratedPresetHeaderLabel 只订阅 snapshot.status：roster 刷新后 name/description 不更新 |
| [BUG-1240](../../_archive/fixed_bugs/BUG-1240-strategy-wiki-dir-named-auto-unsavable.md) | P2 | wiki 目录名字面量叫 “auto” 永远存不进去（host 把 auto 解析成 null） |
| [BUG-1241](../../_archive/fixed_bugs/BUG-1241-composed-preset-fallback-cached-forever.md) | P1 | agentPresets.composed fallback 首次成功后永久缓存：之后 composition 变了也不重读 |

### desk / host 状态（BUG-1242..1249）

| [BUG-1242](../../_archive/fixed_bugs/BUG-1242-ops-headline-ignores-active-delegations.md) | P1 | 本案现场顶部在有 seat 时无视 activeDelegations：在跑的工作流被说成「已交稿 / 暂无在途协同」 |
| [BUG-1243](../../_archive/fixed_bugs/BUG-1243-company-data-stream-window-not-session-scoped.md) | P1 | useCompanyData 的 streamWindow 未按会话归属：切换会话首帧把旧会话任务/活动并进新会话 |
| [BUG-1244](../../_archive/fixed_bugs/BUG-1244-seat-unknown-mode-coerced-to-continuable.md) | P2 | mergeExecutiveSeats 把 presence 行的 unknown mode 强制成 continuable → 错显示「推门直聊」/错 mode |
| [BUG-1245](../../_archive/fixed_bugs/BUG-1245-seat-running-overrides-explicit-failed.md) | P1 | authoritative tree 的 running 盖掉 presence 行明确的 failed：遇阻标签与「一键重派」消失 |
| [BUG-1246](../../_archive/fixed_bugs/BUG-1246-delegation-flow-terminal-failure-shows-idle.md) | P2 | DelegationFlowPanel 的 stateOf 忽略 terminal 失败：failed/interrupted 节点给 idle 状态点 |
| [BUG-1247](../../_archive/fixed_bugs/BUG-1247-tasks-action-count-ignores-stream-overlay.md) | P2 | TasksAction 头的「任务板 (N)」只读 agentTeam 投影，不含 follow 流 overlay → 与看板数不一致 |
| [BUG-1248](../../_archive/fixed_bugs/BUG-1248-recent-drafts-cap-eight-silent.md) | P2 | listRecentMotionDrafts 截在 8 条却打印「8 份草稿」：无 capped、最老动议的过程稿先被丢 |
| [BUG-1249](../../_archive/fixed_bugs/BUG-1249-subagent-history-targets-unbounded.md) | P2 | subagentHistoryTargets 只限深度不限总量：无 cap/capped 计数，可拉起 N 次 pageHistory |

### chrome / i18n / a11y（BUG-1250..1257）

| [BUG-1250](../../_archive/fixed_bugs/BUG-1250-coaching-scene-clipped-double-brace.md) | P2 | coaching.sceneClipped 用了双大括号 {{limit}}：翻译后显示字面量 {6000} |
| [BUG-1251](../../_archive/fixed_bugs/BUG-1251-guide-pending-cta-lands-on-wrong-subview.md) | P1 | 今日案头「立即处理」只 openTab(company-ops) 不选 attention 子视图 → 落在别的子视图上 |
| [BUG-1252](../../_archive/fixed_bugs/BUG-1252-subagent-chat-title-root-overridden.md) | P1 | subagent-chat-title 把所有 subagentchat 页签（含根会话）都改名：根会话显示「成员对话」 |
| [BUG-1253](../../_archive/fixed_bugs/BUG-1253-sidebar-tree-keyboard-arrow-semantics.md) | P2 | 侧栏树键盘 ←/→ 语义错：leaf 的 ← 跳到平级上一行，展开行的 → 跳到下一行而不是首个子项 |
| [BUG-1254](../../_archive/fixed_bugs/BUG-1254-huddle-ribbon-live-region-timer.md) | P2 | huddle-ribbon 的 role=status/aria-live 包里含每秒重渲染的计时器 → 读屏每秒念一次 |
| [BUG-1255](../../_archive/fixed_bugs/BUG-1255-instance-guard-localstorage-gettitem-throws.md) | P2 | instance-guard 的 localStorage getItem 无 try/catch：SecurityError 会从 startInstanceGuard 抛出 → apply 失败 |
| [BUG-1256](../../_archive/fixed_bugs/BUG-1256-attention-count-includes-completions.md) | P1 | 「待你拍板」计数把 completion 通知也算进去：1 条完成通知 → 显示「1 项待你拍板」 |
| [BUG-1257](../../_archive/fixed_bugs/BUG-1257-sidebar-tree-cleanup-leaves-roving-tabindex.md) | P2 | sidebar-tree-keyboard 的 dispose 只清 data-* 标记，不还原 tabIndex 0/-1 → HMR 后树行仍可 Tab 但无处理器 |

> P1 的判据口径沿用第二轮：用户可见结论错 / 局部漏检 / 假绿 / 截断静默 / 流程堵死；P2 = 文案·排序·a11y·健壮性等次一级。
> 逐卡复核命令见每张卡 `## 复现`。
