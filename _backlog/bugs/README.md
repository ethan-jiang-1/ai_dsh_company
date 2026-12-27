# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（[章程](../README.md)「缺陷的通道」）。一文件一张 `BUG-<NNN+>-<slug>.md`（满 1000 自动升 4 位，`001–999` 保持 3 位），新卡与索引同次新增。多卡先聚类写批次计划再修；修复流程 = [bug-fix.md](../methods/bug-fix.md)。

**下一个缺陷号**：Next BUG ID = 1258；已分配 BUG-001..716、BUG-754..1257（717–753 历史预留）。本目录、[已修](../_archive/fixed_bugs/README.md)、[待修](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) 一起算，`backlog-liveness` 自动校对水位。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，挂起到 [suspended_bugs](../_archive/suspended_bugs/README.md)；改 `status` 为 `已修`/`待修`，补 `留痕：` 与 `## 修复证据`（缺一即 `fix-evidence` 红），修相对链接并更新两边清单。

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-1212](BUG-1212-hq-history-scan-inflight-false-all-clear.md) | P1 | 调查中 | HQ 要务历史扫描在途时仍渲染「当前没有需要你拍板的事项」绝对空态（无 loading 边界） |
| [BUG-1213](BUG-1213-shared-history-ready-before-first-scan.md) | P1 | 调查中 | 共享 attention 历史源在首次扫描落地前就 `ready:true` → HQ 立刻当它已覆盖（空共享历史） |
| [BUG-1214](BUG-1214-multinode-self-actions-fallback-primary.md) | P1 | 调查中 | multi-node 无 self 席位会话时 self 动作静默回落到 primaryId（同 BUG-1194 族） |
| [BUG-1215](BUG-1215-hq-session-list-includes-catalog-only-subagent.md) | P2 | 调查中 | HQ 会话清单只按 origin 过滤 → 只在 subagentCatalog 里的子代理能进正式事项 / 当 primary |
| [BUG-1216](BUG-1216-present-completion-label-never-resolves.md) | P2 | 调查中 | present 完成通知的 label 永远解析不到（还按旧参数形状读 title/slug/path） |
| [BUG-1217](BUG-1217-stream-attention-per-kind-cap-no-boundary.md) | P1 | 调查中 | streamAttention 每类只留 5 条：第 6 条被截掉却没有任何 capped / 边界（同 BUG-320 的静默消失） |
| [BUG-1218](BUG-1218-interface-card-truncation-silent.md) | P1 | 调查中 | interface.md 读至 120 行上限（eof=false）被当「没有名片」静默丢卡，无截断边界 |
| [BUG-1219](BUG-1219-role-recent-motions-date-pending-first.md) | P1 | 调查中 | 角色档案「近期参与动议」把 date-pending 排到最前，挤掉真正最新的动议 |
| [BUG-1220](BUG-1220-recovery-card-uses-truncated-preview.md) | P1 | 调查中 | 缺料恢复卡仍只读 240 行 finalPreview：BUG-1204 的 finalFull 没接到 pendingSources |
| [BUG-1221](BUG-1221-business-brief-swallows-text-after-path.md) | P1 | 调查中 | formatBusinessBrief 把紧贴 .dsh-company 路径后的中文正文整段吞掉 |
| [BUG-1222](BUG-1222-citation-section-stops-at-fullwidth-punctuation.md) | P2 | 调查中 | extractDraftCitations 的 section 不认全角「！」「？」，把后文吞成 section |
| [BUG-1223](BUG-1223-motion-final-full-eof-truncation-silent.md) | P1 | 调查中 | readFinalFull 显式忽略 eof：final 超过 2000 行时引用/待补仍静默截断 |
| [BUG-1224](BUG-1224-business-brief-leaks-drafts-path.md) | P2 | 调查中 | 一键外发业务摘要仍泄漏内部 drafts 路径 / 锚点（sanitize 只剥 .dsh-company 前缀） |
| [BUG-1225](BUG-1225-historical-all-hands-forms-no-match.md) | P2 | 调查中 | BUG-1206 修后只认精确「全员五人 / 全员六人」：其它历史写法不再匹配任何角色 |
| [BUG-1226](BUG-1226-cultivation-body-over-16000-wrong-copy.md) | P2 | 调查中 | 培养正文超过 16000 字时显示错的校验文案（复用 workTooLong → 2000 字「工作事实」提示） |
| [BUG-1227](BUG-1227-cultivation-journal-head-oldest-three.md) | P1 | 调查中 | 培养 journal 预览只读了最旧 3 篇的 head，面板展示的最近 3 条标题全退成文件名 |
| [BUG-1228](BUG-1228-cultivation-rejected-record-loses-expectation.md) | P1 | 调查中 | 「我提交的」里 rejected 记录丢 expectation（也丢 title / body） |
| [BUG-1229](BUG-1229-cultivation-suggestion-highlight-never-shown.md) | P2 | 调查中 | 跨角色 suggestion 提交成功后「刚记下」高亮永不出现（只 inbox 行渲染 highlightId） |
| [BUG-1230](BUG-1230-cultivation-context-picker-lists-foreign-children.md) | P1 | 调查中 | 背景选择器列出 host 必然拒的子会话：不校验 parent===当前会话，HQ 工坊还拿错会话比对 |
| [BUG-1231](BUG-1231-cultivation-empty-inbox-counts-open-as-handled.md) | P2 | 调查中 | 空收件箱把「待对方处理」的 open 建议算进「已处理」（共 N 条，已处理的在下面） |
| [BUG-1232](BUG-1232-cultivation-zh-receipt-english-suffix.md) | P2 | 调查中 | 中文培养回执夹英文后缀：`(note: collaboration inbox update failed: …)` 未走 t() |
| [BUG-1233](BUG-1233-cultivation-invalid-context-token-wrong-copy.md) | P2 | 调查中 | 非法 contextToken 复用 bodyEmpty 错误码 → 显示「正文不能为空」而非「背景引用不合法」 |
| [BUG-1234](BUG-1234-strategy-panel-single-pending-slot-drops-selection.md) | P1 | 调查中 | StrategyPanel 的 pending 队列只有一个槽：一次保存未完成时连选两项，前一项被静默覆盖丢掉 |
| [BUG-1235](BUG-1235-strategy-options-unreadable-false-invalid-copy.md) | P2 | 调查中 | startup-options 读不到时把已存的 productType/deliveryMode 误报为「公司内容里已经没有这个值」 |
| [BUG-1236](BUG-1236-strategy-panel-ignores-loaded-state.md) | P1 | 调查中 | StrategyPanel 不看 face.loaded：首读前就渲染「自动」和「公司内容里还没有可选项」等假值 |
| [BUG-1237](BUG-1237-board-review-skipped-has-no-indicator.md) | P2 | 调查中 | BoardDecisionCard 只读回看看不到「已跳过本题」——skipped 虽算了却只在最小化摘要用 |
| [BUG-1238](BUG-1238-board-stale-submission-feedback-after-edit.md) | P2 | 调查中 | BoardDecisionCard 提交失败/未答完的提示不会随编辑清除（vendor updateDraft 会清 error） |
| [BUG-1239](BUG-1239-preset-header-label-stale-on-roster-refresh.md) | P2 | 调查中 | CuratedPresetHeaderLabel 只订阅 snapshot.status：roster 刷新后 name/description 不更新 |
| [BUG-1240](BUG-1240-strategy-wiki-dir-named-auto-unsavable.md) | P2 | 调查中 | wiki 目录名字面量叫 “auto” 永远存不进去（host 把 auto 解析成 null） |
| [BUG-1241](BUG-1241-composed-preset-fallback-cached-forever.md) | P1 | 调查中 | agentPresets.composed fallback 首次成功后永久缓存：之后 composition 变了也不重读 |
| [BUG-1242](BUG-1242-ops-headline-ignores-active-delegations.md) | P1 | 调查中 | 本案现场顶部在有 seat 时无视 activeDelegations：在跑的工作流被说成「已交稿 / 暂无在途协同」 |
| [BUG-1243](BUG-1243-company-data-stream-window-not-session-scoped.md) | P1 | 调查中 | useCompanyData 的 streamWindow 未按会话归属：切换会话首帧把旧会话任务/活动并进新会话 |
| [BUG-1244](BUG-1244-seat-unknown-mode-coerced-to-continuable.md) | P2 | 调查中 | mergeExecutiveSeats 把 presence 行的 unknown mode 强制成 continuable → 错显示「推门直聊」/错 mode |
| [BUG-1245](BUG-1245-seat-running-overrides-explicit-failed.md) | P1 | 调查中 | authoritative tree 的 running 盖掉 presence 行明确的 failed：遇阻标签与「一键重派」消失 |
| [BUG-1246](BUG-1246-delegation-flow-terminal-failure-shows-idle.md) | P2 | 调查中 | DelegationFlowPanel 的 stateOf 忽略 terminal 失败：failed/interrupted 节点给 idle 状态点 |
| [BUG-1247](BUG-1247-tasks-action-count-ignores-stream-overlay.md) | P2 | 调查中 | TasksAction 头的「任务板 (N)」只读 agentTeam 投影，不含 follow 流 overlay → 与看板数不一致 |
| [BUG-1248](BUG-1248-recent-drafts-cap-eight-silent.md) | P2 | 调查中 | listRecentMotionDrafts 截在 8 条却打印「8 份草稿」：无 capped、最老动议的过程稿先被丢 |
| [BUG-1249](BUG-1249-subagent-history-targets-unbounded.md) | P2 | 调查中 | subagentHistoryTargets 只限深度不限总量：无 cap/capped 计数，可拉起 N 次 pageHistory |
| [BUG-1250](BUG-1250-coaching-scene-clipped-double-brace.md) | P2 | 调查中 | coaching.sceneClipped 用了双大括号 {{limit}}：翻译后显示字面量 {6000} |
| [BUG-1251](BUG-1251-guide-pending-cta-lands-on-wrong-subview.md) | P1 | 调查中 | 今日案头「立即处理」只 openTab(company-ops) 不选 attention 子视图 → 落在别的子视图上 |
| [BUG-1252](BUG-1252-subagent-chat-title-root-overridden.md) | P1 | 调查中 | subagent-chat-title 把所有 subagentchat 页签（含根会话）都改名：根会话显示「成员对话」 |
| [BUG-1253](BUG-1253-sidebar-tree-keyboard-arrow-semantics.md) | P2 | 调查中 | 侧栏树键盘 ←/→ 语义错：leaf 的 ← 跳到平级上一行，展开行的 → 跳到下一行而不是首个子项 |
| [BUG-1254](BUG-1254-huddle-ribbon-live-region-timer.md) | P2 | 调查中 | huddle-ribbon 的 role=status/aria-live 包里含每秒重渲染的计时器 → 读屏每秒念一次 |
| [BUG-1255](BUG-1255-instance-guard-localstorage-gettitem-throws.md) | P2 | 调查中 | instance-guard 的 localStorage getItem 无 try/catch：SecurityError 会从 startInstanceGuard 抛出 → apply 失败 |
| [BUG-1256](BUG-1256-attention-count-includes-completions.md) | P1 | 调查中 | 「待你拍板」计数把 completion 通知也算进去：1 条完成通知 → 显示「1 项待你拍板」 |
| [BUG-1257](BUG-1257-sidebar-tree-cleanup-leaves-roving-tabindex.md) | P2 | 调查中 | sidebar-tree-keyboard 的 dispose 只清 data-* 标记，不还原 tabIndex 0/-1 → HMR 后树行仍可 Tab 但无处理器 |

