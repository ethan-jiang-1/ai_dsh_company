---
topic: "用户故事第二轮缺陷总表（BUG-1184..1211）：28 张、22 P1 + 6 P2"
intent: "一页看全本轮抓到的缺陷与聚类，逐条可点回卡；只报不修"
---

# 用户故事第二轮缺陷总表（2026-12-27）

**28 张 · 22 P1 + 6 P2 · 只报不修**（修复待用户授权）。聚类：attention/角标一致性 7、跨 scope/多节点 3、HQ 数据/状态 5、signoff/question 5、卷宗/角色档案 4、preset/策略 4。

| 卡 | 严重级 | 一句话 |
|---|---|---|
| [BUG-1184-attention-tab-skips-current-lead-session-history](../../_archive/fixed_bugs/BUG-1184-attention-tab-skips-current-lead-session-history.md) | P1 | AttentionTab 扫描目标漏掉当前 lead 会话 → follow 窗口外的待答问询在「等你处理」里消失 |
| [BUG-1185-seat-terminal-unavailable-shown-as-done](../../_archive/fixed_bugs/BUG-1185-seat-terminal-unavailable-shown-as-done.md) | P1 | delegation terminal=`unavailable` 的席位被显示为 done /「已交稿」 |
| [BUG-1186-attention-false-all-clear-during-history-scan](../../_archive/fixed_bugs/BUG-1186-attention-false-all-clear-during-history-scan.md) | P1 | AttentionTab 历史扫描在途时先渲染「暂无待你拍板的事项」全清态 |
| [BUG-1187-attention-events-window-copy-1000-vs-follow-50](../../_archive/fixed_bugs/BUG-1187-attention-events-window-copy-1000-vs-follow-50.md) | P1 | AttentionTab 边界文案说「只保留最近 1000 条事件」，实际 follow 快照在 50 条消息处已截 |
| [BUG-1188-catalog-ledgered-misses-dated-slug-basename-match](../../_archive/fixed_bugs/BUG-1188-catalog-ledgered-misses-dated-slug-basename-match.md) | P1 | 成品目录把「已入台账」的日期前缀 slug 误标「未入台账」（基名归一缺失） |
| [BUG-1189-hq-multinode-inbox-stale-after-workspace-switch](../../_archive/fixed_bugs/BUG-1189-hq-multinode-inbox-stale-after-workspace-switch.md) | P1 | 多节点四桶收件箱跨盘不立即清空 → 上一盘的待答项挂在新盘 HQ |
| [BUG-1190-company-charter-truncation-silent](../../_archive/fixed_bugs/BUG-1190-company-charter-truncation-silent.md) | P1 | company.md 读至 200 行上限（eof=false）无截断提示 → 半份底牌当完整显示 |
| [BUG-1191-hq-bucket1-fromseat-raw-role-id](../../_archive/fixed_bugs/BUG-1191-hq-bucket1-fromseat-raw-role-id.md) | P2 | 多节点「待你亲自回答」的 fromSeat 渲染裸 role id（`ceo`），不是本地化角色标签 |
| [BUG-1192-strategy-wiki-blur-swallows-next-click](../../_archive/fixed_bugs/BUG-1192-strategy-wiki-blur-swallows-next-click.md) | P1 | 改完 wiki 后立刻点另一个策略字段，第一次点击被 blur 自动保存的 disabled 吞掉 |
| [BUG-1193-signoff-empty-localized-reason-shadows-english](../../_archive/fixed_bugs/BUG-1193-signoff-empty-localized-reason-shadows-english.md) | P2 | signoff displayReason 的 zh 为空串时遮住 en fallback，理由显示空白 |
| [BUG-1194-multinode-suggest-signoff-runs-in-main-session-not-self-seat](../../_archive/fixed_bugs/BUG-1194-multinode-suggest-signoff-runs-in-main-session-not-self-seat.md) | P1 | 多节点「提建议 / 请求签字」走主视图会话而非 self 席位 → proposerRole 记错 |
| [BUG-1195-corrupt-collaboration-inbox-silently-renders-empty-buckets](../../_archive/fixed_bugs/BUG-1195-corrupt-collaboration-inbox-silently-renders-empty-buckets.md) | P1 | collaboration-inbox.json 坏 JSON 被静默当空 → 四桶全空，无 inboxProblem 警告 |
| [BUG-1196-attention-badge-drops-catalog-only-subagent-todo](../../_archive/fixed_bugs/BUG-1196-attention-badge-drops-catalog-only-subagent-todo.md) | P1 | 只在 subagentCatalog 里登记的 subagent 待办被合并角标源丢掉（角标 0，待办页签却有 1） |
| [BUG-1197-hq-unknown-workspace-boundary-collapses-to-exact-zero](../../_archive/fixed_bugs/BUG-1197-hq-unknown-workspace-boundary-collapses-to-exact-zero.md) | P1 | HQ 把 historyCandidates=ok:false（工作区未就绪）压成 total=0 → 绝对「没有待办」+ 精确 0 角标 |
| [BUG-1198-hq-rules-role-filter-survives-scope-switch](../../_archive/fixed_bugs/BUG-1198-hq-rules-role-filter-survives-scope-switch.md) | P1 | HQ 规矩库的 role 筛选跨主会话/工作区切换残留 → 新盘明明有规矩却显示「暂无已生效规矩」 |
| [BUG-1199-deliverables-highlight-rescrolls-on-every-render](../../_archive/fixed_bugs/BUG-1199-deliverables-highlight-rescrolls-on-every-render.md) | P2 | 成品目录 highlightedTarget 从不清理 → 任何一次重渲染都重新 scrollIntoView 抢回焦点的行 |
| [BUG-1200-attention-rows-leak-request-signoff-markup-and-ignore-displayreason](../../_archive/fixed_bugs/BUG-1200-attention-rows-leak-request-signoff-markup-and-ignore-displayreason.md) | P1 | 待拍板行泄漏 request_signoff 的内部结构标记并忽略 displayReason（EN 界面仍中文） |
| [BUG-1201-board-decision-card-breaks-recommended-option-contract](../../_archive/fixed_bugs/BUG-1201-board-decision-card-breaks-recommended-option-contract.md) | P1 | BoardDecisionCard 破坏 DSH ask_user_question 的「(Recommended)」选项契约（不预选、后缀泄漏进答案） |
| [BUG-1202-board-decision-card-has-no-skip-path-for-question-batches](../../_archive/fixed_bugs/BUG-1202-board-decision-card-has-no-skip-path-for-question-batches.md) | P1 | BoardDecisionCard 没有 ask_user_question 的「跳过」路：多题批必须全答才能提交 |
| [BUG-1203-signoff-empty-line-leading-colon-in-summary](../../_archive/fixed_bugs/BUG-1203-signoff-empty-line-leading-colon-in-summary.md) | P2 | parseSignoffReason 的 line 为空时把分隔符留在 summary 前面（`：折扣线特批…`） |
| [BUG-1204-motion-dossier-citations-drop-after-240-line-preview](../../_archive/fixed_bugs/BUG-1204-motion-dossier-citations-drop-after-240-line-preview.md) | P1 | 动议卷宗的「附卷溯源」只从 240 行预览抽 → 截断后的引用被静默丢掉 |
| [BUG-1205-list-form-meta-parses-to-zero-fields](../../_archive/fixed_bugs/BUG-1205-list-form-meta-parses-to-zero-fields.md) | P1 | 列表式 meta.md（`- 一句话结论: …`）解析为 0 字段 → 成品无日期/类型/摘要，台账兜底也被空串压掉 |
| [BUG-1206-role-profile-recent-motions-claims-nonparticipants](../../_archive/fixed_bugs/BUG-1206-role-profile-recent-motions-claims-nonparticipants.md) | P1 | 角色档案「近期参与动议」把 5 个 `全员五人` 历史动议算成 CMO 参与 → 8 条里 5 条是假的 |
| [BUG-1207-role-profile-recent-motions-uses-file-order-not-date](../../_archive/fixed_bugs/BUG-1207-role-profile-recent-motions-uses-file-order-not-date.md) | P2 | 角色档案的「近期参与动议」取 ledger 文件顺序的末 8 条而非按日期 → 列表非单调、丢更新的动议 |
| [BUG-1208-preset-chip-silently-drops-selection-on-selectable-session](../../_archive/fixed_bugs/BUG-1208-preset-chip-silently-drops-selection-on-selectable-session.md) | P1 | 非 blank 但仍可选角色的会话，点 preset chip 会静默丢选择 → 显示 CFO 但实际仍是 CEO |
| [BUG-1209-empty-curated-roster-renders-blank-settings-section](../../_archive/fixed_bugs/BUG-1209-empty-curated-roster-renders-blank-settings-section.md) | P2 | 空的/不可用的公司角色 roster 让设置「公司角色」渲染成空白段（连 `settingsEmpty` 文案都到不了） |
| [BUG-1210-missing-agentpresets-composed-fallback-hides-role-chip](../../_archive/fixed_bugs/BUG-1210-missing-agentpresets-composed-fallback-hides-role-chip.md) | P1 | 没有 agentPresets.composed fallback → 无记录 preset 的 blank session 完全看不到角色 chip |
| [BUG-1211-strategy-wiki-save-aba-guard-unlocks-new-save](../../_archive/fixed_bugs/BUG-1211-strategy-wiki-save-aba-guard-unlocks-new-save.md) | P1 | StrategyPanel wiki 保存跨 A→B→A 后旧 promise 的 finally 把新保存的 busy 解掉（ABA） |
