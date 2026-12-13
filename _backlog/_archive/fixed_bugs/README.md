# fixed_bugs/ · 已修复缺陷卡（L0 热池）

从 [`../../bugs/`](../../bugs/README.md) 迁入；迁卡边界见 [AGENTS.md](AGENTS.md)。本页独占本目录 L0 活卡索引（共 667 张）；L1 冷账见 `../ledger.json`，L2 原文回溯运行 `pnpm backlog:history -- BUG-NNN`。归档总枢见 [`../README.md`](../README.md)，制度见 [`../../README.md`](../../README.md)。

## L0 热池清单（按编号倒序）

| BUG | 状态 | opened | 标题 |
|---|---|---|---|
| [BUG-668](BUG-668-subagent-chat-blank-body-after-title-takeover.md) | 已修 | 2026-12-10 | BUG-668：作战室「推门直聊 ↗」打开的子代理对话页签**正文空白**且页签不被选中 |
| [BUG-667](BUG-667-preset-lane-skills-rpc-fetch-failed.md) | 已修 | 2026-12-09 | BUG-667：preset-smoke 的角色 skills 冷读偶发 `fetch failed`——发布验收随机红在一条与环境耦合的断言上 |
| [BUG-666](BUG-666-coverage-regressions-from-retired-specs-and-new-branches.md) | 已修 | 2026-12-09 | BUG-666：退役 spec + 本轮新增分支留下的覆盖空洞，把 `coverage:ratchet` 从 7 处压到 2 处后仍未清零 |
| [BUG-665](BUG-665-coverage-ratchet-uses-parallel-workers-and-becomes-nondeterministic.md) | 已修 | 2026-12-09 | BUG-665：`coverage:ratchet` 并行 worker 下不可判定——同一树串行全绿、并行报「覆盖率运行本身失败」 |
| [BUG-664](BUG-664-safe-file-reasons-embed-absolute-path-and-raw-errno.md) | 已修 | 2026-12-09 | BUG-664：`readFileInsideState` 的不安全/不可读文案拼绝对路径与原始 errno，`/req`、`/prd`、`/delivery` 原样当回执 |
| [BUG-663](BUG-663-unsafe-path-typed-errors-render-host-prefix-in-receipts.md) | 已修 | 2026-12-09 | BUG-663：`UnsafeCultivationPathError` / `UnsafeCompanyPathError` 的 message 带主机绝对路径，命令边界原样渲染给用户 |
| [BUG-662](BUG-662-coverage-ratchet-regressed-because-new-branches-had-no-tests.md) | 已修 | 2026-12-09 | BUG-662：本轮新增分支没配测试，`coverage:ratchet` 出现 7 处回归（含旧 spec 退役后留下的空洞） |
| [BUG-661](BUG-661-req-check-missing-docs-receipt-leaks-absolute-drafts-path.md) | 已修 | 2026-12-09 | BUG-661：`/req check` 缺需求文档时回执拼 drafts 目录的绝对路径 |
| [BUG-660](BUG-660-delivery-and-deliverable-path-messages-leak-absolute-paths.md) | 已修 | 2026-12-09 | BUG-660：`/delivery check` 缺 meta.md 时回执带主机绝对路径；共用 resolver 的三条形状错误同形 |
| [BUG-659](BUG-659-revoke-success-receipt-embeds-absolute-method-dir.md) | 已修 | 2026-12-09 | BUG-659：撤回**成功**的回执把方法层绝对目录拼进去，与同族已去路径的失败文案不一致 |
| [BUG-658](BUG-658-boundary-errno-copy-says-write-when-read-failed.md) | 已修 | 2026-12-09 | BUG-658：命令边界的 errno 兜底说「写入培养数据失败…磁盘已满」，读失败时把人引错方向 |
| [BUG-657](BUG-657-cultivation-check-leaks-records-dir-and-method-read-paths.md) | 已修 | 2026-12-09 | BUG-657：`/cultivation check\|revoke` 的「记录目录不可达」把绝对路径写进回执；读方法失败还拼原始 errno |
| [BUG-656](BUG-656-audit-receipt-leaks-internal-ledger-store-kind.md) | 已修 | 2026-12-09 | BUG-656：审计成功回执把内部存法 `store.kind`（`domain`/`file`）直接当产品语言给用户 |
| [BUG-655](BUG-655-en-cleanliness-counts-the-same-hq-view-twice.md) | 已修 | 2026-12-09 | BUG-655：三档组合档的 EN 清洁度把同一个 HQ 空间算两次——日志声称「10 个页签/HQ 视图」，唯一视图只有 6 个 |
| [BUG-654](BUG-654-audit-receipt-counts-all-warnings-as-skipped-bad-shapes.md) | 已修 | 2026-12-09 | BUG-654：`/deliverables audit` 回执把"任意告警条数"说成「N 条坏形状被跳过」 |
| [BUG-653](BUG-653-writer-lease-failure-reason-leaks-absolute-lock-path.md) | 已修 | 2026-12-09 | BUG-653：writer lease 拿不到时的 reason 直接拼原始 errno（含主机绝对路径与锁文件名），而它会进用户可见的 blocked 文案 |
| [BUG-652](BUG-652-presented-domain-warnings-leak-ledger-absolute-path-and-raw-errno.md) | 已修 | 2026-12-09 | BUG-652：presented 账本的写入/损坏告警把主机绝对路径与原始 errno 拼进用户可见文案 |
| [BUG-651](BUG-651-presented-ledger-write-failure-warning-leaks-absolute-path.md) | 已修 | 2026-12-09 | BUG-651：presented 账本写失败的 warning 把 Node 原始 errno + 主机绝对路径 + 临时文件名拼进审计回执 |
| [BUG-650](BUG-650-deliverables-index-writeback-leaks-raw-errno-and-absolute-path.md) | 已修 | 2026-12-09 | BUG-650：`/deliverables audit` 在索引写回失败时把 Node 原始 errno + 主机绝对路径 + 临时文件名拼进回执 |
| [BUG-649](BUG-649-write-failure-message-names-record-when-method-layer-failed.md) | 已修 | 2026-12-09 | BUG-649：采纳/撤回失败时提示「写入培养记录失败」，实际失败的是方法层——用户会误判是哪一半没写成 |
| [BUG-648](BUG-648-revoke-failure-receipt-embeds-absolute-method-path.md) | 已修 | 2026-12-09 | BUG-648：撤回失败的回执把 Node 原始消息（含方法层主机绝对路径）拼进用户可见文案 |
| [BUG-647](BUG-647-write-errno-leaks-raw-node-error-and-absolute-path-into-receipt.md) | 已修 | 2026-12-09 | BUG-647：只读工作区下 `/cultivation correct` 把 Node 原始错误串 + 绝对路径 + 临时文件名渲染进用户回执 |
| [BUG-646](BUG-646-ci-en-lane-still-runs-two-tab-coverage-not-hq.md) | 已修 | 2026-12-09 | BUG-646：BUG-641 把 EN 清洁度扩到 HQ 四空间后，CI 的 EN 档仍跑不抓 HQ 文本的两视图档——覆盖修复没吃到门禁上 |
| [BUG-645](BUG-645-cdp-launch-fails-once-and-fails-the-whole-lane-without-retry.md) | 已修 | 2026-12-09 | BUG-645：CDP 驱动拉 Chrome 只有一次机会——偶发 `DevToolsActivePort never appeared` 会让整档真浏览器车道红在启动阶段，且错误里没有任何诊断信息 |
| [BUG-644](BUG-644-dead-page-shell-css-and-duplicated-noncompany-predicate-residue.md) | 已修 | 2026-12-09 | BUG-644：TS 迁移残留三件——整页壳死 CSS 规则、官方指南里复制第二份「非公司会话」判据、活面 `.mjs` 注释指针 |
| [BUG-643](BUG-643-seeded-subcheck-clicks-virtualized-session-card-by-text-and-times-out.md) | 已修 | 2026-12-09 | BUG-643：种盘子检查用「按标题找卡片再点」进会话——与 `--audit-layout` 合跑时列表变长/虚拟化，点击只能超时（该组合档永久红） |
| [BUG-642](BUG-642-audit-session-picker-lands-on-standard-session-and-misjudges-slash-seal.md) | 已修 | 2026-12-09 | BUG-642：布局审计"进哪个会话"不确定——落到 standard 会话后把 DSH 原生 `/goal` `/compact` 误判成「泄漏」，EN 审计全档不可绿 |
| [BUG-641](BUG-641-seeded-en-world-carries-chinese-company-data-so-en-parity-covers-only-two-tabs.md) | 已修 | 2026-12-09 | BUG-641：`--lang en` 种盘世界仍写中文公司底牌，且 EN 清洁度只抓 2 个页签 —— 同一实例的 HQ「底牌与规矩」实测 440 个汉字却全绿 |
| [BUG-640](BUG-640-dead-cultivation-view-and-tab-shells-never-shipped.md) | 已修 | 2026-12-09 | BUG-640：培养全页壳 `CultivationView` / `CultivationTab` 已无生产入口却留在源码与基线里——`CultivationView.module.css` 因此永远不进 bundle（28 vs 29） |
| [BUG-639](BUG-639-cultivation-journal-row-shows-hardcoded-chinese-empty-marker.md) | 已修 | 2026-12-09 | BUG-639：培养面板的 journal 行在非中文语言下会显示硬编码中文「（空）」 |
| [BUG-638](BUG-638-explore-session-onboarding-dismiss-one-shot-leaves-later-modal-blocking.md) | 已修 | 2026-12-08 | BUG-638：`openExplorationSession` 只在开页时关一次引导遮罩——新建会话后才弹出的 onboarding（「开始使用 / 添加 API Key / 登录」）会永久盖住页面，探索脚本的点击全部落在遮罩上 |
| [BUG-637](BUG-637-guide-entry-opentab-bypasses-session-surface-guard.md) | 已修 | 2026-12-08 | BUG-637：右栏指南入口（War Room / Archives 卡片）的 `openTab` 绕过 `openOnSessionSurface` 守卫 ⇒ 无会话面时点击抛未捕获错误、页签不打开 |
| [BUG-636](BUG-636-subagent-chat-tab-falls-back-to-raw-session-id.md) | 已修 | 2026-12-08 | BUG-636：子代理对话页签在标题投影缺失时把**裸 session id** 当标题，正文首行再重复一次 |
| [BUG-635](BUG-635-seeded-subagent-headers-miss-origin-so-history-never-loads.md) | 已修 | 2026-12-08 | BUG-635：种盘世界的子代理会话缺 `origin: 'subagent'` 与 `subagent/descriptor` ⇒ 历史读取永久失败（`subagent/unauthorized` → `descriptor is corrupt`），而 `--seeded` 车道全程绿灯 |
| [BUG-634](BUG-634-evidence-shots-skips-demo-seeding-and-fails-on-empty-shell.md) | 已修 | 2026-12-08 | BUG-634：`--evidence-shots` 隐式开启布局审计，但截图档在隔离盘上缺少审计所需的前置现场 ⇒ 文档化组合 `ui-scene --isolated --evidence-shots` 必红 |
| [BUG-633](BUG-633-session-menu-session-id-leak-and-unsatisfiable-layer0-assertion.md) | 已修 | 2026-12-08 | BUG-633：0.2.2 把 `session-id` 迁进 additive-only `contextMenus` 后无法遮蔽，而 `layer0-session-menu` 仍断言"零泄漏" ⇒ 车道恒红（不可满足断言） |
| [BUG-632](BUG-632-css-double-escape-leaks-literal-25b8-text.md) | 已修 | 2026-12-08 | BUG-632：`styles.ts` → 真实 `.css` 迁移时 CSS 转义未降档，作战室与规则弹窗的折叠头前露出字面量 `\25B8` |
| [BUG-631](BUG-631-contrast-audit-script-carries-transpiler-name-helper.md) | 已修 | 2026-12-08 | BUG-631：对比度审计脚本被转译器 helper 污染，页面里 `ReferenceError: __name is not defined` ⇒ WCAG 守卫退化为"永远零检查" |
| [BUG-630](BUG-630-ui-scene-lane-dies-on-vendor-cjs-require-under-tsx.md) | 已修 | 2026-12-08 | BUG-630：`ui-scene` 真浏览器车道在导入期崩溃——`createRequire` 载入的 vendor 构建产物被 tsx 按 `tsconfig` paths 换成 vendor TS 源并以 CJS 编译 |
| [BUG-629](BUG-629-cultivation-zh-receipt-regex-ime-enter-and-en-error-leaks.md) | 已修 | 2026-12-07 | BUG-629：培养链路 3 处中英/输入法/解析契约断裂（中文回执正则吞句致「刚记下」失效、`CultivationInbox` IME 选词回车误提交、英文模式下两条宿主错漏中文） |
| [BUG-628](BUG-628-strategy-productized-token-false-500line-banner-and-toast-race.md) | 已修 | 2026-12-07 | BUG-628：策略界面裸露英文 `productized`、`policy-lines` 超 24 条却误报「前 500 行被截断」、`CompanyToastSource.dismiss()` 缺序号守卫误杀新提示 |
| [BUG-627](BUG-627-motion-dossier-blank-preview-abort-loop-and-stale-keepmounted.md) | 已修 | 2026-12-07 | BUG-627：`MotionDossierTab` 无终稿仅草稿时正文白屏、`draftCache` 依赖导致取消重发死循环、`keepMounted: true` 无法刷新过期卷宗 |
| [BUG-626](BUG-626-signoff-reason-strips-parenthetical-summary-into-collapsed-detail.md) | 已修 | 2026-12-07 | BUG-626：`parseSignoffReason` 误将无 `detail` 摘要末尾括号剥入折叠 `<details>` 且首冒号劈裂含冒号签字线，导致审批面板漏掉关键红线数字 |
| [BUG-625](BUG-625-board-decision-card-focus-hold-draft-wipe-and-batch-ux.md) | 已修 | 2026-12-07 | BUG-625：`BoardDecisionCard` 挂载即无条件 `holdFocus()` 锁死 120s 倒计时并反转收起语义，且提交即早清草稿、允许提交中隐藏、多题批静默禁点 |
| [BUG-624](BUG-624-depth2-attention-missed-and-async-race-leaks-boundaries.md) | 已修 | 2026-12-07 | BUG-624：depth-2 子代理从跨会话待办历史扫描彻底漏掉、`AttentionTab` 切换工作区泄漏旧盘边界警告、两处轮询缺少请求序号防覆盖 |
| [BUG-623](BUG-623-synthesize-team-view-lets-inherited-ceo-override-catalog-role.md) | 已修 | 2026-12-07 | BUG-623：`synthesizeTeamViewFromCatalog` 让 DSH 0.2.2 继承的 `agentPreset: 'ceo'` 盖过 `subagentCatalog` 角色名/标签且忽略活体投影 |
| [BUG-622](BUG-622-subagent-mainview-breaks-pulse-hq-and-role-session-workspace.md) | 已修 | 2026-12-07 | BUG-622：主视图停留在子代理会话时 `LiveMatterDesk`、`DeliverablesTab`、`LedgerTab`、`CompanyGuideHub`、`CompanyHqPage` 与 `RoleProfileTab` 丢失 `leadOf` / 工作区锚定 |
| [BUG-621](BUG-621-ordinary-forks-misclassified-as-subagents-and-unknown-mode-coerced.md) | 已修 | 2026-12-07 | BUG-621：普通历史分叉会话（`origin !== 'subagent'`）被误判为子代理且未明模式默认强转为 `'continuable'`，触发 `subagent/unauthorized` 打不开 |
| [BUG-620](BUG-620-hidden-workshop-rows-trap-keyboard-and-archive-fallback.md) | 已修 | 2026-12-07 | BUG-620：被 CSS 隐藏的工坊会话行阻塞侧栏方向键/Tab 导航，且在归档可见会话时被 `session-archive-fallback` 自动带入主视图 |
| [BUG-619](BUG-619-hq-workshop-session-reference-lifecycle-defects.md) | 已修 | 2026-12-07 | BUG-619：`HqCultivationWorkshop` 未适配 DSH 0.2.2 `ClientSessionReference` 生命周期（挂载中释放抛错、静默吞掉 `openState === 'error'`、中途取消泄漏未命名工坊会话） |
| [BUG-618](BUG-618-shortcuts-guide-select-and-float-replace-break-isolation.md) | 已修 | 2026-12-07 | BUG-618：`Alt+Shift+1/2/3` 快捷键穿透 `standard`/工坊隔离、浮窗/分屏点「今日案头」近期终稿毁窗、`sidebar.right.tab.guide` 误困 `standard` 会话 |
| [BUG-617](BUG-617-team-tool-card-leaks-ceo-to-standard-and-mislabels-wait-timeout.md) | 已修 | 2026-12-07 | BUG-617：`TeamToolCard` 跨 `standard` 会话全局强行将 `lead` 译为 `CEO`，误把超时的 `wait_agent` 标成「已完成」，且展开裸吐原始 JSON |
| [BUG-616](BUG-616-delegation-card-misreports-async-activation-as-delivered.md) | 已修 | 2026-12-07 | BUG-616：`DelegationCard` 将 DSH 0.2.2 异步子代理激活回执误判为绿色「已交稿」并裸露英文 `started subagent <name>` |
| [BUG-615](BUG-615-ui-primitives-wrapper-and-narrow-container-geometry-mismatches.md) | 已修 | 2026-12-07 | BUG-615：4 处窄屏/矮视口控件未适配 DSH 0.2.2 `ui-primitives` 包裹与弹性契约（`Modal` 溢框裁切、`390px` 按钮换行溢高、HQ 校验输入框未匹配且溢出、`540px` 设置行竖条挤碎） |
| [BUG-614](BUG-614-sidebar-focus-within-leaks-row-actions-on-pointer-click.md) | 已修 | 2026-12-07 | BUG-614：`styles.ts` 无模态守卫强开侧栏 `.rowActions` 且未隐藏 `.rowResting`，鼠标点击会话行后出现按钮与时间戳重叠及双置顶图标 |
| [BUG-613](BUG-613-hq-workshop-justify-end-clips-upper-messages.md) | 已修 | 2026-12-07 | BUG-613：`.wk-hq-cultivation-chat [data-conversation-scroll]` 使用 `justify-content: flex-end` 在多轮溢出时将顶部消息永久截出可滚区域 |
| [BUG-612](BUG-612-upstream-document-title-clobbers-company-role-title.md) | 已修 | 2026-12-07 | BUG-612：DSH 0.2.2 `ui-layout` `DocumentTitle` 异步覆写 `【角色】标题` 并泄漏 `Local Build` 与清理残留 |
| [BUG-611](BUG-611-right-sidebar-tabbody-clips-dossier-role-and-guide-scroll.md) | 已修 | 2026-12-07 | BUG-611：DSH 0.2.2 右栏 `.tabBody { height: 100%; overflow: hidden }` 硬裁切并彻底锁死 `MotionDossierTab`、`RoleProfileTab` 与 `CompanyGuideHub` 滚动 |
| [BUG-610](BUG-610-ui-brand-official-collision-and-pixel-whale-leak.md) | 已修 | 2026-12-07 | BUG-610：未禁用 DSH 0.2.2 `ui-brand-official`，正式发布态 `sidebar.brand.mark`/`name` 同优先级碰撞致侧栏崩溃且全环境泄漏 DeepSeek `PixelWhale` |
| [BUG-609](BUG-609-light-theme-readable-text-and-dossier-preview-below-wcag-aa.md) | 已修 | 2026-12-07 | BUG-609：浅色主题下 `MotionDossierTab` 预览正文、`DeliverablesTab` 元信息、`DelegationCard` 状态与多处公司可读文本低于 WCAG AA 4.5:1 对比度 |
| [BUG-608](BUG-608-factory-sample-brand-leaks-chinese-under-non-zh-locales.md) | 已修 | 2026-12-07 | BUG-608：出厂样例品牌 `DSH 梦之队` 在英文及 DSH 0.2.2 新增 6 语种（`ja`/`es`/`fr`/`de`/`ru`/`pt`）下泄漏中文词标 |
| [BUG-607](BUG-607-hq-header-missing-data-window-drag-for-macos-desktop.md) | 已修 | 2026-12-07 | BUG-607：`CompanyHqPage` 顶栏 `.wk-hq-header` 缺失 DSH 0.2.2 macOS Desktop 必需的 `data-window-drag`，打开总部页时窗口无法拖动 |
| [BUG-606](BUG-606-workspace-new-session-focus-return-and-sidebar-roving-tabindex-stale.md) | 已修 | 2026-12-07 | BUG-606：工作区行内 `+`（「在“...”中新建会话」）空白 no-op 未归还焦点，且侧栏树 roving tabindex 锁死首行工作区不跟随激活会话 |
| [BUG-605](BUG-605-native-guide-leaks-company-tabs-on-standard-and-entry-leaves-zombie-tab.md) | 已修 | 2026-12-07 | BUG-605：普通 `standard` 会话右侧原生指南页仍泄漏公司页签入口（`作战室` / `档案室`），且自定义指南入口卡揭示已开页签后遗留僵尸指南标签 |
| [BUG-604](BUG-604-board-decision-card-loses-drafts-across-session-switch-and-reload.md) | 已修 | 2026-12-07 | BUG-604：`BoardDecisionCard` 选型与附条件批示草稿在切会话、进 HQ 或刷新后全丢，违背 DSH 0.2.2 持久化草稿契约 |
| [BUG-603](BUG-603-prefill-prompt-drops-revision-when-lead-cold-or-switched-false.md) | 已修 | 2026-12-07 | BUG-603：`prefillPromptToMain` 与 `relayMentionToMain` 在目标主会话未挂载或处于 HQ 时静默丢弃修订/催办草稿 |
| [BUG-602](BUG-602-open-member-aside-and-tabs-coerce-external-and-oneshot-subagents.md) | 已修 | 2026-12-07 | BUG-602：`openMemberAside`、`DagTab.inspectAssignee` 与 `PresenceTab` 仍将 `external` / `one-shot` 子代理强转为 `mode=continuable` 坏侧栏页签 |
| [BUG-601](BUG-601-lead-lookup-single-hop-breaks-depth2-and-hq-workshop-raw-archived-set.md) | 已修 | 2026-12-07 | BUG-601：`createLeadLookup` 仅向上跳 1 层破坏 2 级子会话（CEO → VP → Worker）归属，且 HQ 传原始 `archivedSet` 给工坊漏滤已归档父会话下的子会话 |
| [BUG-600](BUG-600-subagent-role-polluted-by-inherited-ceo-preset-and-hq-cwd-bleed.md) | 已修 | 2026-12-07 | BUG-600：子会话身份在 `AssistantCultivateAction`、`HuddleRibbon`、`CuratedPresetHeaderLabel` 与 HQ `roleStatusMap` 中仍被继承 `agentPreset: 'ceo'` 污染（且 `roleStatusMap` 漏 `cwd` 隔离） |
| [BUG-599](BUG-599-turn-tail-ignores-dsh-deliverables-turn-data-for-compact-dedup.md) | 已修 | 2026-12-07 | BUG-599：`CompanyTurnTailCard` 未感知 DSH 0.2.2 `turn.data.get('deliverables')`，原生交付卡同回合渲染时未切换紧凑去重态 |
| [BUG-598](BUG-598-huddle-ribbon-hides-blocked-on-delivered-and-delegation-ignores-live-projections.md) | 已修 | 2026-12-07 | BUG-598：`HuddleRibbon` 在 `stage === 'delivered'` 吞掉后续遇阻/待批丝带，且委派读模型忽略实时 `projectionsBySession` |
| [BUG-597](BUG-597-attention-observers-shadowed-by-upstream-fifo-waterfall.md) | 已修 | 2026-12-07 | BUG-597：`attention-observers.ts` 挂在 `remote.$on` FIFO 瀑布下游被 `ui-approval` / `ui-user-questions` 短路，HQ 跨工作区待批横幅与实时待办流失效 |
| [BUG-596](BUG-596-attention-shortcut-and-header-badge-ignore-live-desk-scroll.md) | 已修 | 2026-12-07 | BUG-596：`Alt+Shift+2`（「打开待办收件箱」）与顶栏待办角标点击在 `LiveMatterDesk` 中忽略 `'attention'` 定位，滚动位置原地不动 |
| [BUG-595](BUG-595-workshop-and-role-profile-drop-workspace-id-and-guard.md) | 已修 | 2026-12-07 | BUG-595：`HqCultivationWorkshop` 与 `RoleProfileTab` 调用 `startRoleSession` 丢弃 `workspaceId`，且 `RoleProfileTab` 缺少零工作区守卫 |
| [BUG-594](BUG-594-strategy-button-opens-hq-with-strategy-panel-offscreen.md) | 已修 | 2026-12-07 | BUG-594：点击聊天输入框「策略：自动」跳到 HQ「底牌与规矩」顶部，目标「项目策略」区被压在首屏视口之外 |
| [BUG-593](BUG-593-guide-tab-leaks-zombie-tab-and-hijacks-standard-session.md) | 已修 | 2026-12-07 | BUG-593：DSH 0.2.2 下 `CompanyGuideHub` 切回已打开页签遗留僵尸「开始」页签，且无条件劫持 `standard` 会话原生指南页 |
| [BUG-592](BUG-592-legacy-chinese-company-md-unreadable-in-hq-and-identity.md) | 已修 | 2026-12-07 | BUG-592：旧版中文键 `.dsh-company/kb/company.md` 无法解析，导致 HQ 误报「暂未读到公司底牌文件」且 Day 0 建账引导失效 |
| [BUG-591](BUG-591-cultivation-source-path-clipped-unreadable.md) | 已修 | 2026-12-07 | BUG-591：培养收件箱（`CultivationInbox`）出处路径在 390px 与 1440px 下均被向左截断成不可读残片（`nd`） |
| [BUG-590](BUG-590-turn-tail-card-crushed-to-single-char-column-in-narrow-split.md) | 已修 | 2026-12-07 | BUG-590：窄分栏子会话中 `CompanyTurnTailCard` 被挤压成一字一行竖排乱码 |
| [BUG-589](BUG-589-narrow-dock-tab-strip-clips-wide-active-tab-left.md) | 已修 | 2026-12-07 | BUG-589：窄分栏右栏下 `dock-tab-strip-in-view`（`BUG-569`）把宽于滚动条的活动页签向左裁切到视口之外 |
| [BUG-588](BUG-588-header-role-label-vanishes-when-right-sidebar-opens.md) | 已修 | 2026-12-07 | BUG-588：1440px 桌面端打开右栏后，会话顶栏高管角色标识（`CuratedPresetHeaderLabel`）整块消失 |
| [BUG-587](BUG-587-global-wk-role-css-leaks-into-standard-split-sessions.md) | 已修 | 2026-12-07 | BUG-587：`:root[data-wk-role]` 全局 CSS 遮蔽泄漏到并排分栏中的非公司 `standard` 会话，隐藏其 ContextMeter 与思考力度标签 |
| [BUG-586](BUG-586-legacy-bug571-settings-css-collides-with-022-grid.md) | 已修 | 2026-12-07 | BUG-586：遗留 `BUG-571` `@media (max-width: 480px)` 样式与 DSH 0.2.2 重写的 CSS Grid 设置弹窗冲突 |
| [BUG-585](BUG-585-external-subagent-exposes-broken-push-door-action.md) | 已修 | 2026-12-07 | BUG-585：`LiveMatterDesk` 与 `DelegationFlowPanel` 为 `mode: 'external'` 子代理暴露可点击推门入口（打开报错空窗） |
| [BUG-584](BUG-584-delegation-flow-mislabels-subagent-roles-as-ceo.md) | 已修 | 2026-12-07 | BUG-584：DSH 0.2.2 下 `DelegationFlowPanel`（「委派流程」）把 CMO / VP-Eng 子代理错误标为「CEO · 首席执行官」 |
| [BUG-583](BUG-583-stale-huddle-ribbon-and-live-desk-timer-on-interrupted-session.md) | 已修 | 2026-12-07 | BUG-583：已中断/空闲会话上 `HuddleRibbon` 与 `LiveMatterDesk` 永久显示「1 位高管推进中」与暴走计时器（2268:12） |
| [BUG-582](BUG-582-strategy-button-and-team-data-miss-byid-projection-values.md) | 已修 | 2026-12-07 | BUG-582：DSH 0.2.2 下 `StrategyButton`、`useCompanyData` 与 `TasksPanel` 遗漏 `byId[id].projectionValues` 回退 |
| [BUG-581](BUG-581-sidebar-role-badge-and-session-chrome-missing-for-unopened-sessions.md) | 已修 | 2026-12-07 | BUG-581：DSH 0.2.2 下未打开会话在侧栏丢失角色徽标、阶段信号、悬停脉搏与「在总部查看进展」菜单项 |
| [BUG-580](BUG-580-live-e2e-chat-tab-selector-and-isolation-browser-env.md) | 已修 | 2026-12-07 | BUG-580：真浏览器审批/人机 E2E 车道仍等待已消失的 Chat 标签页致超时，且 isolation-matrix 泄漏 env.sh 的 DSH_COMPANY_BROWSER=on |
| [BUG-579](BUG-579-cultivation-board-stale-021-teammate-copy.md) | 已修 | 2026-12-07 | BUG-579：培养页签 CultivationBoard 双语文案 boardHowTeammate 仍宣传已退役 0.2.1「临时成员继承 CEO 组合」限制 |
| [BUG-578](BUG-578-packaging-node-version-and-retired-ui-docs-drift.md) | 已修 | 2026-12-07 | BUG-578：包声明与分发手册未完全对齐 vendor/dsh 0.2.2 规范（缺 Node >=24.9.0、cordis 4.1.0、publint url 与残留已退役 Team 名册/旧页签指引） |
| [BUG-577](BUG-577-fresh-clone-ci-installs-stale-dsh-021-rc5.md) | 已修 | 2026-12-07 | BUG-577：fresh-clone.yml install-channel 仍安装 @deepseek-ai/dsh@0.2.1-rc.5，与 0.12.0 engines.dsh 冲突致 CI 必红 |
| [BUG-576](BUG-576-async-apply-fiber-inertia-breaks-storage-domain-ledger.md) | 已修 | 2026-12-07 | BUG-576：async apply() 下 presented-domain 与 localized-command 误将 Cordis LOADING 期 fiber.inertia 当成卸载态，致 storageDomain 账本每次启动均静默回退本地文件 |
| [BUG-575](BUG-575-pnpm-window-foreground-task-killed-on-agent-turn-or-restart.md) | 已修 | 2026-12-06 | BUG-575：pnpm window 前台常驻依赖 agent 后台任务保活，任务回收/服务重启后观察窗立即死亡 |
| [BUG-574](BUG-574-turn-diff-attributes-concurrent-session-edits.md) | 已修 | 2026-12-05 | BUG-574：一轮对话的「已编辑 N 个文件」把并发会话/父仓库里别人的改动算进本轮 |
| [BUG-573](BUG-573-archiving-open-session-clears-workspace-context-and-loses-pin.md) | 已修 | 2026-12-05 | BUG-573：归档当前打开的会话后主区被踢回「选择工作区」，与侧栏矛盾；撤销不恢复选中且丢失置顶 |
| [BUG-572](BUG-572-new-session-button-drops-composer-focus-and-typing.md) | 已修 | 2026-12-05 | BUG-572：点「新会话」后输入框不获焦，随后键入被静默丢弃 |
| [BUG-571](BUG-571-settings-dialog-content-column-crushed-at-390px.md) | 已修 | 2026-12-05 | BUG-571：390px 下设置弹窗两栏不塌，正文列只剩 154px，权限/语言/字号一字一行 |
| [BUG-570](BUG-570-sidebar-tree-and-search-unreachable-by-keyboard.md) | 已修 | 2026-12-05 | BUG-570：侧栏工作区/会话树与搜索结果完全不可键盘操作，纯键盘用户无法切换会话 |
| [BUG-569](BUG-569-right-panel-active-tab-clipped-when-narrowed.md) | 已修 | 2026-12-05 | BUG-569：右栏收窄后活动页签被裁出可视区且不自动滚入，当前页签不可识别、关闭 X 不可点 |
| [BUG-568](BUG-568-deliverables-index-marks-all-legacy-meta-as-broken.md) | 已修 | 2026-12-05 | BUG-568：档案室与 HQ 台账把 62/62 份成品全标成「元信息异常 / 未分型 / 未填写摘要」，真实 meta 内容被整盘判坏 |
| [BUG-567](BUG-567-hq-starter-scenario-silently-overwrites-unsent-draft.md) | 已修 | 2026-12-05 | BUG-567：HQ「试用此场景」静默覆盖当前会话里未发送的草稿，无确认、无回执、无撤销 |
| [BUG-566](BUG-566-hq-starter-scenario-zero-workspace-closes-hq.md) | 已修 | 2026-12-05 | BUG-566：零工作区时 HQ「试用此场景」先关总部再报错，首屏示范入口把用户丢回空白起手页 |
| [BUG-565](BUG-565-hq-open-role-profile-with-zero-sessions-kicks-user-silently.md) | 已修 | 2026-12-05 | BUG-565：零会话时在 HQ 点击「查看档案」或零工作区点「以此角色开会」直接踢出总部并静默吞错 |
| [BUG-564](BUG-564-strategy-panel-retains-failed-wiki-draft-after-reset.md) | 已修 | 2026-12-05 | BUG-564：`StrategyPanel` 在原 `wiki` 为 `null` 且保存失败后点「恢复自动」，输入框仍滞留失败草稿 |
| [BUG-563](BUG-563-archived-parent-subagents-and-cross-ws-live-pending-leak.md) | 已修 | 2026-12-05 | BUG-563：已归档父会话下的子代理与异盘工作区实时待办泄漏进 HQ 总览、待办页签与顶栏角标 |
| [BUG-562](BUG-562-cultivation-compose-drops-turn-on-submit-persisting-last-turn.md) | 已修 | 2026-12-05 | BUG-562：`CultivationCompose` 提交时丢失 `context.ref.turn`，消息级培养预览第 N 轮却把最后一轮落盘 |
| [BUG-561](BUG-561-chat-cards-overflow-on-unbreakable-strings-390px.md) | 已修 | 2026-12-05 | BUG-561：`390px` 窄屏下对话流团队/委派/双签/命令卡长连续串撑破边界并把状态 Tag 与「收起」挤出屏幕 |
| [BUG-560](BUG-560-segmented-control-indicator-desyncs-in-narrow-panes-and-hq.md) | 已修 | 2026-12-05 | BUG-560：窄右栏、浮窗及 `390px` HQ 下 `SegmentedControl` 选中滑块错位高亮错误页签 |
| [BUG-559](BUG-559-hub-bar-collapses-vertically-and-intercepts-tab-clicks.md) | 已修 | 2026-12-05 | BUG-559：`.wk-hub-bar` 在面板内容较多时被纵向压扁至 `14–18px`，与 `.wk-hub-body` 重叠并拦截「台账」等二级页签点击 |
| [BUG-558](BUG-558-collect-non-company-excludes-company-parent-subagents.md) | 已修 | 2026-12-05 | BUG-558：`collectNonCompanySessionIds` 误排除公司父会话下的 `origin: 'subagent'` 子代理，导致其待办从全站面板隐身 |
| [BUG-557](BUG-557-pending-questions-ignores-turn-end-leaving-aborted-asks-stuck.md) | 已修 | 2026-12-05 | BUG-557：`pendingQuestions` 未处理 `turn/end`，中断或异常结束的 `ask_user_question` 永久滞留在待办列表 |
| [BUG-556](BUG-556-split-preset-clobbers-active-tab-when-rightbar-narrow-or-full.md) | 已修 | 2026-12-05 | BUG-556：右栏宽度低于分栏阈值（如 `1024×800`）或已双栏时点「督战分屏 / 审稿分屏」反将当前页签顶掉 |
| [BUG-555](BUG-555-delegation-flow-and-dag-misidentify-teammates-as-ceo.md) | 已修 | 2026-12-05 | BUG-555：`DelegationFlowPanel` 与 `DagTab.inspectAssignee` 把 `spawn_teammate` 子会话误标为 `CEO` + 原始提示词前缀，并把 CEO 任务下钻错路由至 CMO |
| [BUG-554](BUG-554-blank-session-slash-command-executes-with-zero-ui-feedback.md) | 已修 | 2026-12-05 | BUG-554：空白会话提交斜杠命令后清空输入框并在 Host 执行，但界面零回执静默吞结果 |
| [BUG-553](BUG-553-cultivation-adopted-stuck-loading-on-records-problem.md) | 已修 | 2026-12-05 | BUG-553：`CultivationAdopted` 在 `recordsProblem !== null` 时永久卡死在「正在读取已采纳的方法…」 |
| [BUG-552](BUG-552-deliverables-audit-leaks-chinese-errors-in-en.md) | 已修 | 2026-12-05 | BUG-552：英文模式下 `/deliverables audit` 校验与写盘错误仍吐出硬编码中文且中文正则漏判写败 |
| [BUG-551](BUG-551-instance-guard-banner-low-contrast-and-header-overlap.md) | 已修 | 2026-12-05 | BUG-551：多实例告警横幅（`#dsh-instance-guard-banner`）浅色模式对比度仅 `2.75:1` 且物理遮挡侧栏开关与品牌栏 |
| [BUG-550](BUG-550-motion-command-dock-traps-focus-after-insert.md) | 已修 | 2026-12-05 | BUG-550：「交付前检查」插入斜杠命令后焦点锁死在菜单按钮，连续键入的 slug 全被吞且按 Enter 复开菜单 |
| [BUG-549](BUG-549-at-role-autocomplete-leaks-into-standard-sessions.md) | 已修 | 2026-12-05 | BUG-549：非公司 `standard` 会话输入 `@` 仍泄漏「公司角色」补全菜单 |
| [BUG-548](BUG-548-company-resources-failure-message-freezes-locale.md) | 已修 | 2026-12-05 | BUG-548：`company-motion://` / `company-role://` 资源失败态冻结旧语言报错文案，活体切换 `zh ↔ en` 不更新 |
| [BUG-547](BUG-547-hq-open-role-profile-and-unscoped-role-resource-cross-workspace-mismatch.md) | 已修 | 2026-12-05 | BUG-547：多工作区 / `standard` 会话下 HQ「查看档案」与无作用域 `company-role://` 跨盘错配 |
| [BUG-546](BUG-546-motion-dossier-catalog-ledger-slug-prefix-mismatch.md) | 已修 | 2026-12-05 | BUG-546：动议卷宗（`company-motion://`）在目录与台账间按裸字符串错配，导致从台账/档案打开丢失草稿、终稿并使检查命令失败 |
| [BUG-545](BUG-545-hq-cultivation-blank-composer-crushes-trigger-menu.md) | 已修 | 2026-12-05 | BUG-545：HQ 培养工坊新建空白会话输入框吸顶折叠，`/` 与 `@` 补全菜单被压成 `10px` 不可用 |
| [BUG-544](BUG-544-role-profile-cultivate-drops-cultivation-role.md) | 已修 | 2026-12-05 | BUG-544：高管档案页点击「培养此角色」丢失 `cultivationRole` 仍停留在 CEO 工坊 |
| [BUG-543](BUG-543-json-ledger-null-dereference-crashes-req-check-and-bypasses-prd-gate.md) | 已修 | 2026-12-05 | BUG-543：`jsonLedgerDefinitions` 缺少 `null`/非对象守卫导致 `/req check` 崩溃并静默绕过 `prd-gate` 全部交付闸门 |
| [BUG-542](BUG-542-cultivation-revoke-orphan-deletes-method-despite-write-gate.md) | 已修 | 2026-12-05 | BUG-542：`removeMethod` 绕过 `assertCompanyWritesAllowed()`，租约被接管后 `/cultivation revoke --orphan` 报停写错却已删空磁盘方法目录 |
| [BUG-541](BUG-541-subagent-cultivate-action-loses-context-with-false-success-toast.md) | 已修 | 2026-12-05 | BUG-541：子会话（或非主会话）消息点击「培养方法」丢失 `sessionId` 与角色、弹假绿成功提示并静默丢弃上下文 |
| [BUG-540](BUG-540-cross-session-subagent-attention-click-throws-unknown-session.md) | 已修 | 2026-12-05 | BUG-540：点击 `AttentionTab` 或 `CompanyHqPage` 跨会话子代理待办抛出 `sessions.retain: unknown session <childId>` |
| [BUG-539](BUG-539-human-loop-e2e-phase3-false-green-and-stale-journal.md) | 已修 | 2026-12-05 | BUG-539：`checks/lanes/human-loop-e2e.entry.mjs` Phase 3 存在 `turn/end >= 3` 差一假绿、未清旧产物与缺失弹窗关闭 |
| [BUG-538](BUG-538-attention-e2e-broken-selector-for-opshub-tab.md) | 已修 | 2026-12-05 | BUG-538：`checks/lanes/attention-e2e.entry.mjs` 仍按旧版顶层 `button` 查找「待办」，在现行 `OpsHubTab`（`作战室` + `role="tab"`）下必超时失败 |
| [BUG-537](BUG-537-startweb-defaults-to-web-profile-breaking-four-lanes.md) | 已修 | 2026-12-05 | BUG-537：`startWeb()` 默认使用 `web` profile 而非 `company`，导致 4 条 E2E/探针车道在干净 `company` home 上全部失败 |
| [BUG-536](BUG-536-compliance-guards-bypassed-via-symlinks.md) | 已修 | 2026-12-05 | BUG-536：`compliance-guards` `parseDeliverableTarget` 未解引用 symlink，非 CEO 可通过软链绕过 `final.md`、禁止代笔与 MRD 先行守卫 |
| [BUG-535](BUG-535-subagent-mainview-blacks-out-workspace-attention.md) | 已修 | 2026-12-05 | BUG-535：主视图切入任意 subagent 会话时，工作区全局待办全灭（`cwd: undefined` 与非法子会话地址请求） |
| [BUG-534](BUG-534-hq-workshop-stale-key-catch-wipes-error-and-aborts-create.md) | 已修 | 2026-12-05 | BUG-534：`HqCultivationWorkshop` 失效缓存恢复分支清空 `localStorage` 后未置 `setStartedSession`，重渲染抹除报错并中止新建 |
| [BUG-533](BUG-533-hq-workshop-calls-session-rename-unbound.md) | 已修 | 2026-12-05 | BUG-533：`HqCultivationWorkshop` 脱靶调用 `Session.prototype.rename`，真实 DSH 下所有工坊会话重命名静默失败 |
| [BUG-532](BUG-532-startup-settings-pollutes-non-company-and-subdir-paths.md) | 已修 | 2026-12-05 | BUG-532：`registerStartupSettings` 在任意非公司目录或工作区子目录下静默创建 `.dsh-company/startup-options.json` |
| [BUG-531](BUG-531-ui-scene-slash-check-fails-on-unhydrated-unnamed-session.md) | 已修 | 2026-12-05 | BUG-531：`ui-scene.entry.mjs --isolated --slash-check` 确定性在 Step 1 失败（`no element containing REQ-001`） |
| [BUG-530](BUG-530-deliverables-audit-rejects-macos-symlink-aliased-paths.md) | 已修 | 2026-12-05 | BUG-530：`/deliverables audit`（`auditRelPath`）在 macOS symlink 别名工作区路径下双向误拒合法交付物路径 |
| [BUG-529](BUG-529-runtime-guard-write-gate-and-verdict-hash-datablocked-bypass.md) | 已修 | 2026-12-05 | BUG-529：`runtime-guard` 在 `bundle.json` 损坏/不安全工作区时未锁 `write-gate`，且 `quality_loop_verdict_hash` 绕过 `dataBlocked` 写盘 |
| [BUG-528](BUG-528-prd-gate-bypassed-via-workspace-dir-symlink.md) | 已修 | 2026-12-05 | BUG-528：`prd-gate` 仅作词法路径匹配，可被工作区内目录 symlink 绕过并由 `tool-present` 正常记入账本 |
| [BUG-527](BUG-527-working-directory-cd-bypasses-workspace-fence-and-guards.md) | 已修 | 2026-12-05 | BUG-527：`working_directory`（`cd`）完全绕过 `workspace-fence` 与 `compliance-guards` 并撕裂 `present` 账本归属 |
| [BUG-526](BUG-526-projections-fail-to-skip-fork-inherited-event-count.md) | 已修 | 2026-12-05 | BUG-526：`companySessionPulse` 与 `delegationTerminal` 未跳过 fork 会话 `inheritedEventCount` 前缀，导致新分叉子会话永久卡死 `pendingSignoffs` / `activeDelegations` |
| [BUG-525](BUG-525-pulse-turn-end-clears-bg-workflow-leaking-children.md) | 已修 | 2026-12-05 | BUG-525：`companySessionPulse` 在 `turn/end` 清空 `wf:*`，导致后台 `workflow` 的 worker 永久泄漏 `child:*` 并虚增 `delegationCount` |
| [BUG-524](BUG-524-pulse-spawn-teammate-ignores-member-target.md) | 已修 | 2026-12-05 | BUG-524：`companySessionPulse` 读取 `spawn_teammate` `tool/result` 中不存在的 `member.id`，导致活跃 teammate 在 `activeDelegations` 中归零失踪 |
| [BUG-523](BUG-523-preset-switch-freezes-guards-tool-diet-and-prompt-hooks.md) | 已修 | 2026-12-05 | BUG-523：空会话实时切换 preset（`agentPresets.select` / `recompose`）导致 `compliance-guards`、`tool-diet`、`team-seat-guard` 与提示/委派工具冻结在创建期预设 |
| [BUG-522](BUG-522-role-profile-tab-ledger-filter-misses-role-short-abbreviations-and-zh-labels.md) | 已修 | 2026-12-04 | BUG-522：`RoleProfileTab` 按紧凑 roleId 过滤 `motion-ledger.md` 时忽略 `VPE`/`VPS` 缩写与中文角色名，丢失近期动议 |
| [BUG-521](BUG-521-vp-eng-tech-feasibility-skill-hardcodes-stale-8-person-no-ops-headcount.md) | 已修 | 2026-12-04 | BUG-521：`vp-eng` 技能 `tech-feasibility-review` 硬编码过时的「8 人团队、无专职运维」，与 16 人 + 2 SRE 的 `CHARTER.md`/`org.md` 自相矛盾 |
| [BUG-520](BUG-520-quality-loop-and-producer-skills-require-bash-commands-without-tool-bash.md) | 已修 | 2026-12-04 | BUG-520：`quality-loop` 与 `quality-loop-producer` 技能仍命令运行 `node ... verdict-hash.mjs` 与 shell 动态测试，但全公司 preset 已摘除 `tool-bash`（`BUG-428`） |
| [BUG-519](BUG-519-company-handbook-agents-md-instructs-writing-type-instead-of-product-type-in-meta.md) | 已修 | 2026-12-04 | BUG-519：公司手册 `content/AGENTS.md` 教所有成员在 `meta.md` 写 `type` 而非 `productType`，直接破坏编目与 `/req check` |
| [BUG-518](BUG-518-sidebar-identity-pick-target-cross-workspace-brand-and-stale-document-title.md) | 已修 | 2026-12-04 | BUG-518：`registerSidebarIdentity` 跨工作区错抓首会话品牌且 `registerTitle` 在切离会话后滞留旧 `document.title` |
| [BUG-517](BUG-517-deliverables-tab-retains-stale-active-or-archive-filter-across-session-switches.md) | 已修 | 2026-12-04 | BUG-517：`DeliverablesTab` 切换会话/工作区时不重置 `filter`，且 `activeFilter` 遗漏 `active`/`archive` 自动恢复 |
| [BUG-516](BUG-516-signoff-composer-resets-submit-lock-on-answer-ref-and-lacks-scroll-width-bounds.md) | 已修 | 2026-12-04 | BUG-516：`SignoffComposerCard` 因 `matched.answer` 引用变化重置提交锁，且缺失宽度与滚动限高容器 |
| [BUG-515](BUG-515-team-tool-card-reads-wrong-arg-for-interrupt-and-misses-task-actions.md) | 已修 | 2026-12-04 | BUG-515：`TeamToolCard` 的 `interrupt_agent` 误读 `args.name` 而非真实参数 `args.target`，且 `team_task_update` 漏译 `release`/`edit`/`set_dependencies` |
| [BUG-514](BUG-514-localized-command-and-signoff-tool-non-atomic-reregister-throws-inactive-effect.md) | 已修 | 2026-12-04 | BUG-514：`registerLocalizedCommand` 与 `signoff-tool` 非原子 `dispose(); register()` 产生能力真空窗口且在 `UNLOADING` 期抛 `INACTIVE_EFFECT` |
| [BUG-513](BUG-513-req-check-ignores-unsafe-symlink-docs-and-leaks-chinese-root-errors.md) | 已修 | 2026-12-04 | BUG-513：`/req check` 对 symlink/目录型 `meta.md` 与需求草稿静默跳过（回退默认 `productType`/层规则）且 `ensureCompanyRoot` 在英文下泄漏中文 |
| [BUG-512](BUG-512-delivery-command-collapses-unsafe-paths-into-missing-and-hardcodes-english-unsafe-msg.md) | 已修 | 2026-12-04 | BUG-512：`/delivery check` 把不安全的 symlink/越界文件折算为 `missing`，绕过 `validateDeliveryRules` 不安全路径拒绝并硬编码英文报错 |
| [BUG-511](BUG-511-settings-command-leaks-chinese-errors-misreports-unsafe-and-lies-on-placeholder-wiki.md) | 已修 | 2026-12-04 | BUG-511：`/company-settings` 英文写失败泄漏中文、将 `unsafe` 误报为损坏，且 `set wiki <path>` 占位符回执撒谎 |
| [BUG-510](BUG-510-five-slash-commands-omit-blocked-reason-en-leaking-chinese-in-en-mode.md) | 已修 | 2026-12-04 | BUG-510：五个斜杠命令未接收 `blockedReasonEn`，英文模式下 `dataBlocked` 回执泄漏中文锁/故障原因 |
| [BUG-509](BUG-509-resolve-event-workspace-drops-presented-events-from-subdirectories.md) | 已修 | 2026-12-04 | BUG-509：`resolveEventWorkspace` 在 `session.header.cwd` 指向公司盘子目录时静默丢弃 `deliverables/presented` 事件 |
| [BUG-508](BUG-508-sync-secondary-workspace-writes-into-corrupt-or-unsupported-bundle.md) | 已修 | 2026-12-04 | BUG-508：`syncSecondaryCompanyWorkspace` 在次工作区 `bundle.json` 为 `corrupt` 或高版本 `unsupported` 时仍执行回填与写入 |
| [BUG-507](BUG-507-bootstrap-exists-sync-bypasses-symlink-checks-and-plan-role-backfill-crashes-on-dir.md) | 已修 | 2026-12-04 | BUG-507：`bootstrap` 的 `planBootstrap` 用 `existsSync` 规划导致文件/外部 symlink 冒充目录或种子，`planRoleBackfill` 遇目录占坑抛未捕获 `EISDIR` 并读出外部 symlink |
| [BUG-506](BUG-506-prd-check-leaks-chinese-errors-and-truncates-acceptance-on-blank-lines.md) | 已修 | 2026-12-04 | BUG-506：`prd-check` 在英文模式下硬编码泄漏中文报错，且 `- acceptance:` 下空行直接截断全部 AC 判据 |
| [BUG-505](BUG-505-requirements-check-meta-layers-silently-ignores-malformed-scalar-and-falls-back.md) | 已修 | 2026-12-04 | BUG-505：`requirements-check` 对坏语法或空的 `layers:` 静默吞错并回退到 `DEFAULT_LAYERS` |
| [BUG-504](BUG-504-requirements-check-table-rows-registers-upstream-ids-as-vv-definitions.md) | 已修 | 2026-12-04 | BUG-504：`requirements-check` `tableRowDefinitions` 在 `V&V` 表中按行扫描任意 `ID_PATTERN`，将追踪表里的上游编号误注册成重复定义 |
| [BUG-503](BUG-503-markdown-shape-drops-trailing-content-after-multiline-inline-comment-close.md) | 已修 | 2026-12-04 | BUG-503：`markdown-shape-core` 在跨行内联 HTML 注释闭合行上吞掉 `-->` 之后的全部结构正文 |
| [BUG-502](BUG-502-deliverables-catalog-parse-meta-ignores-fences-and-html-comments.md) | 已修 | 2026-12-04 | BUG-502：`deliverables-catalog` 的 `parseMeta` 未过 `structuralLines`，受围栏代码块与 HTML 注释里的示例字段污染（与 `BUG-381` 分叉） |
| [BUG-501](BUG-501-subagent-retry-leaks-previous-attempt-output-on-error-and-miscounts-failed-start.md) | 已修 | 2026-12-04 | BUG-501：`subagent-retry` 第 2 次重试抛非取消异常时泄漏第 1 次尝试的 `stopReason`/`output`，且把失败的 `startActivation` 计作已尝试次数 |
| [BUG-500](BUG-500-collect-session-turns-ignores-numeric-event-time-on-real-v4-events.md) | 已修 | 2026-12-04 | BUG-500：`collectSessionTurns` 仅认 `typeof event.time === 'string'`，丢弃真实 DSH v4 数值时间戳 `at` |
| [BUG-499](BUG-499-read-deliverable-context-emits-empty-title-corrupting-saved-contexts.md) | 已修 | 2026-12-04 | BUG-499：`readDeliverableContext` 在缺 `slug` 且 `ref.label` 仅为空白时写入空 `title: ""`，导致培养记录落盘即损坏（`contextProblem: 'corrupt'`） |
| [BUG-498](BUG-498-read-session-context-leaks-observe-session-lease-pinning-cold-sessions.md) | 已修 | 2026-12-04 | BUG-498：`readSessionContext` 泄漏 `query.observeSession` 观察租约（未 dispose），将冷会话事件全量永久钉在宿主内存中 |
| [BUG-497](BUG-497-cultivation-uncaught-unsafe-company-path-error-and-symlink-blind-reads.md) | 已修 | 2026-12-04 | BUG-497：`cultivation` 对 `.dsh-company` 符号链接抛出未捕获的 `UnsafeCompanyPathError` 崩溃，且只读列表绕过 `.dsh-company` 符号链接检查 |
| [BUG-496](BUG-496-worker-researcher-preset-mentions-unmounted-session-search.md) | 已修 | 2026-12-04 | BUG-496：`worker-researcher` preset 系统提示仍引用已卸掉的 `session_search` 能力 |
| [BUG-495](BUG-495-prd-check-rejects-gfm-aligned-table-separator-lines.md) | 已修 | 2026-12-04 | BUG-495：`prd-check` 的 `parsePrdSlices` 拒绝标准带对齐冒号的 Markdown 表格分隔行（`\|:---\|` / `\|:---:\|`） |
| [BUG-494](BUG-494-prd-gate-omits-product-type-and-rules-options-from-check-req.md) | 已修 | 2026-12-04 | BUG-494：`prd-gate` 调用 `checkReq` 时未传入产品类型规则选项，导致 `present` 门禁放行 `/req check` 会拒绝的非法 `productType` 与越权需求层 |
| [BUG-493](BUG-493-company-session-pulse-orphan-workflow-blocks-subagents-and-misses-teammate-active-tracking.md) | 已修 | 2026-12-04 | BUG-493：`company-session-pulse` 孤儿后台 `wf:*` 永久锁死子代理跟踪且 `spawn_teammate` 结束后即丢失活跃计数 |
| [BUG-492](BUG-492-requirements-check-trailing-non-req-heading-bleeds-into-last-definition.md) | 已修 | 2026-12-04 | BUG-492：`requirements-check` 将末尾非需求小节（如 `## Open items`）吞入最后一个 `REQ`/`IF` 定义导致字段覆盖与虚假编号错误 |
| [BUG-491](BUG-491-requirements-check-tc-scope-breaks-transitive-and-adjacent-coverage.md) | 已修 | 2026-12-04 | BUG-491：`requirements-check` 在含 `TC` 时将上游 `MR`/`REQ`/`IF` 全部要求被 `TC` 直接覆盖，且绕过 `downstreamLayer` 相邻层覆盖检查 |
| [BUG-490](BUG-490-has-active-company-session-allows-presetless-and-picker-retry-loses-focus.md) | 已修 | 2026-12-04 | BUG-490：`hasActiveCompanySession` 放行未就绪/无 preset 会话致培养意图仍孤立滞留，且报错重试按钮破环 `Escape` 焦点还原 |
| [BUG-489](BUG-489-motion-dossier-retains-stale-check-state-across-address-switches.md) | 已修 | 2026-12-04 | BUG-489：`MotionDossierTab`（`keepMounted: true`）切换动议 `address` 不重置检查状态且缺卸载/代数竞态保护 |
| [BUG-488](BUG-488-session-pulse-outline-tag-loses-css-specificity-causing-low-contrast.md) | 已修 | 2026-12-04 | BUG-488：`.wk-session-pulse-tag-outline` CSS 优先级低于 `Tag.module.css` 的 `.tag[data-tone='outline']`，浅色主题下悬停卡片对比度不达标（`~3.76:1`） |
| [BUG-487](BUG-487-hq-cultivation-chat-breaks-embedded-conversation-sticky-composer.md) | 已修 | 2026-12-04 | BUG-487：`.wk-hq-cultivation-chat` 缺有限高度 flex 容器布局，破坏内嵌 `ConversationContent` 输入框吸底与视口高度变量 |
| [BUG-486](BUG-486-subagent-aside-hardcodes-continuable-mode-and-root-parent.md) | 已修 | 2026-12-04 | BUG-486：`openSubagentAside` 与 `openMemberAside` 硬编码 `mode: 'continuable'` 和 `parent = leadOf`，破坏 `one-shot` 只读保护及嵌套子代理路由 |
| [BUG-485](BUG-485-cultivation-compose-drops-clicked-message-context-when-over-8-sessions.md) | 已修 | 2026-12-04 | BUG-485：`CultivationCompose` 因 `(result.capped ?? 0) === 0` 门控在工作区超过 8 个非空会话时静默丢弃点中的 `messageId` 上下文 |
| [BUG-484](BUG-484-hq-cultivation-cancel-mid-create-skips-rename-leaving-unnamed-session.md) | 已修 | 2026-12-04 | BUG-484：`CompanyHqPage` 缺 `keepAliveVisited` 且 `ISessions` 无 `rename` 方法，取消或切页签中断 `sessions.create` 会跳过命名并产生永久 `"未命名"` 孤儿会话 |
| [BUG-483](BUG-483-base-hub-inject-overwrites-reactive-slot-t-breaking-live-locale-switch.md) | 已修 | 2026-12-04 | BUG-483：`baseHubInject` 用引用恒定的 `ctx.locale.bind` 覆盖槽位 `t`，导致右栏 `ArchiveHubTab` / `DeliverablesTab` 热切语言失灵 |
| [BUG-482](BUG-482-open-context-session-leaves-hq-open-and-workshop-persists-cancelled-session.md) | 已修 | 2026-12-04 | BUG-482：`openContext(session)` 未收起 HQ 遮罩且 `HqCultivationWorkshop` 取消竞态会在返回前把废弃会话写入 `localStorage` |
| [BUG-481](BUG-481-cultivation-blocks-all-secondary-company-workspaces-via-boot-root-check.md) | 已修 | 2026-12-04 | BUG-481：`cultivation` `companyScopeOf` 强绑唯一启动主盘 `bootWorkspace`，次工作区 HQ 培养采纳/拒绝/提案全部被拒 |
| [BUG-480](BUG-480-cultivation-session-face-reads-frozen-header-preset-instead-of-composed-preset.md) | 已修 | 2026-12-04 | BUG-480：`cultivation` `sessionFaceOf` 读取冻结创建头 `header.agentPreset` 与 `header.cwd`，切预设或 `cd` 后角色与权限校验错乱 |
| [BUG-479](BUG-479-presented-domain-async-effect-throws-and-leaks-open-handle-on-reload.md) | 已修 | 2026-12-04 | BUG-479：`presented-domain` 在异步 `facility.open()` 后调用 `ctx.effect()`，重载期间会抛 `INACTIVE_EFFECT` 并泄漏未关闭的 Domain 句柄 |
| [BUG-478](BUG-478-audit-true-fails-to-clear-stale-dir-veto-on-archive.md) | 已修 | 2026-12-04 | BUG-478：`applyAuditToLedger(..., true)` 未清除旧 `dirVeto[dirName] = false`，成品归档后仍翻案退回 `未呈递` |
| [BUG-477](BUG-477-runtime-lease-loss-write-gate-bypass-and-catalog-write-false-success.md) | 已修 | 2026-12-04 | BUG-477：运行期失去 lease 后 `presented` 与 `/deliverables` 仍继续写盘、`!lease.acquired` 卸载错清全局停写锁，且 catalog 写败误报成功 |
| [BUG-476](BUG-476-compliance-guards-resolves-relative-paths-against-frozen-header-cwd.md) | 已修 | 2026-12-04 | BUG-476：`compliance-guards` 用冻结的 `session.header.cwd` 解析写路径，`cd` 切换目录后即可完全绕过所有交付物写守卫 |
| [BUG-475](BUG-475-workspace-doors-cold-hydration-misses-preset-projection-and-archived-sessions.md) | 已修 | 2026-12-04 | BUG-475：`workspace_doors` 冷水合漏读空白切 preset 的真实 `agentPreset` 投影，且永不排除已归档会话导致长期误报重复门 |
| [BUG-474](BUG-474-secondary-catalog-backfill-reads-deprecated-file-instead-of-v3-ledger.md) | 已修 | 2026-12-04 | BUG-474：`ensureSecondaryWorkspaceCatalog` 次盘补建目录时读旧工作区路径而非 v3 `presentedDomain` 账本，清空已有呈递标记 |
| [BUG-473](BUG-473-client-subagent-isolation-and-history-reads-nonexistent-parentSessionId.md) | 已修 | 2026-12-04 | BUG-473：`collectNonCompanySessionIds` 与 `subagentHistoryTargets` 读取不存在的 `byId[id].parentSessionId`（DSH 客户端真实字段为 `parentId`） |
| [BUG-472](BUG-472-sidebar-brand-name-wraps-and-overflows-top-bar-on-long-product-name.md) | 已修 | 2026-12-04 | BUG-472：侧栏品牌词标 `DreamTeamBrandName` 缺单行省略与溢出约束，长 `productName` 多行撑破顶栏（`top: -12px`, 高度 96px） |
| [BUG-471](BUG-471-secondary-workspaces-missing-startup-options-until-agent-run.md) | 已修 | 2026-12-04 | BUG-471：多工作区窗口下非启动盘缺少 `.dsh-company/startup-options.json` 预派生，冷切查看 HQ 策略显示无选项 |
| [BUG-470](BUG-470-standard-sessions-injected-with-company-handbook-startup-and-team-prompts.md) | 已修 | 2026-12-04 | BUG-470：`handbook`、`startup-prompt` 与 `delegation-contracts`/`seat` 仅排除 support 黑名单，导致非公司 `standard` 会话也被注入全套公司提示词 |
| [BUG-469](BUG-469-open-cultivation-emits-false-success-toast-and-leaks-orphan-intent.md) | 已修 | 2026-12-04 | BUG-469：`openCultivation` 在无有效公司主会话时仍发布孤立意图并弹成功 Toast，造成后续跨盘延迟误触 |
| [BUG-468](BUG-468-assistant-cultivate-ignores-clicked-message-id-and-loads-latest-turn.md) | 已修 | 2026-12-04 | BUG-468：消息级「纠正 / 沉淀方法」无视点击的具体 `messageId`，总是强行载入会话最后一轮 |
| [BUG-467](BUG-467-compliance-guards-case-sensitive-bypass-on-apfs.md) | 已修 | 2026-12-04 | BUG-467：`compliance-guards` 路径与文件名校验大小写敏感，在 macOS APFS 上可用 `FINAL.md`/`Drafts/MRD.md` 绕过闸门覆写实件 |
| [BUG-466](BUG-466-live-presented-events-ignored-for-secondary-workspaces.md) | 已修 | 2026-12-04 | BUG-466：`session/event` 监听的 `deliverables/presented` 实时写账本与索引重生成只对启动主盘生效，次工作区实时失效 |
| [BUG-465](BUG-465-slash-commands-target-boot-workspace-instead-of-session-cwd.md) | 已修 | 2026-12-04 | BUG-465：`/req`、`/prd`、`/delivery` 与 `/deliverables audit` 在非启动工作区会话运行仍静默读写启动工作区 |
| [BUG-464](BUG-464-company-ops-open-session-does-not-close-hq-overlay.md) | 已修 | 2026-12-04 | BUG-464：右栏 `OpsHub`（`company-ops`）点击跳转会话或成员未关闭 HQ 主面板覆盖层，导致用户以为跳转失效 |
| [BUG-463](BUG-463-team-with-event-tasks-drops-lead-owner-and-keeps-stale-owner-name.md) | 已修 | 2026-12-04 | BUG-463：`teamWithEventTasks` 在 `view === null` 时丢失 Lead 任务 `ownerName`，且改派给窗外新成员时保留前任名字 |
| [BUG-462](BUG-462-workspace-doors-misses-cold-sessions-and-preset-reselection.md) | 已修 | 2026-12-04 | BUG-462：`workspace_doors` 漏扫冷持久化会话与复用会话预设切换，且 `cwd` 未归一化导致漏报重复门 |
| [BUG-461](BUG-461-open-on-session-surface-swallows-async-errors-and-timeouts.md) | 已修 | 2026-12-04 | BUG-461：`openOnSessionSurface` 与 `openContext` 在等待右栏重挂载分支静默吞掉异步报错和超时并返回 `{ ok: true }` |
| [BUG-460](BUG-460-guide-entry-fails-to-replace-tab-or-respect-pane-and-compact-mode.md) | 已修 | 2026-12-04 | BUG-460：`sidebar.right.tab.guide.entry` 未走原窗格替换打开且无视紧凑模式描述折叠规则 |
| [BUG-459](BUG-459-workspace-fence-caches-wiki-root-forever-without-invalidation.md) | 已修 | 2026-12-04 | BUG-459：`workspace-fence` 进程级永久缓存 `wikiRootFor(cwd)`，修改 `startup.json` 的外部 wiki 后读新目录被拒直到重启 Host |
| [BUG-458](BUG-458-attention-history-treats-blank-session-cursor-minus-1-as-failure.md) | 已修 | 2026-12-04 | BUG-458：`attention-history` 把合法的 0 事件空白根会话（`past cursor -1`）当成读盘失败并触发红色误报警 |
| [BUG-457](BUG-457-presented-domain-and-merge-presented-drop-dir-veto-and-dir-slugs.md) | 已修 | 2026-12-04 | BUG-457：生产账本 `presented-domain.ts` 与 `mergePresented` 丢失 `dirVeto`、`dirSlugs` 及自定义 `meta.md` `slug:` |
| [BUG-456](BUG-456-company-session-pulse-leaks-background-workflow-children.md) | 已修 | 2026-12-04 | BUG-456：`companySessionPulse` 对后台 `workflow` 子代理永久泄漏 `child:<id>` 并双倍累计 `delegationCount` |
| [BUG-455](BUG-455-merged-attention-fails-to-recompute-on-live-preset-switch.md) | 已修 | 2026-12-04 | BUG-455：`createMergedAttentionObservable` 在实时会话切换为 `standard` 预设后漏调 `recompute()` 导致待办滞留 |
| [BUG-454](BUG-454-hq-cultivation-storage-key-ignores-viewer-role.md) | 已修 | 2026-12-04 | BUG-454：HQ 培养工坊缓存会话的 `localStorage` 键未区分 `viewerRole`，切换预设角色后重开仍连到旧高管的培养聊天 |
| [BUG-453](BUG-453-hq-cultivation-fires-rpcs-and-polling-against-fake-hq-none-id.md) | 已修 | 2026-12-04 | BUG-453：`HqCultivationWorkshop` 在无有效主会话时构造伪造 `'hq-none'` 并发起全套轮询与 RPC 请求 |
| [BUG-452](BUG-452-use-cultivation-panel-data-retains-stale-records-across-sessions.md) | 已修 | 2026-12-04 | BUG-452：`useCultivationPanelData` 切换主会话或工作区时不清空旧记录，跨盘误点可把 A 盘记录操作发往 B 盘 |
| [BUG-451](BUG-451-unkeyed-startup-store-leaks-across-sessions-and-workspaces.md) | 已修 | 2026-12-04 | BUG-451：单例 `StartupStore` 无会话/工作区隔离键，切盘切会话期间 `StrategyButton` 与 HQ `StrategyPanel` 串用旧策略与报错态 |
| [BUG-450](BUG-450-subagent-pending-questions-invisible-in-hq-and-attention.md) | 已修 | 2026-12-04 | BUG-450：子代理会话内挂起的 `ask_user_question` / 审批不会传播到主会话顶栏徽标、作战室待办或 HQ「待你拍板」 |
| [BUG-449](BUG-449-hq-cultivation-leaks-unnamed-root-session-in-sidebar.md) | 已修 | 2026-12-04 | BUG-449：HQ 培养工坊新建的内嵌培养对话会作为 `"未命名"` 顶级根会话暴露并污染左侧工作区边栏 |
| [BUG-448](BUG-448-user-text-chips-leak-into-standard-sessions.md) | 已修 | 2026-12-04 | BUG-448：`company-user-text` 未隔离非公司 `standard` 会话，普通对话中的 `@ceo` / `REQ-001` 仍被渲染为公司可点击芯片 |
| [BUG-447](BUG-447-manager-copy-pluralization-scope-and-a11y-gaps.md) | 已修 | 2026-12-04 | BUG-447：管理者文案与双语细节残留（英文单复数错、策略空态作用域写错、中文夹杂 `veto`/旧黑话、按钮无障碍名缺失） |
| [BUG-446](BUG-446-hq-leaks-standard-sessions-and-active-delegations-zero-immediately.md) | 已修 | 2026-12-04 | BUG-446：HQ 未过滤非公司 `standard` 会话（污染计数且可启动非公司培养会话）及 `activeDelegations` 异步派发后毫秒归零 |
| [BUG-445](BUG-445-non-ceo-role-identity-lost-on-stage-and-hq-menu-dead-end.md) | 已修 | 2026-12-04 | BUG-445：非 CEO 直聊进入推进/成品态后侧栏 `RoleBadge` 丢失角色身份，且空闲非 CEO 菜单「在总部查看进展」跳往 HQ 却被隐藏 |
| [BUG-444](BUG-444-multi-workspace-missing-deliverables-index-shows-false-error.md) | 已修 | 2026-12-04 | BUG-444：多工作区下非启动工作区缺 `kb/deliverables-index.json`，HQ「台账与成品」误报红字「成品目录暂不可读」 |
| [BUG-443](BUG-443-behavior-eval-corpus-contradicts-live-ceo-delegation-and-draft-rules.md) | 已修 | 2026-12-04 | BUG-443：行为评估语料 `ceo-no-ghostwriting-cmo*` 与 `ceo-product-def-two-piece*` 与现行 CEO 委派/文档规则矛盾致合规律必红 |
| [BUG-442](BUG-442-five-vp-presets-still-force-heavy-charter-journal-on-light-chat.md) | 已修 | 2026-12-04 | BUG-442：除 CEO 外其余 5 位高管 persona 仍强制每场直聊起手读 `CHARTER` + 3 篇日记并收尾写日记 |
| [BUG-441](BUG-441-narrow-composer-left-slot-overflow-and-height-mismatch.md) | 已修 | 2026-12-04 | BUG-441：`390px` 窄屏与窄分栏下输入框左槽 `.tools` 在敲 `/` 或推进态双控件时水平溢出卡片 |
| [BUG-440](BUG-440-sidebar-signal-hover-contrast-and-a11y-role-img.md) | 已修 | 2026-12-04 | BUG-440：侧栏阶段信号与浅色悬停卡 `Tag[tone=info]` 对比度低于 WCAG 标准，且信号徽标缺 `role="img"` 致读屏失声 |
| [BUG-439](BUG-439-strategy-button-leaks-into-non-company-sessions.md) | 已修 | 2026-12-04 | BUG-439：`StrategyButton` 缺少公司角色（`agentPreset`）守卫，向非公司 `standard` 会话泄漏策略按钮 |
| [BUG-438](BUG-438-cross-session-attention-includes-archived-sessions.md) | 已修 | 2026-12-04 | BUG-438：跨会话待办历史扫描 `historyCandidates` 未过滤已归档会话，点击「进入会话」触发 `clearArchivedCurrent` 踢出空白屏 |
| [BUG-437](BUG-437-stage-derivation-flickers-casual-chat-on-pending-question.md) | 已修 | 2026-12-04 | BUG-437：`deriveCompanySessionStage` 把任意 `pendingSignoffs > 0` 升格为 `initiative`，导致日常轻聊问询时界面闪烁错态 |
| [BUG-436](BUG-436-approval-asked-never-cleared-on-turn-end-after-crash.md) | 已修 | 2026-12-04 | BUG-436：`companySessionPulse` 与 `pendingApprovals` 未在 `turn/end` 清算 `approval/asked`，中断后永久卡死 |
| [BUG-435](BUG-435-company-session-pulse-counts-blocked-aborted-delegations.md) | 已修 | 2026-12-04 | BUG-435：被合规守卫拦截或取消的委派 `tool/call` 仍永久递增 `delegationCount` |
| [BUG-434](BUG-434-company-session-pulse-missing-real-delegation-tools.md) | 已修 | 2026-12-04 | BUG-434：`companySessionPulse` 委派工具白名单漏掉 7 个真实委派工具并混入 3 个幽灵名 |
| [BUG-433](BUG-433-company-session-pulse-clears-timed-question-on-pending-result.md) | 已修 | 2026-12-04 | BUG-433：`companySessionPulse` 在 120s 定时 `ask_user_question` 超时 `tool/result(pending: true)` 时提前清零 `pendingSignoffs` |
| [BUG-432](BUG-432-pending-questions-shadow-settlement-leaks-answered-asks.md) | 已修 | 2026-12-04 | BUG-432：`pendingQuestions()` 读不存在的 `tool/result.data.callId` 与影子事件 `user-questions/answered`，所有已答问询永久滞留待办 |
| [BUG-431](BUG-431-empty-startup-json-silently-resets-config.md) | 已结 | 2026-12-01 | BUG-431：空的 `startup.json` 被当成「没配置」——写盘中断后产品类型/交付模式/wiki 静默失效 |
| [BUG-430](BUG-430-session-search-always-times-out-on-real-homes.md) | 已修 | 2026-12-01 | BUG-430：`session_search` 在真实 home 上 100% 超时——每个角色被自己的史官能力拖住 |
| [BUG-429](BUG-429-roles-read-outside-session-workspace.md) | 已修 | 2026-12-01 | BUG-429：角色的 `read`/`glob` 能读到会话工作区之外——一个公司会话读出了同机另一个公司盘的台账 |
| [BUG-428](BUG-428-company-roles-mount-bash-approval-storm.md) | 已修 | 2026-12-01 | BUG-428：公司角色还挂着 `tool-bash`——「公司现在在忙什么」这种普通提问就会弹 danger-full-access 审批卡 |
| [BUG-427](BUG-427-handbook-permits-bash-channel-conflict.md) | 已修 | 2026-12-01 | BUG-427：出厂手册仍把「approved bash channels」列为可用取证通道，与技能新口径相反 |
| [BUG-426](BUG-426-replay-fixture-stale-skill-catalog.md) | 已修 | 2026-12-01 | BUG-426：录制的历史轨迹已过期——`company-handbook-smoke` 快照里仍是旧版 `fact-finding-playbook` 描述 |
| [BUG-425](BUG-425-approval-storm-bash-curl-probe.md) | 已修 | 2026-12-01 | BUG-425：取证手册教角色用 `bash`+`curl`，把「看一眼网页」变成 danger-full-access 审批卡 |
| [BUG-424](BUG-424-pnpm-v11-ignores-npmrc-and-npm-config-store-dir.md) | 已修 | 2026-11-28 | BUG-424：pnpm v11 忽略项目 `.npmrc` 与 `npm_config_store_dir`，导致 `pnpm company` 报 `ERR_PNPM_UNEXPECTED_STORE` 且 11 支隔离车道失效 |
| [BUG-423](BUG-423-session-diagnose-shadow-question-event-and-teammate-identity-blind.md) | 已修 | 2026-11-28 | BUG-423：`session-diagnose` 监听不存在的影子事件 `user-questions/request` 致 `pendingQuestions` 恒为 0，且队友会话丢失角色身份与父子联动 |
| [BUG-422](BUG-422-audit-scripts-v3-blind-unbounded-scan-and-silent-false-green.md) | 已修 | 2026-11-28 | BUG-422：仓内事后审计脚本（`authorship-audit` / `deliverables-check` / `journal-audit`）脱离 v3 布局、全盘扫描卡死且存在 0 命中假绿 |
| [BUG-421](BUG-421-prd-gate-omits-req-delivery-checks-silent-skip-and-agent-check-gap.md) | 已修 | 2026-11-28 | BUG-421：`present` 闸门漏检 `/req check` 与 `/delivery check` 且缺 `meta.md`/异常时静默放行；角色技能指令与无工具现状矛盾逼出工作区越界脚本 |
| [BUG-420](BUG-420-req-prd-nogo-deadlock-chinese-separator-and-defer-rule.md) | 已修 | 2026-11-28 | BUG-420：`/req check` 与 `/prd check` 对 `no-go` 机会互锁死局，且 `prd-check` 不认中文分隔符并漏检 `defer` 的 `status`/`P1` 口径 |
| [BUG-419](BUG-419-strategy-panel-wiki-race-and-signoff-composer-key-focus.md) | 已修 | 2026-11-28 | BUG-419：`StrategyPanel` 窄栏 Wiki 框被挤塌、`onBlur` 吞重置点击且跨会话串写全局仓；`SignoffComposerCard` 缺 `key` 隔离与承诺快捷键失效 |
| [BUG-418](BUG-418-archive-search-empty-focus-and-dag-a11y-overflow.md) | 已修 | 2026-11-28 | BUG-418：台账缺空态且串会话搜索词、成品旧搜索词藏匿「核对草稿」跳转目标、DAG 与委派流程零键盘可达且英文 SVG 状态右溢跨卡重叠 |
| [BUG-417](BUG-417-user-text-sentence-period-hijack-and-turn-tail-accounting.md) | 已修 | 2026-11-28 | BUG-417：英语句末 `@role.` 遭上游劫持为坏文件芯片；`TurnTail` 错读 `event.surface`、计入失败工具、压扁并行计数且非公司会话误弹 |
| [BUG-416](BUG-416-resource-tabs-role-ledger-mismatch-and-archived-motion-check.md) | 已修 | 2026-11-28 | BUG-416：高管档案漏全部「全员六人」动议、倒取最老 8 条且跨工作区串台；动议卷宗检核对归档与带前缀 `dir` 必误报失败 |
| [BUG-415](BUG-415-archived-session-kickout-workshop-lifecycle-and-en-cjk-excerpt.md) | 已修 | 2026-11-28 | BUG-415：已归档会话未过滤致点击清空主视图踢出 HQ、培养工坊受控角色/无 `cwd` 断链，且英文培养背景摘录硬编码中文 `用户：`/`分身：` |
| [BUG-414](BUG-414-narrow-en-overflow-tag-wrap-and-hq-cultivation-blank-pane.md) | 已修 | 2026-11-28 | BUG-414：四段 `SegmentedControl`、长句 `<Tag>`、`CultivationJournal/Feedback` 与培养工坊右侧空态在窄屏/英文下溢框裁切或首屏留空 |
| [BUG-413](BUG-413-cultivation-revoke-modal-fullwidth-and-masked-error.md) | 已修 | 2026-11-28 | BUG-413：培养「撤回…」`<Modal>` 被遗留样式拉爆至全屏宽度，且撤回失败时报错被遮罩彻底掩盖 |
| [BUG-412](BUG-412-hovercard-light-contrast-unreadable-and-rightbar-clipping.md) | 已修 | 2026-11-28 | BUG-412：悬停卡（侧栏脉冲与成品预览）在浅色模式下黑字叠深底不可读，且右栏 `<HoverCard variant="compact">` 无钳制溢屏裁切 |
| [BUG-411](BUG-411-resource-tabs-draft-affordance-and-recent-motions-layout.md) | 已修 | 2026-11-28 | BUG-411：动议卷宗草稿按钮缺少可点视觉暗示，且高管档案「近期参与动议」三列硬挤截断 |
| [BUG-410](BUG-410-hq-cold-start-history-session-shows-workspace-basename.md) | 已修 | 2026-11-28 | BUG-410：冷启动未打开的历史会话在 HQ 总览显示工作区目录名，与左侧栏「未命名」口径不一致 |
| [BUG-409](BUG-409-hq-ledger-and-deliverables-missing-use-projection-pulse.md) | 已修 | 2026-11-28 | BUG-409：HQ「台账与成品」页漏传 `useProjection`，导致 Host `companySessionPulse` 实时失效刷新在总部失效 |
| [BUG-408](BUG-408-hq-cultivation-readonly-false-count-dangling-pointer-and-pronoun-mismatch.md) | 已修 | 2026-11-28 | BUG-408：HQ 培养工坊跨角色只读巡检误报全工作区记录数、指向不存在的下方区块且第一人称错位 |
| [BUG-407](BUG-407-prepush-serial-pipeline-duplicate-vitest-and-double-web-boot.md) | 已修 | 2026-11-27 | BUG-407：`pre-push` 多面提交仍耗时 3m21s：`vitest related` 与 `targeted` 双次冷启重复跑、`client-load`/`preset` 双次冷启 Web、11 步全串行 |
| [BUG-406](BUG-406-regression-coverage-prepush-cpu-saturation-and-timeouts.md) | 已修 | 2026-11-27 | BUG-406：`pre-push` 无并发上限重跑全量 Vitest 覆盖率触发 CPU 过载，导致多项 1–5s 测试膨胀超时与本机卡顿 |
| [BUG-405](BUG-405-host-cultivation-command-and-errors-unlocalized-and-live-en-lag.md) | 已修 | 2026-11-27 | BUG-405：`/cultivation` 漏接 `registerLocalizedCommand` 致 `en` 命令菜单仍显中文，且 Host 上下文读取与公司盘底层报错硬编码中文 |
| [BUG-404](BUG-404-stale-zero-badges-after-reload-and-mine-revoked-tag.md) | 已修 | 2026-11-27 | BUG-404：页面刷新后环境待办角标误报 `0` /「就绪」，且培养「我提交的」列表把已撤回方法仍标为「已采纳」 |
| [BUG-403](BUG-403-floating-pane-dead-close-draft-loss-dangling-aria-and-zindex.md) | 已修 | 2026-11-27 | BUG-403：浮窗含死「收起侧栏」与冗余「浮出」按钮、Hub 切子页销毁表单草稿、`SegmentedControl` 悬空 `aria-controls` 及 `z-index` 压弹窗 |
| [BUG-402](BUG-402-light-mode-layer2-invisible-highlight-and-390-textarea-overflow.md) | 已修 | 2026-11-27 | BUG-402：Light 主题下 `--dsw-alias-bg-layer-2` 与底色同为纯白致高亮/轨道零对比度，且 `390px` 窄窗培养输入框缺 `border-box` 右侧溢出裁切 |
| [BUG-401](BUG-401-panel-nan-null-crashes-signoff-error-tag-and-question-id-mismatch.md) | 已修 | 2026-11-27 | BUG-401：异常投影/指标下客户端崩溃或渲染 `NaN`、双签工具失败卡误标「待拍板」及问询/错误环状态丢失 |
| [BUG-400](BUG-400-embedded-workshop-status-pill-leak-and-cultivation-race-gaps.md) | 已修 | 2026-11-27 | BUG-400：HQ 内嵌工坊仍泄漏 `ComposerStatusPill`、`HeroMotionOptions` 无角色守卫，且培养看板加载空窗/撤回取消/选择器 Reject/后台监听存在竞态与卡死 |
| [BUG-399](BUG-399-final-md-cultivate-absolute-ref-rejected-and-open-surface-bypasses.md) | 已修 | 2026-11-27 | BUG-399：`final.md` 发起复盘培养传入绝对路径导致提交必被拒，且多处 `openTab` 入口绕过 HQ 切回守卫并错抢意图队列 |
| [BUG-398](BUG-398-contextual-actions-drop-ref-dead-float-save-and-hero-draft-overwrite.md) | 已修 | 2026-11-27 | BUG-398：上下文动作丢参、浮窗位置写入空置、Hero 模板无保护覆盖草稿及提示条缺样式/样式重定义 |
| [BUG-397](BUG-397-live-locale-lag-in-cultivation-errors-and-remaining-raw-labels.md) | 已修 | 2026-11-27 | BUG-397：实时切语培养报错滞留与残留未本地化标识（`DelegationFlowPanel` 裸 `preset`/`subagent`、`DeliverablesTab` `UTC`、在场 `session-`、`tasks.col.owner`） |
| [BUG-396](BUG-396-context-picker-arrow-trap-modal-shortcuts-and-stacked-drag.md) | 已修 | 2026-11-27 | BUG-396：键盘与无障碍穿透——`ContextPicker` 搜索框劫持方向键、全局快捷键穿透 Modal/终端、`CultivationView` 堆叠拖拽键失效 |
| [BUG-395](BUG-395-dag-empty-mount-never-scales-and-deliverables-hidden-filter-trap.md) | 已修 | 2026-11-27 | BUG-395：`DagPanel` 空图初挂后 `ResizeObserver` 失灵与全局 SVG marker 冲突，及 `DeliverablesView` 隐藏筛选器卡死空态 |
| [BUG-394](BUG-394-cross-session-brand-text-and-startup-abort-state-leaks.md) | 已修 | 2026-11-27 | BUG-394：切工作区/切会话四重状态滞留——品牌词标、`useWorkspaceText`、策略加载 `AbortError` 吞并及局部错误残留 |
| [BUG-393](BUG-393-hq-rightbar-no-surface-crash-and-embedded-workshop-lifecycle.md) | 已修 | 2026-11-27 | BUG-393：全局总部打开态呼唤右栏直弹裸英文报错且内嵌培养工坊存在工作区阻断、死重试按钮与 `started` 跨会话粘连 |
| [BUG-392](BUG-392-signoff-composer-enter-focus-trap-and-answerable-guard-gaps.md) | 已修 | 2026-11-27 | BUG-392：`SignoffComposerCard` 焦点在拒绝按钮或详情折叠上按 Enter 误批双签且未守 `answerable` / 修饰键 / 输入法 |
| [BUG-391](BUG-391-literal-markdown-asterisks-and-dead-hq-float-button.md) | 已修 | 2026-11-27 | BUG-391：React 文案裸印 Markdown `**` 星号，且 HQ 内嵌子面板保留无响应的「浮出」死按钮 |
| [BUG-390](BUG-390-unlocalized-raw-identifiers-and-clock-locale-leaks.md) | 已修 | 2026-11-27 | BUG-390：多处用户可见面板漏出原始代码标识与错误本地化时制（company-roles / lead / request_signoff / session- / AM·PM） |
| [BUG-389](BUG-389-signoff-composer-card-ignores-display-reason-and-duplicates-toolview.md) | 已修 | 2026-11-27 | BUG-389：SignoffComposerCard 未消费结构化 displayReason 且与流内 SignoffToolView 视觉重复 |
| [BUG-388](BUG-388-attention-live-approval-duplicate-and-boundary-blank-void.md) | 已修 | 2026-11-27 | BUG-388：待办「等你处理」对活体挂起审批显示重复条目，且有扫描边界时小节标题下留整片空白 |
| [BUG-387](BUG-387-mobile-390-hq-cultivation-overflow-and-rightbar-occlusion.md) | 已修 | 2026-11-27 | BUG-387：390px 窄视口下 HQ 培养工坊双栏硬编码横向溢出裁切，展开右栏会全屏遮挡主区与左侧栏入口 |
| [BUG-386](BUG-386-inline-controls-and-presence-aside-wrap-vertical-crushed.md) | 已修 | 2026-11-27 | BUG-386：内嵌操作条与在场「旁路查看」按钮缺少不换行约束，在分栏/中窄屏被压成单字竖条 |
| [BUG-385](BUG-385-hq-cultivation-board-ignores-locale-stays-chinese-in-en.md) | 已修 | 2026-11-27 | BUG-385：英文界面下直开 HQ「培养工坊」整块 CultivationBoard 仍显示简体中文 |
| [BUG-384](BUG-384-hq-cultivation-workshop-infinite-session-create-loop.md) | 已修 | 2026-11-27 | BUG-384：总部培养工坊点击「启动培养对话」触发无限新建会话循环且永久卡在准备中 |
| [BUG-383](BUG-383-presented-false-overridden-by-slug-after-archive.md) | 已修 | 2026-11-24 | BUG-383：先 present 后审计为 false，归档后又被 slug 延续成 true——操作员的「未交付」结论被旧背书覆盖 |
| [BUG-382](BUG-382-retired-word-scan-fence-blind.md) | 已修 | 2026-11-24 | BUG-382：`/req check` 的退役词与区间计数扫描是裸全文扫描——代码围栏里引用一个退役号就被判红并挡住交付 |
| [BUG-381](BUG-381-tools-meta-parsers-fence-blind.md) | 已修 | 2026-11-24 | BUG-381：收尾/审计链仍各自解析 `meta.md` 且不感知围栏——围栏里的模板样例会让收敛器把未收口动议当成「已收口」 |
| [BUG-380](BUG-380-required-sections-heading-level-mismatch.md) | 已修 | 2026-11-24 | BUG-380：`hasStructuralSection` 声称支持 `#`–`######`，实现只认 `##`——一条三级标题的必填小节永远判「缺」 |
| [BUG-379](BUG-379-load-records-throws-on-unreadable-file.md) | 已修 | 2026-11-24 | BUG-379：`loadRecords` 遇到不可读的记录文件直接抛 `EACCES`，`/cultivation check` 与 `archive` 整条命令崩掉（`broken` 计数形同虚设） |
| [BUG-378](BUG-378-record-stamp-rollover-deletes-corrupt-archive.md) | 已修 | 2026-11-24 | BUG-378：`recordStampOf` 把越界日期「进位」成合法时间戳——`/cultivation purge` 会删掉文件名时间戳损坏的归档记录 |
| [BUG-377](BUG-377-gov-export-drops-ledger-snapshot-on-missing.md) | 已修 | 2026-11-24 | BUG-377：账本源报 `missing` 时 `exportGovernance` 会静默删掉上一份可用的 `exports/ledger.json`（零告警） |
| [BUG-376](BUG-376-replay-lead-row-loses-current-tasks.md) | 已修 | 2026-11-24 | BUG-376：事件回放（durable）路径的 CEO 行恒为「未上线 + 无当前任务」，与 live 路径对同一数据给出不同在场结论 |
| [BUG-375](BUG-375-meta-field-parsers-fence-blind.md) | 已修 | 2026-11-24 | BUG-375：`productType` / `deliveryMode` 的行解析不感知围栏，`meta.md` 里**引用的模板样例**会盖过真值 |
| [BUG-374](BUG-374-req-declared-layers-splitter-diverges.md) | 已修 | 2026-11-24 | BUG-374：`req-command.parseDeclaredLayers` 不认 `[…]` 与引号，`layers: [MRD, SyRS]` 会让「产品类型不支持该层」的提醒静默失效 |
| [BUG-373](BUG-373-delivery-check-required-sections-substring-only.md) | 已修 | 2026-11-24 | BUG-373：`/delivery check` 用裸子串 `includes` 判「必填小节」，把交付文档里**围栏/注释中的**模板样例当成真小节 |
| [BUG-372](BUG-372-diff-activity-shows-raw-lead-owner.md) | 已修 | 2026-11-24 | BUG-372：`diffActivity` 把 CEO（lead）认领/完成的任务显示成 `lead`，同一数据在看板里是正确的「CEO」 |
| [BUG-371](BUG-371-meta-shape-validators-three-way-split.md) | 已修 | 2026-11-24 | BUG-371：同一份 `meta.md` 有三个校验器，判据互不相同——缺 `slug:`、日期前缀 slug、空 `result:` 三处裁决相反 |
| [BUG-370](BUG-370-numbering-parser-differs-from-yaml-scalar.md) | 已修 | 2026-11-24 | BUG-370：`numbering:` 的解析口径与同一份 `meta.md` 的其它字段分叉——合法 YAML 写法被拒，`numbering :` 反而静默豁免整道编号闸门 |
| [BUG-369](BUG-369-workspace-doors-unset-preset-chinese-placeholder.md) | 已修 | 2026-11-24 | BUG-369：`workspace_doors` 把「没选 preset」写成中文字面量 `(未选 preset)`，模型看到中文且与同名字面 preset 不可区分 |
| [BUG-368](BUG-368-yaml-scalar-unbalanced-quote-kept-and-trailing-dropped.md) | 已修 | 2026-11-24 | BUG-368：`yamlScalar` 对不成对引号把引号当内容返回，品牌名会带上一个 `'`；带尾巴的引号值又被静默截断 |
| [BUG-367](BUG-367-signoff-tool-result-and-reason-always-chinese.md) | 已修 | 2026-11-24 | BUG-367：`request_signoff` 的模型侧回执与人侧审批理由恒为中文，`en` 公司不随语言 |
| [BUG-366](BUG-366-context-candidates-fail-open-on-unknown-cwd.md) | 已修 | 2026-11-24 | BUG-366：培养背景候选按「未知 cwd = 都匹配」放行，别的 workspace 的会话会出现在本工作区的参考背景里 |
| [BUG-365](BUG-365-company-data-unbounded-event-accumulation.md) | 已修 | 2026-11-24 | BUG-365：`useCompanyData` 把 follow 流事件无界追加进 state，长会话下内存与每次渲染的开销线性增长 |
| [BUG-364](BUG-364-instance-guard-future-heartbeat-never-expires.md) | 已修 | 2026-11-24 | BUG-364：`shouldWarn` 把「未来时间戳」的心跳当永久新鲜——系统时钟回拨一次就长期挂着多实例横幅 |
| [BUG-363](BUG-363-error-capture-install-not-idempotent.md) | 已修 | 2026-11-24 | BUG-363：`installErrorCapture` 不是幂等的——重复安装把每条 `console.error` 记两遍，卸载后包装仍指向旧环 |
| [BUG-362](BUG-362-ledger-slugs-accept-malformed-rows.md) | 已修 | 2026-11-24 | BUG-362：`ledgerSlugsFromText` 把列数不符的坏行首列也当 slug 收进「已入账」集合，与台账面板的坏行判据相反 |
| [BUG-361](BUG-361-first-text-keeps-crlf-carriage-return.md) | 已修 | 2026-11-24 | BUG-361：`firstText` 只按 `\n` 切行，CRLF 消息的首行会带一个 `\r` 进动态与摘要 |
| [BUG-360](BUG-360-format-tokens-1000k-instead-of-1m.md) | 已修 | 2026-11-24 | BUG-360：`formatTokens` 在 999 950–999 999 区间输出 `1000k`，永远升不到 `1M` |
| [BUG-359](BUG-359-attention-same-millisecond-stream-items-collapse.md) | 已修 | 2026-11-24 | BUG-359：`mergeAttention` 用「类别 + 会话 + 毫秒时间」当无 id 条目的身份，同一毫秒的两条升级/完成会互相吞掉 |
| [BUG-358](BUG-358-board-unassigned-label-chinese-in-en-and-missing-role-label.md) | 已修 | 2026-11-24 | BUG-358：任务看板把 `lib` 里的中文 `'未分配'` 直出到 `en` 界面，且 `BoardTab` 漏接 `roleLabel` |
| [BUG-357](BUG-357-presented-slug-carryover-broken-by-custom-meta-slug.md) | 已修 | 2026-11-24 | BUG-357：`presented=true` 的 slug 延续写目录名 slug、查 `meta` 的 `slug:`——自定义 slug 的成品归档后背书变「未核」 |
| [BUG-356](BUG-356-motion-ledger-escaped-pipe-row-dropped.md) | 已修 | 2026-11-24 | BUG-356：`parseMotionLedger` 用裸 `\|` 拆行，按 markdown 正确转义的 `\\|` 会把整行动议判成坏行并从台账面板消失 |
| [BUG-355](BUG-355-cultivation-data-stale-feedback-abort-problem-and-load-race.md) | 已修 | 2026-11-24 | BUG-355：`useCultivationFeedback` 切换会话保留旧赞踩，`useCultivationPanelData` 中止报错且并发 `load` 缺代次守卫 |
| [BUG-354](BUG-354-presence-activity-unassigned-owner-leaks-chinese-in-en.md) | 已修 | 2026-11-24 | BUG-354：`presence` 读模型在无负责人的任务变更中硬编码中文 `'未分配'`，英文界面泄漏未翻译词 |
| [BUG-353](BUG-353-converge-and-journal-audit-broken-on-v3-dot-dsh-company.md) | 已修 | 2026-11-24 | BUG-353：`converge.mjs` 与 `journal-audit.mjs` 仍硬编码 v3 之前的扁平工作区路径，v3 公司盘全量失效 |
| [BUG-352](BUG-352-session-diagnose-reads-flat-team-member-shape.md) | 已修 | 2026-11-24 | BUG-352：`session-diagnose` 按想象扁平形状读 `team/member`，真实队友失败被完全漏报 |
| [BUG-351](BUG-351-method-skill-text-unescaped-yaml-description.md) | 已修 | 2026-11-24 | BUG-351：`methodSkillText` 未对 `expectation` 做 YAML 转义，含 `: ` 等合法期望语句采纳后会写坏 `SKILL.md` 被 DSH 静默丢弃 |
| [BUG-350](BUG-350-cultivation-compose-stale-target-role-across-session-switch.md) | 已修 | 2026-11-23 | BUG-350：`CultivationCompose` 跨会话切换时保留旧 `targetRole`，把自我纠正静默翻转成跨角色建议 |
| [BUG-349](BUG-349-cultivation-revoke-overwrites-already-revoked-records.md) | 已修 | 2026-11-23 | BUG-349：`/cultivation revoke` 筛选记录漏判 `revokedAt === undefined`，再次撤回同名方法会覆盖历史撤回时间 |
| [BUG-348](BUG-348-cultivation-chat-panel-creates-orphan-session-after-unmount.md) | 已修 | 2026-11-23 | BUG-348：`CultivationChatPanel` `open(stored)` 异步失败时若组件已卸载/切换，catch 仍清 `localStorage` 并新建孤儿会话 |
| [BUG-347](BUG-347-tools-deliverables-catalog-empty-slug-dropped-by-client.md) | 已修 | 2026-11-23 | BUG-347：`tools` 侧成品目录索引未复用 `BUG-232` 空 `slug:` 判据，产物被客户端 `parseCatalog` 整条丢弃 |
| [BUG-346](BUG-346-presented-ledger-concurrent-write-lost-update.md) | 已修 | 2026-11-23 | BUG-346：`recordLedger` / `auditLedger` 异步写账本缺少串行化，并发写会丢更；`fileStore` 临时文件缺唯一后缀 |
| [BUG-345](BUG-345-lease-reentrant-release-leaks-heartbeat-interval.md) | 已修 | 2026-11-23 | BUG-345：`acquireCompanyLease` 重入分支 `release()` 漏掉 `clearInterval`，主持有先释放时心跳定时器永久泄漏 |
| [BUG-344](BUG-344-subagent-retry-reports-zero-attempts-when-second-start-aborts.md) | 已修 | 2026-11-23 | BUG-344：`subagent_retry` 第 2 次尝试在 `startActivation` 阶段被中止时仍硬编码返回 `attempts: 0` |
| [BUG-343](BUG-343-req-command-delivery-mode-bypasses-safe-content-id.md) | 已修 | 2026-11-23 | BUG-343：`/req check` 校验 `deliveryMode` 仅用 `existsSync` 而未走 `isSafeContentId`，`..` 等路径穿越值可绕过未知交付模式拒绝 |
| [BUG-342](BUG-342-handbook-override-follows-symlinks-and-crashes-on-dir.md) | 已修 | 2026-11-23 | BUG-342：`readHandbook` 读取 `.dsh-company/overrides/AGENTS.md` 时未做 symlink 与普通文件校验 |
| [BUG-341](BUG-341-cold-boot-company-identity-skipped-and-quoted-empty-product-name.md) | 已修 | 2026-11-23 | BUG-341：冷启动 `loadIdentity` 永不加载 `company.md`，且 `parseCompanyIdentity` 把出厂 `productName: ''` 解析为字面量 `''` |
| [BUG-340](BUG-340-static-audit-r1-r2-bypass-gaps.md) | 已修 | 2026-11-23 | BUG-340：`company-static-audit`（R1/R2）存在 6 条可被代码直接绕过的静态检查漏洞 |
| [BUG-339](BUG-339-parsers-edge-malformed-inputs-silent-fold.md) | 已修 | 2026-11-23 | BUG-339：四大读模型解析器边缘坏形状静默吞错（`startup-options` 内嵌字段与版本、`ledger` 全空行、`catalog` 空白 `metaProblem` 与 `generatedAt`、`pendingQuestions` 空 `callId`） |
| [BUG-338](BUG-338-host-commands-and-cultivation-source-bilingual-gaps.md) | 已修 | 2026-11-23 | BUG-338：`host` 命令面与培养 `source` 摘要双语缺口（`/company-settings` 阻塞/损坏提示及 `/deliverables` `/req` `/prd` `/delivery` 仍纯中文） |
| [BUG-337](BUG-337-delegation-flow-missing-tag-not-localized.md) | 已修 | 2026-11-23 | BUG-337：`DelegationFlowPanel` 中文界面硬编码英文 `missing` 标签 |
| [BUG-336](BUG-336-presence-message-activity-chinese-in-en.md) | 已修 | 2026-11-23 | BUG-336：`PresencePanel` / `PresenceTab` 在英文模式下对 `team/message/queued` 动态漏出中文冒号与「（空）」 |
| [BUG-335](BUG-335-cultivation-invalid-decided-at-nan.md) | 已修 | 2026-11-23 | BUG-335：`CultivationBoardSections` 渲染非法 `decidedAt` 时输出 `NaN-NaN-NaN NaN:NaN` |
| [BUG-334](BUG-334-cultivation-record-problems-i18n-and-unrendered-context.md) | 已修 | 2026-11-23 | BUG-334：`CultivationRecord` 损坏诊断 `verificationHistoryProblem` 在 `en` 漏出中文，且 `contextProblem` 从未在 UI 渲染 |
| [BUG-333](BUG-333-team-tool-card-deps-chinese-in-en.md) | 已修 | 2026-11-23 | BUG-333：`TeamToolCard` 英文模式下 `team_task_create` 带 `blocked_by` 仍渲染中文「依赖 t1、t2」（`BUG-329` 漏网） |
| [BUG-332](BUG-332-attention-exact-800-window-false-positive.md) | 已修 | 2026-11-23 | BUG-332：会话恰好 800 条事件时也被判「历史只扫了最近 800 条」——拿满一页不等于还有更早 |
| [BUG-331](BUG-331-attention-multi-question-request-only-first.md) | 已修 | 2026-11-23 | BUG-331：一次 `ask_user_question` 带多个问题，待办只显示第一个——没有「共 N 个问题」 |
| [BUG-330](BUG-330-attention-question-copy-and-cap-still-approval-only.md) | 已修 | 2026-11-23 | BUG-330：问询已进「等你处理」，边界/空态文案和 capped 字段却仍只写「审批」 |
| [BUG-329](BUG-329-cultivation-en-list-delimiters-chinese.md) | 已修 | 2026-11-23 | BUG-329：en 列表分隔符仍是中文「、」——任务成员/依赖/坏记录 id 全串成 `a、b` |
| [BUG-328](BUG-328-attention-empty-state-ignores-boundaries.md) | 已修 | 2026-11-23 | BUG-328：候选被截/窗口被截/工作区未就绪时，空态仍说「没有等你的事」 |
| [BUG-327](BUG-327-attention-current-approval-cap-still-silent.md) | 已修 | 2026-11-23 | BUG-327：320 只把「历史会话」的审批截断数带回来了——当前会话自己的 `.capped` 仍被丢掉 |
| [BUG-326](BUG-326-cultivation-command-description-inner-errors-chinese.md) | 已修 | 2026-11-23 | BUG-326：316 只翻了回执/错误正文——命令 description/参数 hint 与内部路径错误仍是中文 |
| [BUG-325](BUG-325-attention-question-live-history-id-mismatch.md) | 已修 | 2026-11-23 | BUG-325：同一条挂起问询在刷新后出现两次——活体 id `question:<ms>:<seq>` 与历史 id `callId` 对不上 |
| [BUG-324](BUG-324-deliverables-catalog-field-shape-silent.md) | 已修 | 2026-11-22 | BUG-324：成品索引的 `root`/`ledgered`/`presented` 字段形状坏被静默归一化——审计分类与台账归属可能反了 |
| [BUG-323](BUG-323-attention-history-cross-workspace-leak.md) | 已修 | 2026-11-22 | BUG-323：当前会话 cwd 未加载时，跨会话重建把**所有工作区**的会话都扫进来 |
| [BUG-322](BUG-322-cultivation-journal-head-240-title-fallback.md) | 已修 | 2026-11-22 | BUG-322：journal 只读前 240 字——长前言的标题读不到，面板静默退回文件名 |
| [BUG-321](BUG-321-cultivation-record-head-60-lines-false-broken.md) | 已修 | 2026-11-22 | BUG-321：合法的长前置记录只读前 60 行——被当成「坏记录」整条丢掉，且没有「只读了头」的提示 |
| [BUG-320](BUG-320-attention-approval-cap-five-silent.md) | 已修 | 2026-11-22 | BUG-320：同一会话 6 条挂起审批只显示 5 条——`STREAM_ITEM_CAP` 静默截掉，没有任何「还有 1 条」 |
| [BUG-319](BUG-319-attention-questions-not-rebuilt-after-reload.md) | 已修 | 2026-11-22 | BUG-319：刷新页面后挂起的问询从「待办」消失——跨会话重建只配审批，question 只靠活体登记 |
| [BUG-318](BUG-318-attention-history-candidate-cap-silent.md) | 已修 | 2026-11-22 | BUG-318：跨会话重建只扫 20 个会话——第 21 个会话里的挂起审批静默消失 |
| [BUG-317](BUG-317-attention-current-session-1000-cap-silent.md) | 已修 | 2026-11-22 | BUG-317：当前会话只留最近 1000 条事件——更早的挂起审批从「待办」消失且无任何提示 |
| [BUG-316](BUG-316-cultivation-host-command-texts-not-localized.md) | 已修 | 2026-11-22 | BUG-316：培养命令的 host 回执/错误全是中文——en 面板里提交成功仍弹「已提交培养记录…」 |
| [BUG-315](BUG-315-cultivation-full-view-min-widths-ignored.md) | 已修 | 2026-11-22 | BUG-315：培养主视图在 768px 下把左板/右栏压到 210/176——声明的 BOARD_MIN/CHAT_MIN 没有生效 |
| [BUG-314](BUG-314-startup-settings-bad-shape-silent-auto.md) | 已修 | 2026-11-22 | BUG-314：startup.json 字段类型坏（数组/对象/数字）被折成「全自动」——诊断器只查了 `v` |
| [BUG-313](BUG-313-startup-options-bad-shape-silent-empty.md) | 已修 | 2026-11-22 | BUG-313：派生选项文件字段类型写坏，被当成「公司内容里还没有可选项」——不是「读坏了」 |
| [BUG-312](BUG-312-attention-question-duplicate-key.md) | 已修 | 2026-11-22 | BUG-312：两条同文问询共用同一个 React key——question 活体没有稳定 id，`attentionItemKey` 退化成摘要 |
| [BUG-311](BUG-311-ledger-header-mismatch-silent-empty.md) | 已修 | 2026-11-22 | BUG-311：台账表头写错一个词就整表消失——面板显示「共 0 场」且不报错 |
| [BUG-310](BUG-310-deliverables-index-silent-entry-drop.md) | 已修 | 2026-11-22 | BUG-310：成品索引的坏条目被静默丢掉——5 条只显示 2 条，面板不说「跳过了什么」 |
| [BUG-309](BUG-309-cultivation-self-record-listed-twice.md) | 已修 | 2026-11-22 | BUG-309：自己提、自己拒的记录在「我提交的」里出现两次——一次当「已拒绝回执」，一次当「我的纠正」 |
| [BUG-308](BUG-308-cultivation-chat-panel-i18n-leaks.md) | 已修 | 2026-11-22 | BUG-308：培养主视图的对话面板双向漏语言——英文页显示整段中文提示，中文页显示 `session:` 英文 |
| [BUG-307](BUG-307-cultivation-mine-cap-control-combined.md) | 已修 | 2026-11-22 | BUG-307：「我提交的」两个子列表各折 5 条、控件却按合并总数——4+4 时 8 条全显示还挂「显示全部」 |
| [BUG-306](BUG-306-cultivation-mine-list-cap-dead.md) | 已修 | 2026-11-22 | BUG-306：培养面板的「我提交的」列表没有接上已声明的 5 条折叠上限——记录一多就整段铺开 |
| [BUG-305](BUG-305-attention-history-all-read-fail-silent-empty.md) | 已修 | 2026-11-22 | BUG-305：跨会话历史全部读失败时，待办仍显示「没有等你的事」——没有错误行，也没有降级提示 |
| [BUG-304](BUG-304-attention-history-window-misses-old-approvals.md) | 已修 | 2026-11-22 | BUG-304：跨会话历史只读最近 800 条——更早的挂起审批永远不出现在待办 |
| [BUG-303](BUG-303-ledger-malformed-rows-silent-drop.md) | 已修 | 2026-11-22 | BUG-303：台账解析静默丢掉列数不对的动议行——4 行文件只显示 2 行，没有「坏行」提示 |
| [BUG-302](BUG-302-english-ui-chinese-time-and-reason.md) | 已修 | 2026-11-22 | BUG-302：英文界面混入中文——培养页的时间是「刚刚 / 7 小时前」，读失败原因是「列目录被拒（…）」 |
| [BUG-301](BUG-301-strategy-wiki-input-stale-after-reset.md) | 已修 | 2026-11-22 | BUG-301：策略面板的 wiki 输入框是非受控的——「恢复自动」后仍显示旧值，点一下再失焦又把旧值写回去 |
| [BUG-300](BUG-300-cultivation-decided-at-raw-iso.md) | 已修 | 2026-11-22 | BUG-300：培养记录的「采纳/拒绝时间」原样显示 ISO 字符串，与旁边的「1 小时前」不是一种人话 |
| [BUG-299](BUG-299-attention-dedupe-by-summary-drops-distinct-approvals.md) | 已修 | 2026-11-22 | BUG-299：待办按「160 字摘要」去重，两条不同审批会塌成一条；活体条目的全文详情也被丢掉 |
| [BUG-298](BUG-298-fixed-read-limits-silent-truncation.md) | 已修 | 2026-11-22 | BUG-298：固定行数读上限静默截断——台账少报 64 场、长记录少报几十行、大索引被误判「形状不符」 |
| [BUG-297](BUG-297-strategy-read-failure-silently-auto.md) | 已修 | 2026-11-22 | BUG-297：项目策略读失败/损坏时静默变成「全自动」——用户看不到设置已经丢了 |
| [BUG-296](BUG-296-real-page-lanes-stale-client-bundle.md) | 已修 | 2026-11-21 | BUG-296：真页面车道只查 `lib/client.js` 存在、不查新鲜——源码改了未重建也能「绿」 |
| [BUG-295](BUG-295-attention-item-unbounded-approval-reason.md) | 已修 | 2026-11-21 | BUG-295：待办把整段审批理由塞进「一句话摘要」——一条挂起项占满整个面板 |
| [BUG-294](BUG-294-cultivation-no-pending-lies-about-empty-workspace.md) | 已修 | 2026-11-21 | BUG-294：培养页把「没有待处理记录」说成「这个工作区还没有培养记录」——采纳最后一条后自相矛盾 |
| [BUG-293](BUG-293-command-scope-hint-slot-crash.md) | 已修 | 2026-11-21 | BUG-293：命令作用域提示一渲染就崩——注入的 `list` 是 `undefined`，composer 槽每次加载都报错 |
| [BUG-292](BUG-292-cross-session-pending-approvals-not-aggregated.md) | 已修 | 2026-11-21 | BUG-292：待办只重建「本会话」的挂起项——别人会话里等着的审批，在自己的会话里看不到 |
| [BUG-291](BUG-291-cultivation-records-unreadable-in-panel.md) | 已修 | 2026-11-21 | BUG-291：培养页显示「培养记录尚未读到」，但目录里有记录、直连 RPC 也读得到 |
| [BUG-290](BUG-290-text-command-silent-no-op-without-session.md) | 已修 | 2026-11-20 | BUG-290：空白页里敲 `/req check …` 没有任何反馈——不报错、不建会话、不显示结果 |
| [BUG-289](BUG-289-human-loop-decision-journal-not-written.md) | 已修 | 2026-11-20 | BUG-289：human-loop 的「裁决回流」判据看错目录——产品写对了文件，车道自 v3 起永远红 |
| [BUG-288](BUG-288-attention-panel-list-missing.md) | 已结 | 2026-11-20 | BUG-288：attention-e2e 过了语言关仍卡在「待办页签 → 待办事项列表」20s 超时 |
| [BUG-287](BUG-287-session-search-locale-hardcoded.md) | 已修 | 2026-11-20 | BUG-287：探针/车道用英文 aria-label 定位会话搜索 —— 产品默认 zh 时整批导航失败 |
| [BUG-286](BUG-286-deliverables-check-v3-layout-unusable.md) | 已修 | 2026-11-20 | BUG-286：`deliverables-check` 无法审 v3 布局——runbook 的收场验收命令必 exit 2 |
| [BUG-285](BUG-285-upgrade-lane-frozen-identity-semantics.md) | 已修 | 2026-11-20 | BUG-285：upgrade-while-running 守卫冻结了已废止的「身份保留创建版本」语义（自 BUG-256 起常红） |
| [BUG-284](BUG-284-dev-wrapper-orphan-writer-holds-lease.md) | 已修 | 2026-11-20 | BUG-284：杀掉 dev wrapper 后 dsh 子进程成孤儿并持 writer lease ⇒ 下一次启动静默停写 |
| [BUG-283](BUG-283-dev-wrapper-home-missing-opaque-failure.md) | 已修 | 2026-11-20 | BUG-283：`pnpm company --home <不存在目录>` 初始化失败且无诊断（exit null / 空 stderr） |
| [BUG-282](BUG-282-release-stamp-check-asymmetry.md) | 已修 | 2026-11-19 | BUG-282：stamp 与 check 的 docs-only 判据不对称（stamp 先改 gitSha，check 还看 artifact） |
| [BUG-281](BUG-281-release-docs-only-rename.md) | 已修 | 2026-11-19 | BUG-281：release docs-only 对 rename 只按 name-only 判，code→docs rename 可能误判 |
| [BUG-280](BUG-280-release-docs-only-manual.md) | 已修 | 2026-11-19 | BUG-280：release docs-only 允许改 _dist/安装手册.md 而不重打/不校验 |
| [BUG-279](BUG-279-bundle-upgrade-no-backup.md) | 已修 | 2026-11-19 | BUG-279：bundle v3 pack.version 升级不备份旧 manifest/identity |
| [BUG-278](BUG-278-presence-unknown-status-label.md) | 已修 | 2026-11-19 | BUG-278：未知 status 保留后仍走 statusLabel unknown，且 revisionGap 不区分 |
| [BUG-277](BUG-277-presence-revision-gap-not-consumed.md) | 已修 | 2026-11-19 | BUG-277：revisionGap 只进 TeamViewLike，client/board/UI 不消费 |
| [BUG-276](BUG-276-catalog-json-unreadable-silent.md) | 已修 | 2026-11-19 | BUG-276：catalog.json 不可读时被静默重建，无 warning |
| [BUG-275](BUG-275-catalog-whitespace-final.md) | 已修 | 2026-11-19 | BUG-275：catalog 只判 size==0，纯空白 final 仍 present |
| [BUG-274](BUG-274-inventory-duplicate-gate.md) | 已修 | 2026-11-19 | BUG-274：inventory 重复项：gate 不判、checker 判，两门结论不一致 |
| [BUG-273](BUG-273-content-required-dirs.md) | 已修 | 2026-11-19 | BUG-273：content-manifest gate 的 REQUIRED_DIRS 不含 templates/methods/wiki/charters |
| [BUG-272](BUG-272-dev-command-probes.md) | 已修 | 2026-11-19 | BUG-272：DEV_COMMAND 只列 node tools\|checks\|tests，漏 node probes |
| [BUG-271](BUG-271-dev-command-pnpm-forms.md) | 已修 | 2026-11-19 | BUG-271：DEV_COMMAND 漏 `pnpm -s test`/`pnpm exec`/`npm run` 形式 |
| [BUG-270](BUG-270-check-rules-values.md) | 已修 | 2026-11-19 | BUG-270：check-rules 的 files 只判非空对象，不判 value 形状/文件存在 |
| [BUG-269](BUG-269-delivery-documents-refs.md) | 已修 | 2026-11-19 | BUG-269：delivery-rules 的 documents 只判非空对象，不判每个文件存在 |
| [BUG-268](BUG-268-seed-target-unsafe.md) | 已修 | 2026-11-19 | BUG-268：seed schema 只判 source/target 字符串，不判 target 安全/存在 |
| [BUG-267](BUG-267-manifest-version-unvalidated.md) | 已修 | 2026-11-19 | BUG-267：content/manifest.json 的 version 无判据，v2/缺 version 仍 PASS |
| [BUG-266](BUG-266-inventory-symlink-file.md) | 已修 | 2026-11-19 | BUG-266：content-manifest gate 的 allFiles 跳过 symlink 文件，symlink content 可绕过 inventory |
| [BUG-265](BUG-265-inventory-backslash-path.md) | 已修 | 2026-11-19 | BUG-265：content inventory 的 safeContentRel 只按 `/` 判 `..`，Windows 反斜杠可穿 |
| [BUG-264](BUG-264-pipeline-market-index.md) | 已修 | 2026-11-19 | BUG-264：RELEASE_PIPELINE_FILES 漏 market-index.mjs；市场索引变化不影响指纹 |
| [BUG-263](BUG-263-pipeline-install-manual.md) | 已修 | 2026-11-19 | BUG-263：RELEASE_PIPELINE_FILES 漏 install-manual.mjs；只改手册生成器，pipeline 指纹不变 |
| [BUG-262](BUG-262-content-manifest-refs-not-checked.md) | 已修 | 2026-11-18 | BUG-262：content/manifest.json 的 tiers 引用不校验存在/安全，缺文件仍 PASS |
| [BUG-261](BUG-261-content-manifest-extra-drift.md) | 已修 | 2026-11-18 | BUG-261：content/manifest.json 与盘面 34 个文件不一致，无对账门禁 |
| [BUG-260](BUG-260-catalog-json-symlink.md) | 已修 | 2026-11-18 | BUG-260：catalog.json 是 symlink 时被静默替换，无 warning |
| [BUG-259](BUG-259-catalog-empty-final.md) | 已修 | 2026-11-18 | BUG-259：catalog 把零字节 final.md 算 present，无判据 |
| [BUG-258](BUG-258-presence-deleted-no-reopen.md) | 已修 | 2026-11-18 | BUG-258：投影 deleted 后任何事件都被忽略，任务无法重建/重开 |
| [BUG-257](BUG-257-presence-unknown-status-ignored.md) | 已修 | 2026-11-18 | BUG-257：缺 revision 时未知 task status 被静默忽略 |
| [BUG-256](BUG-256-bundle-pack-mismatch.md) | 已修 | 2026-11-18 | BUG-256：bundle v3 pack.name/version 不校验与实际 pack 一致 |
| [BUG-255](BUG-255-bundle-created-at-invalid.md) | 已修 | 2026-11-18 | BUG-255：bundle v3 createdAt 任意字符串仍 ok |
| [BUG-254](BUG-254-lease-unreadable-lock-takeover.md) | 已修 | 2026-11-18 | BUG-254：不可读的 live lease 被当 stale 删除并抢占 |
| [BUG-253](BUG-253-allow-stale-arbitrary-reason.md) | 已修 | 2026-11-18 | BUG-253：--allow-stale 的理由是任意字符串，无审核/绑定 |
| [BUG-252](BUG-252-source-shape-no-dev-command-scan.md) | 已修 | 2026-11-18 | BUG-252：checkSourceShape 不扫 `pnpm`/dev 命令，只扫路径 |
| [BUG-251](BUG-251-persona-pnpm-methods-init.md) | 已修 | 2026-11-18 | BUG-251：shipped vp-eng persona 让运行时 operator 跑 `pnpm methods:init`（dev 脚本） |
| [BUG-250](BUG-250-preset-yaml-not-parsed.md) | 已修 | 2026-11-18 | BUG-250：组合目标/关键件只查非空，不 parse YAML：坏 preset 仍 PASS |
| [BUG-249](BUG-249-seed-json-empty-object-passes.md) | 已修 | 2026-11-18 | BUG-249：seed.json 空对象通过 checker，但 bootstrap 报「装配清单为空」 |
| [BUG-248](BUG-248-required-json-schema-only-parse.md) | 已修 | 2026-11-18 | BUG-248：REQUIRED_SHIPPED 的 JSON 只 parse 不验 schema：空对象也 PASS |
| [BUG-247](BUG-247-required-shipped-misses-content-templates.md) | 已修 | 2026-11-18 | BUG-247：REQUIRED_SHIPPED 漏 content/templates 的其他模板（strs/decision-memo/…） |
| [BUG-246](BUG-246-required-shipped-misses-delivery-templates.md) | 已修 | 2026-11-18 | BUG-246：REQUIRED_SHIPPED 漏 delivery-modes 的模板/文档面 |
| [BUG-245](BUG-245-required-shipped-misses-product-docs.md) | 已修 | 2026-11-18 | BUG-245：REQUIRED_SHIPPED 漏 product-types 的 document-map/glossary/overview/模板 |
| [BUG-244](BUG-244-required-shipped-misses-generic-content.md) | 已修 | 2026-11-18 | BUG-244：REQUIRED_SHIPPED 仍漏 content/manifest 的 generic/* 运行时文件 |
| [BUG-243](BUG-243-pipeline-fingerprint-sanitizer.md) | 已修 | 2026-11-18 | BUG-243：管线指纹不含 sanitizer/export-dist：只改发布管线，release:shape 仍给旧 _dist 盖章 |
| [BUG-242](BUG-242-presence-message-content-missing.md) | 已修 | 2026-11-18 | BUG-242：presenceFromEvents 对缺 content 的 message 事件抛 `content is not iterable` |
| [BUG-241](BUG-241-presence-unknown-phase-diverges.md) | 已修 | 2026-11-18 | BUG-241：未知 member phase 在事件板落 inactive、live 读模型落 unknown |
| [BUG-240](BUG-240-team-event-reopens-in-progress.md) | 已修 | 2026-11-18 | BUG-240：缺 revision 的投影任务仍可被旧 pending 事件打回 pending（in_progress → pending） |
| [BUG-239](BUG-239-catalog-unreadable-final-silent.md) | 已修 | 2026-11-18 | BUG-239：catalog 把不可读 final.md 仍算 present，warnings 为空 |
| [BUG-238](BUG-238-catalog-unreadable-throws.md) | 已修 | 2026-11-18 | BUG-238：catalog 对不可读 meta.md / motion-ledger.md 直接抛 EACCES，不转 warning |
| [BUG-237](BUG-237-required-shipped-empty-file.md) | 已修 | 2026-11-18 | BUG-237：REQUIRED_SHIPPED 只查 entry 存在，空 charter/空 manifest 仍 PASS |
| [BUG-236](BUG-236-allow-stale-no-reason.md) | 已修 | 2026-11-18 | BUG-236：release:shape 的 --allow-stale 不要求理由，warn 后仍 PASS |
| [BUG-235](BUG-235-source-fingerprint-includes-dev-readme.md) | 已修 | 2026-11-18 | BUG-235：sourceFingerprint 把 dev README.md 算进指纹，改 dev 文档让 _dist 假过期 |
| [BUG-234](BUG-234-preset-set-completeness-unchecked.md) | 已修 | 2026-11-18 | BUG-234：dsh.bundle.patch 只逐个校验目标，六角色 + 五 support 的集合完整性没断言 |
| [BUG-233](BUG-233-required-shipped-misses-runtime-content.md) | 已修 | 2026-11-18 | BUG-233：REQUIRED_SHIPPED 只列 12 个关键件，缺 templates/contracts/methods 仍 PASS |
| [BUG-232](BUG-232-catalog-empty-slug.md) | 已修 | 2026-11-18 | BUG-232：meta.md 的空 slug 被当成 `''`，不回退目录名、不告警 |
| [BUG-231](BUG-231-catalog-silent-symlink-dir.md) | 已修 | 2026-11-18 | BUG-231：catalog 静默跳过 deliverables 子目录 symlink，entries 少一条且 warnings 为空 |
| [BUG-230](BUG-230-team-event-overrides-missing-revision.md) | 已修 | 2026-11-18 | BUG-230：teamWithEventTasks 在投影任务缺 revision 时让旧事件覆盖 completed → pending |
| [BUG-229](BUG-229-diff-activity-partial-view.md) | 已修 | 2026-11-18 | BUG-229：diffActivity 对缺 members/tasks 的部分 TeamView 直接抛异常 |
| [BUG-228](BUG-228-shipped-shape-not-in-verify.md) | 已修 | 2026-11-18 | BUG-228：真实 tarball 的 shipped-shape 检查不在 verify / pre-push；源码泄漏只到 release 才红 |
| [BUG-227](BUG-227-release-shape-stale-dist.md) | 已修 | 2026-11-18 | BUG-227：release:shape 只判 tarball，不比对源码/HEAD；旧 _dist 仍 PASS |
| [BUG-226](BUG-226-shipped-shape-bundle-patch-unchecked.md) | 已修 | 2026-11-18 | BUG-226：shipped-shape 不验证 dsh.bundle.patch 的目标，缺 preset 的包仍 PASS |
| [BUG-225](BUG-225-shipped-shape-extensionless-dev-paths.md) | 已修 | 2026-11-18 | BUG-225：DEV_PATH 只认带扩展名的文件路径，目录级 dev 引用（tests/host/cultivation/）不判 |
| [BUG-224](BUG-224-shipped-shape-text-face-misses-content.md) | 已修 | 2026-11-18 | BUG-224：shipped-shape 的文本面不含 content/**，content 里的 dev 路径不判 |
| [BUG-223](BUG-223-shipped-shape-globs-unchecked.md) | 已修 | 2026-11-18 | BUG-223：shipped-shape 不验证 files 的 glob（content/**、presets/**），缺 content/presets 的包仍 PASS |
| [BUG-222](BUG-222-client-react-not-declared.md) | 已修 | 2026-11-17 | BUG-222：client bundle external 了 react / react/jsx-runtime，但 package.json 没有 react peer 或 inject |
| [BUG-221](BUG-221-client-inject-over-declared.md) | 已修 | 2026-11-17 | BUG-221：dsh.client.inject 声明 9 条依赖边，client factory 实际只 require 1 条 |
| [BUG-220](BUG-220-sourcemap-url-missing-maps.md) | 已修 | 2026-11-17 | BUG-220：两个 bundle 各留 sourceMappingURL，tarball 里 0 个 .map |
| [BUG-219](BUG-219-shipped-devdeps-workspace-protocol.md) | 已修 | 2026-11-17 | BUG-219：发布包 `devDependencies` 保留 21 条 `workspace:*`，解包 `npm install` 直接 EUNSUPPORTEDPROTOCOL |
| [BUG-218](BUG-218-readme-pnpm-runtime-prereq.md) | 已修 | 2026-11-17 | BUG-218：shipped README 把 pnpm 写成运行时前置，安装路径依赖 dev 包管理器且无 fallback |
| [BUG-217](BUG-217-client-inject-missing-primitives.md) | 已修 | 2026-11-17 | BUG-217：client bundle require dsh-client-ui-primitives，但 peer 与 dsh.client.inject 都没声明 |
| [BUG-216](BUG-216-shipped-comments-dev-paths.md) | 已修 | 2026-11-17 | BUG-216：shipped 代码/组合/技能注释里有 76 处 dev-only 路径，安装包内不可解析 |
| [BUG-215](BUG-215-shipped-readme-dev-links.md) | 已修 | 2026-11-17 | BUG-215：shipped README 的 5/5 相对链接指向包外，且含 dev 测试/probes/backlog 引用 |
| [BUG-214](BUG-214-shipped-prepack-missing-scripts.md) | 已修 | 2026-11-17 | BUG-214：发布包 `package.json` 的 `prepack` 指向不存在的 scripts/prepack-check.mjs |
| [BUG-213](BUG-213-tarball-ships-type-dts-majority.md) | 已修 | 2026-11-17 | BUG-213：tarball 的 lib 面 98% 是类型声明——135 个 `.d.ts` vs 2 个运行时 JS |
| [BUG-211](BUG-211-tools-readme-lib-purity-contradiction.md) | 已修 | 2026-11-17 | BUG-211：tools/README 仍说 lib「不启动进程、不联网」，但 tools/lib/probe 就是 web 启动管道 |
| [BUG-210](BUG-210-shipped-comments-dev-only-paths.md) | 已修 | 2026-11-17 | BUG-210：发布产物里的源码注释仍指向不随包分发的 tools/lib 路径 |
| [BUG-209](BUG-209-live-declarations-stale-after-split.md) | 已修 | 2026-11-17 | BUG-209：搬移后的两处 live 声明仍按旧树写：tests/README 的「lib → replay」与 lib-ownership Note 的库件数 |
| [BUG-208](BUG-208-face-boundaries-computed-imports.md) | 已修 | 2026-11-17 | BUG-208：face-boundaries 对计算型 import 不可见，checks/lib 与 probes/lib 又没有 tools/lib 那样的 keyless 图兜底 |
| [BUG-207](BUG-207-retired-path-misses-wave-renames.md) | 已修 | 2026-11-17 | BUG-207：retired-path 的退役前缀表没有登记这一波 77 个 renames，脚本注释里的旧家仍全绿 |
| [BUG-206](BUG-206-coveredby-evidence-does-not-execute.md) | 已修 | 2026-11-17 | BUG-206：coveredBy 只登记命令名，不证明该命令执行被覆盖的入口——probes/** / tools/** 的 pre-push 证据是空的 |
| [BUG-205](BUG-205-live-pointer-faces-miss-moved-libs.md) | 已修 | 2026-11-17 | BUG-205：live-pointer 守卫的扫描面没有随 63 个 lib 搬进 tools/lib / checks/lib / probes/lib |
| [BUG-204](BUG-204-ledger-branches-floor-cold-only.md) | 已修 | 2026-11-17 | BUG-204：ledger.ts 分支地板被冷环境实测拉低到 94，暖树上留出 6 点静默回归空间 |
| [BUG-203](BUG-203-coverage-ratchet-rename-resets-floor.md) | 已修 | 2026-11-17 | BUG-203：coverage-ratchet 对文件改名只发 note，旧键的高地板消失、新路径按新文件下限重新起算 |
| [BUG-202](BUG-202-refactor-drift-title-hash-and-duplicate-mask.md) | 已修 | 2026-11-17 | BUG-202：refactor-drift 的 `--hashes` 只证标题，`--compare` 又用集合差掩盖重复测试的删除 |
| [BUG-201](BUG-201-pre-push-paths-dot-prefix-unseen.md) | 已修 | 2026-11-16 | BUG-201：pre-push `--paths` 不规范化 `./` 前缀，合法路径被判未分类且不触发 lane |
| [BUG-200](BUG-200-coveredby-coverage-ratchet-not-executable.md) | 已修 | 2026-11-16 | BUG-200：coveredBy 的 `coverage-ratchet` 不是可执行命令，pre-push 打印的“证据”照跑即失败 |
| [BUG-199](BUG-199-pre-push-unseen-exits-zero.md) | 已修 | 2026-11-16 | BUG-199：pre-push 对 unseen 改动面只打印、仍 exit 0，未登记面可静默 push |
| [BUG-198](BUG-198-built-path-guard-false-red-js-source.md) | 已修 | 2026-11-16 | BUG-198：构建产物字面量守卫把合法的 `.js` 源码判红（sourceCandidates 只认 .ts/.tsx） |
| [BUG-197](BUG-197-built-path-guard-misses-docs-ts.md) | 已修 | 2026-11-16 | BUG-197：构建产物字面量守卫不扫 docs / `.ts`，文档里的旧 built 路径仍绿 |
| [BUG-196](BUG-196-typecheck-claim-guard-misses-checks-readme.md) | 已修 | 2026-11-16 | BUG-196：类型面计数守卫不扫 checks/README 等导航文档，旧分数仍可存活 |
| [BUG-195](BUG-195-live-pointer-guard-misses-presets-skills.md) | 已修 | 2026-11-16 | BUG-195：live 指针守卫不扫 presets / skills，随包分发的 SKILL 里旧 spec 路径仍绿 |
| [BUG-194](BUG-194-live-pointer-guard-misses-js-source.md) | 已修 | 2026-11-16 | BUG-194：live 指针守卫不扫 `.js` 源码注释，JS 模块里的旧 spec 路径仍绿 |
| [BUG-193](BUG-193-vitest-threshold-guard-accepts-directory.md) | 已修 | 2026-11-16 | BUG-193：覆盖率阈值守卫把目录当文件，阈值键仍可静默失效 |
| [BUG-192](BUG-192-surface-rules-tracked-path-completeness.md) | 已修 | 2026-11-16 | BUG-192：SURFACE_RULES 仍有 19 条 tracked 路径未分类，完备性 spec 只抽样 |
| [BUG-191](BUG-191-typecheck-coverage-counts-stale-docs.md) | 已修 | 2026-11-15 | BUG-191：两份 live 文档的类型面覆盖计数停在搬移前（227/245 与 226/244，实测 231/249） |
| [BUG-190](BUG-190-candidate-scan-comment-stale-spec.md) | 已修 | 2026-11-15 | BUG-190：candidate-scan 审计脚本的注释指向不存在的 candidate-scan-labels spec |
| [BUG-189](BUG-189-implemented-note-generic-english-stale-path.md) | 已修 | 2026-11-15 | BUG-189：implemented Note 仍指向已退役的 tests/content/generic-english.spec.ts |
| [BUG-188](BUG-188-implemented-note-ui-surface-stale-command.md) | 已修 | 2026-11-15 | BUG-188：implemented Note 里的 ui-surface 验证命令指向已搬走的 tests/host 路径 |
| [BUG-187](BUG-187-module-comments-stale-spec-paths.md) | 已修 | 2026-11-15 | BUG-187：模块头注仍把 keyless spec 指向搬移前的扁平 tests/lib 路径 |
| [BUG-186](BUG-186-pre-push-surface-rules-miss-src-lib-tools.md) | 已修 | 2026-11-15 | BUG-186：pre-push 的面规则只覆盖 client/presets/content，搬移面触发不到真入口 |
| [BUG-185](BUG-185-replay-lane-stale-built-presence-import.md) | 已修 | 2026-11-15 | BUG-185：replay 车道仍 import 搬移前的 built presence 路径，真入口确定性失败 |
| [BUG-184](BUG-184-vitest-coverage-thresholds-stale-host-paths.md) | 已修 | 2026-11-15 | BUG-184：vitest 覆盖率阈值仍指向搬移前的 5 个 host 路径，阈值静默失效 |
| [BUG-183](BUG-183-notes-root-symlink-followed.md) | 已修 | 2026-11-14 | BUG-183：notes-tree 只拦子条目 symlink，notes/ 根本身是 symlink 仍被跟随 |
| [BUG-182](BUG-182-fix-evidence-noop-commands.md) | 已修 | 2026-11-14 | BUG-182：fix-evidence 接受无操作命令当红/绿证据 |
| [BUG-181](BUG-181-multiline-code-span.md) | 已修 | 2026-11-14 | BUG-181：scanDocument 只按行找 code span 闭合，跨行行内代码被当结构 |
| [BUG-180](BUG-180-walk-company-dirs-windows-dotdot.md) | 已修 | 2026-11-14 | BUG-180：walkCompanyDirs 的 `..` 闸只按 `/` 分段，Windows `..\\` 可绕过 |
| [BUG-179](BUG-179-internal-dotdot-over-rejected.md) | 已修 | 2026-11-14 | BUG-179：walkCompanyDirs 拒绝所有 `..` 段，包括仍留在公司盘内的路径 |
| [BUG-178](BUG-178-fix-evidence-section-in-code-block.md) | 已修 | 2026-11-14 | BUG-178：fix-evidence 的节标题在代码块里也会命中，截到错误节 |
| [BUG-177](BUG-177-fix-evidence-valid-command-forms.md) | 已修 | 2026-11-14 | BUG-177：fix-evidence 命令解析把合法形态判成不可执行 |
| [BUG-176](BUG-176-json-fence-example-extracted.md) | 已修 | 2026-11-14 | BUG-176：legacy JSON 提取仍会命中围栏示例，示例账本盖过真实账本 |
| [BUG-175](BUG-175-fix-evidence-fake-command.md) | 已修 | 2026-11-14 | BUG-175：fix-evidence 只认命令前缀，不存在的脚本也能充当红/绿证据 |
| [BUG-174](BUG-174-notes-tree-symlink-invisible.md) | 已修 | 2026-11-14 | BUG-174：notes-tree 对 symlink 条目视而不见，链接 Note 绕过整道门 |
| [BUG-173](BUG-173-legacy-json-in-comment.md) | 已修 | 2026-11-14 | BUG-173：legacy json-ledger 的 JSON 块在 HTML 注释里仍被解析 |
| [BUG-172](BUG-172-split-table-row-double-backslash.md) | 已修 | 2026-11-14 | BUG-172：splitTableRow 把 `\\\|` 当转义竖线，合法单元格不切分 |
| [BUG-171](BUG-171-fix-evidence-deletion-surface.md) | 已修 | 2026-11-14 | BUG-171：fix-evidence 拒绝删除型修复——改动面路径已不在盘上 |
| [BUG-170](BUG-170-read-company-file-dotdot-subclass.md) | 已修 | 2026-11-14 | BUG-170：readCompanyFileAt 对越界 `../` 路径的 missing/unsafe 子类不稳定 |
| [BUG-169](BUG-169-markdown-unclosed-comment.md) | 已修 | 2026-11-14 | BUG-169：未闭合 HTML 注释静默吞掉后文，/prd check 报「没有需求」 |
| [BUG-168](BUG-168-markdown-inline-code-comment.md) | 已修 | 2026-11-14 | BUG-168：共享扫描器把行内代码里的 `<!--` 当注释开始，后续需求整段被吞 |
| [BUG-167](BUG-167-notes-tree-invalid-calendar-date.md) | 已修 | 2026-11-14 | BUG-167：notes-tree 只匹配日期形状，不校验真实日历日期 |
| [BUG-166](BUG-166-prd-changelog-format.md) | 已修 | 2026-11-14 | BUG-166：/prd check 不校验 changeLog 的日期/作者形状，非法日期也过门 |
| [BUG-165](BUG-165-slices-escaped-pipe.md) | 已修 | 2026-11-14 | BUG-165：Slices 表不认 Markdown 转义竖线，合法单元格被拆成两列 |
| [BUG-164](BUG-164-req-in-multiple-slices.md) | 已修 | 2026-11-14 | BUG-164：/prd check 不校验「一个 REQ 只能属于一个 slice」：同一 REQ 列进两个 slice 仍绿 |
| [BUG-163](BUG-163-notes-tree-rejected-status-unguarded.md) | 已修 | 2026-11-14 | BUG-163：notes-tree 状态行检查跳过 rejected/，负知识 Note 不受状态门约束 |
| [BUG-162](BUG-162-prd-html-comments-parsed-as-definitions.md) | 已修 | 2026-11-14 | BUG-162：PRD parser 不忽略 HTML 注释，注释里的示例仍成定义 |
| [BUG-161](BUG-161-pre-push-merge-commit-surface-skip.md) | 已修 | 2026-11-14 | BUG-161：pre-push 逐提交 diff-tree 漏 merge 提交的合并结果 |
| [BUG-160](BUG-160-req-check-raw-text-bom-fence.md) | 已修 | 2026-11-14 | BUG-160：`/req check` 仍按原始文本解析：BOM 缺头、围栏示例成幽灵需求 |
| [BUG-159](BUG-159-client-error-ring-empty-object-message.md) | 已修 | 2026-11-13 | BUG-159：错误环把非 Error 的 error 对象记成 `{}`，丢掉 event.message |
| [BUG-158](BUG-158-pre-push-zero-sha-range.md) | 已修 | 2026-11-13 | BUG-158：pre-push 按面选择在 zero SHA 场景漏检/崩溃 |
| [BUG-157](BUG-157-prd-duplicate-ac-slice-ids.md) | 已修 | 2026-11-13 | BUG-157：`/prd check` 不校验 AC/slice 身份唯一性 |
| [BUG-156](BUG-156-prd-gate-symlink-unreadable-fail-open.md) | 已修 | 2026-11-13 | BUG-156：present 闸门在 meta/drafts 不可读（symlink/越界）时静默放行 |
| [BUG-155](BUG-155-prd-gate-stale-session-cwd.md) | 已修 | 2026-11-13 | BUG-155：present 闸门按 session header cwd 解析相对路径，与 present 的实际工作目录不一致 |
| [BUG-154](BUG-154-prd-gate-numbering-empty-value.md) | 已修 | 2026-11-13 | BUG-154：present 闸门把 `numbering:` 空值当旧动议放行 |
| [BUG-153](BUG-153-prd-headings-fenced-code-blocks.md) | 已修 | 2026-11-13 | BUG-153：headings PRD 不识别围栏代码块，示例标题被当需求定义 |
| [BUG-152](BUG-152-prd-headings-crlf-bom.md) | 已修 | 2026-11-13 | BUG-152：CRLF/BOM 的 headings PRD 被判「没有定义小节」 |
| [BUG-151](BUG-151-upgrade-log-target-symlink-writes-outside.md) | 已修 | 2026-11-13 | BUG-151：upgrade log 目标被 symlink/目录占用时跟随写外或裸抛 EISDIR |
| [BUG-150](BUG-150-company-root-safety-spec-wrong-api-root.md) | 已结 | 2026-11-13 | BUG-150：`company-root-safety.spec.ts` 把 `join(workspace,'.dsh-company')` 传给要求 workspace 的 catalog/presented API，2 条假红 |
| [BUG-149](BUG-149-cultivation-root-symlink-writes-outside.md) | 已修 | 2026-11-13 | BUG-149：cultivation / revoke-journal / upgrade log 仍直拼 `.dsh-company`；根 symlink 时 records/methods/log 写 workspace 外 |
| [BUG-148](BUG-148-bundle-manifest-root-symlink-writes-outside.md) | 已修 | 2026-11-13 | BUG-148：bundle-manifest 仍直写 `.dsh-company/bundle.json`；根 symlink 时把身份写到 workspace 外 |
| [BUG-147](BUG-147-export-governance-symlink-root-writes-outside.md) | 已修 | 2026-11-13 | BUG-147：`exportGovernance` 仍直接拼 `.dsh-company/exports`；`.dsh-company` 是 symlink 时导出写 workspace 外 |
| [BUG-146](BUG-146-use-company-data-agent-team-projection-oom.md) | 已修 | 2026-11-13 | BUG-146：`useCompanyData` 新增 `useProjection('agentTeam')` 兜底后，client 生命周期 spec OOM（4GB heap，worker 退出） |
| [BUG-145](BUG-145-team-with-event-tasks-partial-view-crash.md) | 已修 | 2026-11-13 | BUG-145：`teamWithEventTasks` 假定 `agentTeam` view 必有 `members`/`tasks` 数组；partial view 直接抛 `reading 'map'`（4 条 client 生命周期 spec 红） |
| [BUG-144](BUG-144-write-gate-bypassed-by-direct-company-writes.md) | 已修 | 2026-11-13 | BUG-144：write gate 只覆盖新的 company-root 助手；`cultivation`/bundle/export 直接写盘仍绕过 `blockCompanyWrites` |
| [BUG-143](BUG-143-bootstrap-directory-entry-eexist.md) | 已修 | 2026-11-13 | BUG-143：bootstrap 的目录条目目标被文件占用时 `mkdir` 抛 EEXIST，`.dsh-company` 是文件会直接打断自举/启动 |
| [BUG-142](BUG-142-bootstrap-replace-directory-eisdir.md) | 已修 | 2026-11-13 | BUG-142：bootstrap `mode:'replace'` 目标被目录占用时写 `org.md` 抛 EISDIR；直接调用/补种路径未收成可读 warning |
| [BUG-141](BUG-141-cultivation-adopt-reject-verify-throws.md) | 已修 | 2026-11-13 | BUG-141：培养 `adopt` / `reject` / `verify` 在 records 根是文件/symlink 时抛 `UnsafeCultivationPathError`，没有可读回执 |
| [BUG-140](BUG-140-tasks-tab-still-empty-with-selected-team-task-session.md) | 已结 | 2026-11-13 | BUG-140：BUG-103 修复后，真页面选中含 `team/task` 的会话时任务板仍空（follow 流没把任务补进 TasksTab） |
| [BUG-139](BUG-139-cultivation-verify-after-revoke.md) | 已修 | 2026-11-13 | BUG-139：`/cultivation verify` 不检查 `revokedAt`：方法已撤回仍可回填「有用/没用」，与「采纳后验证」状态机冲突 |
| [BUG-138](BUG-138-presented-ledger-directory-eisdir.md) | 已修 | 2026-11-13 | BUG-138：`kb/deliverables-presented.json` 是目录时 `writePresentedLedger` EISDIR；审计/账本写异常且无回执 |
| [BUG-137](BUG-137-presented-ledger-symlink-read-outside.md) | 已修 | 2026-11-13 | BUG-137：`kb/deliverables-presented.json` 是 symlink 时 `readPresentedLedger` 跟随读外部账本，伪造 presented 直接生效 |
| [BUG-136](BUG-136-startup-settings-symlink-read-outside.md) | 已修 | 2026-11-13 | BUG-136：`startup.json` / `startup-options.json` 是 symlink 时读路径跟随读 workspace 外 JSON，外部设置直接生效 |
| [BUG-135](BUG-135-catalog-index-symlink-read-outside.md) | 已修 | 2026-11-13 | BUG-135：`kb/deliverables-index.json` 是 symlink 时 `readCatalog` 跟随读 workspace 外 JSON，UI 可显示伪造成品/已 present |
| [BUG-134](BUG-134-dsh-company-symlink-command-read-outside.md) | 已修 | 2026-11-13 | BUG-134：`.dsh-company` 是 symlink 时 `/prd` `/req` `/delivery` 会把 workspace 外文档当内部文档读并通过 |
| [BUG-133](BUG-133-startup-json-directory-eisdir.md) | 已修 | 2026-11-13 | BUG-133：`startup.json` / `startup-options.json` 是目录时 `writeAtomic` EISDIR；`/company-settings set` 直接异常，无回执 |
| [BUG-132](BUG-132-catalog-index-path-directory-eisdir.md) | 已修 | 2026-11-13 | BUG-132：`kb/deliverables-index.json` 是目录时 `regenerateCatalog` 抛 EISDIR；audit 可先写账本再失败 |
| [BUG-131](BUG-131-kb-symlink-catalog-writes-outside.md) | 已修 | 2026-11-13 | BUG-131：`.dsh-company/kb` 是 symlink 时，catalog 仍把 `deliverables-index.json` 写到 workspace 外（根级检查不够） |
| [BUG-130](BUG-130-cultivation-write-root-throws.md) | 已修 | 2026-11-13 | BUG-130：培养写入口（`correct`/`suggest`/`cultivation_propose`）在 `records/` 是文件/symlink 时抛 `UnsafeCultivationPathError`，模型工具直接失败 |
| [BUG-129](BUG-129-dsh-company-symlink-root-writes-outside.md) | 已修 | 2026-11-13 | BUG-129：`.dsh-company` 本身是 symlink 时，catalog/export/startup 等 host 写路径会写到 workspace 外 |
| [BUG-128](BUG-128-bootstrap-replace-follows-symlink-write-outside.md) | 已修 | 2026-11-13 | BUG-128：bootstrap 的 `mode:'replace'` 会跟随 workspace 内 symlink，把 `org.md`/`owners.md` 写到 workspace 外 |
| [BUG-127](BUG-127-cultivation-records-file-throws.md) | 已修 | 2026-11-13 | BUG-127：培养 `records/` 是文件或 symlink 时，`/cultivation check` 与 `archive` 直接抛 `UnsafeCultivationPathError`，没有可读回执 |
| [BUG-126](BUG-126-workflow-concurrent-same-name-pairing-swap.md) | 已修 | 2026-11-13 | BUG-126：同名并发 background workflow 的 run↔call 配对会互换 jobId（r1 拿 c2，r2 拿 c1） |
| [BUG-125](BUG-125-audit-symlink-canonicalizes-to-target.md) | 已修 | 2026-11-13 | BUG-125：`/deliverables audit` 对 symlink final 会 canonical 到目标：审计 x 却把账本写成 y |
| [BUG-124](BUG-124-lease-lock-directory-path-blocks.md) | 已修 | 2026-11-13 | BUG-124：`company-pack.lock` 被目录（或 symlink→目录）占住时 lease 永远「竞争失败」，不报坏形状也不接管 |
| [BUG-123](BUG-123-startup-json-corrupt-silent-auto.md) | 已修 | 2026-11-13 | BUG-123：`startup.json` 损坏时静默回退「全自动」：`/company-settings show` 显示 productType=auto，不报 corruption |
| [BUG-122](BUG-122-catalog-root-file-symlink-enotdir.md) | 已修 | 2026-11-13 | BUG-122：`deliverables` / `deliverables-archive` **根本身是文件或 symlink** 时 `regenerateCatalog` 直接 ENOTDIR 抛错；审计命令可先写账本再失败 |
| [BUG-121](BUG-121-company-settings-blocked-host-writes.md) | 已修 | 2026-11-13 | BUG-121：`dataBlocked` 的 host 仍能 `/company-settings set` 写 `startup.json` + 重派生 options；命令只在「无 workspace」时用 blocked 文案 |
| [BUG-120](BUG-120-startup-settings-dangerous-session-cwd.md) | 已修 | 2026-11-13 | BUG-120：startup settings 的 per-agent workspace 不做危险落点校验；会话 cwd 是 tmpdir 时会在 `/var/folders/.../T` 写 `.dsh-company/startup-options.json` |
| [BUG-119](BUG-119-lease-blocked-host-writes-startup-options.md) | 已修 | 2026-11-13 | BUG-119：lease 已判 dataBlocked 的第二个 host 仍会写 workspace 的 `startup-options.json`（startup settings 不走写 gate） |
| [BUG-118](BUG-118-member-events-dropped-without-team-projection.md) | 已修 | 2026-11-13 | BUG-118：`agentTeam` 投影缺席时 `teamWithEventTasks` 仍只认 task 事件；`team/member` 已在线但「在场」空行 |
| [BUG-117](BUG-117-cultivation-adopt-as-missing-slug.md) | 已修 | 2026-11-13 | BUG-117：`/cultivation adopt <id> as`（`as` 后缺 slug）不报用法错误，静默用默认 `method-<id>` 部署方法 |
| [BUG-116](BUG-116-release-inventory-misses-wiki-template-shared-skill.md) | 已修 | 2026-11-13 | BUG-116：`export-dist` / `release-smoke` 的发布清单不覆盖 wiki 模板与共享 skill；缺包时发布门仍绿 |
| [BUG-115](BUG-115-lease-takeover-no-fencing-old-writer.md) | 已修 | 2026-11-13 | BUG-115：lease 的 stale 接管只换锁不 fence 旧 writer；旧 host 恢复后两个 writer 同时写公司数据 |
| [BUG-114](BUG-114-governance-export-corrupt-ledger-drops-old-snapshot.md) | 已修 | 2026-11-13 | BUG-114：`exportGovernance` 在账本 corrupt/不可导出时仍整体替换 `exports/`，旧 `ledger.json` 被删；warning 却说「保留上次快照」 |
| [BUG-113](BUG-113-command-doc-symlink-outside-workspace.md) | 已修 | 2026-11-13 | BUG-113：`/prd` `/req` `/delivery` 通过 deliverables 里的 symlink 读 workspace 外文档（`statSync`/`readFileSync` 跟随） |
| [BUG-112](BUG-112-team-task-unassign-keeps-old-owner.md) | 已修 | 2026-11-13 | BUG-112：任务被取消认领时 `teamWithEventTasks` 保留旧 ownerName，任务板仍显示原负责人 |
| [BUG-111](BUG-111-saved-workspace-non-atomic-write.md) | 已修 | 2026-11-13 | BUG-111：`writeSavedWorkspace` 直接 `writeFileSync`，崩溃/半写会把「最近 workspace」截断成坏 JSON（无原子写、无备份） |
| [BUG-110](BUG-110-governance-export-rm-before-rename.md) | 已修 | 2026-11-13 | BUG-110：`exportGovernance` 的目录替换先 `rm` 旧导出、再 `rename` staging；中途失败会丢掉上一份可用导出 |
| [BUG-109](BUG-109-catalog-warnings-dropped-in-audit-present.md) | 已修 | 2026-11-13 | BUG-109：`regenerateCatalog` 的坏形状 warnings 只在 boot 日志出现；`/deliverables audit` 与 present 投影路径静默丢弃 |
| [BUG-108](BUG-108-catalog-symlink-final-outside.md) | 已修 | 2026-11-13 | BUG-108：成品目录的 `final.md` / `meta.md` 指向 workspace 外的 symlink 仍被当成有效成品（`statSync` 跟随） |
| [BUG-107](BUG-107-deliverables-audit-multi-space-path.md) | 已修 | 2026-11-13 | BUG-107：`/deliverables audit` 用单空格重新 join path token，连续空格目录无法审计（会审计到另一个路径） |
| [BUG-106](BUG-106-lease-pid-reuse-blocks-writer.md) | 已修 | 2026-11-13 | BUG-106：writer lease 只用 PID 存活判 stale；PID 被无关进程复用后旧锁永久挡住新 writer（`startedAt` 不参与） |
| [BUG-105](BUG-105-stream-error-not-rendered-in-board-dag-tasks.md) | 已修 | 2026-11-13 | BUG-105：follow 流失败时任务板/看板/DAG 静默空或旧，只有「在场」显示 `streamError` |
| [BUG-104](BUG-104-team-task-merge-no-revision-null-view.md) | 已修 | 2026-11-13 | BUG-104：任务板 merge 不看 revision：旧 `team/task` 事件可覆盖更新的 `agentTeam` 投影；无投影时事件被整段丢掉 |
| [BUG-103](BUG-103-tasks-tab-empty-despite-team-task-events.md) | 已修 | 2026-11-13 | BUG-103：`team_task_create` 已在会话日志落 `team/task`，但「任务板」页签在隔离 home 里仍显示「还没有共享任务」 |
| [BUG-102](BUG-102-req-delivery-rule-path-traversal.md) | 已修 | 2026-11-13 | BUG-102：模型可写的 `meta.md` 用 `deliveryMode` / `productType` 路径穿越，让 `/delivery`、`/req` 读 workspace 里自造的规则并判通过 |
| [BUG-101](BUG-101-concurrent-home-smoke-stale-v2-and-lease-timing.md) | 已修 | 2026-11-13 | BUG-101：`concurrent-home-smoke` 仍按 v2 读 `home/bundle.json`，v3 下必 ENOENT；lease 断言在 banner 后立即读输出，第二个 writer 告警晚到 → `blocked=0` 假红 |
| [BUG-100](BUG-100-export-dist-deletes-old-before-pack.md) | 已修 | 2026-11-13 | BUG-100：`export-dist` 在 `npm pack` 之前就删掉旧 `_dist` 产物；pack 失败后旧包/旧手册都没了 |
| [BUG-099](BUG-099-deliverables-audit-nonexistent-final.md) | 已修 | 2026-11-13 | BUG-099：`/deliverables audit` 接受不存在的 `final.md`，`true` 还会把 slug 写进账本，未来同 slug 成品自动继承「已 present」 |
| [BUG-098](BUG-098-presence-pending-transition-shows-deleted.md) | 已修 | 2026-11-13 | BUG-098：任务从 `in_progress` 回到 `pending` 时，在场动态显示「已删除」（live 差分与事件折算同错） |
| [BUG-097](BUG-097-workflow-runs-mispair-failed-call.md) | 已修 | 2026-11-13 | BUG-097：`workflow_runs` 把「失败在 run-start 之前」的同名调用配给下一次 run，丢掉 jobId/背景态并把真 run 报成 lost |
| [BUG-096](BUG-096-deliverables-catalog-directory-eisdir.md) | 已修 | 2026-11-13 | BUG-096：成品目录扫描把 `meta.md` / `kb/motion-ledger.md` 目录当文件读，`regenerateCatalog` 抛 EISDIR；`final.md` 是目录也算成品 |
| [BUG-095](BUG-095-workspace-resolution-accepts-tmp-root.md) | 已修 | 2026-11-13 | BUG-095：workspace 解析把系统临时根 `/tmp`（及其真身 `/private/tmp`）当可用项目目录，公司数据会写进共享 tmp |
| [BUG-094](BUG-094-bundle-manifest-id-path-traversal.md) | 已修 | 2026-11-12 | BUG-094：v2 `bundle.json` 的 `id` 未校验，升级 v3 时 `identityBackupPath` 路径穿越，宿主在 home 外写文件 |
| [BUG-093](BUG-093-cultivation-legacy-migration-invalid-slug.md) | 已修 | 2026-11-12 | BUG-093：legacy 方法层迁移把非法 slug（大写/空格/超长）原样搬进公司级方法根，之后 check 报孤儿、revoke 无法处理 |
| [BUG-092](BUG-092-cultivation-propose-empty-fields.md) | 已修 | 2026-11-12 | BUG-092：`cultivation_propose` 接受空 expectation/body，写出一条坏记录并回报 `recorded:true` |
| [BUG-091](BUG-091-cultivation-check-revoked-broken-unsafe.md) | 已修 | 2026-11-12 | BUG-091：`/cultivation check` 对账口径漏：撤回后仍报「记录缺方法」、坏记录不计数、非法 methodSlug 直接抛错 |
| [BUG-090](BUG-090-cultivation-revoke-unreachable-records-deletes-method.md) | 已修 | 2026-11-12 | BUG-090：方法层是 home 级、records 是 workspace 级，`/cultivation revoke` 只读当前 workspace：records 不可达或方法在别 workspace 时仍删方法并报「标记 0 条记录」 |
| [BUG-089](BUG-089-boot-without-workspace-settings-not-injected.md) | 已修 | 2026-11-12 | BUG-089：host boot 无 workspace 后补选/用会话 cwd 设的策略，回执说「下一轮生效」但 section 根本没注册 |
| [BUG-088](BUG-088-shipped-links-excludes-wiki-template.md) | 已修 | 2026-11-12 | BUG-088：`shipped-links` 整目录排除 `wiki-template/`，模板内除 `index.md` 外的坏链接 verify 与 spec 都抓不到 |
| [BUG-087](BUG-087-wiki-template-copy-path-repo-only.md) | 已修 | 2026-11-12 | BUG-087：wiki 模板的 `cp -R` 路径是仓库路径，安装用户无法照做；面板提示也不给安装包路径 |
| [BUG-086](BUG-086-strategy-button-tooltip-no-values.md) | 已修 | 2026-11-12 | BUG-086：策略按钮 tooltip 不列生效值；多字段/长 wiki 时 label 被截断，用户无法从 tooltip 补全 |
| [BUG-085](BUG-085-startup-options-read-limit-fixed-fixture.md) | 已修 | 2026-11-12 | BUG-085：选项读上限 64 行对内容增长不设防；「最坏形状」spec 只钉当前 2+3 内容，超限时面板静默空下拉 |
| [BUG-084](BUG-084-wiki-pointer-lexical-path-permission.md) | 已修 | 2026-11-12 | BUG-084：wiki 指针用词法路径判「可写 / 只读」：symlink 内→外被标可写，`index.md` 是目录也算可用 |
| [BUG-083](BUG-083-company-settings-host-command-strings-mixed-language.md) | 已修 | 2026-11-12 | BUG-083：en 会话里 `/company-settings` 的命令描述、用法与「未知字段」错误仍是中文；A8 的 typed 字典没覆盖 host 命令面 |
| [BUG-082](BUG-082-strategy-panel-stale-wiki-check.md) | 已修 | 2026-11-12 | BUG-082：wiki 目录搬走后，策略面板仍显示「可写 / 只读」；`show` 与注入已说失效 |
| [BUG-081](BUG-081-strategy-panel-reads-session-workspace-command-writes-host.md) | 已修 | 2026-11-12 | BUG-081：会话 cwd 与 host workspace 不同时，策略面板读会话盘、命令写 host 盘——保存成功但面板永远不认 |
| [BUG-080](BUG-080-en-tab-title-map-missing-strategy.md) | 已修 | 2026-11-12 | BUG-080：`ui-scene-smoke --lang en` 的页签标题映射漏了「策略」→「Strategy」，en 检查 9/10 假红，第 10 页签无覆盖 |
| [BUG-079](BUG-079-ceo-teammate-spawn-header-no-child-channel.md) | 已修 | 2026-11-11 | BUG-079：CEO teammate header 列 `spawn`，但它没有可用的 child 通道；`controlsChildren` 也与 vp-eng teammate 矛盾 |
| [BUG-078](BUG-078-teammate-dead-subagent-control-tools.md) | 已修 | 2026-11-11 | BUG-078：teammate 继承 Lead 组合后仍装 `list_subagents`/`send_to_subagent`，但没有 child 可用 |
| [BUG-077](BUG-077-teammate-header-omits-team-collaboration.md) | 已修 | 2026-11-11 | BUG-077：teammate header 只列 spawn，却说“未列=本座位不可用”；team_task_*/消息协作面实际在场 |
| [BUG-076](BUG-076-support-root-still-has-team-tools-policy.md) | 已修 | 2026-11-11 | BUG-076：support root 不再有 team header，但仍拿到 vendor `team:policy` 与全套 team 工具；guard 只拦 `spawn_teammate` |
| [BUG-075](BUG-075-eng-teaming-schema-rule-duplicated.md) | 已修 | 2026-11-11 | BUG-075：`eng-teaming` 一边说 schema 引擎事实住 workflow contract，一边又复述“分支不传 schema” |
| [BUG-074](BUG-074-per-agent-inject-not-reinstalled-on-service-change.md) | 已修 | 2026-11-11 | BUG-074：per-agent 注入用 WeakSet 短路，service re-provide 后 policy/workflow_runs 可能不重装 |
| [BUG-073](BUG-073-readme-one-shot-child-team-tools-stale.md) | 已修 | 2026-11-11 | BUG-073：company-pack README 仍写 one-shot child 可见 Team 工具，与 0.2.1 守卫相反 |
| [BUG-072](BUG-072-support-root-can-spawn-team.md) | 已修 | 2026-11-11 | BUG-072：support preset 作为 root 仍能 spawn_teammate，“不组队”只是文案 |
| [BUG-071](BUG-071-capability-header-not-installed-wording.md) | 已修 | 2026-11-11 | BUG-071：capability header 的“未列通道未安装”对 teammate 是假话 |
| [BUG-070](BUG-070-delegation-maxdepth-example-wrong.md) | 已修 | 2026-11-11 | BUG-070：delegation.md 的 `maxDepth` 例子在绝对语义下不成立 |
| [BUG-069](BUG-069-tier-policy-gate-coverage.md) | 已修 | 2026-11-11 | BUG-069：T1/T2 标注与 10% 政策线都能穿过 content 门禁 |
| [BUG-068](BUG-068-base-clean-deployment-case-language.md) | 已修 | 2026-11-11 | BUG-068：base-clean 漏掉部署个案语言——默认章程仍带“公司财务 agent 案 / 日期待核” |
| [BUG-067](BUG-067-process-docs-dead-pointers.md) | 已修 | 2026-11-11 | BUG-067：`process-docs` 搬家后仍有 4 处死指针 |
| [BUG-066](BUG-066-coo-person-level-staffing-without-roster.md) | 已修 | 2026-11-11 | BUG-066：COO 要求“列到人”，但没有 seat 级名册；fresh 盘会误判“没人” |
| [BUG-065](BUG-065-cfo-rate-card-missing.md) | 已修 | 2026-11-11 | BUG-065：CFO 的“费率基准”没有事实出处——org.md / CHARTER / policy-lines 都没有费率 |
| [BUG-064](BUG-064-methods-not-product-type-aware.md) | 已修 | 2026-11-11 | BUG-064：business-software 成默认，CFO/COO/VP-Sales 方法仍是项目制 |
| [BUG-063](BUG-063-bootstrap-process-docs-always-hardware.md) | 已修 | 2026-11-11 | BUG-063：fresh 盘恒播 hardware-software 编号合同，business-software 部署拿到五层硬软合同 |
| [BUG-062](BUG-062-default-product-type-contradicts-business.md) | 已修 | 2026-11-11 | BUG-062：默认 `productType=hardware-software` 与公司业务 / 机会清单相反 |
| [BUG-061](BUG-061-product-type-allowed-values-drift.md) | 已修 | 2026-11-11 | BUG-061：产品类型允许值多源——project-services 被 agent 面点名，checker 不认；CMO 章程漏 business-software |
| [BUG-060](BUG-060-readonly-command-session-workspace.md) | 已修 | 2026-11-10 | BUG-060：`/req` / `/prd` 被启动态 `dataBlocked` 挡住，picker 会话的只读校验必须重启 |
| [BUG-059](BUG-059-quality-loop-audit-r2-session-index.md) | 已修 | 2026-11-10 | BUG-059：质量环 audit 的原文索引跨轮全局，R2 换新 verifier session 会被误报 `not-verbatim` |
| [BUG-058](BUG-058-command-datablocked-reason.md) | 已修 | 2026-11-10 | BUG-058：`/req` / `/prd` 的 `dataBlocked` 回执丢掉真实原因，并声称「无 workspace/身份/lease 问题」 |
| [BUG-057](BUG-057-command-slug-path-traversal.md) | 已修 | 2026-11-10 | BUG-057：`/req check` / `/prd check` 的 slug 未校验，`..` 可读出 deliverables 根 |
| [BUG-056](BUG-056-quality-loop-verdict-hash-trailing-newline.md) | 已修 | 2026-11-10 | BUG-056：quality-loop `verdict-r1.md` 的 body-sha256 口径易错——首次真跑 audit `body-modified` |
| [BUG-055](BUG-055-team-role-packet-missing-taskbook.md) | 已修 | 2026-11-10 | BUG-055：team 角色包没有任务书路径，成员签名行指向不存在的 `drafts/ceo.md` |
| [BUG-054](BUG-054-dev-rehearsal-kb-policy-lines-missing.md) | 已修 | 2026-11-10 | BUG-054：dev/rehearsal 盘缺 `policy-lines.md` / `review-protocol.md`，COO/CFO 判据闭合不了 |
| [BUG-053](BUG-053-cancel-does-not-abort-subagent-retry.md) | 已修 | 2026-11-09 | BUG-053：取消 parent turn 不能中止 `subagent_retry` 的阻塞 child——root/child 都没有 `turn/end` |
| [BUG-052](BUG-052-worker-leaf-control-surface.md) | 已修 | 2026-11-09 | BUG-052：worker leaf 的工具面仍可见 `list_subagents` / `send_to_subagent`，与“无 control”声明不一致 |
| [BUG-051](BUG-051-worker-orchestrator-leaf-cap-contract.md) | 已修 | 2026-11-09 | BUG-051：worker-orchestrator 的“1–2 个 leaf”只是 persona——4 件 brief 下实际起 4 个 leaf |
| [BUG-050](BUG-050-retry-depth-fix-fails-in-real-assembly.md) | 已修 | 2026-11-09 | BUG-050：BUG-045 的深度修复在真实装配下失效——CMO depth 2 仍能经 `subagent_retry` 起出 depth 3 worker |
| [BUG-049](BUG-049-model-contract-retry-drift.md) | 已修 | 2026-11-09 | BUG-049：delegation-model 声明面漂移——两个已落合同仍标 `planned`，`subagent_retry` 注册/深度不在模型 |
| [BUG-048](BUG-048-ui-golden-brand-name-drift.md) | 已修 | 2026-11-09 | BUG-048：`ui-scene-smoke --isolated --golden` 红——金样仍写“梦之队 CEO”，页面已收窄为“CEO” |
| [BUG-047](BUG-047-worker-family-handbook-scope.md) | 已修 | 2026-11-09 | BUG-047：worker-orchestrator（及 worker-researcher）被注入公司手册，违背 worker family 的边界 |
| [BUG-046](BUG-046-parent-cannot-verify-child-preset-depth.md) | 已修 | 2026-11-09 | BUG-046：父代理看不到 child 的 `agentPreset` / `delegationDepth`，worker family 与深度只能信自述 |
| [BUG-045](BUG-045-subagent-retry-depth-budget-bypass.md) | 已修 | 2026-11-09 | BUG-045：`subagent_retry` 的默认 `maxDepth: 3` 绕过 CMO 等 preset 的行级深度预算 |
| [BUG-044](BUG-044-background-job-lost-on-restart.md) | 已修 | 2026-11-08 | BUG-044：后台 workflow job 不跨宿主重启——job_list 空、job_output unknown，结果/通知丢失 |
| [BUG-043](BUG-043-list-subagents-includes-teammates.md) | 已修 | 2026-11-08 | BUG-043：`list_subagents` 把 teammate 也列出来，与 `list_agents` 名册重叠且描述未说明 |
| [BUG-042](BUG-042-list-subagents-lastturnend-missing.md) | 已修 | 2026-11-08 | BUG-042：`list_subagents` 的 `lastTurnEnd` 在真实装配里恒缺——sessionQuery 在 isolate 组内 |
| [BUG-041](BUG-041-host-restart-orphans-inflight-child.md) | 已修 | 2026-11-08 | BUG-041：宿主重启后 in-flight child 成孤儿——child 记 interrupted，父收不到终态也查不到 |
| [BUG-040](BUG-040-workflow-schema-text-answer-discarded.md) | 已修 | 2026-11-08 | BUG-040：workflow 带 schema 的分支只回文本 → 父代理拿到 null，文本答案被丢弃且无诊断 |
| [BUG-039](BUG-039-workflow-result-truncation-lossy-spill.md) | 已修 | 2026-11-08 | BUG-039：workflow 大结果被 50k 硬截断，spill 文件也是截断副本——缺的段找不回来 |
| [BUG-038](BUG-038-workflow-branch-nested-delegation-result.md) | 已修 | 2026-11-08 | BUG-038：workflow 分支内再委派时，分支返回值把回执和结论拼在一起（schema 分支会 null） |
| [BUG-037](BUG-037-root-team-tool-shadowing.md) | 已修 | 2026-11-08 | BUG-037：根会话的团队版控制名 shadow 全局版——契约说“根不是成员”，实际根就是 Lead |
| [BUG-036](BUG-036-workflow-schema-enum-type.md) | 已修 | 2026-11-08 | BUG-036：workflow `agent({schema})` 的 enum/const 必须配 type，但模型面描述没说 |
| [BUG-035](BUG-035-short-circuit-withstand-undefined.md) | 已修 | 2026-11-06 | BUG-035：串在回路里的装置只有 25 A/10 s 包络，未定义短路电流耐受 |
| [BUG-034](BUG-034-no-absolute-time-source-for-signed-records.md) | 已修 | 2026-11-06 | BUG-034：无电池设备没有绝对时间源——签名事件记录的时间戳不可用于举证 |
| [BUG-033](BUG-033-revoke-recovery-body-edit-loss.md) | 已修 | 2026-10-27 | BUG-033：revoke 崩溃恢复会把“已撤销 + 用户后改正文”的记录回滚成旧全文 |
| [BUG-032](BUG-032-r3-rerecord-not-replayable.md) | 已修 | 2026-10-23 | BUG-032：r3 重录不可重放——子代理显式 send_message 后，重放侧消息 id 位移 |
| [BUG-031](BUG-031-orient-scenario-children-file-shape.md) | 已修 | 2026-10-20 | BUG-031：orient --scenario 对 children 为文件形状的场景 ENOTDIR 崩——runBundleView 只当目录读 |
| [BUG-030](BUG-030-diagnose-approval-outcome.md) | 已修 | 2026-10-20 | BUG-030：diagnose 审批判读字段错位——读想象键读不到真日志的 outcome，每条审批都失真 |
| [BUG-029](BUG-029-committed-web-token-recurrence.md) | 已修 | 2026-10-20 | BUG-029：观察窗 token 再次随 runtime 日志入库——BUG-013 的路径级修复没有升成类级 |
| [BUG-028](BUG-028-pending-material-anchor-granularity.md) | 已修 | 2026-10-19 | BUG-028：闸门④的锚粒度与手册纪律不一致——一条总锚覆盖多任务时被判「行动幻觉」 |
| [BUG-027](BUG-027-false-dependency-ready-badge.md) | 已修 | 2026-10-19 | BUG-027：「依赖已就绪」是假信号——徽章口径被放宽成"依赖都完成了"，与实际假信号正相反 |
| [BUG-026](BUG-026-owner-missing-from-team-projection.md) | 已修 | 2026-10-19 | BUG-026：owner 全线缺失——`agentTeam` 投影不带 `ownerName`，看板/依赖图/任务板全显示「未分配」 |
| [BUG-025](BUG-025-ledger-reads-wrong-data-face.md) | 已修 | 2026-10-19 | BUG-025：台账面板读错了数据面——不是 993 条成品，是 40 行动议表 |
| [BUG-024](BUG-024-cultivation-row-loses-action-after-failure.md) | 已修 | 2026-10-18 | BUG-024：命令面失败后，那一行的「采纳」按钮消失（疑似 pending 卡死或行降级） |
| [BUG-023](BUG-023-cultivation-float-actions-dead.md) | 已修 | 2026-10-18 | BUG-023：培养面板浮出成浮窗后，行内动作点了没反应 |
| [BUG-022](BUG-022-ask-user-unbounded-timeout-override.md) | 已修 | 2026-10-18 | BUG-022：模型可单次调用把问询窗口要回无界（`timeout: -1`）——无人值守驱动仍会静默停住 |
| [BUG-021](BUG-021-ask-user-question-no-scripted-answer-path.md) | 已修 | 2026-10-17 | BUG-021：`ask_user_question` 的脚本化回答通道缺失——RPC 驱动会永久挂在问询上 |
| [BUG-020](BUG-020-converge-crash-untracked-journal.md) | 已修 | 2026-10-16 | BUG-020：converge 在「角色刚写、未入库的 journal」上崩，且崩后无续跑路径 |
| [BUG-019](BUG-019-final-present-evidence-lost.md) | 已修 | 2026-10-16 | BUG-019：`final-not-presented` 的判别盲区（会话日志残缺时不可证伪）——**本案经查为真阳性** |
| [BUG-018](BUG-018-authorship-instance-preset-false-positive.md) | 已修 | 2026-10-16 | BUG-018：署名审计把同角色的多实例 preset 判成「署名不实」（假阳性 10 条） |
| [BUG-017](BUG-017-record-hygiene-residue.md) | 已修 | 2026-10-12 | BUG-017：评审面记录残留——缺陷计数 3/4/5 并存、stray 断链、台账叙述与 diff 出入、缺 convergence Note |
| [BUG-016](BUG-016-converge-self-description-drift.md) | 已修 | 2026-10-12 | BUG-016：converge 自述三处失真——幽灵旗标 --plan、plan 文案、完成 TODO |
| [BUG-015](BUG-015-charter-backfill-evidence-date-coupling.md) | 已修 | 2026-10-12 | BUG-015：backfill 证据路径写死「今天」——隔天补登必写断链 |
| [BUG-014](BUG-014-charter-backfill-dedupe-false-skip.md) | 已修 | 2026-10-12 | BUG-014：--charter-backfill 查重假跳过——COO 缺 ai-sprint-2026 历史纪要，卡上记了假绿 |
| [BUG-013](BUG-013-e2e-driver-token-committed.md) | 已修 | 2026-10-12 | BUG-013：观察窗 token 随无关 e2e driver 入库——「永不提交密钥」被误 add 击穿 |
| [BUG-012](BUG-012-same-model-hats-independent-review-overclaim.md) | 已修 | 2026-10-11 | BUG-012：一个模型戴五顶帽子——「异人复核」独立性有限且全程未声明 |
| [BUG-011](BUG-011-instruction-carries-unverified-guess.md) | 已修 | 2026-10-11 | BUG-011：lead 指令夹带未证实猜测——同分钟两条"补正"撤回 |
| [BUG-010](BUG-010-scheduler-single-point-hitl-freeze.md) | 已修 | 2026-10-11 | BUG-010：调度单点——lead 被 HITL 阻塞则全队冻结，授权无关的工作也停摆 |
| [BUG-009](BUG-009-star-topology-no-lateral-channel.md) | 已修 | 2026-10-11 | BUG-009：分歧消解缺「对账回合」——总裁决/并列留档之前，两造没对齐过一句 |
| [BUG-008](BUG-008-recon-pack-archive-drift.md) | 已修 | 2026-10-10 | BUG-008：recon-pack 存量判据漂移（final 无 present 事件 + meta 词表过时） |
| [BUG-007](BUG-007-collaboration-probe-false-positives.md) | 已修 | 2026-10-09 | BUG-007：协作探针接受无操作/错误状态，且等待不存在的第2轮 |
| [BUG-006](BUG-006-ceo-meta-vocab-drift.md) | 已修 | — | BUG-006：CEO 产出 meta.md 词表外值（类型/结果两字段越表） |
| [BUG-005](BUG-005-dual-signoff-single-door-routing.md) | 已修 | — | BUG-005：双签线在多门形态退化为单签——request_signoff 按发起会话路由，CEO 人无批准通道 |
| [BUG-004](BUG-004-claim-yield-not-machine-readable.md) | 已修 | — | BUG-004：占位约定可裁但不可机判——让位无机器可查标记 + 占位后重读对手文件非强制 |
| [BUG-003](BUG-003-present-no-role-gate.md) | 已修 | — | BUG-003：present 工具无角色门禁——任意角色根会话可 present 过程稿直呈用户，绕过成品专属性 |
| [BUG-002](BUG-002-dual-ceo-silent-supersession.md) | 已修 | — | BUG-002：多人模式双 CEO 门无检测——已收口 final 被另一门静默改版取代 |
| [BUG-001](BUG-001-manual-truncation.md) | 已修 | — | BUG-001：公司手册超出 agent-instructions maxBytes——尾部在所有角色会话被截断 |
