# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（[章程](../README.md)「缺陷的通道」）。一文件一张 `BUG-<NNN+>-<slug>.md`（满 1000 自动升 4 位，`001–999` 保持 3 位），新卡与索引同次新增。多卡先聚类写批次计划再修；修复流程 = [bug-fix.md](../methods/bug-fix.md)。

**下一个缺陷号**：Next BUG ID = 1212；已分配 BUG-001..716、BUG-754..1211（717–753 历史预留）。本目录、[已修](../_archive/fixed_bugs/README.md)、[待修](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) 一起算，`backlog-liveness` 自动校对水位。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，挂起到 [suspended_bugs](../_archive/suspended_bugs/README.md)；改 `status` 为 `已修`/`待修`，补 `留痕：` 与 `## 修复证据`（缺一即 `fix-evidence` 红），修相对链接并更新两边清单。

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-1184](BUG-1184-attention-tab-skips-current-lead-session-history.md) | P1 | 修复就绪 | AttentionTab 不扫当前 lead 会话的 page history，follow 窗口外旧的待答问询消失 |
| [BUG-1185](BUG-1185-seat-terminal-unavailable-shown-as-done.md) | P1 | 调查中 | delegation terminal=unavailable 的席位被显示成 done/已交稿 |
| [BUG-1186](BUG-1186-attention-false-all-clear-during-history-scan.md) | P1 | 修复就绪 | AttentionTab 历史扫描在途时先渲染「暂无待你拍板」全清态 |
| [BUG-1187](BUG-1187-attention-events-window-copy-1000-vs-follow-50.md) | P1 | 修复就绪 | 边界文案说 1000 事件，follow 快照在 50 条消息处已截 |
| [BUG-1188](BUG-1188-catalog-ledgered-misses-dated-slug-basename-match.md) | P1 | 调查中 | 日期前缀 slug 不做基名归一，已有台账的成品误标「未入台账」 |
| [BUG-1189](BUG-1189-hq-multinode-inbox-stale-after-workspace-switch.md) | P1 | 调查中 | 多节点四桶收件箱跨盘不立即清空：旧盘待答项挂在新盘 HQ |
| [BUG-1190](BUG-1190-company-charter-truncation-silent.md) | P1 | 调查中 | company.md 读至 200 行上限（eof=false）无截断提示，半份底牌当完整 |
| [BUG-1191](BUG-1191-hq-bucket1-fromseat-raw-role-id.md) | P2 | 调查中 | 多节点四桶第 1 桶 fromSeat 显示裸 `ceo` 而非本地化角色标签 |
| [BUG-1192](BUG-1192-strategy-wiki-blur-swallows-next-click.md) | P1 | 调查中 | 改完 wiki 立刻点 productType，第一次点击被 blur 自动保存的 disabled 吞掉 |
| [BUG-1193](BUG-1193-signoff-empty-localized-reason-shadows-english.md) | P2 | 调查中 | signoff displayReason 的 zh 空串遮住 en fallback |
| [BUG-1194](BUG-1194-multinode-suggest-signoff-runs-in-main-session-not-self-seat.md) | P1 | 调查中 | 多节点「提建议/请求签字」用主视图会话而非 self 席位 → proposerRole 记错 |
| [BUG-1195](BUG-1195-corrupt-collaboration-inbox-silently-renders-empty-buckets.md) | P1 | 调查中 | collaboration-inbox 坏 JSON 静默当空，四桶无告警 |
| [BUG-1196](BUG-1196-attention-badge-drops-catalog-only-subagent-todo.md) | P1 | 修复就绪 | 只有 subagentCatalog 的待办被合并角标源丢掉（角标 0，页签 1） |
| [BUG-1197](BUG-1197-hq-unknown-workspace-boundary-collapses-to-exact-zero.md) | P1 | 修复就绪 | HQ 把 historyCandidates ok:false 压成 0：绝对「没有待办」+ 精确 0 角标 |
| [BUG-1198](BUG-1198-hq-rules-role-filter-survives-scope-switch.md) | P1 | 调查中 | HQ 规矩 role 筛选跨 scope 残留 → 新盘有规矩却「暂无」 |
| [BUG-1199](BUG-1199-deliverables-highlight-rescrolls-on-every-render.md) | P2 | 调查中 | highlightedTarget 从不清理 → 每次重渲染都 scrollIntoView 抢滚动 |
| [BUG-1200](BUG-1200-attention-rows-leak-request-signoff-markup-and-ignore-displayreason.md) | P1 | 调查中 | 待拍板行泄漏 request_signoff 内部标记并忽略 displayReason（EN 仍中文） |
| [BUG-1201](BUG-1201-board-decision-card-breaks-recommended-option-contract.md) | P1 | 调查中 | BoardDecisionCard 破坏 (Recommended) 契约：不预选、后缀进答案 |
| [BUG-1202](BUG-1202-board-decision-card-has-no-skip-path-for-question-batches.md) | P1 | 调查中 | BoardDecisionCard 无 ask_user_question 的跳过路，多题批必须全答 |
| [BUG-1203](BUG-1203-signoff-empty-line-leading-colon-in-summary.md) | P2 | 调查中 | signoff line 为空时 summary 留着前导全角冒号 |
| [BUG-1204](BUG-1204-motion-dossier-citations-drop-after-240-line-preview.md) | P1 | 调查中 | 卷宗附卷溯源只抽 240 行预览 → 截断后的引用被静默丢 |
| [BUG-1205](BUG-1205-list-form-meta-parses-to-zero-fields.md) | P1 | 调查中 | 列表式 meta.md 解析为 0 字段：成品无日期/类型/摘要 |
| [BUG-1206](BUG-1206-role-profile-recent-motions-claims-nonparticipants.md) | P1 | 调查中 | 角色档案把 5 个「全员五人」历史动议算成 CMO 参与 |
| [BUG-1207](BUG-1207-role-profile-recent-motions-uses-file-order-not-date.md) | P2 | 调查中 | 近期参与动议取 ledger 文件序而非日期：列表非单调 |
| [BUG-1208](BUG-1208-preset-chip-silently-drops-selection-on-selectable-session.md) | P1 | 调查中 | 非 blank 但可选角色的会话点 chip 静默丢选择：显示 CFO 实际 CEO |
| [BUG-1209](BUG-1209-empty-curated-roster-renders-blank-settings-section.md) | P2 | 调查中 | 空 roster 让设置「公司角色」渲染空 ul，无 empty 文案 |
| [BUG-1210](BUG-1210-missing-agentpresets-composed-fallback-hides-role-chip.md) | P1 | 调查中 | 无 agentPresets.composed fallback → 无 preset 记录的会话看不到角色 chip |
| [BUG-1211](BUG-1211-strategy-wiki-save-aba-guard-unlocks-new-save.md) | P1 | 调查中 | StrategyPanel wiki 保存 A→B→A 的 finally 解掉新 save 的 busy（ABA） |