> 第十轮（2026-12-27，用户故事第三轮端到端探索；研究题名页 [user-story-e2e-round3](../research/user-story-e2e-round3/README.md)）：本轮入账 46 张 **BUG-1212..1257（21 P1 + 25 P2）**。用户同日授权系统化扫描并分批修复 → [6 批修复计划](../research/user-story-e2e-round3/2026-12-27-round3-fix-plan.md) 与下方「修复交接（第十轮）」。缺陷总表 = [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)。
>
> 第九轮（2026-12-27，用户故事第二轮端到端探索；研究题名页 [user-story-e2e-round2](../research/user-story-e2e-round2/README.md)）：本轮已入账 28 张（22 P1 + 6 P2）；用户同日授权系统化扫描并分批修复 → [5 批修复计划](../research/user-story-e2e-round2/2026-12-27-round2-fix-plan.md) 与下方「修复交接」。B1–B5 全部 28 张已修归档（2026-12-27）。
>
> 第八轮（2026-12-24，48 张 `BUG-1133..1180`：6 P0 + 42 P1，48/48 已全部修复并归档至 [fixed_bugs](../_archive/fixed_bugs/README.md)）：修复计划与记录见 [归档研究题名页](../_archive/research/bug-hunt-round8/README.md)。
> 第七轮（2026-12-23，70 张 `BUG-1063..1132`：12 P0 + 58 P1，已修归档）：见 [bug-hunt-round7](../_archive/research/bug-hunt-round7/README.md) 与 [计划与聚类](../_archive/research/bug-hunt-round7/2026-12-23-round7-bug-hunt-plan.md)。
> 第六轮（2026-12-23，64/64 已修归档）：见 [bug-hunt-round6](../_archive/research/bug-hunt-round6/README.md)；历史见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md) / [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md) / `pnpm backlog:history -- BUG-NNN+`。

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序；活跃状态 = `调查中` / `修复就绪` / `修复已落地` / `等人拍板`，出口 = `已修` / `待修`；严重级 = `P0` / `P1` / `P2`。模板节：`## 症状` / `## 运行面` / `## 复现`（围栏或行内命令）/ `## 根因与证据` / `## 失败类与同类排查` / `## 最低层下沉`（最低能看见它的层 + 现有载体；真浏览器独有就写明） / `## 修复方案与范围` / `## 已修判定` / `## 修复证据`（已修必填：改动面 / 红 / 绿 / 提交）。

