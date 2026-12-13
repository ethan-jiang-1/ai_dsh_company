# fixed_bugs/ · 已修复缺陷卡（L0 热池）

从 [`../../bugs/`](../../bugs/README.md) 迁入；迁卡边界见 [AGENTS.md](AGENTS.md)。本页独占本目录 L0 活卡索引（共 72 张）；L1 冷账见 [../ledger.json](../ledger.json)，L2 原文回溯运行 `pnpm backlog:history -- BUG-NNN`。归档总枢见 [`../README.md`](../README.md)，制度见 [`../../README.md`](../../README.md)。

## L0 热池清单（按编号倒序）

| BUG | 状态 | opened | 标题 |
|---|---|---|---|
| [BUG-675](BUG-675-org-roster-parser-fail-opens-vacant-and-solo-ceo.md) | 已修 | 2026-12-13 | BUG-675：`parseOrgRosterDirectReports` 对 `org.md` 的空缺/移除标注与单人 CEO 全员 fail-open 放行 |
| [BUG-674](BUG-674-compliance-guard-only-checks-vpeng-impersonation.md) | 已修 | 2026-12-13 | BUG-674：`compliance-guards` 仅拦 `vp-eng` 用职能名拉通用子代理，其余四席 VP 均可跨职能冒名拉人 |
| [BUG-679](BUG-679-subagent-chat-title-stale-snapshot-locale-and-double-inject-leak.md) | 已修 | 2026-12-13 | BUG-679：`registerSubagentChatTitle` 冷启标题永不随投影刷新，且双重嵌套 `slots.inject` 在重挂时抛错 |
| [BUG-673](BUG-673-en-self-role-defer-regex-mismatch.md) | 已修 | 2026-12-13 | BUG-673：英文版对当前角色点击 `Note it for later` 因 `/自己/` 正则失配必报错 |
| [BUG-671](BUG-671-tuning-a-role-stale-ui-and-missing-non-ceo.md) | 已修 | 2026-12-13 | BUG-671：`tuning-a-role` 滞后 Dec-10 专页且仅挂 CEO，非 CEO 答无设置页并泄路径 |
| [BUG-670](BUG-670-inline-coaching-defer-fails-without-scene.md) | 已修 | 2026-12-13 | BUG-670：无现场打开一句话立规矩浮层时，点「先记一笔」可点却报正文空 |
| [BUG-669](BUG-669-cultivation-selection-shadowed-by-message-quotes.md) | 已修 | 2026-12-13 | BUG-669：划选培养入口被官方 `message-quotes` 独占截断，真实 Web 完全不可达 |
| [BUG-680](BUG-680-verdict-hash-tool-breaks-after-cd-and-bypasses-secondary-write-gate.md) | 已修 | 2026-12-13 | BUG-680：`quality_loop_verdict_hash` 在 `working_directory` `cd` 后失效，且绕过次工作区停写闸门与文件名校验 |
| [BUG-678](BUG-678-workspace-fence-allows-writes-to-readonly-roots-and-omits-apply-patch.md) | 已修 | 2026-12-13 | BUG-678：工作区读围栏对只读白名单根同时放行 `write`/`edit` 且完全漏掉 `apply_patch` |
| [BUG-677](BUG-677-secondary-corrupt-v99-workspace-bypasses-write-gate.md) | 已修 | 2026-12-13 | BUG-677：次工作区 `bundle.json` 损坏或为更高版本（`v99`）时，`/deliverables audit` 与 `/company-settings set/reset` 绕过停写闸门直接落盘写入 |
| [BUG-676](BUG-676-cultivation-fails-after-working-directory-cd.md) | 已修 | 2026-12-13 | BUG-676：会话用 `working_directory` `cd` 进工作区子目录后，全部 `/cultivation` 与 `cultivation_propose` 失效 |
| [BUG-672](BUG-672-workspace-fence-allows-entire-pack-root.md) | 已修 | 2026-12-13 | BUG-672：工作区读围栏将整个 `packRoot` 放行而非仅 `content/` 与 `presets/`，导致角色可 `grep` 读取插件源码且 `explore-evidence` 判绿放行 |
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

## L1 冷账摘要

- 已剪枝 607 张（区间：BUG-001..BUG-211、BUG-213..BUG-608）；通过 [../ledger.json](../ledger.json) + `pnpm backlog:history -- BUG-NNN` 按需还原 L2 原文。