> 第九轮（2026-12-27，用户故事第二轮端到端探索；研究题名页 [user-story-e2e-round2](../research/user-story-e2e-round2/README.md)）：本轮已入账 28 张（22 P1 + 6 P2）；用户同日授权系统化扫描并分批修复 → [5 批修复计划](../research/user-story-e2e-round2/2026-12-27-round2-fix-plan.md) 与下方「修复交接」。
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

## 修复交接（第九轮，2026-12-27 用户授权全修）

> 授权：用户 2026-12-27 明确要求系统化扫描并「一批一批来修」→ 覆盖 28 张（全部触 company-pack 公开行为 = 材料性；授权已覆盖）。计划全文 = [round2 修复计划](../research/user-story-e2e-round2/2026-12-27-round2-fix-plan.md)；每批按「红→翻修复就绪→修→修复提交→独立盲审→归档」闭环。

| 批 | 卡 | 共同根因（证据） | 修法 | 序 | 证据 |
|---|---|---|---|---|---|
| B1-a | 1184,1186,1187 | AttentionTab 扫描目标 / 在途态 / 窗口文案同一覆盖判据缺项 | scanTargets 补当前 lead；loading 边界；拆「消息窗截断」与「事件窗」文案 | 1 | 待回填 |
| B1-b | 1196,1197 | 共享 attention 源 cwd 只看 byId；HQ 把 `ok:false` 压成 0 | `computeMerged` cwd 回退父会话；HQ 带 workspaceUnknown 边界 | 1 | 待回填 |
| B2-a | 1193,1203 | signoff reason 解析的空串 / 空 line 边界判据 | 空串不进候选；`sepIndex===0` 剥前导分隔符 | 2 | 待回填 |
| B2-b | 1200 | attention approval 行绕过 signoff 解析，raw reason 优先 displayReason | signoff approval 走 displayReason + parseSignoffReason | 2 | 待回填 |
| B2-c | 1201,1202 | BoardDecisionCard 与 vendor ask_user_question 契约分裂 | recommended 三件套；skip 态 + 提交判据 | 2 | 待回填 |
| B3-a | 1189,1198,1194 | scope 切换不清旧 state / self 席位动作默认 primary | 切 scope 先清三 state + filter；self 席位动作统一 `selfSessionId` | 3 | 待回填 |
| B3-b | 1190,1195 | 读截断 / parse 失败的边界事实没进 UI 判据 | charter eof 截断提示；inbox parse 失败设 inboxProblem 且不渲染空桶 | 3 | 待回填 |
| B3-c | 1191 | bucket1 fromSeat 没走 roleText | `isRoleId ? roleText : raw` | 3 | 待回填 |
| B3-d | 1185 | terminal→seat 状态映射缺白名单 | 只有明确成功终态才 done；unavailable → unknown | 3 | 待回填 |
| B4-a | 1208,1210,1209 | preset picker store 的 selectable / composed / 空 roster 分支缺失 | selectable 走 select RPC；composed fallback；unavailable 文案 | 4 | 待回填 |
| B4-b | 1192,1211 | StrategyPanel autosave busy 状态机（blur 抢点击 / ABA） | blur autosave 不禁同级；save 用 generation token | 4 | 待回填 |
| B5-a | 1188,1205 | deliverables meta/ledger 判据（slug 归一、列表式 meta） | 基名匹配；list-form 解析 + 空串兜底修正（双实现同步） | 5 | 待回填 |
| B5-b | 1199 | deliverables focus 状态未消费 + 依赖 identity 抖动 | 一次性消费 / 去重；滚动只一次 | 5 | 待回填 |
| B5-c | 1204 | citations 只抽 240 行 preview | 从 full final 抽 citations；preview 仍截断 | 5 | 待回填 |
| B5-d | 1206,1207 | 角色档案参与匹配过宽 + 文件序当时间序 | `全员五人` 不匹配现六人；按 date 降序取 8 | 5 | 待回填 |