## 修复批次模板

| 组 | 卡 | 共同根因 | 修法 | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… | … | … | 1 | commit … |

## 修复交接（第十轮，2026-12-27 用户授权全修）

> 授权：用户 2026-12-27「一批一批来修」→ 覆盖 46 张（全部触 company-pack 公开行为 = 材料性；授权已覆盖）。计划全文 = [round3 修复计划](../research/user-story-e2e-round3/2026-12-27-round3-fix-plan.md)；每批「红→翻修复就绪→修→修复提交→独立盲审→归档」。

| 批 | 组 | 卡 | 共同根因 → 修法 | 序 | 证据 |
|---|---|---|---|---|---|
| B1 | a | 1212,1213,1218 | HQ 扫描在途/共享 ready 早于首轮/interface eof=false → loading + settled-ready + 截断边界 | 1 | — |
| B1 | b | 1216,1217,1249 | stream attention 形状/每类 cap/历史目标无界 → files[].path + capped + 总 cap | 1 | — |
| B1 | c | 1214,1215 | self 缺席回落 primary；清单不认 catalog-only → 拒绝不回落 + isSubagentEntry | 1 | — |
| B1 | d | 1251,1256 | CTA 未选 attention 子视图；计数含 completion → select ops/attention + 只数待拍板 kind | 1 | — |
| B2 | a | 1219,1225 | date-pending 排首；旧全员写法不匹配 → 占位排末 + 全员类归一（历史五人仍五人） | 2 | — |
| B2 | b | 1220,1222,1223 | preview 只读 / eof 被忽略 / 全角停表缺 → finalFull + warning + 补全角 | 2 | — |
| B2 | c | 1221,1224 | brief 路径吞 CJK / 漏 drafts 锚 → 路径字符集止 CJK + 清 drafts/锚 | 2 | — |
| B3 | a | 1226,1233 | 错误码复用 → 独立 code + 双语 | 3 | — |
| B3 | b | 1227 | head 取最旧 3、展示最新 3 → 最新 HEAD_LIMIT 同源 | 3 | — |
| B3 | c | 1228,1229,1231 | mine rejected 缺字段 / 高亮不进 Mine / handled 含 open → 补字段、传 highlightId、只数 processed/adopted | 3 | — |
| B3 | d | 1230 | picker 不校验 parent / 工坊 id 比错 → 只列 host 接受 + 统一会话 id | 3 | — |
| B3 | e | 1232 | 回执英文后缀 → t() 双侧 | 3 | — |
| B4 | a | 1234,1235,1236 | pending 单槽 / unreadable 误报 invalid / 不看 loaded → 队列 + 跳过 invalid + loading | 4 | — |
| B4 | b | 1240 | auto 哨兵冲突 → 显式 clear 表达 | 4 | — |
| B4 | c | 1239,1241 | 只订 status / composed 永久缓存 → 渲染依赖 selector + 每次 load 重读 | 4 | — |
| B4 | d | 1237,1238 | skipped 回看无标记 / 编辑不清反馈 → 标记 + 清 error/hint | 4 | — |
| B5 | a | 1242,1244,1245 | 抬头丢 activeDelegations / unknown→continuable / running 盖 failed → 合并维度 + 保 unknown + failed 优先 | 5 | — |
| B5 | b | 1243,1247 | 读模型归属分裂 → events 按 sessionId + 同一 overlay 计数 | 5 | — |
| B5 | c | 1246 | stateOf 忽略 terminal → 失败 terminal → warning/danger | 5 | — |
| B5 | d | 1248 | drafts 截 8 无 capped → 显示「还有 N 份」 | 5 | — |
| B6 | a | 1250 | {{limit}} → {limit} + 守卫识别 | 6 | — |
| B6 | b | 1252 | root chat 被覆盖 / 不读 displayTitle → 不覆盖 + 回退 | 6 | — |
| B6 | c | 1253,1257 | 左右键语义错 / dispose 不还原 tabIndex → 按树找父与首子 + 还原 | 6 | — |
| B6 | d | 1254 | live region 含 elapsed → elapsed aria-hidden | 6 | — |
| B6 | e | 1255 | storage 读取无 try → 同 writeBeat 降级 | 6 | — |
