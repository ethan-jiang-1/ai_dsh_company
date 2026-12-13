# fixed_bugs/ · 已修复缺陷卡（L0 热池）

从 [`../../bugs/`](../../bugs/README.md) 迁入；迁卡边界见 [AGENTS.md](AGENTS.md)。本页独占本目录 L0 活卡索引（共 99 张）；L1 冷账见 [../ledger.json](../ledger.json)，L2 原文回溯运行 `pnpm backlog:history -- BUG-NNN`。归档总枢见 [`../README.md`](../README.md)，制度见 [`../../README.md`](../../README.md)。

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
| [BUG-575](BUG-575-pnpm-window-foreground-task-killed-on-agent-turn-or-restart.md) | 已修 | 2026-12-06 | BUG-575：pnpm window 前台常驻依赖 agent 后台任务保活，任务回收/服务重启后观察窗立即死亡 |
| [BUG-430](BUG-430-session-search-always-times-out-on-real-homes.md) | 已修 | 2026-12-01 | BUG-430：`session_search` 在真实 home 上 100% 超时——每个角色被自己的史官能力拖住 |
| [BUG-429](BUG-429-roles-read-outside-session-workspace.md) | 已修 | 2026-12-01 | BUG-429：角色的 `read`/`glob` 能读到会话工作区之外——一个公司会话读出了同机另一个公司盘的台账 |
| [BUG-428](BUG-428-company-roles-mount-bash-approval-storm.md) | 已修 | 2026-12-01 | BUG-428：公司角色还挂着 `tool-bash`——「公司现在在忙什么」这种普通提问就会弹 danger-full-access 审批卡 |
| [BUG-411](BUG-411-resource-tabs-draft-affordance-and-recent-motions-layout.md) | 已修 | 2026-11-28 | BUG-411：动议卷宗草稿按钮缺少可点视觉暗示，且高管档案「近期参与动议」三列硬挤截断 |
| [BUG-410](BUG-410-hq-cold-start-history-session-shows-workspace-basename.md) | 已修 | 2026-11-28 | BUG-410：冷启动未打开的历史会话在 HQ 总览显示工作区目录名，与左侧栏「未命名」口径不一致 |
| [BUG-409](BUG-409-hq-ledger-and-deliverables-missing-use-projection-pulse.md) | 已修 | 2026-11-28 | BUG-409：HQ「台账与成品」页漏传 `useProjection`，导致 Host `companySessionPulse` 实时失效刷新在总部失效 |
| [BUG-408](BUG-408-hq-cultivation-readonly-false-count-dangling-pointer-and-pronoun-mismatch.md) | 已修 | 2026-11-28 | BUG-408：HQ 培养工坊跨角色只读巡检误报全工作区记录数、指向不存在的下方区块且第一人称错位 |
| [BUG-407](BUG-407-prepush-serial-pipeline-duplicate-vitest-and-double-web-boot.md) | 已修 | 2026-11-27 | BUG-407：`pre-push` 多面提交仍耗时 3m21s：`vitest related` 与 `targeted` 双次冷启重复跑、`client-load`/`preset` 双次冷启 Web、11 步全串行 |
| [BUG-406](BUG-406-regression-coverage-prepush-cpu-saturation-and-timeouts.md) | 已修 | 2026-11-27 | BUG-406：`pre-push` 无并发上限重跑全量 Vitest 覆盖率触发 CPU 过载，导致多项 1–5s 测试膨胀超时与本机卡顿 |
| [BUG-292](BUG-292-cross-session-pending-approvals-not-aggregated.md) | 已修 | 2026-11-21 | BUG-292：待办只重建「本会话」的挂起项——别人会话里等着的审批，在自己的会话里看不到 |
| [BUG-291](BUG-291-cultivation-records-unreadable-in-panel.md) | 已修 | 2026-11-21 | BUG-291：培养页显示「培养记录尚未读到」，但目录里有记录、直连 RPC 也读得到 |
| [BUG-290](BUG-290-text-command-silent-no-op-without-session.md) | 已修 | 2026-11-20 | BUG-290：空白页里敲 `/req check …` 没有任何反馈——不报错、不建会话、不显示结果 |
| [BUG-288](BUG-288-attention-panel-list-missing.md) | 已结 | 2026-11-20 | BUG-288：attention-e2e 过了语言关仍卡在「待办页签 → 待办事项列表」20s 超时 |
| [BUG-150](BUG-150-company-root-safety-spec-wrong-api-root.md) | 已结 | 2026-11-13 | BUG-150：`company-root-safety.spec.ts` 把 `join(workspace,'.dsh-company')` 传给要求 workspace 的 catalog/presented API，2 条假红 |
| [BUG-140](BUG-140-tasks-tab-still-empty-with-selected-team-task-session.md) | 已结 | 2026-11-13 | BUG-140：BUG-103 修复后，真页面选中含 `team/task` 的会话时任务板仍空（follow 流没把任务补进 TasksTab） |
| [BUG-079](BUG-079-ceo-teammate-spawn-header-no-child-channel.md) | 已修 | 2026-11-11 | BUG-079：CEO teammate header 列 `spawn`，但它没有可用的 child 通道；`controlsChildren` 也与 vp-eng teammate 矛盾 |
| [BUG-078](BUG-078-teammate-dead-subagent-control-tools.md) | 已修 | 2026-11-11 | BUG-078：teammate 继承 Lead 组合后仍装 `list_subagents`/`send_to_subagent`，但没有 child 可用 |
| [BUG-077](BUG-077-teammate-header-omits-team-collaboration.md) | 已修 | 2026-11-11 | BUG-077：teammate header 只列 spawn，却说“未列=本座位不可用”；team_task_*/消息协作面实际在场 |
| [BUG-076](BUG-076-support-root-still-has-team-tools-policy.md) | 已修 | 2026-11-11 | BUG-076：support root 不再有 team header，但仍拿到 vendor `team:policy` 与全套 team 工具；guard 只拦 `spawn_teammate` |
| [BUG-075](BUG-075-eng-teaming-schema-rule-duplicated.md) | 已修 | 2026-11-11 | BUG-075：`eng-teaming` 一边说 schema 引擎事实住 workflow contract，一边又复述“分支不传 schema” |
| [BUG-074](BUG-074-per-agent-inject-not-reinstalled-on-service-change.md) | 已修 | 2026-11-11 | BUG-074：per-agent 注入用 WeakSet 短路，service re-provide 后 policy/workflow_runs 可能不重装 |
| [BUG-073](BUG-073-readme-one-shot-child-team-tools-stale.md) | 已修 | 2026-11-11 | BUG-073：company-pack README 仍写 one-shot child 可见 Team 工具，与 0.2.1 守卫相反 |
| [BUG-072](BUG-072-support-root-can-spawn-team.md) | 已修 | 2026-11-11 | BUG-072：support preset 作为 root 仍能 spawn_teammate，“不组队”只是文案 |
| [BUG-071](BUG-071-capability-header-not-installed-wording.md) | 已修 | 2026-11-11 | BUG-071：capability header 的“未列通道未安装”对 teammate 是假话 |
| [BUG-066](BUG-066-coo-person-level-staffing-without-roster.md) | 已修 | 2026-11-11 | BUG-066：COO 要求“列到人”，但没有 seat 级名册；fresh 盘会误判“没人” |
| [BUG-065](BUG-065-cfo-rate-card-missing.md) | 已修 | 2026-11-11 | BUG-065：CFO 的“费率基准”没有事实出处——org.md / CHARTER / policy-lines 都没有费率 |
| [BUG-064](BUG-064-methods-not-product-type-aware.md) | 已修 | 2026-11-11 | BUG-064：business-software 成默认，CFO/COO/VP-Sales 方法仍是项目制 |
| [BUG-063](BUG-063-bootstrap-process-docs-always-hardware.md) | 已修 | 2026-11-11 | BUG-063：fresh 盘恒播 hardware-software 编号合同，business-software 部署拿到五层硬软合同 |
| [BUG-062](BUG-062-default-product-type-contradicts-business.md) | 已修 | 2026-11-11 | BUG-062：默认 `productType=hardware-software` 与公司业务 / 机会清单相反 |
| [BUG-061](BUG-061-product-type-allowed-values-drift.md) | 已修 | 2026-11-11 | BUG-061：产品类型允许值多源——project-services 被 agent 面点名，checker 不认；CMO 章程漏 business-software |
| [BUG-060](BUG-060-readonly-command-session-workspace.md) | 已修 | 2026-11-10 | BUG-060：`/req` / `/prd` 被启动态 `dataBlocked` 挡住，picker 会话的只读校验必须重启 |
| [BUG-058](BUG-058-command-datablocked-reason.md) | 已修 | 2026-11-10 | BUG-058：`/req` / `/prd` 的 `dataBlocked` 回执丢掉真实原因，并声称「无 workspace/身份/lease 问题」 |
| [BUG-057](BUG-057-command-slug-path-traversal.md) | 已修 | 2026-11-10 | BUG-057：`/req check` / `/prd check` 的 slug 未校验，`..` 可读出 deliverables 根 |
| [BUG-055](BUG-055-team-role-packet-missing-taskbook.md) | 已修 | 2026-11-10 | BUG-055：team 角色包没有任务书路径，成员签名行指向不存在的 `drafts/ceo.md` |
| [BUG-053](BUG-053-cancel-does-not-abort-subagent-retry.md) | 已修 | 2026-11-09 | BUG-053：取消 parent turn 不能中止 `subagent_retry` 的阻塞 child——root/child 都没有 `turn/end` |
| [BUG-049](BUG-049-model-contract-retry-drift.md) | 已修 | 2026-11-09 | BUG-049：delegation-model 声明面漂移——两个已落合同仍标 `planned`，`subagent_retry` 注册/深度不在模型 |
| [BUG-047](BUG-047-worker-family-handbook-scope.md) | 已修 | 2026-11-09 | BUG-047：worker-orchestrator（及 worker-researcher）被注入公司手册，违背 worker family 的边界 |
| [BUG-045](BUG-045-subagent-retry-depth-budget-bypass.md) | 已修 | 2026-11-09 | BUG-045：`subagent_retry` 的默认 `maxDepth: 3` 绕过 CMO 等 preset 的行级深度预算 |

## L1 冷账摘要

- 已剪枝 568 张（区间：BUG-001..BUG-044、BUG-046、BUG-048、BUG-050..BUG-052、BUG-054、BUG-056、BUG-059、BUG-067..BUG-070、BUG-080..BUG-139、BUG-141..BUG-149、BUG-151..BUG-211、BUG-213..BUG-287、BUG-289、BUG-293..BUG-405、BUG-412..BUG-427、BUG-431..BUG-574、BUG-576..BUG-608）；通过 [../ledger.json](../ledger.json) + `pnpm backlog:history -- BUG-NNN` 按需还原 L2 原文。
