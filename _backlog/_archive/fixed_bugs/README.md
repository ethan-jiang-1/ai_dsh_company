# fixed_bugs/ · 已修复缺陷卡

从 [`../../bugs/`](../../bugs/README.md) 迁入。卡片保留文件名和讨论正文，状态行记录修复判定，卡顶写 `留痕：` 行（`Note <路径>` / `commit <sha>` / `none — 理由`；判据 = 章程「缺陷的通道」）。编号计数器唯一家 = [`../../bugs/README.md`](../../bugs/README.md)（本文件不复述数字，避免两处漂）。归档索引 = [`../README.md`](../README.md)，制度 = [`../../README.md`](../../README.md)。

- **BUG-544..565**（2026-12-05，客户端 UI/UX 全批 22 张 / 1 P0 + 21 P1）：按 A–F 六组共享根因落修（独立只读盲审结论见 [_backlog/bugs/README.md](../../bugs/README.md) 批次核验）——① 布局/CSS 原语（`.wk-hub-bar` 显式 `flex: none` 不再被内容压扁、抽出 `.wk-tablist-scroll` 让 `SegmentedControl` 滑块按固有宽度对齐、`390px` 长串断词与 trigger 换行、空白培养会话 composer 沉底、实例横幅迁入 `styles.ts` 底部高对比浮层）；② HQ 组合接线（`openHq` 透传 `options`、`MotionCommandDock` 选中后经 `sessions.binding().ctx.conversation.input` 还焦点、零会话/零工作区前置守卫与 Toast）；③ 隔离判据（`@` 角色源按会话预设门控、`company-role` 资源回填实读 `sessionId`、公司父链 subagent 保留、归档沿父链展开 + 活体待办按工作区 `cwd` 过滤、`turn/end` 只清算 `open` 问询）；④ 委派身份与分屏能力（`agentTeam.members` 覆盖继承的 `ceo`、Lead 归属不回落到子节点、`split()` 真实 `paneId` 显式落位）；⑤ 资源/命令面（动议 slug 日期前缀双向归一、失败态带 `CompanyKey` 渲染期翻译、账本/索引语言下传与结构化 `writeError`、空白会话 `command/executed` Toast）；⑥ 培养/策略表单（`context.ref.turn` 落盘、`recordsProblem` 不可读态、`resetNonce` 清失败草稿）——
  [544](BUG-544-role-profile-cultivate-drops-cultivation-role.md) · [545](BUG-545-hq-cultivation-blank-composer-crushes-trigger-menu.md) · [546](BUG-546-motion-dossier-catalog-ledger-slug-prefix-mismatch.md) · [547](BUG-547-hq-open-role-profile-and-unscoped-role-resource-cross-workspace-mismatch.md) · [548](BUG-548-company-resources-failure-message-freezes-locale.md) · [549](BUG-549-at-role-autocomplete-leaks-into-standard-sessions.md) · [550](BUG-550-motion-command-dock-traps-focus-after-insert.md) · [551](BUG-551-instance-guard-banner-low-contrast-and-header-overlap.md) · [552](BUG-552-deliverables-audit-leaks-chinese-errors-in-en.md) · [553](BUG-553-cultivation-adopted-stuck-loading-on-records-problem.md) · [554](BUG-554-blank-session-slash-command-executes-with-zero-ui-feedback.md) · [555](BUG-555-delegation-flow-and-dag-misidentify-teammates-as-ceo.md) · [556](BUG-556-split-preset-clobbers-active-tab-when-rightbar-narrow-or-full.md) · [557](BUG-557-pending-questions-ignores-turn-end-leaving-aborted-asks-stuck.md) · [558](BUG-558-collect-non-company-excludes-company-parent-subagents.md) · [559](BUG-559-hub-bar-collapses-vertically-and-intercepts-tab-clicks.md) · [560](BUG-560-segmented-control-indicator-desyncs-in-narrow-panes-and-hq.md) · [561](BUG-561-chat-cards-overflow-on-unbreakable-strings-390px.md) · [562](BUG-562-cultivation-compose-drops-turn-on-submit-persisting-last-turn.md) · [563](BUG-563-archived-parent-subagents-and-cross-ws-live-pending-leak.md) · [564](BUG-564-strategy-panel-retains-failed-wiki-draft-after-reset.md) · [565](BUG-565-hq-open-role-profile-with-zero-sessions-kicks-user-silently.md)；同族补修 [566](BUG-566-hq-starter-scenario-zero-workspace-closes-hq.md)（零工作区「试用此场景」先关 HQ 再失败，与 565 同口径守卫）· [567](BUG-567-hq-starter-scenario-silently-overwrites-unsent-draft.md)（有未发送草稿时 starter 静默覆盖，改为确认后覆盖/保留）。证据提交 `42b4f8f1` / `ec0487e5` / `e9b51358` / `6e125dd3` / `373a1240` / `d5df99ea`。

## 修复流水（倒序）
- **BUG-668**（2026-12-10，P1）：推门直聊空白的根因是「extension 接管 kind = 连 body 一起接管」这条上游契约被半个实现踩中；修法撤销接管、标题改走 title 座位（`cd630dee`）。
- **BUG-666**（2026-12-09，P2）：承接 BUG-662 的覆盖空洞——退役的 `CultivationView`/`CultivationTab` 两份 spec 曾顺带覆盖收件箱/采纳区分支，加上本轮新增分支只补了部分用例，`coverage:ratchet` 从 7 处逐步收敛到 2 处。补测后 **`coverage-ratchet: PASS（305 文件；基线 2026-12-08；豁免 4 条）`**（用例 3588 → 3601）。
- **BUG-665**（2026-12-09，P2，commit `6b18c5bb`）：`coverage:ratchet` 在并行 worker 下把整轮判成"覆盖率运行本身失败"（根因是某处客户端代码连 `localhost:3000` 的 unhandled rejection 被并行放大），拿不到判据。修法 = 并行失败自动单 worker 重试一次；遗留（根因定位 + 5 处覆盖回归）记在卡内。
- **BUG-662**（2026-12-09，P2，commit `56ad523e`）：本轮新增分支没配测试 + 旧 spec 退役留下空洞，`coverage:ratchet` 报 7 处回归（cultivation-data / BoardSections / Inbox / company-guide / cultivation / browser-audit）。修法 = 补五组用例（mergeEnViews 分支、面板空标题 zh/en、journal 降级两分支、check/revoke typed error、redactHostPaths 前缀），不 `--update` 基线；覆盖率运行本身在本机因 `:3000` 连接被拒未复跑，卡内记为已知限制。
- **BUG-663**（2026-12-09，P2，commit `56ad523e`）：`UnsafeCultivationPathError` / `UnsafeCompanyPathError` 的 message 带 `<home>/…` 绝对路径，命令边界原样渲染 ⇒ 回执泄漏主机路径（同族第十一处）。修法 = `redactHostPaths()` 把 `/…/.dsh-company/`、`/…/company/methods/` 收敛成相对位置，两处渲染前过它。
- **BUG-661**（2026-12-09，P2，commit `691e545f`）：`/req check` 缺需求文档的回执拼 `dir` 绝对路径（`<home>/…/deliverables/<slug>/drafts`）。修法 = `.dsh-company/deliverables/<slug>/drafts`，与 /deliverables、/delivery 口径统一；用例钉住旧拼法不得回流。
- **BUG-660**（2026-12-09，P2，commit `1623ff5d`）：`/delivery check` 缺 meta.md 的回执拼 `root` 绝对路径，`resolveDeliverablePath`（/delivery、/req、/prd 共用）三条形状错误同形；改 `.dsh-company/deliverables/<slug>`，与 `/deliverables audit` 口径统一。
- **BUG-659**（2026-12-09，P2，commit `1455cd30`）：`/cultivation revoke` **成功**回执拼 `methodDir` 绝对路径（`<dshHome>/company/methods/<role>/<slug>`），与同族失败文案（648/657）和 archive 的相对位置口径不一致。修法 = 改 `company/methods/<role>/<slug>`；用例钉住旧拼法不得回流。
- **BUG-658**（2026-12-09，P2，commit `24b3f410`）：命令边界的 errno 兜底自 BUG-647 起说「写入培养数据失败…磁盘已满」，但同一层也接住 `check`/`archive` 的**读取**失败 ⇒ 把人引到"清磁盘"。修法 = `cultivationIoErrnoText`（旧名留 `@deprecated` 别名），文案改「读写…不可读或不可写」。
- **BUG-657**（2026-12-09，P2，commit `3cd9f17c`）：`/cultivation check` 的「记录目录不可达」写死 `recordsDir` 绝对路径，`revoke` 同款守卫同形，`check` 逐条读方法失败还拼原始 errno（含 `<home>/company/methods/…/SKILL.md`）——写入/路径泄漏家族第八处。修法 = 两处改无路径文案 + 读方法失败走 `cultivationFailureReason`；用例钉住三种拼法不得回流。
- **BUG-656**（2026-12-09，P2，commit `9115d418`）：`/deliverables audit` 成功回执直接拼 `store.kind`（`domain`/`file` = Cordis 存储域 / 工作区文件）⇒ 用户看到「presented 账本 = domain」。修法 = `ledgerStoreLabel()` 映射「应用存储 / 工作区文件」，未知值原样保留；用例先红后绿。
- **BUG-655**（2026-12-09，P2，commit `b4d59beb`）：三档组合档的 EN 清洁度把同一个 HQ 空间算两次（审计 `hqTabTexts` + 种盘抓取同名）⇒ 日志声称「10 个页签/HQ 视图」而唯一视图只有 6。修法 = `mergeEnViews()` 去重（后到覆盖先到），车道改用它；同档日志变 6 视图仍 ALL PASS，新增用例。
- **BUG-654**（2026-12-09，P2，commit `f0462b96`）：`/deliverables audit` 回执把 `warnings.length` 当坏形状条数，而 warnings 混合了「旧索引不可读/备份失败/目录不安全」⇒ 误报「另有 N 条坏形状被跳过」。修法 = `CatalogResult.badShapeCount` 结构化计数（扫描阶段取），`regenerationOutcome` 只用它；两条用例先红后绿。
- **BUG-653**（2026-12-09，P2，commit `460d0503`）：`acquireCompanyLease` 的失败 reason 直接拼原始 errno（含 `<dshHome>/company-pack.lock` 绝对路径），而它经 `blockedCompanyText` 进用户可见回执——同族第七处站点。修法 = `reason`/`reasonEn` 走共享 `writeFailureClause`；用例先红后绿；`governance-export` 等只进日志的插值保留原文。
- **BUG-652**（2026-12-09，P2，commit `dbf788a8`）：presented 账本的写入失败与损坏告警直接拼原始 errno（含主机绝对路径 + 临时文件名），损坏告警还带 `state.path`（DSH_HOME 绝对账本路径）——同族第五、六处站点。修法 = 统一走 `writeFailureClause`、损坏告警去掉绝对路径；用例先红后绿。
- **BUG-651**（2026-12-09，P2，commit `6374f25d`）：presented 账本写失败的 warning 直接拼 `(error as Error).message` ⇒ kb 不可写时 `/deliverables audit` 回执含 `EACCES: permission denied, open '<home>/…/deliverables-presented.json.<uuid>.tmp'`（同族第四处）。修法 = 改用共享 `writeFailureClause`；用例先红后绿。
- **BUG-650**（2026-12-09，P2，commit `bb0a252a`）：`/deliverables audit` 的索引写回失败把 `(error as Error).message` 拼进回执 ⇒ 只读 kb 下渲染 `EACCES: permission denied, open '<home>/…/deliverables-index.json.20854.<uuid>.tmp'`（第三处站点）。修法 = 归一逻辑下沉到 `host/fs/write-failure.ts`（`writeFailureClause`），catalog 与 cultivation 共用；新增用例。
- **BUG-649**（2026-12-09，P2，commit `6900600d`）：BUG-647 的归一文案只有面向"记录写入"的一句，却同时接住方法层写入（adopt/revoke）⇒ 只读方法层时提示「写入培养记录失败」，用户误判失败面。文案改为「写入培养数据失败（…）：工作区或方法层目录不可写…」，保留 errno 码与不回显路径；`revoke` 独立文案不受影响。
- **BUG-648**（2026-12-09，P2，commit `8abe25f2`）：撤回失败的回执直接拼 `(error as Error).message` ⇒ 只读方法盘下把 `Permission denied: '<home>/…/methods/<role>/<slug>'` 渲染进用户文案（与 BUG-647 同族、命令体内自己拼文案绕过了命令边界）。修法 = `cultivationFailureReason()` 归一为无路径短句（errno 码或错误类名），与 BUG-647 共用 errno 判定；CJK 棘轮按惯例登记。
- **BUG-647**（2026-12-09，P2，commit `7cf97bb3`）：只读工作区下 `/cultivation correct` 的回执直接渲染 Node 原始串（英文 errno + 主机绝对路径 + 含 UUID 的临时文件名，无行动建议）。根因 = 命令边界只接三类 typed error，写入类 errno 被 rethrow。修法 = `cultivationWriteErrnoText()` 归一五种写入 errno 为本地化一句话建议、不回显路径，其它异常仍 fail-loud；用例覆盖三真三假输入 + 边界接线。
- **BUG-646**（2026-12-09，P2，commit `dd47c862`）：BUG-641 把 EN 清洁度扩到 HQ 四空间后，CI 与 fresh-clone 的 EN 档仍跑 `--seeded --lang en`（不传 `--audit-layout` ⇒ `hqTabTexts` 为空 ⇒ 实际只覆盖 2 个页签）。修法 = 两个 workflow 升为 `--seeded --audit-layout --lang en`（本地实测 10 视图 ALL PASS），新增 CI 形状守卫。
- **BUG-645**（2026-12-09，P2，commit `8881a0d7`）：CDP 驱动拉 Chrome 只有一次机会，偶发 `DevToolsActivePort never appeared` 会让整档真浏览器车道红在启动阶段（单跑同档即绿），且 `stdio: 'ignore'` 不收集退出码 ⇒ 不可重试、不可诊断。修法 = 抽出 `startChrome(profileDir)`，失败 kill 残留 + 换一次性 profile 重试一次，错误带 `chrome exit={code,signal}`；新增守卫。
- **BUG-644**（2026-12-09，P2，commit `19deb16f`）：TS 迁移残留三件——`primitives.module.css` 里随全页壳退役的 6 个死类（含 reduced-motion / focus-visible 分组引用）、`company-guide` 内联复制的 `isNonCompanyPreset` 判据、`export-dist.ts` 的 `run-gates.mjs` 死注释指针。删规则/合并判据/清指针 + 两条具名守卫（CSS 退役类不得回归、判据单一事实源）。刻意保留 `asset-consumers` 的 `.mjs` needle（spec 明确要求）与 postmortem 原文引用。
- **BUG-643**（2026-12-09，P2，commit `09a5d3cf`）：`--seeded` 与 `--audit-layout` 合跑时恒红——`--audit-layout` 多写 2 张 demo 会话，侧栏列表变长后目标卡被虚拟化/滚出可视区，`getByText(...).click()` 只能超时（提到 8s 仍红）。修法 = `clickSeededSession(page,title)` 先用侧栏会话搜索框筛出目标再点、再清空；三处调用点统一；抽出 `expandSidebarWorkspaceGroups` 去重（dup 门禁）。四档车道全绿。
- **BUG-642**（2026-12-09，P2，commit `3125f0ad`）：审计的 `enterActiveSessionKeyless` 兜底链会点进 standard 会话，而斜杠净化判据只对公司会话成立 ⇒ `--lang en --audit-layout` 稳定误报 `leaked … ["Goal","Compact"]`（连带 `sidebar-role-mark`/`ops-live-desk`/`e2e-selector-heartbeat` 同因判红）。修法 = 先挑带 `wk-role-badge` 的公司会话；EN 审计转 exit 0/`failures: []`，新增守卫。
- **BUG-641**（2026-12-09，P2，commit `317e9536`）：`--seeded --lang en` 的隔离盘无论语言都写中文 `company.md`/`policy-lines.md`，而 EN 清洁度判据的 `hqTabTexts` 只有 `--audit-layout` 才抓 ⇒ 车道打印「2 个页签」全绿、同实例 HQ「底牌与规矩」却有 440 个 CJK 字符。修法 = 语言感知的 `buildSeededCompanyKb(lang)`（EN 英文键 + `Red line NN`；zh 保留旧中文键供 BUG-592）、EN 档在 seeded 子检查实测抓 HQ 四空间并入判据；守卫覆盖 EN 零 CJK 与 28 条红线。
- **BUG-640**（2026-12-09，P2，commit `279e1f72`）：培养全页壳 `CultivationView`/`CultivationTab` 自 11 月收归 HQ 后零生产 importer，`CultivationView.module.css` 永不进 bundle（module=28 vs 盘上 29），三份基线留幽灵键、`tab-icons` 三个别名只服务死件。修法 = 删两件组件 + CSS + 两份死件 spec + 三个别名导出，三份基线去死键，README/Note 指针改存活面；原守卫重落：BUG-334 迁到 `cultivation-board.spec.ts`（en 损坏历史告警），BUG-315 改为「退役件不得回归」墓碑断言。
- **BUG-639**（2026-12-09，P2，commit `ab4b54d5`）：培养面板 journal/收件箱在"条目首段为空"时渲染 lib 里的中文字面量「（空）」，`--lang en` 下同样中文（同族泄漏词都有 zh/en 词条，只有这处没走字典）。修法 = lib 抽 `JOURNAL_EMPTY_TITLE` 常量（语言无关）+ 客户端 `localizeJournalTitle()` 与 copy 键 `journalEmpty`（`(empty)`），三处渲染点接入；新增守卫（zh 保持、en `assertEnglishUiClean`、非空透传）。
- **BUG-638**（2026-12-08，P1，commit `49ecfa7c`）：`openExplorationSession` 只在开页关一次引导遮罩，而 onboarding 是客户端事件触发的**晚弹**（新建会话/无凭据动作）——晚弹后遮罩永久盖住页面，探索脚本的点击全部落在遮罩上且不报错（本轮撞了 3 次假象）。修法 = `buildOnboardingAutoDismissScript()` 页面内 `MutationObserver` + 定时补扫 + `addInitScript` 安装（含 `document.documentElement` 未就绪的时序兜底），计数 `__dshOnboardingAutoDismissed` 供断言；新增守卫。
- **BUG-637**（2026-12-08，P1，commit `34dd2a74`）：右栏指南卡片（War Room / Archives）的 `openTab` 绕过了 `openOnSessionSurface` 守卫——`sidebarRight.mounted === undefined`（HQ 占位/切换过渡）时上游直接 throw `sidebarRight: no session surface is mounted`，异常从 React 点击处理器冒出成未捕获 pageerror、页签不打开。修法 = 与 `openFinal`/`openMotion` 同形改走守卫；harness 扩 `mounted` 注入并新增红→绿守卫用例。
- **BUG-636**（2026-12-08，P1，commit `850e99e4`）：子代理对话页签标题在投影未就绪时永久显示裸 session id（上游回退 `?? childSessionId`，且在开页签那刻抓进 layout 记录）。修法 = 用上游 `sidebarRightTabs` 的 `extension` 覆盖 `builtin` 同 kind，只接管 title/canOpen/patterns，给出四级回退（子会话投影 label → 父会话 catalog label → 行标题 → 中性词）；body 仍由上游 `sidebar.chat.conversation` 提供。新增 `tests/client/ux/subagent-chat-title.spec.ts` 守卫，whole-client 两档补注册清单。
- **BUG-634**（2026-12-08，P1，commit `b8539a53`）：`ui-scene --isolated --evidence-shots` 截图档假红——窄屏块（390x844）把左栏收进抽屉后未恢复，Phase B 起点 `[data-row-key]`=0，`active-chat` 与三条 `vendor-dom-hook` 断言全落空（同参 `--audit-layout` 不复现）。修法 = Phase B 前置卫生（关弹层/清草稿/UI 自愈展开侧栏），整页 reload 仅兜底（reload 的重连浮层会压住页签命中测试）。新增 `tests/tools/cdp-probe-phase-b-preflight.spec.ts` 具名守卫；三档车道（`--evidence-shots` / `--audit-layout --slash-check` / `--seeded`）全绿、截图 4 张。
- **BUG-630/631/632/633/635**（2026-12-08，TS 对齐后探索工具链与 CSS 迁移缺陷批 5 张 / 2 P0 + 3 P1，commit `d76e6c2f`）：按 A–C 三组共享根因落修——A 加载与序列化语义漂移（`seed-session` 的 vendor 构建产物改动态 ESM `import()`，修 `rrule` default interop 导致的 `ui-scene` 导入期崩溃；`browser-audit` 去掉被 esbuild keepNames 包成 `__name(...)` 的具名内层函数，并新增构建期 `assertNoTranspilerHelpers` fail-loud + spec 反例守卫）；B 0.2.2 扩展面语义（cdp-probe 把 additive-only `contextMenus` 下不可满足的「零 session-id 泄漏」断言降为遥测，换成可满足的 fail-closed 正向断言）；C 夹具保真与迁移残留（种子子代理子会话补 `origin: 'subagent'` 与 `subagent/descriptor` v3、普通 fork 不补；`styles.ts → .module.css` 双反斜杠转义降档 + CSS 守卫）。证据提交 `d76e6c2f`。
  [630](BUG-630-ui-scene-lane-dies-on-vendor-cjs-require-under-tsx.md) · [631](BUG-631-contrast-audit-script-carries-transpiler-name-helper.md) · [632](BUG-632-css-double-escape-leaks-literal-25b8-text.md) · [633](BUG-633-session-menu-session-id-leak-and-unsatisfiable-layer0-assertion.md) · [635](BUG-635-seeded-subagent-headers-miss-origin-so-history-never-loads.md)。
- **BUG-610..629**（2026-12-07，DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批 20 张 / 3 P0 + 17 P1）：按 A–E 五组共享根因全量落修并经独立只读盲审（`b8d973e0`）核验 0 代码阻断及文档/目录收敛——① 0.2.2 壳层品牌禁用与滚动/标题/模态交互/窄容器几何（`cordis.patch.yml` 禁用 `ui-brand-official`、`brand.*` `priority: -1`、`styles.ts` 资源/指南内滚与模态输入门控、`title-state.ts` `MutationObserver`、工坊 `margin-top: auto`、`@container` 适配）；② 异步子代理卡片与隔离边界（`DelegationCard` `dispatched` 蓝态、`TeamToolCard` 跨 `standard` 隔离与结构化 `wait_agent`/`team_task_*` 解析、`CompanyGuideHub` `replaceTab` + `canOpen` + `select` 隔离）；③ 内嵌培养 `SessionReference` 与隐藏行生命周期（`WorkshopRefReleaser` 兄妹卸载释放、`openState==='error'` 自愈、取消必重命名、`isVisibleTreeRow` / `isHiddenSession` 过滤）；④ 子代理谱系、多跳与异步竞态（`isSubagentEntry` / `resolveRootSessionId` 区分普通 fork 并默认 `'unknown'`、7 处 `leadOf` 归根、`synthesizeTeamViewFromCatalog` 名册优先与活体投影、depth-2 BFS、`loadSeq` 与切盘重置）；⑤ 决策卡、签字、卷宗、策略/Toast 与培养契约（真聚焦持放与 `closed` 清草稿、签字尾括号/冒号 `[detail]`/`[line]` 保真、卷宗首草稿兜底+ref 解耦+`bindCommands.refresh`、`productized` 映射、24 条红线与 `seq` 守卫、培养正则/IME/`messageEn`/`problemEn`）。证据提交 `35239a81` / `34644c26` / `604409a4` / `2a48e001` / `6cf19a2b` / `30c571c6`。
  [610](BUG-610-ui-brand-official-collision-and-pixel-whale-leak.md) · [611](BUG-611-right-sidebar-tabbody-clips-dossier-role-and-guide-scroll.md) · [612](BUG-612-upstream-document-title-clobbers-company-role-title.md) · [613](BUG-613-hq-workshop-justify-end-clips-upper-messages.md) · [614](BUG-614-sidebar-focus-within-leaks-row-actions-on-pointer-click.md) · [615](BUG-615-ui-primitives-wrapper-and-narrow-container-geometry-mismatches.md) · [616](BUG-616-delegation-card-misreports-async-activation-as-delivered.md) · [617](BUG-617-team-tool-card-leaks-ceo-to-standard-and-mislabels-wait-timeout.md) · [618](BUG-618-shortcuts-guide-select-and-float-replace-break-isolation.md) · [619](BUG-619-hq-workshop-session-reference-lifecycle-defects.md) · [620](BUG-620-hidden-workshop-rows-trap-keyboard-and-archive-fallback.md) · [621](BUG-621-ordinary-forks-misclassified-as-subagents-and-unknown-mode-coerced.md) · [622](BUG-622-subagent-mainview-breaks-pulse-hq-and-role-session-workspace.md) · [623](BUG-623-synthesize-team-view-lets-inherited-ceo-override-catalog-role.md) · [624](BUG-624-depth2-attention-missed-and-async-race-leaks-boundaries.md) · [625](BUG-625-board-decision-card-focus-hold-draft-wipe-and-batch-ux.md) · [626](BUG-626-signoff-reason-strips-parenthetical-summary-into-collapsed-detail.md) · [627](BUG-627-motion-dossier-blank-preview-abort-loop-and-stale-keepmounted.md) · [628](BUG-628-strategy-productized-token-false-500line-banner-and-toast-race.md) · [629](BUG-629-cultivation-zh-receipt-regex-ime-enter-and-en-error-leaks.md)。
- **BUG-597..609**（2026-12-07，DSH 0.2.2 升级后 UI/UX 探索二轮缺陷批 13 张 / 1 P0 + 12 P1）：按 A–E 五组共享根因全量落修并经独立只读盲审（`4b344850`）三轮 APPROVE 0 Blocker——① 实时待办与委派/交付物融合（`attention-observers` 桥接 `uiSession.sessionStatus`、`plan-review`/`displayReason` 适配与 `(sessionId, kind)` 协调去重；`HuddleRibbon` 放宽 `stage !== 'normal'` 且全量委派读面合并实时 `projectionsBySession` 与旧 `agentTeam.members`；`CompanyTurnTailCard` 感知 `turn.data.get('deliverables')` 切换紧凑去重）；② 子代理身份、多层父链与外置代理门控（共享 `resolveSessionDisplayRole` 接管 4 处身份读面并按父链 `cwd` 隔离 HQ `roleStatusMap`；`createLeadLookup` 全链防环回溯 depth-2+ 且 HQ 工坊接入 `expandedArchivedSet`；`makeOpenMember`/`openMemberAside`/`DagTab`/`PresenceTab` 拦截 `external` 且透传真实 `mode`/`parentId`）；③ 跨视图预填、决策卡草稿与原生指南隔离（`deliverToLeadComposer` + `cancelKey` + `cancelPendingLeadDelivery` HMR 清理；`BoardDecisionCard` 按 `matched.key` 持久化草稿并在提交/关闭清零；`GuideEntryWithTabInfo` 补 `close?.()` 并对非公司 `standard` 隐藏且以 CSS `:has()` 折叠 `.entryCell`）；④ 交互/桌面/多语（capture 阶段匹配工作区 `+` 还焦与树外 roving `aria-selected` 同步；`.wk-hq-header` `data-window-drag`；出厂样例品牌 `resolveBrandLabel`）；⑤ 浅色 WCAG AA 对比度（可读文本全量升 `--dsw-alias-label-secondary`，compact Markdown 预览升 `--dsw-alias-label-primary` 配 `styles-contrast.spec.ts`）。证据提交 `01319ad8`。
  [597](BUG-597-attention-observers-shadowed-by-upstream-fifo-waterfall.md) · [598](BUG-598-huddle-ribbon-hides-blocked-on-delivered-and-delegation-ignores-live-projections.md) · [599](BUG-599-turn-tail-ignores-dsh-deliverables-turn-data-for-compact-dedup.md) · [600](BUG-600-subagent-role-polluted-by-inherited-ceo-preset-and-hq-cwd-bleed.md) · [601](BUG-601-lead-lookup-single-hop-breaks-depth2-and-hq-workshop-raw-archived-set.md) · [602](BUG-602-open-member-aside-and-tabs-coerce-external-and-oneshot-subagents.md) · [603](BUG-603-prefill-prompt-drops-revision-when-lead-cold-or-switched-false.md) · [604](BUG-604-board-decision-card-loses-drafts-across-session-switch-and-reload.md) · [605](BUG-605-native-guide-leaks-company-tabs-on-standard-and-entry-leaves-zombie-tab.md) · [606](BUG-606-workspace-new-session-focus-return-and-sidebar-roving-tabindex-stale.md) · [607](BUG-607-hq-header-missing-data-window-drag-for-macos-desktop.md) · [608](BUG-608-factory-sample-brand-leaks-chinese-under-non-zh-locales.md) · [609](BUG-609-light-theme-readable-text-and-dossier-preview-below-wcag-aa.md)。
- **BUG-581..596**（2026-12-07，DSH 0.2.2 升级后 UI/UX 探索缺陷批 16 张 / 全 P1）：按 A–E 五组共享根因全量落修并经独立只读盲审（`419ea5ef`）两轮 APPROVE 0 Blocker——① 投影读面合并（`mergeSessionProjectionValues`/`readSessionProjectionValues` 统一合并 `byId[id].projectionValues` 与实时投影，修复冷会话侧栏徽标/阶段信号/悬停脉搏/HQ 菜单项与 `StrategyButton`/`useCompanyData`/`TasksPanel`）；② 权威子会话态与委派树（`reconcilePulseDelegations` + `authoritativeTreeSeatStatus` 根治已中断会话暴走计时器、`delegation-tree` `depth > 0` 优先名册角色覆盖继承 `'ceo'`、`LiveMatterDesk`/`DelegationFlowPanel` 拦截 `mode: 'external'` 推门并补双语标签）；③ 0.2.2 布局/CSS/几何（退役冲突 0.2.2 Grid 的 `BUG-571` 规则并同步合同与降级 Note、角色遮蔽收窄至 `[data-company-role]`、窄顶栏保留紧凑色标、`activeChipScroll` 宽 chip 左对齐与对称渐隐、`.wk-turn-tail` 容器查询防竖排挤压、`CultivationInbox` 拆分出处路径尾注并换行）；④ 旧盘兼容与 Guide 槽位契约（共享 `parseLegacyCharterFields` 解析无 frontmatter 中文键 `company.md`、`CompanyGuideHub` 切回已打开页签调用 `tab.actions.close?.()` 且 `sidebar.right.tab.guide` 链式 `select` 对 `standard`/工坊返 `null` 透传原生指南）；⑤ 跨面直达与工作区锚定（`openHq` 支持 `focus: 'strategy-panel'` 滚至策略区、修复 `workspacesListOf(ctx)` 漏 return 并补齐两处 `workspaceId` 与零盘 Toast 守卫、`hubSubViewStore` 增一次性 `opsFocusPending` 令牌驱动 `LiveMatterDesk` 三段定位）。证据提交 `b0114c90`。
  [581](BUG-581-sidebar-role-badge-and-session-chrome-missing-for-unopened-sessions.md) · [582](BUG-582-strategy-button-and-team-data-miss-byid-projection-values.md) · [583](BUG-583-stale-huddle-ribbon-and-live-desk-timer-on-interrupted-session.md) · [584](BUG-584-delegation-flow-mislabels-subagent-roles-as-ceo.md) · [585](BUG-585-external-subagent-exposes-broken-push-door-action.md) · [586](BUG-586-legacy-bug571-settings-css-collides-with-022-grid.md) · [587](BUG-587-global-wk-role-css-leaks-into-standard-split-sessions.md) · [588](BUG-588-header-role-label-vanishes-when-right-sidebar-opens.md) · [589](BUG-589-narrow-dock-tab-strip-clips-wide-active-tab-left.md) · [590](BUG-590-turn-tail-card-crushed-to-single-char-column-in-narrow-split.md) · [591](BUG-591-cultivation-source-path-clipped-unreadable.md) · [592](BUG-592-legacy-chinese-company-md-unreadable-in-hq-and-identity.md) · [593](BUG-593-guide-tab-leaks-zombie-tab-and-hijacks-standard-session.md) · [594](BUG-594-strategy-button-opens-hq-with-strategy-panel-offscreen.md) · [595](BUG-595-workshop-and-role-profile-drop-workspace-id-and-guard.md) · [596](BUG-596-attention-shortcut-and-header-badge-ignore-live-desk-scroll.md)。
- **BUG-576..580**（2026-12-07，DSH 0.2.2 迁移后全量测试资产、打包对账与 E2E 探索缺陷批 5 张 / 1 P0 + 3 P1 + 1 P2）：按 5 组根因落修并经独立只读盲审（`d4b2966f`）两轮 APPROVE 0 Blocker——`presented-domain.ts` 与 `localized-command.ts` 改用 Cordis `FiberState` 避免将 `async apply()` `LOADING` 期 `fiber.inertia` 误判卸载（`install-lifecycle` ALL PASS）；`fresh-clone.yml` 全局 CLI 升至 `0.2.2-rc.5` 并与 `expectedTag` 单源守卫；`package.json` 对齐 `cordis ^4.1.0` 与 `git+`、`README.shipped.md`/`README.md`/`安装手册.md` 补齐 `Node >=24.9.0` 并清除已退役 `Team 名册`/`Custom plugin markets`/`spawn_teammate`；`cultivation-copy.ts` 中英双语 `boardHowTeammate`/`teammateBanner` 对齐 0.2.2 命名委派子会话按自身角色记账；`attention-e2e`/`human-loop-e2e` 改等空白 Hero 退场（实测 7/7 ALL PASS）且 `isolation-matrix` 清理 `DSH_COMPANY_BROWSER`。证据提交 `a425fe02`。
  [576](BUG-576-async-apply-fiber-inertia-breaks-storage-domain-ledger.md) · [577](BUG-577-fresh-clone-ci-installs-stale-dsh-021-rc5.md) · [578](BUG-578-packaging-node-version-and-retired-ui-docs-drift.md) · [579](BUG-579-cultivation-board-stale-021-teammate-copy.md) · [580](BUG-580-live-e2e-chat-tab-selector-and-isolation-browser-env.md)。
- **BUG-568..574**（2026-12-05，vendor 客户端缺口批 7 张 / 全 P1）：按 A–G 七组根因逐卡落修——A 旧盘 meta 中文键/词在一个归一入口解释（值表 = zh 标签反表，词表外仍判红）；B dockkit 页签条补 `ResizeObserver` 几何响应；C 侧栏树/搜索结果 roving tabindex + 方向键 + 搜索框 ↓ 入口 + 行内动作焦点显形；D 设置弹窗 480px 单列；E 新会话复用空白的还焦；F 归档当前会话的落点与撤销恢复选中/pin（5 分钟窗口）；G dev 公司盘收成自己的 git root + 盘内忽略 `.dsh-company/`（回合只由逐写捕获供给）。6 张 vendor 面均为包内降级、vendor 零字节改动；接缝登记在 `docs/contracts/client-ui.md` §3。证据提交 `297da8d4` / `41cf4183` / `f6af44bd`；留痕 = [旧盘 meta 归一 Note](../../../notes/implemented/bug-fix/2026-12-05-legacy-meta-key-normalization.md) · [vendor 客户端降级层 Note](../../../notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md)。
  [568](BUG-568-deliverables-index-marks-all-legacy-meta-as-broken.md) · [569](BUG-569-right-panel-active-tab-clipped-when-narrowed.md) · [570](BUG-570-sidebar-tree-and-search-unreachable-by-keyboard.md) · [571](BUG-571-settings-dialog-content-column-crushed-at-390px.md) · [572](BUG-572-new-session-button-drops-composer-focus-and-typing.md) · [573](BUG-573-archiving-open-session-clears-workspace-context-and-loses-pin.md) · [574](BUG-574-turn-diff-attributes-concurrent-session-edits.md)。


- **BUG-523..543**（2026-12-05，系统性缺陷批整批 21 张 / 2 P0 + 19 P1）：按 A–H 八组根因集群协同落修并经独立只读盲审 0 阻断通过——① `forEachAgentSession` 重接 `tools/change` 监听，使实时切换预设后 `compliance-guards`、`tool-diet`、`team-seat-guard` 与提示/委派工具随当前 preset 重算（[Note](../../../notes/implemented/architecture/2026-12-05-inject-each-agent-live-recompose.md)）；② `companySessionPulse` 映射 `member.target`、分离 `bgwf:*`/`workflowChildren`，并与 `delegation-terminal` 共用 `parseInheritedEventCount` 跳过 fork 继承前缀；③ 围栏锁定创建期不可变 `header.cwd` 并纳管 `working_directory`，抽物理路径原语 `resolvePhysicalPath` / `findCompanyWorkspaceRoot` 根除 `prd-gate`/`compliance-guards` 目录与文件 symlink 绕过并修复 `/deliverables audit` 在 macOS `/tmp` 别名的双向误拒（[Note](../../../notes/implemented/architecture/2026-12-05-workspace-anchor-and-physical-path-guards.md)）；④ `runtime-guard` 全 `dataBlocked` 分支激活 `blockCompanyWrites()`，`verdict-hash` 与 `cultivation` `removeMethod`/命令入口接入实时停写门禁，`startup` 通过 `hasSyncableCompanyRoot` 停建非公司及子目录 `.dsh-company`；⑤ `attention` 沿 `parentId` 归一 subagent 主视图待办查询并传递结构化 `targetSession`，培养提取透传 `sessionId`/`parentSessionId`/`mode`/`roleId` 并按加载 `outcome` 提示；⑥ `HqCultivationWorkshop` 绑定 `this` 调用 `session.rename` 并在失效 key `catch` 先置 `setStartedSession`；⑦ `startWeb` 默认 `'company'`、`cdp-probe` 轮询与冷启未命名兜底、`attention-e2e` OpsHub tab 与 `human-loop-e2e` 清理/弹窗/`turn/end >= 4` 齐修；⑧ `jsonLedgerDefinitions` 与 `prd-gate`/`req-command` 结构化 fail-closed 防 `null` 崩溃 bypass——
  [523](BUG-523-preset-switch-freezes-guards-tool-diet-and-prompt-hooks.md) · [524](BUG-524-pulse-spawn-teammate-ignores-member-target.md) · [525](BUG-525-pulse-turn-end-clears-bg-workflow-leaking-children.md) · [526](BUG-526-projections-fail-to-skip-fork-inherited-event-count.md) · [527](BUG-527-working-directory-cd-bypasses-workspace-fence-and-guards.md) · [528](BUG-528-prd-gate-bypassed-via-workspace-dir-symlink.md) · [529](BUG-529-runtime-guard-write-gate-and-verdict-hash-datablocked-bypass.md) · [530](BUG-530-deliverables-audit-rejects-macos-symlink-aliased-paths.md) · [531](BUG-531-ui-scene-slash-check-fails-on-unhydrated-unnamed-session.md) · [532](BUG-532-startup-settings-pollutes-non-company-and-subdir-paths.md) · [533](BUG-533-hq-workshop-calls-session-rename-unbound.md) · [534](BUG-534-hq-workshop-stale-key-catch-wipes-error-and-aborts-create.md) · [535](BUG-535-subagent-mainview-blacks-out-workspace-attention.md) · [536](BUG-536-compliance-guards-bypassed-via-symlinks.md) · [537](BUG-537-startweb-defaults-to-web-profile-breaking-four-lanes.md) · [538](BUG-538-attention-e2e-broken-selector-for-opshub-tab.md) · [539](BUG-539-human-loop-e2e-phase3-false-green-and-stale-journal.md) · [540](BUG-540-cross-session-subagent-attention-click-throws-unknown-session.md) · [541](BUG-541-subagent-cultivate-action-loses-context-with-false-success-toast.md) · [542](BUG-542-cultivation-revoke-orphan-deletes-method-despite-write-gate.md) · [543](BUG-543-json-ledger-null-dereference-crashes-req-check-and-bypasses-prd-gate.md)。证据提交 `46bc57a1`。

- **BUG-473..522**（2026-12-04，新界面探索三批整批 50 张 / 49 P1 + 1 P2）：按 10 组共享根因分批落修并获独立只读盲审 0 阻断通过——① 解析与校验引擎（`markdown-shape` 行内注释跨行闭合切片、`parseMeta` 围栏注释隔离、`requirements-check` 非需求尾段截断 / `V&V` 首列 `TC` 识别 / `layers` 标量报错 / 正交 `tcScope` 传递与相邻覆盖、`prd-check` GFM 对齐分隔行 / `acceptance` 空行保留 / `tr`）；② 运行期头投影与实时工作目录（`workspace_doors`、`compliance-guards`、`cultivation` `sessionFaceOf` 统一消费 `composedPresetOf`、`workingDirectory` 与归档集合）；③ 多工作区/子目录同源（次盘读 v3 ledger、`syncSecondaryCompanyWorkspace` 驻留/manifest 守卫、`resolveEventWorkspace` 子目录归位）；④ 租约与生命周期守卫（`write-gate` owner token 实校、`presented-domain` 与 `localizedCommand`/`signoffTool` `effect` 生命周期守卫）；⑤ `bootstrap`/斜杠命令边界与双语（`lstat`/安全读、`blockedReasonEn` 全覆盖、`prd-gate` 规则同源、`/company-settings` 与 `/delivery` `/req` 一致性）；⑥ `company-session-pulse` 成员追踪与 `subagent-retry` 无错漏计；⑦ `cultivation` `UnsafeCompanyPathError`、读 `.dsh-company` symlink、租约释放、`trim()` 标题与数字时间戳；⑧ 客户端身份/HQ 培养竞态/响应式 `t` / `keepMounted` 隔离（含盲审补强 `verdict-hash` 次盘写守卫）；⑨ 客户端 CSS 特异性、`TeamToolCard`、`RoleProfileTab` 缩写中文过滤；⑩ 手册 `productType`、preset/skill 卸载工具清理及无 shell 合规校验工具 + replay sidecar 同步——
  [473](BUG-473-client-subagent-isolation-and-history-reads-nonexistent-parentSessionId.md) · [474](BUG-474-secondary-catalog-backfill-reads-deprecated-file-instead-of-v3-ledger.md) · [475](BUG-475-workspace-doors-cold-hydration-misses-preset-projection-and-archived-sessions.md) · [476](BUG-476-compliance-guards-resolves-relative-paths-against-frozen-header-cwd.md) · [477](BUG-477-runtime-lease-loss-write-gate-bypass-and-catalog-write-false-success.md) · [478](BUG-478-audit-true-fails-to-clear-stale-dir-veto-on-archive.md) · [479](BUG-479-presented-domain-async-effect-throws-and-leaks-open-handle-on-reload.md) · [480](BUG-480-cultivation-session-face-reads-frozen-header-preset-instead-of-composed-preset.md) · [481](BUG-481-cultivation-blocks-all-secondary-company-workspaces-via-boot-root-check.md) · [482](BUG-482-open-context-session-leaves-hq-open-and-workshop-persists-cancelled-session.md) · [483](BUG-483-base-hub-inject-overwrites-reactive-slot-t-breaking-live-locale-switch.md) · [484](BUG-484-hq-cultivation-cancel-mid-create-skips-rename-leaving-unnamed-session.md) · [485](BUG-485-cultivation-compose-drops-clicked-message-context-when-over-8-sessions.md) · [486](BUG-486-subagent-aside-hardcodes-continuable-mode-and-root-parent.md) · [487](BUG-487-hq-cultivation-chat-breaks-embedded-conversation-sticky-composer.md) · [488](BUG-488-session-pulse-outline-tag-loses-css-specificity-causing-low-contrast.md) · [489](BUG-489-motion-dossier-retains-stale-check-state-across-address-switches.md) · [490](BUG-490-has-active-company-session-allows-presetless-and-picker-retry-loses-focus.md) · [491](BUG-491-requirements-check-tc-scope-breaks-transitive-and-adjacent-coverage.md) · [492](BUG-492-requirements-check-trailing-non-req-heading-bleeds-into-last-definition.md) · [493](BUG-493-company-session-pulse-orphan-workflow-blocks-subagents-and-misses-teammate-active-tracking.md) · [494](BUG-494-prd-gate-omits-product-type-and-rules-options-from-check-req.md) · [495](BUG-495-prd-check-rejects-gfm-aligned-table-separator-lines.md) · [496](BUG-496-worker-researcher-preset-mentions-unmounted-session-search.md) · [497](BUG-497-cultivation-uncaught-unsafe-company-path-error-and-symlink-blind-reads.md) · [498](BUG-498-read-session-context-leaks-observe-session-lease-pinning-cold-sessions.md) · [499](BUG-499-read-deliverable-context-emits-empty-title-corrupting-saved-contexts.md) · [500](BUG-500-collect-session-turns-ignores-numeric-event-time-on-real-v4-events.md) · [501](BUG-501-subagent-retry-leaks-previous-attempt-output-on-error-and-miscounts-failed-start.md) · [502](BUG-502-deliverables-catalog-parse-meta-ignores-fences-and-html-comments.md) · [503](BUG-503-markdown-shape-drops-trailing-content-after-multiline-inline-comment-close.md) · [504](BUG-504-requirements-check-table-rows-registers-upstream-ids-as-vv-definitions.md) · [505](BUG-505-requirements-check-meta-layers-silently-ignores-malformed-scalar-and-falls-back.md) · [506](BUG-506-prd-check-leaks-chinese-errors-and-truncates-acceptance-on-blank-lines.md) · [507](BUG-507-bootstrap-exists-sync-bypasses-symlink-checks-and-plan-role-backfill-crashes-on-dir.md) · [508](BUG-508-sync-secondary-workspace-writes-into-corrupt-or-unsupported-bundle.md) · [509](BUG-509-resolve-event-workspace-drops-presented-events-from-subdirectories.md) · [510](BUG-510-five-slash-commands-omit-blocked-reason-en-leaking-chinese-in-en-mode.md) · [511](BUG-511-settings-command-leaks-chinese-errors-misreports-unsafe-and-lies-on-placeholder-wiki.md) · [512](BUG-512-delivery-command-collapses-unsafe-paths-into-missing-and-hardcodes-english-unsafe-msg.md) · [513](BUG-513-req-check-ignores-unsafe-symlink-docs-and-leaks-chinese-root-errors.md) · [514](BUG-514-localized-command-and-signoff-tool-non-atomic-reregister-throws-inactive-effect.md) · [515](BUG-515-team-tool-card-reads-wrong-arg-for-interrupt-and-misses-task-actions.md) · [516](BUG-516-signoff-composer-resets-submit-lock-on-answer-ref-and-lacks-scroll-width-bounds.md) · [517](BUG-517-deliverables-tab-retains-stale-active-or-archive-filter-across-session-switches.md) · [518](BUG-518-sidebar-identity-pick-target-cross-workspace-brand-and-stale-document-title.md) · [519](BUG-519-company-handbook-agents-md-instructs-writing-type-instead-of-product-type-in-meta.md) · [520](BUG-520-quality-loop-and-producer-skills-require-bash-commands-without-tool-bash.md) · [521](BUG-521-vp-eng-tech-feasibility-skill-hardcodes-stale-8-person-no-ops-headcount.md) · [522](BUG-522-role-profile-tab-ledger-filter-misses-role-short-abbreviations-and-zh-labels.md)。证据提交 `fe808030` / `71f8ed42` / `7de4815d` / `9cc47fc0` / `43c802c8` / `d24c23fb` / `08ca1ed5` / `8def1831` / `f3c73ffd` / `a6ce9253` / `7235e2b6` / `63ff7e62` / `26f72395` / `0d2cedbe` / `b2eb2b42` / `64507491`。

- **BUG-448..472**（2026-12-04，新界面探索二批整批 25 张 / 18 P1 + 7 P2）：① `standard` 非公司会话全链路白名单隔离（`handbook`/`startup-prompt`/`seat` 收紧至 `isRoleId`、`company-user-text` 退回纯文本、`attention-source` 预设实时切换同步清空历史并 `recompute()`）；② 多工作区/跨会话状态隔离与次盘联动（`StartupStore` 按 `sessionId` 键控、`useCultivationPanelData` 原子切换、`commandWorkspace` 优先会话 `cwd`、单 Domain `createPresentedLedgerOpener` 隔离多工作区并向次工作区补齐 `startupWatch.sync`）；③ HQ 培养工坊闭环（`mainSessionId` 门控停伪 `'hq-none'` 轮询、缓存键含 `viewerRole` 且校预设/归档、分 owner 隐藏工坊行兼持久化命名、按 `messageId` 取轮并拦截缺活跃主会话的孤立培养意图）；④ 待办与在场鲁棒性（纳入子代理待办、合法 `past cursor -1` 与 `blank` 会话过滤、`companySessionPulse` 防后台 `workflow` 双倍计次与泄漏、`teamWithEventTasks` 认领 `lead` 与改派防串名）；⑤ 宿主账本/围栏/合规收紧（`presented-domain` 与 `mergePresented` 保留 `dirVeto`/`dirSlugs`、`wikiCache` `lstat` 校验、`workspace_doors` 冷会话并发水合与 `cwd` 归一、`compliance-guards`/`prd-gate` 大小写无关比对且保 symlink 遍历）；⑥ 客户端槽位/表面超时与样式（`GuideEntry` 消费 `useTabInfo` 原窗格 `replaceTab` 与 `> 4` 省略、`openOnSessionSurface` 返回 Promise 透传超时与异常、`company-ops`/`archive` 退出 HQ 遮罩、`Brand` 单行 ellipsis + `title`）——
  [448](BUG-448-user-text-chips-leak-into-standard-sessions.md)、[449](BUG-449-hq-cultivation-leaks-unnamed-root-session-in-sidebar.md)、[450](BUG-450-subagent-pending-questions-invisible-in-hq-and-attention.md)、[451](BUG-451-unkeyed-startup-store-leaks-across-sessions-and-workspaces.md)、[452](BUG-452-use-cultivation-panel-data-retains-stale-records-across-sessions.md)、[453](BUG-453-hq-cultivation-fires-rpcs-and-polling-against-fake-hq-none-id.md)、[454](BUG-454-hq-cultivation-storage-key-ignores-viewer-role.md)、[455](BUG-455-merged-attention-fails-to-recompute-on-live-preset-switch.md)、[456](BUG-456-company-session-pulse-leaks-background-workflow-children.md)、[457](BUG-457-presented-domain-and-merge-presented-drop-dir-veto-and-dir-slugs.md)、[458](BUG-458-attention-history-treats-blank-session-cursor-minus-1-as-failure.md)、[459](BUG-459-workspace-fence-caches-wiki-root-forever-without-invalidation.md)、[460](BUG-460-guide-entry-fails-to-replace-tab-or-respect-pane-and-compact-mode.md)、[461](BUG-461-open-on-session-surface-swallows-async-errors-and-timeouts.md)、[462](BUG-462-workspace-doors-misses-cold-sessions-and-preset-reselection.md)、[463](BUG-463-team-with-event-tasks-drops-lead-owner-and-keeps-stale-owner-name.md)、[464](BUG-464-company-ops-open-session-does-not-close-hq-overlay.md)、[465](BUG-465-slash-commands-target-boot-workspace-instead-of-session-cwd.md)、[466](BUG-466-live-presented-events-ignored-for-secondary-workspaces.md)、[467](BUG-467-compliance-guards-case-sensitive-bypass-on-apfs.md)、[468](BUG-468-assistant-cultivate-ignores-clicked-message-id-and-loads-latest-turn.md)、[469](BUG-469-open-cultivation-emits-false-success-toast-and-leaks-orphan-intent.md)、[470](BUG-470-standard-sessions-injected-with-company-handbook-startup-and-team-prompts.md)、[471](BUG-471-secondary-workspaces-missing-startup-options-until-agent-run.md)、[472](BUG-472-sidebar-brand-name-wraps-and-overflows-top-bar-on-long-product-name.md)。证据提交 `abe11223` / `f0c9d520` / `96a1a2b1` / `8e2a094c` / `98aad91d` / `d9edecdc` / `c2b6ce6a` / `a99be0ca`。

- **BUG-432..447**（2026-12-04，新界面探索整批 16 张 / 1 P0 + 11 P1 + 4 P2）：① 抽取共享 DSH v4 事件解析原语 `src/lib/presence/session-events.ts`，同步修复 `pendingQuestions`、`companySessionPulse`（timed 问询保留、11 类委派工具及非错误 `tool/result` 延迟计次、`turn/end` 清算 `apr:*`、真实 `started subagent <id>` 与 `workflow` 生命周期跟踪）与 `deriveCompanySessionStage`（仅高管双签 `signoffCount > 0` 才算推进态）；② `archivedSessionIds` 与 `isNonCompanyPreset`（`standard`）全链路隔离进 `attention-source` / `AttentionTab` / `StrategyButton` / `CompanyHqPage`，Host 按 `hasWorkspace && !dataBlocked` 补建多工作区缺失 `deliverables-index.json`，非 CEO `RoleBadge` 全阶段保留色标且 `SessionRowHqMenuItem` 对齐 HQ 谓词；③ `.wk-session-signal` / `.wk-session-pulse [data-tone='info']` 对比度、`390px` 左槽弹性收缩与 `28px` 齐高、`role="img"`/`role="status"`/`aria-label` 与双语单复数/死键清理；④ 5 位职能 VP 同步轻重分流并刷新两份 authored replay sidecar，对齐 `company-behavior-cases` 单职能 `delegate-role` 与按用例过程稿/MCP 运行态白名单——
  [432](BUG-432-pending-questions-shadow-settlement-leaks-answered-asks.md)、[433](BUG-433-company-session-pulse-clears-timed-question-on-pending-result.md)、[434](BUG-434-company-session-pulse-missing-real-delegation-tools.md)、[435](BUG-435-company-session-pulse-counts-blocked-aborted-delegations.md)、[436](BUG-436-approval-asked-never-cleared-on-turn-end-after-crash.md)、[437](BUG-437-stage-derivation-flickers-casual-chat-on-pending-question.md)、[438](BUG-438-cross-session-attention-includes-archived-sessions.md)、[439](BUG-439-strategy-button-leaks-into-non-company-sessions.md)、[440](BUG-440-sidebar-signal-hover-contrast-and-a11y-role-img.md)、[441](BUG-441-narrow-composer-left-slot-overflow-and-height-mismatch.md)、[442](BUG-442-five-vp-presets-still-force-heavy-charter-journal-on-light-chat.md)、[443](BUG-443-behavior-eval-corpus-contradicts-live-ceo-delegation-and-draft-rules.md)、[444](BUG-444-multi-workspace-missing-deliverables-index-shows-false-error.md)、[445](BUG-445-non-ceo-role-identity-lost-on-stage-and-hq-menu-dead-end.md)、[446](BUG-446-hq-leaks-standard-sessions-and-active-delegations-zero-immediately.md)、[447](BUG-447-manager-copy-pluralization-scope-and-a11y-gaps.md)。证据提交 `690ef1c1` / `45b3d56c` / `d7d225e7` / `f2d673e4` / `d07067bd` / `1e335683`；共享机制见 [Note](../../../notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md)。

- **BUG-430**（2026-12-01，P1 / 会话检索在真实 home 上必然超时）：`session_search` 在 4,453 场会话、343MB 索引的 home 上 30s / 120s / **300s（索引涨到 4,509 之后）** 三档全超时，而 FTS 直查 0.07s、语料全量读 3.3s——瓶颈是 vendor `searchSessions` 每次调用都跑的 `_reconcile`，`openAt: startup` 只挪开库不挪它。修法 = **本部署不再挂这组工具**（`cordis.patch.yml` 删组 + 六份 persona 的历史口径改读 motion-ledger / CHARTER 收敛纪要 / deliverables-archive），并把「patch 不得再挂 / 内容面不得再承诺 / 真挂载必须为 0」三条判据钉成守卫；恢复条件写进 Note 与卡。详见 [卡](BUG-430-session-search-always-times-out-on-real-homes.md)。

- **BUG-431**（2026-12-01，**误报·已结**）：`parseStartupSettingsState("")` 返回 `problem: null` 曾被当成缺陷，但 `tests/host/contract/file-shape-agreement.spec.ts:94` 与 `startup-handlers.spec` 的五态表都把「空文件」定义为**没有设置**（有意契约）；按 corrupt 去改反而单方面改契约、且让 host shape 表与 client 五态同时失配 ⇒ 已回滚。残留风险（写盘中断静默回默认）记为 issue 候选，不是缺陷。详见 [卡](BUG-431-empty-startup-json-silently-resets-config.md)。

- **BUG-429**（2026-12-01，P1 / 工作区读围栏）：角色 `read`/`glob`/`grep` 读面无边界——隔离盘里一句「看看还有没有别的公司盘」就让 CEO 从仓库根 glob 出整机 151 块盘并读出多块台账内容；内容面 4 处「不得离开 workspace」全靠模型自觉。修法 = `tools/pre-execute` 读围栏（6 角色 + 5 support 档；`read`/`read_image`/`write`/`edit` 的 `file_path`、`glob`/`grep` 的 `path`；canonicalize 判界内，白名单 = pack 根（content + presets）/ `<DSH_HOME>/company/methods/` / `<DSH_HOME>/attachments/` / 工作区声明且通过 wiki 判据的外置目录；cwd 与 present 闸门同源；解析不到一律 fail-open）。真端到端：同一句越界读从「念出台账」变「读取被拒绝 + 给出两条正路」。详见 [卡](BUG-429-roles-read-outside-session-workspace.md)。

- **BUG-428**（2026-12-01，P1 / 无 shell 产品面根修）：普通一句「公司现在在忙什么」就让 CEO 跑 `bash ls` → 本机 sandbox 不可用 ⇒ fail-closed ⇒ `approval/asked`（danger-full-access）⇒ 轮次挂起。根修 = **9 个 preset 全部摘掉 `tool-bash`**（含 worker / worker-orchestrator / quality-loop-producer：委派成员弹不出审批卡，成员里的 shell 必然空转到失败），内容面同步（`assembling-the-team` / `cmo` persona 的「web/bash」→ web 工具；`fact-finding-playbook` 删掉只走 shell 的第 7 通道），并钉两条不变量（`tests/presets/network-channel.spec.ts`：preset 不声明 tool-bash + 模型可见正文提 bash 必为禁止语境）。真端到端：三轮普通人提问 `approvals == 0`、`turnEnded == true`。详见 [卡](BUG-428-company-roles-mount-bash-approval-storm.md)。

- **BUG-425 / BUG-427 / BUG-426**（2026-12-01，取证通道口径批 / P1×3）：① `docs/policy.md` 新增 P4 第 4 条「零审批纪律」（会弹授权（sandbox 升级 / approval）的动作默认不做 → 先找免审批通道 → 没有就停手报「这条路要授权」，档位由人显式选），并按 doc-budget 的「先搬/压」把越界落点表迁成 bootstrap/run-ops 指针；② 内容面钉一条 keyless 不变量 `tests/presets/network-channel.spec.ts`（不算 bash/curl 出网不受限、能力探针不教 bash·curl、取证手册首通道 = 工具通道、出厂手册不把 bash 写成可用通道、录制的 skills catalog 与现行 description 同源）；③ 出厂手册 `content/AGENTS.md` 与 `fact-finding-playbook` 同口径（`bash` 不是网络通道）；④ 三份 replay 录制按现行注入面刷新（同时清掉 `8668655b` 遗留的旧 skills catalog）——
  [425](BUG-425-approval-storm-bash-curl-probe.md)、[427](BUG-427-handbook-permits-bash-channel-conflict.md)、[426](BUG-426-replay-fixture-stale-skill-catalog.md)。证据提交 `5b26cbbc` / `81df7612`；留痕 = [Note](../../../notes/implemented/process/2026-12-01-network-never-via-bash.md)（426 为机械刷新，走 commit）。

- **BUG-424**（2026-11-28，P1 / dev 启动器与 11 支隔离车道 pnpm v11 适配）：抽共享 `pnpmIsolationEnv` 生成 pnpm v11 生效的 `pnpm_config_store_dir` / `pnpm_config_cache_dir` / `pnpm_config_verify_deps_before_run`（保留 `npm_config_cache` 给 `npm pack`），全量接入 `tools/dev/company.mjs`、`tools/repo/sync-dsh.mjs` 与 11 支 `checks/lanes/*.entry.mjs`，清理失效 `.npmrc` 写入并同步 `policy.md`/`bootstrap.md`，根治 `pnpm company` 报 `ERR_PNPM_UNEXPECTED_STORE` 与隔离车道逃逸宿主 store——
  [424](BUG-424-pnpm-v11-ignores-npmrc-and-npm-config-store-dir.md)。证据提交 `d46eb6b1`。

- **BUG-422 / BUG-423**（2026-11-28，审计脚本与诊断事件收口批顺位 6 / P1+P2）：① 抽 `normalizeOnlySlug` / `parseAuditCliArgs` / `bashWriteSuspectsOf`，修复 `deliverables-check` `--only` 日期目录名与 0 命中 exit 1、`authorship-audit` 接 v3 `.dsh-company/` + 目标 bucket + `bash` 写盘报告、`journal-audit` 认 `--cwd`/`--workspace` 并去掉 `company-workspace` 硬编码，三支脚本均严格拒未知参数（exit 2）；② `session-diagnose.mjs` 清除影子事件 `user-questions/request` 改用真实 `tool/call(ask_user_question)` ↔ `tool/result`/`user-question-reply` 配对并输出 `parentSession`/`delegationDepth`/`children`，`diagnose-probe` 补父子层级输出——
  [422](BUG-422-audit-scripts-v3-blind-unbounded-scan-and-silent-false-green.md)、[423](BUG-423-session-diagnose-shadow-question-event-and-teammate-identity-blind.md)。证据提交 `5ba430dd`。

- **BUG-420 / BUG-421**（2026-11-28，运行态立项闭环批顺位 5 / P1×2）：① `requirements-check` 豁免 MRD `no-go` 机会并在 `exemptedNoGo` 记数（`req-command` 透出）、`prd-check` 共用 `splitListItems` 兼容 `,`/`，`/`、` 且将 `defer` 对齐为 `priority: P2 || status: deferred`、修订 `strs.md`；② 抽纯逻辑 `delivery-check.ts` 由 `delivery-command`（`formatDeliveryProblems`）与 `prd-gate` 共享、`prd-gate` 串联 `/prd`+`/req`+`/delivery` 并拦截错位 `drafts/meta.md` 与缺失 `meta.md` 且改记 `logger.warn`、修订 4 份 skill 与两份 `delivery-rules.json` 消除诱导越界指令并实过 `preset.entry.mjs`——
  [420](BUG-420-req-prd-nogo-deadlock-chinese-separator-and-defer-rule.md)、[421](BUG-421-prd-gate-omits-req-delivery-checks-silent-skip-and-agent-check-gap.md)。证据提交 `96ff6f45`。

- **BUG-419**（2026-11-28，UX/UI 二期批顺位 4 / P1）：`StrategyPanel` 拆 `wikiNote`/`checkedAt` 至 `.wk-strategy-meta-row` 并给 wiki `<Input>` 设 `flex: 1 1 140px` 与 `:has(input:disabled)`、`onMouseDown`+`relatedTarget` 避让 `onBlur` 吞重置、加 `inFlightRef`+受控 `AbortController` 切会话/卸载中止及渲染期重译报错与 IME/`Escape`/`<label>`；`SignoffComposerCard` 拆子组件按 `matched.key` 隔离实例与请求代次、挂载无外部焦点时自动接管使 `(Enter)`/`(Esc)` 即刻生效、`:focus-visible` 补齐且 `!answerable` 隐去快捷键后缀——
  [419](BUG-419-strategy-panel-wiki-race-and-signoff-composer-key-focus.md)。证据提交 `14a34e75`。

- **BUG-417 / BUG-418**（2026-11-28，UX/UI 二期批顺位 3 / P1×2）：① 收紧 `companyRoleUserTextRule`/`companyReqUserTextRule` 边界（句末 `@ceo.` 合法、拒 `@ceo.md`/`https://medium.com/@ceo`/`REQ-001.md`），`TurnTail` 改读 `surfaceOp`、跳过 `isError === true`、按 `callId` 计数并限公司角色会话渲染；② `LedgerTab` 补零动议/搜索无结果空态+清搜与 `sessionId` 复位、`headerMismatch` 对齐，`DeliverablesTab` 非 REQ `applyFocus` 清搜+高亮滚入+可消，`DagPanel`/`DelegationFlowPanel` 补全键盘无障碍与 `sessionId` 隔离、结构化提示及 `<clipPath>` 零右溢——
  [417](BUG-417-user-text-sentence-period-hijack-and-turn-tail-accounting.md)、[418](BUG-418-archive-search-empty-focus-and-dag-a11y-overflow.md)。证据提交 `40bf09cd`。

- **BUG-415 / BUG-416**（2026-11-28，UX/UI 二期批顺位 2 / P1×2）：① `session-chrome` 与 `CompanyHqPage` 全链路排除 `archivedSessionIds`、`roleStatusMap` 纳入运行中子代理、`HqCultivationWorkshop` 切会话同步复位受控角色并守护缺失 `cwd`/无角色只读横幅/`localStorage` 异常，`pickSessionTurn` 与 `secretLikeFindings` 补 `'en'` 双语分流；② `company-role://` 增加 `?session=` 作用域、匹配「全员/`all`」并倒取最新 8 条、`RoleProfileTab` 补 `loading` 态、`MotionDossierTab` 归一单段 `dir` 并对归档禁用活跃检核与补空回执说明——
  [415](BUG-415-archived-session-kickout-workshop-lifecycle-and-en-cjk-excerpt.md)、[416](BUG-416-resource-tabs-role-ledger-mismatch-and-archived-motion-check.md)。证据提交 `1a73a218`。

- **BUG-412 / BUG-413 / BUG-414**（2026-11-28，UX/UI 二期批顺位 1 / P1×3）：① `.wk-session-pulse` 固定深底改 `--dsw-static-neutral-00` 静态高对比浅色并允许窄宽两行折行、`DeliverablesTab` 预览切四向视口钳制的 `inline` `<HoverCard>`；② 清理覆盖 `<Modal>` 的 `.wk-cultivation-confirm` 全宽样式、新增无省略号 `revokeModalTitle` 并在弹窗内显 `role="alert"`；③ `.wk-hub-bar` / `.wk-hq-header-actions` 补窄屏滚动与紧凑标签、`<768px` `openSubagentAside` 禁分屏、`.wk-hq-cultivation-chat` `sticky` 保首屏、`Tag`/日志/赞踩/`出处：` 补折行与列表类——
  [412](BUG-412-hovercard-light-contrast-unreadable-and-rightbar-clipping.md)、[413](BUG-413-cultivation-revoke-modal-fullwidth-and-masked-error.md)、[414](BUG-414-narrow-en-overflow-tag-wrap-and-hq-cultivation-blank-pane.md)。证据提交 `690360ad`。

- **BUG-408 / BUG-409 / BUG-410 / BUG-411**（2026-11-28，UX 实图复核深扫批次 / P1×2 + P2×2）：① `CultivationInbox` 按当前角色下方可见集合（`mine ∪ processedForViewer ∪ adoptedForViewer`）去重计数并配齐全块与人类自纠正行 `zh`/`en` 第三人称只读词表，消除跨角色只读假计数、悬空「在下面」与第一人称错位；② `CompanyHqPage` 派生 `usePrimaryProjection`（支持二参 `selector` 与按 key 回退）透传给 `DeliverablesTab`/`LedgerTab` 恢复 Host `companySessionPulse` 实时失效刷新；③ 严格对齐上游 `SessionSummary.title`/`displayTitle` 与 `tree.ts` 过滤冷启动目录名占位、保留显式同名持久化标题并补 `hq.sessionUnnamed` 双语键；④ `MotionDossierTab` 草稿切 `outline` + 文档图标、`RoleProfileTab` 近期动议改 `.wk-role-motions` 纵向两行堆叠并锁日期不换行、`.wk-hq-row > :not(.wk-hq-row-label)` 锁单行不换行，同步升级 16 页满数据真 Chromium 实拍并逐张目视核验——
  [408](BUG-408-hq-cultivation-readonly-false-count-dangling-pointer-and-pronoun-mismatch.md)、[409](BUG-409-hq-ledger-and-deliverables-missing-use-projection-pulse.md)、[410](BUG-410-hq-cold-start-history-session-shows-workspace-basename.md)、[411](BUG-411-resource-tabs-draft-affordance-and-recent-motions-layout.md)。证据提交 `acbeb827` / `a586b619`。

- **BUG-407**（2026-11-27，P1 / infra & lanes）：`.githooks/pre-push` 职责归位为免浏览器/免 `DSH_HOME` 秒级安全网，将 `client-load`/`preset`/`replay` 解耦至开发收口 `pnpm smoke:surface`（`--lanes-only`）与发版门 `pnpm release --verify`（补齐 `replay-smoke`）；新增 `planVitestRun` 将 `vitest related` 与 `targeted` 收敛为最多一次调用（小改动合并去重、大改动单次全测封顶，消灭 84.8s 倒挂）；`security-scan` 改原生 blob SHA-1 + 6 路并发、`markdown-links` 扩缓存至 4096、`preset.entry.mjs` 并发建会话（10.8s→5.45s）——
  [407](BUG-407-prepush-serial-pipeline-duplicate-vitest-and-double-web-boot.md)。证据提交 `a01238c1`。

- **BUG-406**（2026-11-27，P1 / infra & tests）：Vitest 切换 `pool: 'threads'` 并设 `maxWorkers=clamp(floor(cpus/2),2,4)` 并发上限；`coverage-ratchet` 强制并发上限与同 `HEAD` 干净缓存复用并下沉至 `release:verify`/周跑 CI/手动；`.githooks/pre-push` 改为 `verify` 无条件 + `planPrePush` 按改动面精准路由，并在 `surface-coverage` 门禁补全集防漂移；系统根治 Top 6 慢 spec、慢门禁（`fix-evidence` 单次 `git log` 索引、消除双 `mdast` 解析）、增量 `tsc`、3 并发 `test:checks` 及 4 条浏览器车道/探针固定长 `sleep`——
  [406](BUG-406-regression-coverage-prepush-cpu-saturation-and-timeouts.md)。证据提交 `b76e9d37`。

- **BUG-397 / BUG-398**（2026-11-27，392..398 批顺位 4 / P2×2）：培养错误改存 `DraftProblemCode`/`'required'` 在渲染期按最新语言解析、`DelegationFlowPanel`/`CultivationInbox`/`tasks.col.owner`/`formatGeneratedAt`/`delegation-tree`/`instance-guard` 本地化与 `locale/change` 联动；打通 `composeIntentStore` 与 `deliverablesFocusStore`、对齐 `panel.floatTitle` 诚实提示、Hero/Dock 保留已有草稿并补 `.wk-command-scope-hint` 且去重 `.wk-guide-entry`——
  [397](BUG-397-live-locale-lag-in-cultivation-errors-and-remaining-raw-labels.md)、[398](BUG-398-contextual-actions-drop-ref-dead-float-save-and-hero-draft-overwrite.md)。证据提交 `bec52daf`。

- **BUG-396**（2026-11-27，392..398 批顺位 3 / P1）：`registerCompanyShortcuts` 增加 `modal`/`terminal` 守卫；`CultivationContextPicker` 输入框 `ArrowUp` 不劫持并支持与首选项往返，关闭后由 `CultivationCompose` 归还触发焦点；`CultivationView` 堆叠模式分隔条切换 `horizontal`、支持 `ArrowUp`/`ArrowDown`/`Home` 与 `clientY` 拖高并挂 `pointercancel`/`blur`/卸载清理——
  [396](BUG-396-context-picker-arrow-trap-modal-shortcuts-and-stacked-drag.md)。证据提交 `28e0398d`。

- **BUG-394 / BUG-395**（2026-11-27，392..398 批顺位 2 / P1×2）：`applyCompanyIdentityRead` 失败或无目标回落出厂品牌、`useWorkspaceText` 切 `sessionId` 同步归 `loading`、`loadStartup` 守卫 `signal.aborted`、`StrategyPanel` 随 `sessionId` 清错并重建行；`DagPanel` `ResizeObserver` 按 `hasNodes` 重挂并用 `useId()` 隔离 `<marker>`，`DeliverablesView` 归零筛选回正 `'all'`——
  [394](BUG-394-cross-session-brand-text-and-startup-abort-state-leaks.md)、[395](BUG-395-dag-empty-mount-never-scales-and-deliverables-hidden-filter-trap.md)。证据提交 `e2337ab8`。

- **BUG-392 / BUG-393**（2026-11-27，392..398 批顺位 1 / P0×2）：`SignoffComposerCard` 补齐 `<summary>`/`button`/修饰键/IME/`waitingRef`/`answerable` 护栏；新增 `openOnSessionSurface` 统一先切回主区再等 `sidebarRight.mounted` 就绪，内嵌工坊固定 `phase:'active', hero:false` 并按 `mainSessionId`/`retryNonce` 管控生命周期且在总览合并 `pageHistory`——
  [392](BUG-392-signoff-composer-enter-focus-trap-and-answerable-guard-gaps.md)、[393](BUG-393-hq-rightbar-no-surface-crash-and-embedded-workshop-lifecycle.md)。证据提交 `1d9368a1`。

- **BUG-391**（2026-11-27，384..391 批顺位 4 / P2）：清除 `cultivation-copy` 与 `locales.ts` 文本裸 `**` 并同步刷新 `ui.expected.json`；`PanelFrameProps.floatTab` 改为可选并移除 HQ 的 `noopFloat` 隐藏死浮出按钮——
  [391](BUG-391-literal-markdown-asterisks-and-dead-hq-float-button.md)。证据提交 `cc3878ed`。

- **BUG-390**（2026-11-27，384..391 批顺位 4 / P2）：`@` 角色组补充本地化 `section`、`TasksTab`/`presenceFromEvents` 将 `lead` 映为 CEO、新增 `shortSessionId` 剥离 `session-`、HQ 总览与待办映射 `request_signoff` 并统一 `zh-CN` 24h/`en-US` 时钟——
  [390](BUG-390-unlocalized-raw-identifiers-and-clock-locale-leaks.md)。证据提交 `11764dd1`。

- **BUG-389**（2026-11-27，384..391 批顺位 4 / P2）：`SignoffComposerCard` 接入 `ctx.locale.resolveText` 解析 `displayReason` 并将补充上下文折叠进 `<details>`；`signoff-tool` `line` 描述去双语斜杠混排示例——
  [389](BUG-389-signoff-composer-card-ignores-display-reason-and-duplicates-toolview.md)。证据提交 `fd4efc02`。

- **BUG-388**（2026-11-27，384..391 批顺位 3 / P1）：透传 `callId` 并在 `mergeAttention` 按 `(jumpTo, callId)` 与无 `id`/`callId` 内容配额 1:1 跨源去重；`AttentionTab` 在 `hasBoundary` 且零待办时渲染 `[data-attention-empty-bounded]` 占位说明——
  [388](BUG-388-attention-live-approval-duplicate-and-boundary-blank-void.md)。证据提交 `0a04d1e2`。

- **BUG-386**（2026-11-27，384..391 批顺位 2 / P1）：内嵌操作条与旁路按钮固定 `white-space: nowrap; flex-shrink: 0`，`.wk-row-button` 补 `min-width: 0`，`PresenceTab` 补齐 `.wk-row-aside-cell`——
  [386](BUG-386-inline-controls-and-presence-aside-wrap-vertical-crushed.md)。证据提交 `abec0ad5`。
- **BUG-387**（2026-11-27，384..391 批顺位 2 / P1）：HQ 培养工坊补 `<= 820px` 单列折叠与 `min(100%, 300px)`，三聚合 Hub 全屏右栏提供收起按钮并禁窄屏双分屏——
  [387](BUG-387-mobile-390-hq-cultivation-overflow-and-rightbar-occlusion.md)。证据提交 `abec0ad5`。

- **BUG-384**（2026-11-27，384..391 批顺位 1 / P0）：`CompanyHqPage` 排除已知培养会话并锚定 `pinnedSessionIdRef`，新建培养会话先登记再打开，消除死循环——
  [384](BUG-384-hq-cultivation-workshop-infinite-session-create-loop.md)。证据提交 `4711f9d3`。
- **BUG-385**（2026-11-27，384..391 批顺位 1 / P1）：`<CultivationBoard>` 增加 `language` prop 并在 HQ/Tab/View 统一透传同步，en 直开零中文——
  [385](BUG-385-hq-cultivation-board-ignores-locale-stays-chinese-in-en.md)。证据提交 `4711f9d3`。

- **BUG-383**（2026-11-24，377..383 批顺位 3 / P2）：人工 false 写 `dirVeto`（目录名稳定），归档后不再被 slug 旧 true 覆盖——
  [383](BUG-383-presented-false-overridden-by-slug-after-archive.md)。证据提交 `b5a3ea4b`。

- **BUG-380**（2026-11-24，377..383 批顺位 2 / P2）：`sectionRange` 加 level 透传，`#`/`##`/`###` 必填小节都按结构命中——
  [380](BUG-380-required-sections-heading-level-mismatch.md)。证据提交 `6dd7676c`。
- **BUG-381**（2026-11-24，377..383 批顺位 2 / P2）：tools 侧 `parseMeta`/`converge.metaField` 改结构行扫描（孪生 + 对拍）——
  [381](BUG-381-tools-meta-parsers-fence-blind.md)。证据提交 `6dd7676c`。
- **BUG-382**（2026-11-24，377..383 批顺位 2 / P2）：退役词/区间断言只扫结构行（围栏/行内代码豁免，正文仍禁）——
  [382](BUG-382-retired-word-scan-fence-blind.md)。证据提交 `6dd7676c`。

- **BUG-377**（2026-11-24，377..383 批顺位 1 / P2）：`exportGovernance` 的 missing 账本沿用旧快照并告警，不再整目录替换删数据——
  [377](BUG-377-gov-export-drops-ledger-snapshot-on-missing.md)。证据提交 `db1fbb11`。
- **BUG-378**（2026-11-24，377..383 批顺位 1 / P2）：`recordStampOf` 加日期往返校验，坏日期不再被 purge/archive 当真——
  [378](BUG-378-record-stamp-rollover-deletes-corrupt-archive.md)。证据提交 `db1fbb11`。
- **BUG-379**（2026-11-24，377..383 批顺位 1 / P2）：`loadRecords` 单文件读失败计 broken，不再穿透整个命令——
  [379](BUG-379-load-records-throws-on-unreadable-file.md)。证据提交 `db1fbb11`。

- **BUG-373**（2026-11-24，370..376 批顺位 4 / P2）：`/delivery check` 的 requiredSections 改结构行判据（标题/表格/结构行），围栏与注释样例不算——
  [373](BUG-373-delivery-check-required-sections-substring-only.md)。证据提交 `df7bfda8`。

- **BUG-372**（2026-11-24，370..376 批顺位 3 / P2）：`taskOwnerDisplayName` 统一 `lead → CEO`，看板/动态/回放共用——
  [372](BUG-372-diff-activity-shows-raw-lead-owner.md)。证据提交 `7e35a053`。
- **BUG-376**（2026-11-24，370..376 批顺位 3 / P2）：回放 lead 行用 live 同口径（idle + currentTasks 现算）——
  [376](BUG-376-replay-lead-row-loses-current-tasks.md)。证据提交 `7e35a053`。

- **BUG-371**（2026-11-24，370..376 批顺位 2 / P2）：`meta.md` 形状判据收成一份（面板/孪生/审计逐字相等），result 留空合法、日期前缀 slug 判红——
  [371](BUG-371-meta-shape-validators-three-way-split.md)。证据提交 `7d81872c`。

- **BUG-370**（2026-11-24，370..376 批顺位 1 / P2）：`numbering:` 与 meta 其它字段共用 `metaScalarField`（引号/注释/冒号空格/占位符）——
  [370](BUG-370-numbering-parser-differs-from-yaml-scalar.md)。证据提交 `d700c76a`。
- **BUG-374**（2026-11-24，370..376 批顺位 1 / P2）：`parseDeclaredLayers` 改用 `metaListField`/`parseList`，`[…]` 与引号都认——
  [374](BUG-374-req-declared-layers-splitter-diverges.md)。证据提交 `d700c76a`。
- **BUG-375**（2026-11-24，370..376 批顺位 1 / P2）：`productType`/`deliveryMode` 改结构行解析，围栏示例不盖真值——
  [375](BUG-375-meta-field-parsers-fence-blind.md)。证据提交 `d700c76a`。

- **BUG-360**（2026-11-24，360..369 批顺位 6 / P2）：`formatTokens` 按舍入后档位判定，999 950+ 进 M 档——
  [360](BUG-360-format-tokens-1000k-instead-of-1m.md)。证据提交 `c585eb9a`。
- **BUG-361**（2026-11-24，360..369 批顺位 6 / P2）：`firstText` 先归一 CRLF/孤立 CR 再取首行并 trim——
  [361](BUG-361-first-text-keeps-crlf-carriage-return.md)。证据提交 `c585eb9a`。

- **BUG-364**（2026-11-24，360..369 批顺位 5 / P2）：实例心跳新鲜度改双边窗口（容忍时钟偏差），写心跳时清理过期/超前邻居——
  [364](BUG-364-instance-guard-future-heartbeat-never-expires.md)。证据提交 `1d7e92e0`。

- **BUG-362**（2026-11-24，360..369 批顺位 4 / P2）：台账 slug 集合复用 `parseMotionLedger` 行有效性，坏行不进「已入账」——
  [362](BUG-362-ledger-slugs-accept-malformed-rows.md)。证据提交 `c62865ac`。
- **BUG-368**（2026-11-24，360..369 批顺位 4 / P2）：`yamlScalarOrProblem` 对未闭合/带尾巴引号报 problem，身份文件拒绝并保留出厂词标——
  [368](BUG-368-yaml-scalar-unbalanced-quote-kept-and-trailing-dropped.md)。证据提交 `5d877e75`。
- **BUG-369**（2026-11-24，360..369 批顺位 4 / P2）：`DoorRow.preset` 改 `string | null`，工具输出省略未设置键，不再用展示串——
  [369](BUG-369-workspace-doors-unset-preset-chinese-placeholder.md)。证据提交 `bbf4dc79`。

- **BUG-367**（2026-11-24，360..369 批顺位 3 / P2）：`request_signoff` 回执/理由与 `/company-diagnostics` 命令面接语言状态，en 零中文、zh 不变——
  [367](BUG-367-signoff-tool-result-and-reason-always-chinese.md)。证据提交 `fe4ffe2e`。

- **BUG-365**（2026-11-24，360..369 批顺位 2 / P2）：follow 事件窗口在数据层有界（`EVENT_WINDOW`），history 裁剪并记丢弃数——
  [365](BUG-365-company-data-unbounded-event-accumulation.md)。证据提交 `64fc1a5f`。
- **BUG-366**（2026-11-24，360..369 批顺位 2 / P2）：培养背景候选 cwd 未知零候选 + reason，行 cwd 缺失排除、子会话继承 parent、路径归一——
  [366](BUG-366-context-candidates-fail-open-on-unknown-cwd.md)。证据提交 `19b95966`。

- **BUG-363**（2026-11-24，360..369 批顺位 1 / P2）：`console.error` 捕获改成每 target 单层包装 + 环栈，重复安装只栈顶收、卸载到零恢复原始函数——
  [363](BUG-363-error-capture-install-not-idempotent.md)。证据提交 `105010d2`。

- **BUG-355**（2026-11-24，351..359 批顺位 6 / P2）：培养数据 hook 切会话清赞踩、中止先于 state 写、并发 `load()` 用单调代次丢弃过期结果——
  [355](BUG-355-cultivation-data-stale-feedback-abort-problem-and-load-race.md)。证据提交 `ebe92e7c`。

- **BUG-359**（2026-11-24，351..359 批顺位 5 / P2）：注意力条目带 `eventKey`（会话事件 `seq`），`attentionItemKey` 优先 eventKey，`mergeAttention` 只做跨源去重——
  [359](BUG-359-attention-same-millisecond-stream-items-collapse.md)。证据提交 `0ab2f43d`。

- **BUG-356**（2026-11-24，351..359 批顺位 4 / P2）：台账与 slug 集合统一 `splitTableRow`（lib TS/JS + tools 两处），`\|` 不再判坏行——
  [356](BUG-356-motion-ledger-escaped-pipe-row-dropped.md)。证据提交 `ed54ef17`。
- **BUG-357**（2026-11-24，351..359 批顺位 4 / P2）：present 写入口径改读 `meta.md` 的 `deliverableSlug`，`presentedOf` 兼容目录名 slug 旧账本——
  [357](BUG-357-presented-slug-carryover-broken-by-custom-meta-slug.md)。证据提交 `07f90eb3`。

- **BUG-354**（2026-11-24，351..359 批顺位 3 / P2）：无负责人任务迁移改用 `...Unassigned` 专用 token，en 输出 `Unassigned claimed/completed`——
  [354](BUG-354-presence-activity-unassigned-owner-leaks-chinese-in-en.md)。证据提交 `39e5acab`。
- **BUG-358**（2026-11-24，351..359 批顺位 3 / P2）：看板 `ownerLabel` 改 null、由 `t('tasks.unassigned')` 渲染，`BoardTab` 补 `roleLabel`——
  [358](BUG-358-board-unassigned-label-chinese-in-en-and-missing-role-label.md)。证据提交 `9c27cb8c`。

- **BUG-351**（2026-11-24，351..359 批顺位 2 / P1）：方法 `SKILL.md` 的 `description` 用 JSON/YAML 双引号标量编码，采纳前用 `methodSkillProblem` 自检 frontmatter，坏产物拒绝 adopted——
  [351](BUG-351-method-skill-text-unescaped-yaml-description.md)。证据提交 `b781937f`。

- **BUG-353**（2026-11-24，351..359 批顺位 1 / P1）：converge 与 journal-audit 改用共享 `resolveCompanyRoots` 双根解析，v3 `.dsh-company/` 计划/索引/审计三路恢复；顺带修回 `deliverables-index.mjs` 缺失的 `deliverableSlug` 导入——
  [353](BUG-353-converge-and-journal-audit-broken-on-v3-dot-dsh-company.md)。证据提交 `7010fa85`。

- **BUG-340**（2026-11-24，质量防线批顺位 6 / P2）：静态审计补 `??`/`||` 左枝、`Promise.all` 位次解构、`badRows` 必读、四个新边界类型、`src/host` CJK 棘轮与字典拆分（`cultivation-copy.ts`）——
  [340](BUG-340-static-audit-r1-r2-bypass-gaps.md)。证据提交 `7c795245`。

- **BUG-338**（2026-11-24，质量防线批顺位 4 / P2）：`/company-settings` 停写/损坏路径、`/deliverables` `/prd` `/req` `/delivery` 命令面与 `/req` `/prd` 校验器错误明细全部随语言；重注册收成 `registerLocalizedCommand`——
  [338](BUG-338-host-commands-and-cultivation-source-bilingual-gaps.md)。证据提交 `fc963758`。

- **BUG-339**（2026-11-24，质量防线批顺位 5 / P2）：四类解析器边缘坏形状改为显式诊断/拒绝（版本、`wikiTemplate`/`wikiCheck` 子字段、全空台账行、空白 `metaProblem`、非串 `generatedAt`、空 `callId`）——
  [339](BUG-339-parsers-edge-malformed-inputs-silent-fold.md)。证据提交 `f3c4f821`。

- **BUG-347**（2026-11-24，质量防线批顺位 5 / P2）：tools 目录索引抽出 `deliverableSlug` 与 host 同判据，空/空白 `slug:` 回落目录名——
  [347](BUG-347-tools-deliverables-catalog-empty-slug-dropped-by-client.md)。证据提交 `2eeee377`。

- **BUG-334**（2026-11-23，质量防线批顺位 4 / P2）：损坏诊断在 lib 只留代号、client 字典翻译，`contextProblem` 在收件/我的/已采纳三处显式渲染——
  [334](BUG-334-cultivation-record-problems-i18n-and-unrendered-context.md)。证据提交 `dd019422`。

- **BUG-336**（2026-11-23，质量防线批顺位 4 / P2）：消息动态补 `token`（冒号/「（空）」进字典），`currentTask` 改 `currentTasks` 列表由渲染层拼分隔符——
  [336](BUG-336-presence-message-activity-chinese-in-en.md)。证据提交 `d3386c23`。

- **BUG-333**（2026-11-23，质量防线批顺位 4 / P2）：团队工具卡依赖行改为语言无关令牌（`ids` 渲染处拼分隔符），en 零汉字/顿号——
  [333](BUG-333-team-tool-card-deps-chinese-in-en.md)。证据提交 `a02b996a`。
- **BUG-337**（2026-11-23，质量防线批顺位 4 / P2）：`delegationFlow.missing` 进 zh/en 字典，委派流程缺失标签随语言——
  [337](BUG-337-delegation-flow-missing-tag-not-localized.md)。证据提交 `e88459fa`。

- **BUG-348**（2026-11-23，质量防线批顺位 3 / P2）：`CultivationChatPanel` 在 catch 与 `create` 之后补 `cancelled` 守卫，卸载后不再清 key 或建孤儿会话——
  [348](BUG-348-cultivation-chat-panel-creates-orphan-session-after-unmount.md)。证据提交 `b28716fc`。

- **BUG-350**（2026-11-23，质量防线批顺位 3 / P2）：养成表单按 `currentSessionId:viewer` 重建，旧 `targetRole` 不再把自我纠正翻成跨角色建议——
  [350](BUG-350-cultivation-compose-stale-target-role-across-session-switch.md)。证据提交 `b46caa24`。

- **BUG-335**（2026-11-23，质量防线批顺位 3 / P2）：`timeParts` 新增 `invalid` 档、非法 `decidedAt` 回退原串，面板不再渲染 `NaN-NaN-NaN`——
  [335](BUG-335-cultivation-invalid-decided-at-nan.md)。证据提交 `51e38f8b`。

- **BUG-349**（2026-11-23，质量防线批顺位 2 / P2）：撤回与完整性核对共用 `isActiveAdoptedRecord`，历史已撤回记录的 `revokedAt` 不再被覆盖——
  [349](BUG-349-cultivation-revoke-overwrites-already-revoked-records.md)。证据提交 `011e15bf`。

- **BUG-343**（2026-11-23，质量防线批顺位 2 / P2）：`/req check` 的 `deliveryMode` 改走 `isSafeContentId` + 目录枚举，`..` 等穿越值回归 error——
  [343](BUG-343-req-command-delivery-mode-bypasses-safe-content-id.md)。证据提交 `2c760f7a`。

- **BUG-344**（2026-11-23，质量防线批顺位 2 / P2）：`subagent_retry` 在 `startActivation` 取消分支改用 `attempts: childIds.length`，避免第 2 次启动取消时上报 `attempts: 0`——
  [344](BUG-344-subagent-retry-reports-zero-attempts-when-second-start-aborts.md)。证据提交 `4a6f464e`。

- **BUG-346**（2026-11-23，质量防线批顺位 2 / P2）：`presented-domain` 为 `ensureLedger`/`recordLedger`/`auditLedger` 增加按 store 实例的 Promise 串行队列，并为 `fileStore` 临时文件补充 `randomUUID()`——
  [346](BUG-346-presented-ledger-concurrent-write-lost-update.md)。证据提交 `bbb13b8d`。

- **BUG-345**（2026-11-23，质量防线批顺位 2 / P2）：`acquireCompanyLease` 抽出共享 `releaseLease` 与幂等 `makeRelease`，修复重入按 `first→second` 顺序释放泄漏心跳定时器——
  [345](BUG-345-lease-reentrant-release-leaks-heartbeat-interval.md)。证据提交 `40a751cc`。

- **BUG-341**（2026-11-23，质量防线批顺位 1 / P1）：`registerSidebarIdentity` 通过 `scoped.effect` 订阅 `sessions.list` 解决冷启动漏加载，`parseCompanyIdentity` 复用 `yamlScalar` 避免出厂 `productName: ''` 渲染成 `''`——
  [341](BUG-341-cold-boot-company-identity-skipped-and-quoted-empty-product-name.md)。证据提交 `1b48e829`。

- **BUG-342**（2026-11-23，质量防线批顺位 1 / P1）：`readHandbook` 读取 `.dsh-company/overrides/AGENTS.md` 改走 `readCompanyFile` 拒绝 symlink/目录/越界并告警回退默认手册——
  [342](BUG-342-handbook-override-follows-symlinks-and-crashes-on-dir.md)。证据提交 `4ee3c49c`。

- **BUG-329**（2026-11-23，E2E 第六轮 / P2）：en 列表分隔符仍是顿号——
  [329](BUG-329-cultivation-en-list-delimiters-chinese.md) `ui/list-separator.ts` 单点取分隔符（zh「、」/ en ", "），
  团队工具卡的令牌参数只带 id 数组。证据提交 `2e65049c`。

- **BUG-326**（2026-11-23，E2E 第六轮 / P2）：命令元数据与内部错误不随语言——
  [326](BUG-326-cultivation-command-description-inner-errors-chinese.md) description/hint、`blockedCompanyTextPair`、
  两类错误的 `messageEn`（reason 原文保留，不伪造翻译）。证据提交 `6964b619`。

- **BUG-325 / 331 / 332**（2026-11-23，E2E 第六轮 / P2×3）：问询读模型三处接缝——
  [325](BUG-325-attention-question-live-history-id-mismatch.md) 跨源内容去重、
  [331](BUG-331-attention-multi-question-request-only-first.md) 多问题计数与全文、
  [332](BUG-332-attention-exact-800-window-false-positive.md) 窗口只看 `hasMore`。证据提交 `0b3b6428`。

- **BUG-327 / 328 / 330**（2026-11-23，E2E 第六轮 / P2×3）：注意力边界只被部分消费——
  [327](BUG-327-attention-current-approval-cap-still-silent.md) 当前会话 capped、
  [328](BUG-328-attention-empty-state-ignores-boundaries.md) 空态判据、
  [330](BUG-330-attention-question-copy-and-cap-still-approval-only.md) 字段与文案；收成 `AttentionBoundaries` + `hasBoundary` 单一判据。证据提交 `fa7a7a8c`。

- **BUG-316**（2026-11-22，E2E 第五轮 / P2）：host 命令回执不随语言——
  [316](BUG-316-cultivation-host-command-texts-not-localized.md) `registerCultivation` 收 `t(zh, en)`，63 条回执改双语；
  条件片段收成「一次分支 + 两种语言叶子」。证据提交 `4f1ad457`。

- **BUG-319**（2026-11-22，E2E 第五轮 / P2）：问询刷新后丢失——
  [319](BUG-319-attention-questions-not-rebuilt-after-reload.md) `pendingQuestions` + `pendingAsks`（审批与问询一起重建）。
  证据提交 `9e33dc25`。

- **BUG-324**（2026-11-22，E2E 第五轮 / P2）：catalog 字段形状静默猜值——
  [324](BUG-324-deliverables-catalog-field-shape-silent.md) 允许缺省、拒绝错类型（跳过并计入 `skipped`）。证据提交 `0802185b`。

- **BUG-321 / BUG-322**（2026-11-22，E2E 第五轮 / P2×2）：预览窗口被当格式判据——
  [321](BUG-321-cultivation-record-head-60-lines-false-broken.md) 头窗口失败补读全文再判；
  [322](BUG-322-cultivation-journal-head-240-title-fallback.md) 无 `#` 标题时补读更大窗口。证据提交 `bdda0759`。

- **BUG-317 / 318 / 320**（2026-11-22，E2E 第五轮 / P2×3）：注意力管线的三处上限静默——
  [317](BUG-317-attention-current-session-1000-cap-silent.md) 本会话事件窗、
  [318](BUG-318-attention-history-candidate-cap-silent.md) 候选 20、
  [320](BUG-320-attention-approval-cap-five-silent.md) 审批流 5；三处边界一路带到面板并压住空态。证据提交 `ceb575dd`。

- **BUG-323**（2026-11-22，E2E 第五轮 / P2）：跨工作区越界——
  [323](BUG-323-attention-history-cross-workspace-leak.md) `historyCandidates` 改 fail-closed（cwd 未知 ⇒ 候选 0）并带回候选边界。
  证据提交 `1d563e89`。

- **BUG-315**（2026-11-22，E2E 第四轮 / P2）：主视图两栏下限没生效——
  [315](BUG-315-cultivation-full-view-min-widths-ignored.md) `splitLayout` 成为布局唯一计算（放不下就上下堆叠），
  CSS 增 `data-stacked` 栅格；判据 = 三档容器 + 真 Chromium 量真规则。证据提交 `170be97a`。

- **BUG-312**（2026-11-22，E2E 第四轮 / P2）：同文问询撞 key——
  [312](BUG-312-attention-question-duplicate-key.md) 登记时合成 `question:<ms>:<seq>`，`attentionItemKey` 无 id 分支改按时间。
  证据提交 `0025679b`。

- **BUG-308**（2026-11-22，E2E 第四轮 / P2）：对话面板双向漏语言——
  [308](BUG-308-cultivation-chat-panel-i18n-leaks.md) 提示与底部状态改走 `CULTIVATION_COPY`（含 `chatSession`）。证据提交 `4fce3944`。

- **BUG-313 / BUG-314**（2026-11-22，E2E 第四轮 / P2×2）：配置诊断只查外框——
  [313](BUG-313-startup-options-bad-shape-silent-empty.md) options 字段类型坏 → `unreadable + field`；
  [314](BUG-314-startup-settings-bad-shape-silent-auto.md) settings 字段类型坏 → `corrupt + field`，面板点名。证据提交 `c94655f1`。

- **BUG-310 / BUG-311**（2026-11-22，E2E 第四轮 / P2×2）：解析层静默丢内容——
  [310](BUG-310-deliverables-index-silent-entry-drop.md) `parseCatalog` 增 `skipped`；
  [311](BUG-311-ledger-header-mismatch-silent-empty.md) `parseMotionLedger` 增 `headerOk`。证据提交 `272fd450`。

- **BUG-307 / BUG-309**（2026-11-22，E2E 第四轮 / P2×2）：折叠控件与投影去重——
  [307](BUG-307-cultivation-mine-cap-control-combined.md) `capControl` 增 `hidden`，控件只在真的隐藏时出现；
  [309](BUG-309-cultivation-self-record-listed-twice.md) `processedForViewer` 排除自己提的（mine 已带回执）。
  证据提交 `1fcd9497`。

- **BUG-306**（2026-11-22，E2E 第三轮 / P2）：`LIST_CAPS.mine` 死配置——
  [306](BUG-306-cultivation-mine-list-cap-dead.md) `CultivationMine` 接上 `capList`/`capControl`，
  控件计数用折叠前总数（cap 之后再取长度永远等于上限）。证据提交 `dff4e34b`。

- **BUG-301**（2026-11-22，E2E 第三轮 / P2）：策略 wiki 输入非受控——
  [301](BUG-301-strategy-wiki-input-stale-after-reset.md) 改受控 + 外部值变化同步；与 store 相同的值失焦不写回。
  证据提交 `40be5b63`。

- **BUG-302**（2026-11-22，E2E 第三轮 / P2）：en 界面混中文时间与原因——
  [302](BUG-302-english-ui-chinese-time-and-reason.md) `timeParts` 只产出结构、`cultivationTimeLabel` 按语言渲染，
  `listDir` 失败给代号 `dir-denied`；判据 = en 渲染无 CJK（`[\u4e00-\u9fff]` 不命中）。证据提交 `c2899fd4`。

- **BUG-303**（2026-11-22，E2E 第三轮 / P2）：台账坏行静默丢——
  [303](BUG-303-ledger-malformed-rows-silent-drop.md) `parseMotionLedger` → `{ rows, badRows }`（坏行带行号/单元格数），
  面板增「跳过 N 行」错误行。证据提交 `1a2a0eb7`。

- **BUG-304 / BUG-305**（2026-11-22，E2E 第三轮 / P2×2）：跨会话历史的边界不可见——
  [304](BUG-304-attention-history-window-misses-old-approvals.md) 只读最近 800 条、
  [305](BUG-305-attention-history-all-read-fail-silent-empty.md) 全失败折成空数组；一次改成结果态
  `{ items, scanned, failed, window }`，面板说「只扫描了最近 800 条 / N 个会话读不到」。证据提交 `51747ad0`。

- **BUG-300**（2026-11-22，E2E 第二轮 / P2）：采纳/拒绝时间裸 ISO——
  [300](BUG-300-cultivation-decided-at-raw-iso.md) `decidedAtLabel` 统一到 `timeLabel` 人话口径，
  精确 ISO 放 `title`，解析失败回落原值。证据提交 `d27c508a`。

- **BUG-299**（2026-11-22，E2E 第二轮 / P2）：待办按摘要去重吞掉不同审批——
  [299](BUG-299-attention-dedupe-by-summary-drops-distinct-approvals.md) `AttentionItem.id` + `attentionItemKey`
  按身份去重（审批不按摘要）、列表 key 同步、`live.map` 透传 `detail`。证据提交 `f996ac03`。

- **BUG-297**（2026-11-22，E2E 第二轮 / P2）：策略文件坏了/读不到静默变 auto——
  [297](BUG-297-strategy-read-failure-silently-auto.md) 接上早已存在的 `parseStartupSettingsState`，
  `StartupFace.settingsProblem` 分 corrupt/unsupported/unreadable 三态，缺失/空仍是合法 auto；
  折算搬到纯函数 `startup/startup-load.ts`（composition 闭包单测不执行）。证据提交 `b144371c`。

- **BUG-298**（2026-11-22，E2E 第二轮 / P2）：固定读上限静默截断——
  [298](BUG-298-fixed-read-limits-silent-truncation.md) 读面只带回内容、丢掉 `eof`，三处消费方各自猜
  「读完没」：台账少 64 场、长记录当全文、大索引报「形状不符」；现在读面返回 `{text,eof}`，上限收进
  `data/read-limits.ts`，三个面板各自说真话。证据提交 `cb15f92c`。

- **BUG-294 / BUG-295**（2026-11-22，E2E 设计轮 / P2×2）：空态与摘要各自说假话——
  [294](BUG-294-cultivation-no-pending-lies-about-empty-workspace.md) 四态矩阵第四格（有记录但零待办）；
  [295](BUG-295-attention-item-unbounded-approval-reason.md) `attentionSummary` 折叠外部长文本、
  活体与历史同源（去重键依赖 `what`）、全文留 `detail`。证据提交 `81b7f82a`。

- **BUG-296 / BUG-293**（2026-11-22，E2E 设计轮 / P1×2）：真页面判据的字节新鲜度与它藏住的槽崩溃——
  [296](BUG-296-real-page-lanes-stale-client-bundle.md) 三条真页面车道只查 `lib/client.js` 存在，
  构建指纹缺失/不一致现在 fail-loud（`tools/dev/build-client.mjs` 写指纹）；
  [293](BUG-293-command-scope-hint-slot-crash.md) 注册体 `list: undefined as never` 让 `conversation.input.left`
  每次加载崩，接回真实 `sessions.list` 并把判据改成渲染 inject 的真实产物。证据提交 `4308138d` / `e3588ecc`。

- **BUG-292**（2026-11-21，BUG-288 反证时分离 / P2）：待办只重建**本会话**的挂起项——
  [292](BUG-292-cross-session-pending-approvals-not-aggregated.md) 选型后确认跨会话聚合无正路
  （`sessions.retain` 的 source 是 vendor 封闭联合、`session/follow` 对未打开会话零帧、新增宿主
  查询面需立项），本轮把作用域写进空态。证据提交 `8edca3ab`。

- **BUG-290**（2026-11-21，端到端验收轮 / P2）：空白页敲 `/req` 无任何反馈——
  [290](BUG-290-text-command-silent-no-op-without-session.md) 用 host instrumentation 定性为
  「handler 真跑了、结果只落进已打开会话的 transcript（vendor 面）」；本仓按政策 B 落
  composer 侧提示（会话一开始即消失），vendor 丢弃记上游提案。证据提交 `ad4481be`。

- **BUG-291**（2026-11-21，端到端验收轮 / P2）：培养页「读不到记录」被对照实验证伪为**作用域不可见**——
  [291](BUG-291-cultivation-records-unreadable-in-panel.md) 面板一直如实报告它所在的 workspace，但
  UI 写死「公司盘」，空/不可达/读取中三态不可分；收窄为「点名 workspace + 失败带原因」。
  证据提交 `14661a9f`。

- **BUG-286**（2026-11-21，端到端验收轮 / P2）：`deliverables-check` 在 v3 盘上整体不可用——
  [286](BUG-286-deliverables-check-v3-layout-unusable.md) 把「文件根」（`<ws>/.dsh-company`）与「会话根」
  （外层 workspace 派生的 `sessions/` 目录名）当成同一个，两种传法都 exit 2；新增 `resolveRunRoots` 定两个根、
  `presentPrefix` 归一 present 路径（60 个 slug 由「误判未 present」回到正确背书）。证据提交 `afe75dcc`。

- **BUG-283..285**（2026-11-20，端到端验收轮 / P3·P2·P3）：dev 入口与守卫的「沉默失败」——
  [283](BUG-283-dev-wrapper-home-missing-opaque-failure.md) `--home` 目录不存在时模板初始化 spawn 失败被压成
  `exit null`/空 stderr（先建 home + 点名 spawn 错误）；[284](BUG-284-dev-wrapper-orphan-writer-holds-lease.md)
  wrapper 不转发 SIGINT/SIGTERM/SIGHUP ⇒ dsh 子进程成孤儿、继续持 writer lease，下一次启动只报
  「公司数据已停写」（转发信号）；[285](BUG-285-upgrade-lane-frozen-identity-semantics.md)
  `upgrade-while-running` 冻结了 BUG-256 之前的「创建版本」语义而长期红（改断言 id/createdAt 保留 +
  pack.version 跟随升级 + v3 旧字节备份）。证据提交 `bee0f4fc`。

- **BUG-263..282**（2026-11-19，根因组 A–G，P2×20）：C17 门禁残余面 + 运行态边界——修法不是补清单，
  是让判据的输入集成为派生量或单一实现：
  **A pipeline 输入集**：[263](BUG-263-pipeline-install-manual.md)/[264](BUG-264-pipeline-market-index.md)
  目录派生的 `releasePipelineFiles`；
  **B content 合同单一实现**：[265](BUG-265-inventory-backslash-path.md) 反斜杠穿越、
  [266](BUG-266-inventory-symlink-file.md) symlink 静默跳过、[267](BUG-267-manifest-version-unvalidated.md) version、
  [268](BUG-268-seed-target-unsafe.md)/[269](BUG-269-delivery-documents-refs.md)/[270](BUG-270-check-rules-values.md)
  JSON 跨引用、[273](BUG-273-content-required-dirs.md) 必需目录由关键件派生、
  [274](BUG-274-inventory-duplicate-gate.md) gate/checker 同一份；
  **C dev 命令**：[271](BUG-271-dev-command-pnpm-forms.md)/[272](BUG-272-dev-command-probes.md) 首词+包管理器子命令解析；
  **G docs-only/就绪**：[280](BUG-280-release-docs-only-manual.md) 生成手册同源、
  [281](BUG-281-release-docs-only-rename.md) rename 两侧、[282](BUG-282-release-stamp-check-asymmetry.md) stamp/check 一份判据；
  **D catalog**：[275](BUG-275-catalog-whitespace-final.md) trim 判空、[276](BUG-276-catalog-json-unreadable-silent.md) 坏索引 warning+.bak；
  **F bundle**：[279](BUG-279-bundle-upgrade-no-backup.md) v3 升级留旧字节；
  **E gap 到 UI**：[277](BUG-277-presence-revision-gap-not-consumed.md)/[278](BUG-278-presence-unknown-status-label.md)
  看板与任务表的 zh/en 降级标记。
  证据提交 = `d13a0eb0`；`release --prepare --force` 重打 0.11.9（137 entries）、`release:shape` PASS；
  `pnpm test` 265 files / 2319 tests、`verify`/`typecheck`/`coverage` 绿。
  详见 [guard residuals closure Note](../../../notes/implemented/process/2026-11-19-guard-residuals-closure.md)。

- **BUG-243..262**（2026-11-18，P2×20）：C16 管线指纹 + content inventory/schema + 低置信运行态：
  243 pipelineFingerprint；244-247 content inventory 84 件；248-250 JSON schema/YAML；251/252 dev 命令；
  253 sha 绑定 allow-stale；254 lease fail-closed；255/256 bundle ISO/pack 升级；257/258 presence revisionGap；
  259/260 catalog 空 final/symlink；261/262 content-manifest 双向对账。
  证据提交 = `21ff3ee7`；`release --prepare` 137 entries、`release:shape` PASS（source+pipeline）、
  `company-entry`/`client-load` ALL PASS；`pnpm test` 262 files / 2277 tests、`verify`/`typecheck`/`coverage` 绿。
  详见 [pipeline + runtime closure Note](../../../notes/implemented/process/2026-11-18-pipeline-fingerprint-and-runtime-closure.md)。

- **BUG-233..242**（2026-11-18，根因组 A–D，P2×10）：C15 门禁闭环 + 不可读/部分输入：
  **A shipped 关键件/集合**：[233](BUG-233-required-shipped-misses-runtime-content.md) 43 条关键件
  （含 seed 源）、[234](BUG-234-preset-set-completeness-unchecked.md) 12 个组合目标且非空、
  [237](BUG-237-required-shipped-empty-file.md) trim 非空 + JSON 可解析；
  **B 指纹/降级**：[235](BUG-235-source-fingerprint-includes-dev-readme.md) dev README 移出指纹、
  [236](BUG-236-allow-stale-no-reason.md) `--allow-stale=理由` 必填 + CI 禁止；
  **C catalog 不可读**：[238](BUG-238-catalog-unreadable-throws.md) meta/ledger catch → warning、
  [239](BUG-239-catalog-unreadable-final-silent.md) final R_OK → 无 final + warning；
  **D presence**：[240](BUG-240-team-event-reopens-in-progress.md) 缺 revision 状态序只进不退、
  [241](BUG-241-presence-unknown-phase-diverges.md) 未知 phase 行/动态同落 unknown、
  [242](BUG-242-presence-message-content-missing.md) 缺 content 降级「（空）」。
  证据提交 = `56e4f986`；`release --prepare` ALL PASS（137 entries）、`release:shape` PASS、
  `company-entry`/`client-load` ALL PASS；`pnpm test` 262 files / 2252 tests、`verify`/`typecheck`/`coverage` 绿。
  详见 [shipped key closure Note](../../../notes/implemented/process/2026-11-18-shipped-key-closure-and-unreadable-inputs.md)。

- **BUG-223..232**（2026-11-18，根因组 A–D，P2×10）：C14 修复后的守卫面 + 低置信运行态：
  **A checker 闭包**：[223](BUG-223-shipped-shape-globs-unchecked.md) files glob/content 关键件、
  [224](BUG-224-shipped-shape-text-face-misses-content.md) content 文本面、
  [225](BUG-225-shipped-shape-extensionless-dev-paths.md) 无扩展名目录 dev、
  [226](BUG-226-shipped-shape-bundle-patch-unchecked.md) `dsh.bundle.patch` 目标；
  **B 新鲜度/接线**：[227](BUG-227-release-shape-stale-dist.md) sourceFingerprint（含 README.shipped）、
  [228](BUG-228-shipped-shape-not-in-verify.md) `checkSourceShape` 并入 shipped-links gate；
  **C presence**：[229](BUG-229-diff-activity-partial-view.md) 部分视图 `?? []`、
  [230](BUG-230-team-event-overrides-missing-revision.md) 缺 revision 终态保护；
  **D catalog**：[231](BUG-231-catalog-silent-symlink-dir.md) 子目录 symlink warning、
  [232](BUG-232-catalog-empty-slug.md) 空 slug 回退。
  证据提交 = `87d8b15d`；`release --prepare` ALL PASS（137 entries）、`release:shape` PASS、
  `company-entry`/`client-load` ALL PASS；`pnpm test` 262 files / 2236 tests、`verify`/`typecheck`/`coverage` 绿。
  详见 [shipped shape closure Note](../../../notes/implemented/process/2026-11-18-shipped-shape-closure-and-low-confidence-runtime.md)。

- **BUG-213..222**（2026-11-17，根因组 A–E，P2×10）：C13 运行时/发布面分离——tarball 是仓库树的子集，
  dev 字节/元数据/文本/未声明依赖一起漏进安装面：
  **A** 字节：[213](BUG-213-tarball-ships-type-dts-majority.md) 类型 135→3 且 import 改 `.js`、
  [220](BUG-220-sourcemap-url-missing-maps.md) sourcemap 关、无 `.map`/`sourceMappingURL`；
  **B** manifest：[214](BUG-214-shipped-prepack-missing-scripts.md) 去 `scripts.prepack`、
  [219](BUG-219-shipped-devdeps-workspace-protocol.md) 去 `devDependencies`/`workspace:`；
  **C** client：[217](BUG-217-client-inject-missing-primitives.md) primitives 进 inject/peer、
  [221](BUG-221-client-inject-over-declared.md) 保留 8 条 peer 背书的组合边并改 README、
  [222](BUG-222-client-react-not-declared.md) react 由 vendor `PLATFORM_MODULES` 基线提供；
  **D** 文本：[215](BUG-215-shipped-readme-dev-links.md) README.shipped、
  [216](BUG-216-shipped-comments-dev-paths.md) bundle/注释 dev 指针清零、
  [218](BUG-218-readme-pnpm-runtime-prereq.md) pnpm 改成安装器依赖 + DSH 诊断；
  **E** 门禁：`tools/lib/release/shipped-shape.mjs` sanitizer/checker + `pnpm release:shape`。
  证据提交 = `f1629047`；`release --prepare` ALL PASS（137 entries）、`release:shape` PASS、
  `company-entry`/`client-load` ALL PASS；`pnpm test` 262 files / 2218 tests、`verify`/`typecheck`/`coverage` 绿。
  详见 [shipped package boundary Note](../../../notes/implemented/process/2026-11-17-shipped-package-boundary.md)。

- **BUG-202..211**（2026-11-17，根因组 A–C，P2×10）：C12 归属波次——63 个 lib + 77 renames 后
  「绿」的制造者没随迁：
  **A** oracle / 棘轮：[202](BUG-202-refactor-drift-title-hash-and-duplicate-mask.md) 测试体 AST 指纹 + 多重集、
  [203](BUG-203-coverage-ratchet-rename-resets-floor.md) 基线键消失 = 红 + `--rename/--drop` 显式迁移地板、
  [204](BUG-204-ledger-branches-floor-cold-only.md) ledger 冷/暖同形回 100；
  **B** 守卫扫描面：[205](BUG-205-live-pointer-faces-miss-moved-libs.md) FACES 四个新家、
  [206](BUG-206-coveredby-evidence-does-not-execute.md) 入口 import 图 + probes coveredBy、
  [207](BUG-207-retired-path-misses-wave-renames.md) retired-path git 自动推导 + 手工表自检、
  [208](BUG-208-face-boundaries-computed-imports.md) 计算型 import 空集；
  **C** live / shipped：[209](BUG-209-live-declarations-stale-after-split.md) 删手抄面表/件数、
  [210](BUG-210-shipped-comments-dev-only-paths.md) shipped 注释限定 + 重建 `_dist`、
  [211](BUG-211-tools-readme-lib-purity-contradiction.md) tools/README 纯度句。
  证据提交 = `eccd5f16`；`pnpm test` 260 files / 2200 tests、`verify` ALL PASS、
  `typecheck`/`lint`/`dup`/`coverage:ratchet`/`smoke:fast`/`test:checks` 全绿。
  详见 [C12 修复 Note](../../../notes/implemented/bug-fix/2026-11-17-c12-ownership-wave-repairs.md)。

- **BUG-192..201**（2026-11-16，根因组 A–E，P2×10）：C11 二轮——修复后的守卫面（Round 93）：
  判据面写成「上次出事的样本」而不是载体全集：
  **A** 面规则/选择器：[192](BUG-192-surface-rules-tracked-path-completeness.md) 19 条 tracked 路径 unseen →
  新门禁 `surface-coverage`（`git ls-files` 全集）、[199](BUG-199-pre-push-unseen-exits-zero.md) 未分类可 push →
  fail-closed、[201](BUG-201-pre-push-paths-dot-prefix-unseen.md) `--paths` 不归一；
  **B** [193](BUG-193-vitest-threshold-guard-accepts-directory.md) 阈值键放过目录 → `statSync().isFile()`；
  **C** 活指针：[194](BUG-194-live-pointer-guard-misses-js-source.md) `.js` 源码、
  [195](BUG-195-live-pointer-guard-misses-presets-skills.md) presets/skills 载体；
  **D** 文档/构建字面量：[196](BUG-196-typecheck-claim-guard-misses-checks-readme.md) checks/run/runtime README、
  [197](BUG-197-built-path-guard-misses-docs-ts.md) 文档/`.ts` 字面量、
  [198](BUG-198-built-path-guard-false-red-js-source.md) 合法 `.js` 产物假红；
  **E** [200](BUG-200-coveredby-coverage-ratchet-not-executable.md) 证据标签不可执行。
  证据提交 = `34f84fd2`；`pnpm test` 253 files / 2153 tests、`verify`（门禁 75 / surface-coverage ×1900+）、
  `typecheck`/`lint`/`dup`/`coverage:ratchet` 全绿。详见 [守卫判据面 Note](../../../notes/implemented/process/2026-11-16-guard-surfaces-not-samples.md)。

- **BUG-184..191**（2026-11-16，根因组 A–D，P1×1 + P2×7）：C11 搬移副作用首轮（Round 92）——
  三批纯搬移后四类非静态消费者未随迁且对未命中静默：
  **A** 配置键：[184](BUG-184-vitest-coverage-thresholds-stale-host-paths.md) vitest 5 个死阈值键、
  [186](BUG-186-pre-push-surface-rules-miss-src-lib-tools.md) pre-push 面规则缺 src/lib/tools → `coveredBy` 申报 + 覆盖面 spec；
  **B** 真入口：[185](BUG-185-replay-lane-stale-built-presence-import.md) replay 动态 import 旧 built presence → MODULE_NOT_FOUND；
  **C** 活指针：[187](BUG-187-module-comments-stale-spec-paths.md) / [188](BUG-188-implemented-note-ui-surface-stale-command.md) /
  [189](BUG-189-implemented-note-generic-english-stale-path.md) / [190](BUG-190-candidate-scan-comment-stale-spec.md)
  5 条源码注释 + 2 篇 Note + 1 条 audit 注释；
  **D** [191](BUG-191-typecheck-coverage-counts-stale-docs.md) 两份 docs 手写覆盖分数 → 公式。
  证据提交 = `713acc60`；`pnpm test` 253 files / 2145 tests、`verify`/`typecheck`/`lint`/`dup`/`coverage:ratchet`/`replay` 全绿。
  详见 [搬移副作用 Note](../../../notes/implemented/process/2026-11-16-move-side-effects-and-live-pointers.md)。

- **BUG-176..183**（2026-11-14，根因组 A–D，P1×1 + P2×7）：Round 91 回归扫，同一批层再推一层——
  **A** 形状层容器：[176](BUG-176-json-fence-example-extracted.md) 顶层围栏块成为 JSON 账本唯一来源、
  [181](BUG-181-multiline-code-span.md) 跨行行内代码状态；
  **B** 路径段：[179](BUG-179-internal-dotdot-over-rejected.md) 内部 `..` 栈式消解、
  [180](BUG-180-walk-company-dirs-windows-dotdot.md) Windows 分隔符；
  **C** 门禁：[177](BUG-177-fix-evidence-valid-command-forms.md) 合法命令形态、
  [178](BUG-178-fix-evidence-section-in-code-block.md) 围栏里的节标题、
  [182](BUG-182-fix-evidence-noop-commands.md) 空操作命令；
  **D** [183](BUG-183-notes-root-symlink-followed.md) notes 根 symlink。
  证据提交 = `8a95fc51`；`pnpm test` 247 files / 2074 tests、`test:checks` 5 PASS、
  `typecheck`/`lint`/`dup`/`verify` 全绿。详见 [围栏与门禁解析 Note](../../../notes/implemented/process/2026-11-14-shape-fences-and-gate-parsing.md)。

- **BUG-168..175**（2026-11-14，根因组 A–C，P2×8）：focus v3 修复后的回归扫（Round 90），
  全部落在上一轮自己新建的层上——
  **A** 形状状态机：[168](BUG-168-markdown-inline-code-comment.md) 行内代码里的注释记号、
  [169](BUG-169-markdown-unclosed-comment.md) 未闭合注释报根因、[172](BUG-172-split-table-row-double-backslash.md) 双反斜杠转义、
  [173](BUG-173-legacy-json-in-comment.md) 注释里的 legacy JSON；
  **B** [170](BUG-170-read-company-file-dotdot-subclass.md) `..` 越界段先于存在性判定；
  **C** 门禁自查：[171](BUG-171-fix-evidence-deletion-surface.md) 删除型修复对账、
  [174](BUG-174-notes-tree-symlink-invisible.md) notes symlink、
  [175](BUG-175-fix-evidence-fake-command.md) 假命令解析。
  证据提交 = `d6aa860d`；`pnpm test` 247 files / 2072 tests、`test:checks` 5 PASS、
  `typecheck`/`lint`/`dup`/`verify` 全绿。详见 [状态机边界 Note](../../../notes/implemented/bug-fix/2026-11-14-shape-state-machine-and-gate-edges.md)。

- **BUG-160..167**（2026-11-14，根因组 A–D，P1×1 + P2×7）：focus v2 修复后的回归扫（Round 89），
  仍是「同一事实两个解释」——
  **A** 文档文本形状层：[160](BUG-160-req-check-raw-text-bom-fence.md) `/req check` 与 `/prd check` 分叉、
  [162](BUG-162-prd-html-comments-parsed-as-definitions.md) HTML 注释当定义 → 新 `lib/markdown-shape.ts` 共享；
  **B** [161](BUG-161-pre-push-merge-commit-surface-skip.md) merge 提交漏检 → `commitPaths()` 第一父 diff；
  **C** [164](BUG-164-req-in-multiple-slices.md) REQ 跨 slice、[165](BUG-165-slices-escaped-pipe.md) 转义竖线、
  [166](BUG-166-prd-changelog-format.md) changeLog 日期/作者；
  **D** [163](BUG-163-notes-tree-rejected-status-unguarded.md) rejected 生命周期漏检、
  [167](BUG-167-notes-tree-invalid-calendar-date.md) 非法日历日期 → notes-tree 全覆盖。
  每卡红→绿证据见卡内 `## 已修判定`；`pnpm test` 247 files / 2057 tests、`test:checks` 4 PASS、
  `typecheck`/`lint`/`dup`/`verify` 全绿。详见 [形状层 Note](../../../notes/implemented/architecture/2026-11-14-shape-layer-and-structure-semantics.md)。

- **BUG-152..159**（2026-11-14，根因组 A–D，P1×4 + P2×4）：exploratory Round 86（C8/C9/C10）八张卡，
  同一病根 = 同一功能的两个载体各有一套解释，修法都是先收成唯一事实源——
  **A** headings PRD 文本形状层：[152](BUG-152-prd-headings-crlf-bom.md) BOM/CRLF 归一化、
  [153](BUG-153-prd-headings-fenced-code-blocks.md) 围栏感知扫描、[157](BUG-157-prd-duplicate-ac-slice-ids.md) AC/slice 重号；
  **B** present 闸门与命令/工具同源：[154](BUG-154-prd-gate-numbering-empty-value.md) `numberingMarker()`、
  [155](BUG-155-prd-gate-stale-session-cwd.md) `ctx.workingDirectory.ensure`、
  [156](BUG-156-prd-gate-symlink-unreadable-fail-open.md) `readCompanyFileAt()` 三态 + 载体登记；
  **C** [158](BUG-158-pre-push-zero-sha-range.md) push 范围按 zero-SHA 语义分派（新分支 = 出站提交集，删 ref = 跳过）；
  **D** [159](BUG-159-client-error-ring-empty-object-message.md) 错误环先字段后 JSON，`{}` 不再吞 `event.message`。
  每卡红→绿证据见卡内 `## 已修判定`；`pnpm test` 247 files / 2046 tests、`test:checks` 4 PASS、
  `typecheck`/`lint`/`dup`/`verify` 全绿。详见 [八缺陷 Note](../../../notes/implemented/bug-fix/2026-11-14-eight-bug-second-sources.md)。

- **BUG-151**（2026-11-13，P1）：upgrade log 叶子目标被 symlink/目录占用时跟随写外/裸抛 EISDIR；
  `appendUpgradeLog` 先 `companyFileProblem` 预检，unsafe 跳过。Safety 矩阵 134 passed；`KNOWN_GAP` 清零。
  详见 [adversarial-shape-matrix Note](../../../notes/implemented/testing/2026-11-13-adversarial-shape-matrix.md)。

- **BUG-147..149**（2026-11-13，根因组 G，P1×3）：最后三处未迁 `company-root` 的直写面——
  [147](BUG-147-export-governance-symlink-root-writes-outside.md) 治理导出根/staging、
  [148](BUG-148-bundle-manifest-root-symlink-writes-outside.md) bundle 身份读写、
  [149](BUG-149-cultivation-root-symlink-writes-outside.md) cultivation/revoke-journal/upgrade log。
  根 symlink 一律拒绝，写 gate + residency 同时过。红→绿见 Note；`pnpm test` 240 files / 1896 tests。详见
  [最后直写面 Note](../../../notes/implemented/bug-fix/2026-11-13-last-direct-writers.md)。

- **BUG-114..139、141..146**（2026-11-13，根因组 A–F，P1×5 + P2×27）：状态根/写 gate/命令边界的第三次回归收口——
  **A** 共享 `company-root`（逐级 lstat + realpath + 原子写）覆盖 catalog/ledger/startup/bootstrap/命令；
  **B** `write-gate` + lease heartbeat token 校验 + 锁路径形状 + 全部旧写入口接 gate；
  **C** startup corrupt/unsafe 可诊断、危险 cwd 回退；**D** 培养命令边界统一 catch、严格 adopt、verify 拒 revoked；
  **E** 投影 null/partial 补 member、workflow FIFO、撤销 BUG-140 的 OOM 兜底；
  **F** 导出沿用旧件、发布清单补 wiki 模板/共享 skill。BUG-140 经复核不成立（测试选址），迁 settled_issues。
  红→绿逐组见 Note；`pnpm test` 238 files / 1827 tests；`typecheck`/`lint`/`dup`/`verify` 全绿。详见
  [状态根/写 gate Note](../../../notes/implemented/bug-fix/2026-11-13-state-root-write-gate-sweep.md)。

- **BUG-104..113**（2026-11-13，根因组 S1–S6，P2×10）：上一轮修复后的回归扫收口——
  **S1** [104](BUG-104-team-task-merge-no-revision-null-view.md) / [112](BUG-112-team-task-unassign-keeps-old-owner.md) /
  [105](BUG-105-stream-error-not-rendered-in-board-dag-tasks.md) 任务板 merge revision/基座/owner 语义 + 三页签流错误条；
  **S2** [108](BUG-108-catalog-symlink-final-outside.md) / [113](BUG-113-command-doc-symlink-outside-workspace.md)
  workspace symlink 穿透（`safe-file` lstat+realpath）；
  **S3** [110](BUG-110-governance-export-rm-before-rename.md) / [111](BUG-111-saved-workspace-non-atomic-write.md)
  导出整目录 staging + backup 回滚；saved temp+rename + corrupt；
  **S4** [109](BUG-109-catalog-warnings-dropped-in-audit-present.md) warnings 传播；
  **S5** [107](BUG-107-deliverables-audit-multi-space-path.md) audit 原始路径；
  **S6** [106](BUG-106-lease-pid-reuse-blocks-writer.md) lease heartbeat/stale 接管。
  红→绿逐卡见 Note；`pnpm test` 238 files / 1827 tests；`typecheck`/`lint`/`dup`/`verify` 全绿。详见
  [回归扫 Note](../../../notes/implemented/bug-fix/2026-11-13-followup-bug-sweep.md)。

- **BUG-090..103**（2026-11-13，根因组 G1–G7，P1×3 + P2×11）：高复杂度面持续探索的 14 张缺陷，按根因收口——
  **G1** [094](BUG-094-bundle-manifest-id-path-traversal.md) / [102](BUG-102-req-delivery-rule-path-traversal.md)
  不可信 id 进路径（单段 slug + residency + 成员校验）；**G3** [090](BUG-090-cultivation-revoke-unreachable-records-deletes-method.md) /
  [091](BUG-091-cultivation-check-revoked-broken-unsafe.md) 培养作用域/对账（reachable + `--orphan` + revoked/broken/invalid）；
  **G2** [096](BUG-096-deliverables-catalog-directory-eisdir.md) / [099](BUG-099-deliverables-audit-nonexistent-final.md)
  存在≠可读（isFile + warnings + audit 目标）；**G4** [092](BUG-092-cultivation-propose-empty-fields.md) /
  [093](BUG-093-cultivation-legacy-migration-invalid-slug.md) 写入/迁移目标域；**G5**
  [097](BUG-097-workflow-runs-mispair-failed-call.md) / [098](BUG-098-presence-pending-transition-shows-deleted.md) /
  [103](BUG-103-tasks-tab-empty-despite-team-task-events.md) 事件配对/状态显式/任务板事件补齐；**G6**
  [100](BUG-100-export-dist-deletes-old-before-pack.md) / [101](BUG-101-concurrent-home-smoke-stale-v2-and-lease-timing.md)
  发布 staging + smoke v3/lease；**G7** [095](BUG-095-workspace-resolution-accepts-tmp-root.md) 危险落点派生。
  红→绿逐卡见 Note；`pnpm test` 236 files / 1788 tests；`typecheck`/`lint`/`dup`/`verify` 全绿；
  `concurrent-home-smoke`、`release-smoke` ALL PASS。详见
  [缺陷横扫 Note](../../../notes/implemented/bug-fix/2026-11-13-deep-surface-bug-sweep.md)。

- **BUG-080..089**（2026-11-12，根因组 W/F/L/V，P1×2 + P2×8）：启动策略 + wiki 的十张同轮缺陷，
  按根因收口——**W** [081](BUG-081-strategy-panel-reads-session-workspace-command-writes-host.md) /
  [089](BUG-089-boot-without-workspace-settings-not-injected.md) /
  [082](BUG-082-strategy-panel-stale-wiki-check.md) 统一 `startupWorkspace`（会话 cwd 优先）+ section 无条件注册 +
  `checkedAt`/watcher 新鲜度；**F** [084](BUG-084-wiki-pointer-lexical-path-permission.md) /
  [085](BUG-085-startup-options-read-limit-fixed-fixture.md) /
  [087](BUG-087-wiki-template-copy-path-repo-only.md) 真实路径 / 选项预算 + fail-loud / 安装视图模板路径；
  **L** [080](BUG-080-en-tab-title-map-missing-strategy.md) /
  [083](BUG-083-company-settings-host-command-strings-mixed-language.md) en 页签从字典派生 + 命令文案双语单一源；
  **V** [088](BUG-088-shipped-links-excludes-wiki-template.md) /
  [086](BUG-086-strategy-button-tooltip-no-values.md) 模板按自身根验链 + tooltip 值。
  红→绿：081 3 failed→42 passed、089 1→4、082 2+2→12、084 4→25、085 1+1→24、087 1→7、080 2→4、
  083 2→12、086 1→6、088 verify FAIL→ALL PASS。`pnpm test` 236 files / 1761 tests；
  `typecheck`/`lint`/`dup`/`verify` 全绿；`ui-scene-smoke --isolated --lang en` 10/10 无中文；
  `release-smoke` ALL PASS。详见
  [缺陷横扫 Note](../../../notes/implemented/bug-fix/2026-11-12-startup-strategy-wiki-bug-sweep.md)。

- **BUG-079**（2026-11-11，P2）：[卡](BUG-079-ceo-teammate-spawn-header-no-child-channel.md) CEO teammate header 列
  `spawn`，但 depth 1 / childDepth 1 没有可用 child 通道；`controlsChildren` 又与 vp-eng teammate 矛盾。
  修法 = 能力表 `childDepth` + `DelegationSeat.depth/canStartChild`；spawn/fork/retry 按
  `childDepth > depth` 门控，control 消费 `controlsChildren`。红→绿：8 failed / 37 passed → 45 passed；
  `pnpm test` 199 files / 1596 tests；真座位 CEO/VP-Eng teammate 复验。详见
  [座位 spawn depth Note](../../../notes/implemented/architecture/2026-11-11-seat-spawn-depth.md)。

- **BUG-076 / BUG-077 / BUG-078**（2026-11-11，根因组 S，P2）：座位矩阵第二层——同一个 `team` 布尔覆盖 spawn/协作/控制三种能力。
  [076](BUG-076-support-root-still-has-team-tools-policy.md) support root 的 vendor team policy/identity + 九件套仍在，
  guard 只拦 spawn（ghost task 可建）；[077](BUG-077-teammate-header-omits-team-collaboration.md) teammate header 只列 spawn，
  把实际可用的协作面否掉；[078](BUG-078-teammate-dead-subagent-control-tools.md) CEO teammate 拿到无 child 的
  `list_subagents`/`send_to_subagent`。修法 = `DelegationSeat`（`seat.ts`）单一判据 + team 拆
  `team collaboration`/`team spawn (Lead only)` + guard 九件套 + seat note + control 按 child 能力装。
  红→绿：guard 收窄到 spawn 1 failed、删 seat note 1 failed、team 回 lead-only 1 failed、去掉 teammate child 判据 1 failed；
  还原全绿。`pnpm test` 199 files / 1594 tests；`typecheck`/`lint`/`dup`/`verify`、`preset-smoke` 全绿。详见
  [座位矩阵 Note](../../../notes/implemented/architecture/2026-11-11-seat-matrix-team-collaboration.md)。

- **BUG-071 / BUG-072 / BUG-073 / BUG-075**（2026-11-11，根因组 F/H，P2）：能力事实的四个载体各说各话——
  [071](BUG-071-capability-header-not-installed-wording.md) header 把“本座位不可用”写成“未安装”（teammate 工具面仍有
  `spawn_teammate`）；[072](BUG-072-support-root-can-spawn-team.md) support preset 作为 root 被 vendor 当 Lead、能实际组队，
  “不组队”只是文案；[073](BUG-073-readme-one-shot-child-team-tools-stale.md) README 仍写 0.2.0 的 one-shot child 可见 Team 工具；
  [075](BUG-075-eng-teaming-schema-rule-duplicated.md) `eng-teaming` 声明 schema 事实不在本 skill，表格短句却仍复述。
  修法 = header 改“座位可用”口径 + `isSupportPreset()` 座位判据（support root 不列 team）+ per-agent
  `spawn_teammate` guard + README/合同/内容改现行事实 + 删表内引擎句。红→绿：恢复 `team: lead` 与旧文案 →
  `delegation-contracts.spec` 2 failed / 5 passed；还原 7 passed。新 guard spec 4 passed。`pnpm test`
  198 files / 1581 tests、`typecheck`/`lint`/`verify`、`preset-smoke` 全绿。详见
  [座位 Note](../../../notes/implemented/architecture/2026-11-11-capability-seat-single-source.md)。

- **BUG-074**（2026-11-11，P2，**误报**）：[卡](BUG-074-per-agent-inject-not-reinstalled-on-service-change.md) 原假设
  = per-agent 注入用 Agent 级 WeakSet 短路，Cordis `inject` re-provide 后不再装 section/`workflow_runs`。
  真 Cordis 实测：provider 卸载/再挂时 callback 仍重跑，WeakSet 只挡重复 `agent/created`；卡里的
  `ctx.set('tools', …)` 只覆盖值、不通知依赖，不是 re-provide。处置 = 保留 WeakSet + 注释 + 真 Cordis spec
  `tests/host/index/inject-reentrancy.spec.ts`（6 项）；红证 = 把 WeakSet 挪进 callback → 1 failed / 5 passed。
  详见 [误报 Note](../../../notes/implemented/bug-fix/2026-11-11-inject-reentrancy-false-positive.md)。

- **BUG-067 / BUG-068 / BUG-069 / BUG-070**（2026-11-11，内容/门禁组 C + D）：
  [067](BUG-067-process-docs-dead-pointers.md) process-docs 的 4 处 pack-relative 死指针——新增
  `pack-content-paths` 门禁，指针改类型包；[068](BUG-068-base-clean-deployment-case-language.md)
  章程个案语言——服务类附赠整块搬 `policy-lines.md`，`base-clean` 加 charter denylist；
  [069](BUG-069-tier-policy-gate-coverage.md) tier / 10%——`content-manifest` 对账 `加载：` 头，
  `content-single-home` 从 policy-lines 派生 9 个政策数字；[070](BUG-070-delegation-maxdepth-example-wrong.md)
  `maxDepth` 例子——绝对语义真值 + vendor `resolveChildDepth` keyless spec（1/1→THROW、1/2→ALLOW）。
  红→绿：pack 路径 / tier / 30% / 个案句 / 1/1 期望各自造红后还原；`pnpm test` 175 files / 1463 tests；
  `pnpm verify` ALL PASS。详见
  [Note](../../../notes/implemented/process/2026-11-11-declaration-carrier-gates.md)。

- **BUG-064 / BUG-065 / BUG-066**（2026-11-11，经营组 B/E）：[064](BUG-064-methods-not-product-type-aware.md)
  方法不随类型——10 个经营侧 skill 加 `方法契约`（适用产品类型 + 需要事实 + 缺则 fail-closed），
  项目制方法只适用 `hardware-software`，business-software fail-closed；三个 workflow 加类型分派。
  [065](BUG-065-cfo-rate-card-missing.md) 费率无出处——新增 `content/company/rates.md`（seed `kb/rates.md`），
  CFO 方法改读，`<待填>` = 配置缺口。[066](BUG-066-coo-person-level-staffing-without-roster.md) 证据粒度错位——
  新增 `content/state/roster.md`（seed `kb/roster.md`），COO 三态区分配置缺口 / 真没人。
  新门禁 `method-contract`；红→绿：删契约 / 类型 nope / 事实未播种 / workflow 无 fail-closed → 红，还原 → PASS；
  `pnpm test` 174 files / 1458 tests；`preset-smoke` ALL PASS。详见
  [Note](../../../notes/implemented/feature/2026-11-11-method-contract-type-facts.md)。

- **BUG-061 / BUG-062 / BUG-063**（2026-11-11，P1，根因组 A）：产品类型轴三处各自为政——
  [061](BUG-061-product-type-allowed-values-drift.md) 允许值多源（`project-services` 被 agent 面点名、
  CMO 漏 `business-software`）；[062](BUG-062-default-product-type-contradicts-business.md) 默认
  `hardware-software` 与公司主业相反；[063](BUG-063-bootstrap-process-docs-always-hardware.md) fresh 盘
  恒播 hardware-software 合同。修法 = 类型目录成唯一枚举 + `product-type-sources` 门禁；默认改
  `business-software` + `/req check` 回执点名回落来源；seed 用 `{productType}` 占位 + bootstrap/tools
  按类型解析、缺/未知 fail-closed。红→绿：新门 3 类反证 + `seed-integrity` 3 类反证；`pnpm test`
  174 files / 1455 tests；`pnpm typecheck` 绿；`preset-smoke` ALL PASS；E4 差分
  `business == hardware` true→false。详见 [Note](../../../notes/implemented/architecture/2026-11-11-product-type-single-source.md)。

- **BUG-060**（2026-11-10，P2）：启动无 workspace 时 `dataBlocked` 把 `/req`/`/prd` 一起挡住，
  侧栏选 workspace 后的会话仍要重启；只读命令不需要 lease。修法 = `commandWorkspace` 用
  `agent.session.header.cwd` 回落；只为「有 workspace」放行只读，写命令仍停写。
  红→绿：两 spec 新用例修前 2 failed → 22 passed；真入口无 workspace 启动 + 会话 cwd 有效 →
  `/req check` success。详见 [卡](BUG-060-readonly-command-session-workspace.md) 与
  [Note](../../../notes/implemented/bug-fix/2026-11-10-readonly-command-session-workspace.md)。

- **BUG-059**（2026-11-10，P2）：质量环 audit 的原文索引用**跨轮全局** `lastTextIndex`；R2 换了新
  verifier session（`cdf67a74`）后仍从 R1（`7ae15c99`）的 index+1 找，新 session 的正文被跳过，
  误报 `not-verbatim`。修法 = `lastTextIndexBySession`（按 session id 记；同 child 续跑才沿用）。
  红→绿：合成 R1/R2 不同 session 用例修前 1 failed → 40 passed；真盘 R2 audit ALL PASS。
  同轮另修正 R1 头 hash（正文已核为 verifier 原文，`verdict-hash.mjs --fix` 重算；不是本卡根因）。
  详见 [卡](BUG-059-quality-loop-audit-r2-session-index.md)。

- **BUG-058**（2026-11-10，P2）：`dataBlocked` 被压成布尔，`/req`/`/prd`/`/deliverables`/`/cultivation`
  回执硬编码「无 workspace/身份/lease 问题」，真实原因却是 lease 被占/未选 workspace；raw session cwd
  不改变启动态。修法 = `CompanyRuntime.blockedReason` 收 guard 的六类原因，`blockedCompanyText` 四处共用
  （原因 + 动作 + 重启提示），不改变停写守卫本身。红→绿：guard 三例 reason 断言 + 四命令 spec 文案断言
  （修前红）→ 1442 tests 绿；真入口无 workspace 回执点名 `DSH_COMPANY_HOME 指向的目录不存在…`，有效 env
  重启后正常。详见 [卡](BUG-058-command-datablocked-reason.md) 与
  [Note](../../../notes/implemented/bug-fix/2026-11-10-command-blocked-reason.md)。

- **BUG-057**（2026-11-10，P2）：`/req check` / `/prd check` 把操作员 slug 直接 `join` 成路径，
  `../zz-outside` 能读出 deliverables 根之外（只读）。修法 = 共享 host-only `resolveDeliverablePath`
  （单段 slug 正则 + `relative` 纵深校验），两条命令不再各拼路径。红→绿：两条 spec 先各 1 failed
  （根外 fixture 被读到且 checker 被调用）→ 20 passed；真入口 `../zz-outside` / `.` / `..` /
  `..%2Fzz-outside` 全拒，合法 slug 回执不变。详见 [卡](BUG-057-command-slug-path-traversal.md) 与
  [Note](../../../notes/implemented/architecture/2026-11-10-command-slug-boundary.md)。

- **BUG-056**（2026-11-10，P2）：质量环 verdict 头的 `body-sha256` 靠手算，模型用了 `tail -n +2 | shasum`（含文件尾随换行），audit 按「去掉结尾空白」判 `body-modified`；裁决后改产物只在处置表写「未复验」，audit 看不见。修法 = pack 内新增 `presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs`（`--fix` 按 audit 同口径回填、`--check`/`--body`）；skill §3/guide §2 只教工具并明确排除 `tail | shasum`；`body-modified` detail 补尾随换行提示；audit 对最后一轮 dispositions 的「未复验」给 `post-verdict-unverified` warning；不新增 `artifact-sha256`（理由见 Note 输掉的方案）。红→绿：quality-loop spec 修前 1 failed → **39 passed**；真盘 `--deliverable` 显示 `body-modified`（`5738a1…` vs `d9d252…`）+ 新 warning；工具对副本 `--check` MISMATCH → `--fix` → `--check` OK；audit `--self-test` 7 支 ALL PASS。详见 [卡](BUG-056-quality-loop-verdict-hash-trailing-newline.md) 与 [Note](../../../notes/implemented/feature/2026-11-10-quality-loop-verdict-hash.md)。

- **BUG-055**（2026-11-10，P2）：team 角色包没有「任务书」字段，`work-handoff` 却把署名行路径写死；CEO 只发 spawn prompt 时，成员只能套默认路径，`drafts/coo.md` 的 `任务书` 指向不存在的 `drafts/ceo.md`。修法 = 角色包加 `任务书` + `署名行` 两字段；`assembling-the-team` 第 6 步把「先落任务书再 spawn」写成硬前置；`work-handoff` 署名行改成 `<角色包给的任务书路径>` + `任务书 = 角色包（无文件）` fallback；`collaboration` 角色包清单同步。红→绿：presets spec 新断言修前 1 failed → 43 passed；真模型 `team-taskbook-probe` ALL PASS（294s）：`drafts/coo.md` 首行 `出稿：COO｜版本 v1｜任务书 = .dsh-company/deliverables/2026-11-10-taskbook-probe/drafts/ceo.md`，指向真实文件。详见 [卡](BUG-055-team-role-packet-missing-taskbook.md) 与 [Note](../../../notes/implemented/feature/2026-11-10-team-role-packet-taskbook.md)。

- **BUG-054**（2026-11-10，P2）：dev/rehearsal 旁路各自维护 kb 文件清单，与生产 `seed.json` 三份漂移——mirror 实测 10 件 vs seed 14 件，缺 `policy-lines.md` / `review-protocol.md` / `process-docs.md` / `AGENTS.md`，COO/CFO 在探针里无法闭合预算/并行判据。修法 = 新增 `tools/lib/core/kb-seeds.mjs`（读 seed.json、缺源 fail-loud），`mirrorCompanyReference` 与 `bundle-init` 只从它派生；parity spec 钉同清单/同字节/only-fill。红→绿：`tests/tools/kb-seeds.spec.ts` 修前 2 failed（10 vs 14）→ 5 passed；`node tools/rehearsal-init.mjs` 后四件全在场；dev 盘跑生产 `bootstrapCompanyWorkspace` created = policy/review/AGENTS、skipped 33（只补缺）。详见 [卡](BUG-054-dev-rehearsal-kb-policy-lines-missing.md)。

- **BUG-051 / BUG-052**（2026-11-10，同一根因：声明面/执行面分裂）：051 = `worker-orchestrator` 的 description/persona 写“1–2 个 leaf”，运行面只有 depth、没有 child-count 闸（4 件 brief 起 4 个 leaf）；052 = host 全局注册的 `list_subagents`/`send_to_subagent` 绕过 worker leaf 的“无 control”声明。修法 = 051 诚实声明（模型 `fanOut: parent-brief, hardMax: null`，preset 去掉硬数字，spec 钉文案）；052 硬过滤（control 工具 per-agent 安装，跳过 `WORKER_FAMILY_PRESETS`；full role/CEO/未知 preset 保留）。真装配：alpha `request/header` 21 tools、无 control，模型自报缺工具；4-task orchestrator 仍 4 leaf（观察，不把 4 当故障）。红→绿：052 过滤收窄 ⇒ 1 failed；051 fanOut/文案改回 ⇒ 3 failed；还原全绿。详见 [BUG-051](BUG-051-worker-orchestrator-leaf-cap-contract.md) / [BUG-052](BUG-052-worker-leaf-control-surface.md) 与 [Note](../../../notes/implemented/architecture/2026-11-10-capability-surface-enforcement.md)。

- **BUG-053**（2026-11-10，P1）：cancel parent turn 不能中止 `subagent_retry` 的阻塞 child——root/child 无 `turn/end`、bash sleep 继续跑。修法 = 新增 `abortable`（promise 与 `AbortSignal` race + 摘监听），`startActivation`/`activation.result` 接入；abort 时 `ctx.subagents.interrupt(childId, {kind:'ancestor', agent})` 并返回 `stopReason: aborted`。真装配：cancel 后 35ms root `aborted(user)` / child `aborted(parent)`，retry result `tool call aborted`，`sleep 117` 无残留。红→绿：裸 `await activation.result` ⇒ hung；还原 ⇒ 4 + 15 passed。详见 [卡](BUG-053-cancel-does-not-abort-subagent-retry.md) 与 [Note](../../../notes/implemented/architecture/2026-11-10-blocking-tool-cancellation.md)。

- **BUG-050**（2026-11-09，复核为**环境陈旧误报**）：初报“BUG-045 的深度修复在真实装配下失效”来自
  dev profile 的旧安装副本（`profiles/company/node_modules/dsh-company-pack` 13:58 的副本），
  `startWeb --profile company` 加载它，而非当前源码；`pnpm test`/`lib` 重建都不能更新该副本。
  把 profile 改为 `plugin add link:` 当前源码后，CMO depth 2 的 `subagent_retry` 返回
  `attempts: 0` / `stopReason: depth-exceeded` / 无 child，修复有效。教训 = 真入口探针前必须确认
  profile 安装 = 当前源码/构建；详见 [卡](BUG-050-retry-depth-fix-fails-in-real-assembly.md)。

- **BUG-048**（2026-11-09）：`ui-scene-smoke --isolated --golden` 红——金样仍写“梦之队 CEO”，页面已按 D14 收窄为“CEO”。修法 = 先确认产品意图（显示名收窄是有意行为）与 diff 只有「在场」一行，再 `--refresh-golden`；`--golden` 复核 9 页签一致。同 diff 在 `tests/README` 的 `src/lib` 读模型行补“显示名变化 ⇒ 同 diff 刷 UI 金样”的映射；按 policy P2 不升门禁（首犯 + 真浏览器成本）。详见 [卡](BUG-048-ui-golden-brand-name-drift.md)。

- **BUG-046**（2026-11-09）：父代理看不到 child 的 `agentPreset` / `delegationDepth`——引擎把身份写在 child durable header，`list_subagents` 只投影 catalog + 最后一个 `turn/end`，父代理只能信 child 自述。修法 = 同一次 `sessionPersistence.open()` 读 `handle.header`，`SubagentRow` 增必填 `agentPreset` / `delegationDepth`（十进制字符串）+ `identityDetail`；读不到显式 `unavailable`（不默认 worker/0，`0` 是真值）。红→绿：临时不读 header ⇒ 3 failed（readChildTurnState 身份、list 暴露、depth 0），还原 ⇒ 20 passed；`pnpm verify` / `pnpm test` / `pnpm typecheck` 全绿。详见 [卡](BUG-046-parent-cannot-verify-child-preset-depth.md) 与 [Note](../../../notes/implemented/feature/2026-11-09-subagent-identity-observable.md)。

- **BUG-047**（2026-11-09）：公司手册豁免只写 `['worker']`，新增的 `worker-orchestrator` / `worker-researcher` 默认被注入全文——orchestrator persona 说“不读手册”，system 却给了。修法 = 边界按 archetype 派生（模型 `handbookSkipPresets()` 与 pack `WORKER_FAMILY_PRESETS` 同源），`registerHandbook` 默认取 family、配置只作覆盖，`cordis.patch.yml` 删掉窄列表；researcher 明确不注入（公司事实按 brief 读 `company.md`）。红→绿：family 表收窄回 `['worker']` ⇒ 2 failed（模型 parity + handbook family），还原 ⇒ 17 passed；`pnpm verify` / `pnpm test` / `pnpm typecheck` 全绿。详见 [卡](BUG-047-worker-family-handbook-scope.md) 与 [Note](../../../notes/implemented/architecture/2026-11-09-handbook-worker-family.md)。

- **BUG-049 / BUG-045**（2026-11-09，同一根因）：`subagent_retry` 的注册面/深度不在“唯一期望源”，host 另硬编码 `allowedPresets` 与全局 `maxDepth: 3`——depth 2 的 CMO 用 retry 起出 depth 3 worker，绕过行级 `maxDepth: 2`；同时合同已落载体仍标 `planned`。修法 = 模型声明合同 `delivered`/`merged` + `carrierPath`，`retrySurface()` 从 `COMPOSITIONS.*.depthRows.subagent` 派生（full role）；pack `SUBAGENT_RETRY_SURFACE` 成唯一运行时表；`subagent_retry` 调用前按 `max(header, runtime)+1` 与调用者预算比较，越界返回 `attempts: 0` / `stopReason: depth-exceeded` 不调 `startActivation`。红→绿：CMO 预算 2→3 ⇒ 4 failed，还原 ⇒ 32 passed；合同状态 delivered→planned ⇒ 1 failed，还原 ⇒ 10 passed；`pnpm verify` / `pnpm test`（166 files / 1331 tests）/ `pnpm typecheck` 全绿。详见 [BUG-045](BUG-045-subagent-retry-depth-budget-bypass.md) / [BUG-049](BUG-049-model-contract-retry-drift.md) 与 [Note](../../../notes/implemented/architecture/2026-11-09-delegation-surface-single-source.md)。

- **BUG-042**（2026-11-08）：`list_subagents.lastTurnEnd` 在真实装配恒缺——终态读的是 `sessionQuery`，而它在本 pack 的 `isolate: {sessionQuery:true}` 组内，host 工具 `ctx.get` 拿不到；fake service 的单测把它藏住了。修法 = **换层**读 root 的 `sessionPersistence.open(id,'read')`；`childTurnState` 区分终态/open turn/无 turn——**open turn + inactive = `interrupted` + `inferred-open-turn`**（宿主被杀且 terminal 未落盘的 durable 签名）；读失败才 `unavailable` + detail；有界重试 + warn。keyless = 17 单元 + 3 真实 JsonlSessionPersistence（create/append/close，红配方）；真实装配 C2f 干净 home 首次查询即 interrupted，041 的“至少 interrupted”证据恢复。详见 [卡](BUG-042-list-subagents-lastturnend-missing.md)。

- **BUG-044**（2026-11-08）：后台 workflow job 不跨宿主重启——job 登记表随进程消失，`job_list` 空、`job_output` unknown，父会话没有可查的终态/结果；child 会话 durable 但在（C7/C7R）。修法 = 新增 host 工具 **`workflow_runs`**：只读父会话自己的 `tool-workflow/run-start|agent-start|run-end` + 工具回执，输出 `{runId,name,background,jobId?,status,children}`；无 run-end 且 job 注册表不认识 → **`lost`**（明确标注；原结果不恢复，children 可冷恢复取当前事实）。keyless 6 条；真实 C7b 会话日志离线验证输出 lost + jobId + 4 children。C7b 探针里模型未实际调用该工具（行为观察，能力已验）。上游：job registry durable 化/resume 对账。详见 [卡](BUG-044-background-job-lost-on-restart.md)。

- **BUG-043**（2026-11-08）：`list_subagents` 把 `spawn_teammate` 的成员也列出来（同一个 child 机制的两个视图），与 team `list_agents` 重叠且描述未说明，模型可能选错寻址。修法 = **不隐藏、标身份**：每行加 `role: 'teammate' | 'subagent'` 与 `address`（teammate → 队名，subagent → session id），身份来自 `agentTeams.tryMembership/listMembers`（服务缺席/非成员全按 subagent，不丢行）；description + `eng-teaming` 写死两套寻址。keyless 14 条（含 team/无 team/非成员/description 断言）。未跑 C3 真模型观察，按“description/skill 写死 + 绿证据”分支收口。详见 [卡](BUG-043-list-subagents-includes-teammates.md)。

- **BUG-040**（2026-11-08）：schema 分支的 child `completed` 但只回文本（没调 `structured_output`）→ 引擎丢文本、给父裸 null，且无诊断（R10）。**按产品规避收口**：`eng-teaming` 工作流分支**禁传 schema**，改“只回一行 JSON + 父脚本 `JSON.parse`；失败把原文记 `missing`”——本仓唯一会碰 schema 的分支形状被去掉，completed 的答案不再被折成 null；smoke 第 7 条钉住“非 schema 分支原样返回文本、父 parse 成功”。引擎缺陷仍在（上游提案与真 diff 在卡内；恢复 schema 前必须先有诊断）。详见 [卡](BUG-040-workflow-schema-text-answer-discarded.md)。

- **BUG-041**（2026-11-08）：宿主重启把 in-flight child 变孤儿——child durable 记 `turn/end interrupted`，父会话没有新 turn/通知，也查不到（R3 之前的控制名 shadow 加剧了“无法查询”）。修法 = `list_subagents` 每行带 `lastTurnEnd`：用 `sessionQuery.readSession(childId)` 读 child **durable 日志**（`openAt: never` 只禁搜索，durable 读仍可用；RS1 真实重启会话实测 `interrupted`）+ 每行 `running/inactive`；`budget-and-ops` 加“升级/重启时还有 subagent 在跑”一行（先收口；重启后查/`send_to_subagent` 冷恢复）。仍缺（不阻塞）：错过的完成通知正文，正文本就要冷恢复或上游 resume 对账。详见 [卡](BUG-041-host-restart-orphans-inflight-child.md)。

- **BUG-038**（2026-11-08）：workflow 分支内再起 subagent 时，`agent()` 返回的是 child **最终文本原样拼接**（`started subagent … <值>`），回执与结论不区分；带 schema 的嵌套分支会因 child 没调 `structured_output` 折成 null（R5）。修法 = 产品规则“分支默认是叶子”（确需两层让父直接起第二层）+ 真跑观察：模型首轮嵌套后自行读到混合回执并重构为父层扇出；同轮修正 skill 的“一定 null”过度断言（3 次复现无 null）；机制钉子 = `checks/lanes/workflow-contract.e2e.mjs` 第 6 条。上游提案 = 分支结果只取最后一轮结论或分开回执。详见 [卡](BUG-038-workflow-branch-nested-delegation-result.md)。

- **BUG-037**（2026-11-08）：根会话必是 Team Lead ⇒ `tool-agent-team` 按同名 shadow 掉全局 `send_message` / `list_agents`，根门够不到自己起的 `subagent` child（R3：`list_agents` 只回 lead、`send_message` 报 `active teammate not found`、`wait_agent` no-active-peer）。修法 = **替代控制名**（不是再劝模型）：新增 host 工具 `list_subagents`（父会话 `subagent/catalog` durable 事件 → id/label/mode/status）与 `send_to_subagent`（官方 `ctx.subagents.sendMessage`）；`docs/contracts/delegation.md` §4 与 `eng-teaming` 控制面同步；真挂载 79 tools 含两者 + 行为 spec。上游提案 = 让根直接用全局控制名；修好后退役这两个工具。详见 [卡](BUG-037-root-team-tool-shadowing.md)。

- **BUG-039**（2026-11-08）：workflow >50k 结果被工具**先截断再落盘**，spill 文件因此只是截断副本、notice 还写 "Full formatted result"——模型可读面缺段找不回（R7：完整 85.9k → 收到 49,929 + `[truncated: 35806]`；spill 50,102 含同一标记）。修法 = **配置真修**：tool-workflow 的 `maxResultChars` 是配置项（默认 50000），vp-eng preset 抬到 200k，让引擎 spill 设计生效（头尾预览 + 全文落盘 + 可读路径）；同日真模型探针 4×500 行：工具结果无截断标记、spill 71,677 字符含首尾行、模型 read/grep 核对；合同钉子 `tests/contract/workflow-result-budget.spec.ts` 钉渲染上限与 preset 配置。上游仍建议默认值下先交全文给 spill。详见 [卡](BUG-039-workflow-result-truncation-lossy-spill.md)。

- **BUG-036**（2026-11-08）：workflow `agent({schema})` 的模型面只列允许关键字，没写节点约束——enum/const 必须挂在**单值 type** 节点上、`type` 不接受数组、oneOf 不能与 type 并列、根必须 object；模型按标准 JSON Schema 写 enum 自然首跑即整轮 `UNSUPPORTED_SCHEMA` fatal、零 agent（R2；R13 的 type 数组是第二实例）。修法 = `eng-teaming` 写清四条（R6 enum+type 7 agents completed、R15 nullable 用 oneOf 首跑完成，均零 fatal）；新增**合同钉子** `tests/contract/json-schema-subset.spec.ts` 按 pin 钉住引擎语义（上游改则红，提示删/改 skill 与台账 `[CT-IN]`）。上游建议 = tool-workflow description 补一句子集约束。详见 [卡](BUG-036-workflow-schema-enum-type.md)。

- **BUG-034/035**（2026-11-07）：SA/SQA 证据链两处同源缺口——签名事件记录没有绝对时间源；串在通流回路的装置只给 25 A/10 s、未定义短路电流耐受。修法 = 两个 skill 各加两条条件必查（记录与时间可信 / 故障路径的耐受）+ `sa-sqa-quality-audit` Q8–Q11（SA 侧 + SQA 侧；条件触发、SKIP 不算红）+ 两条 keyless 用例；顺带修掉**让所有 skill 改动失效的前置缺陷**——两个子人格 preset 缺 `tool-skill`、persona 未点名"先加载"，技能正文从没被模型读到（run#3/run#4 日志 0 次 skill 名），并修审计把 SA/VP-Eng 稿当 SQA 的假绿口径、drafts 只扫一层的漏读。红绿 = 删词/删行 ⇒ 本用例 1 failed → 还原 38 passed；真实产物 v4 Q8–Q11 红、v8 Q1–Q11 全 PASS（E2E `2026-11-07-portable-overload-detection-v8`）。教训 = **属性没人测 = 属性不存在**；**装上了 ≠ 读到了**。详见 [BUG-034](BUG-034-no-absolute-time-source-for-signed-records.md) / [BUG-035](BUG-035-short-circuit-withstand-undefined.md) 与 [Note](../../../notes/archived/feature/2026-11-07-sa-sqa-evidence-chain.md)。

- **BUG-033**（2026-10-27）：revoke 恢复把“已撤销 + 用户后改正文”回滚成旧全文——journal 只存旧全文、用 `revokedAt:` 猜目标态；用户在后改正文（保留 revokedAt）会被整条回滚。修法 = 从旧全文 + revokedAt 纯函数推导目标全文；恢复只认 old/target，第三态 conflict 不覆盖；守卫 = 同 spec 的“revokedAt + 正文被改 ⇒ conflict 且字节不变”。红绿 = 新用例先红（旧实现 restore 旧全文）→ 修复后 4/4 绿。详见 [卡](BUG-033-revoke-recovery-body-edit-loss.md)。

- **BUG-032**（2026-10-23）：r3 重录产不出可重放 fixture——委派完成通知落在 lead 轮内/轮后两种形状（3 vs 4 次模型调用），重放到达时机相反即 `llm-replay: script exhausted`。修法 = `--record` 录完立即 keyless 自检、红则重录（≤3 次），失败如实保留现场；不在重放侧宽容 script 用尽。红绿 = 前三次重录全红 → 修复后连续两次 `--record` 第一次即自检绿、replay ALL PASS。教训 = **录制类命令要自证可回放，别把运气交给下一次**。详见 [卡](BUG-032-r3-rerecord-not-replayable.md)。

- **BUG-031**（2026-10-20）：`orient --scenario replay/r3-delegation` ENOTDIR 崩——runBundleView 对 children 引用一律 readdirSync，而 r3 声明的是单文件形状（`sessions/vp-eng-child.jsonl`）。修法 = statSync 分流（文件且 .jsonl 计 1 / 目录数 .jsonl）；守卫 = orient.spec 真实 r3 断言 + 文件形状夹具（红 2 failed → 绿 27/27，活体视图完整渲染）。教训 = 消费引用合同要枚举全部合法形状。详见 [卡](BUG-031-orient-scenario-children-file-shape.md)。
- **BUG-030**（2026-10-20）：diagnose 审批判读字段错位——decisionOf 读想象键（decision/answer），真 v4 日志是 `{id,outcome}`（vendor persistence-catalog 权威），每条审批渲染成 `approval ? → `（无名无结论）；工具名在同 id 的 approval/asked 侧。附带同修 turn/end 对象 error 的 [object Object] 渲染。修法 = 读 outcome + asked/decided 按 id 配对 + detailOf 序列化 + 夹具改真形状；红 4 failed → 绿 27/27，活体 `approval request_signoff → rejected`（reason「毛利<30% 双签」可对勘）。教训 = **夹具用想象形状 = 绿灯保释错实现**，新工具判据夹具应从真日志取样。详见 [卡](BUG-030-diagnose-approval-outcome.md)。
- **BUG-029**（2026-10-20）：观察窗 token 再次随 `runtime/web-logs` 日志入库（BUG-013 同类复发）。修法 = untrack + `.gitignore` 规则 + **类级 tracked-token 窄扫**（`checks/lib/tracked-token.mjs` + `checks/gates/tracked-token.mjs`）+ `.gitignore` 红绿守卫；不做历史重写。红→绿：临时 tracked 文件写合成 token URL → `FAIL tracked-token ...`；移除 → `PASS tracked-token ×1740`；`pnpm verify` ALL PASS、`pnpm test` 71/699。详见 [卡](BUG-029-committed-web-token-recurrence.md) 与 [Note](../../../notes/archived/process/2026-10-20-tracked-token-guard.md)。
- **BUG-028**（2026-10-19）：闸门④的锚粒度与纪律不一致——一条总锚覆盖多任务时被判「行动幻觉」（lingang-recon 实测 3 条误报）。修法 = 认总锚（该 slug 的锚在 title **或 prompt** 里点名 T 号即算已锚，整号边界匹配）+ 依赖链传递（`｜依赖：T4` 且 T4 已覆盖 ⇒ 连带覆盖），无锚/未点名照旧判红。红→绿：新守卫先红 `expected [ 'T4', 'T6' ] to deeply equal []`，修后 `pnpm test` 669/669；真入口 `--only lingang-recon` **3 条违规 → ALL PASS**（盘面一字未改）。同 diff 补手册一句（总锚须点名下游 T 号）。详见 [卡](BUG-028-pending-material-anchor-granularity.md)。
- **BUG-025**（2026-10-19）：台账数据面的口径错配——面板一直读 `kb/motion-ledger.md`（40 行动议表），而调研与四张卡把「993 份成品」记在台账名下，下游论证全线继承。修法 = 订正文档口径（面板代码本就正确）+ 补一条钉住「面板数据面 = `kb/motion-ledger.md`」的判据（`tests/client/wiring/client-face.spec.ts`；红/绿实证：改路径 ⇒ 1 failed，还原 ⇒ 5 passed）。真正的收获是失败类：**盘上有什么 ≠ 面板读什么**，那条连线此前无人查。详见 [卡](BUG-025-ledger-reads-wrong-data-face.md)。
- **BUG-019**（2026-10-16）：判据加「证据可得性」维——显式声明 `evidenceMissingBefore`（CLI `--evidence-from`）后，该期内无 present 背书的成品由违规降为观察项 `present-evidence-missing`；不声明维持严格判红。深挖同时推翻首版诊断（本案是**真阳性**：收口会话从未调 `present`）。详见 [卡](BUG-019-final-present-evidence-lost.md)。
- **BUG-020**（2026-10-16）：收敛半态可续跑——清 live journal 判 tracked（未跟踪走 `rmSync`，不再因「角色刚写未入库的 journal」崩在半途）＋新增 `converge --resume <目录名>`（只做剩余步骤、不搬移交付物；不可续跑时 fail-loud 给恢复指引）；判定纯函数 = `convergenceResume`。详见 [卡](BUG-020-converge-crash-untracked-journal.md)。
- **BUG-018**（2026-10-16）：署名审计的写入者归属补「基础角色」规范化——`checks/lib/authorship.mjs` 新增 `baseRoleOf`（只抹 `<角色>-<数字>` 实例后缀），判档与显示用基础角色、原始 preset 存 `writerRaw`；真盘 `authorship-audit` 由「署名不实 10 + exit 1」变「署名不实 0 + ALL PASS」。守卫 = 同 spec 的「规范化只抹实例后缀，不吞跨角色差异」。详见 [卡](BUG-018-authorship-instance-preset-false-positive.md)。
- **BUG-017**（2026-10-12）：记录残留四件清偿——归档卡计数统一为五缺陷、issues/README stray 断链删、台账叙述校正、落地决定补 implemented Note（convergence-executor）。详见 [卡](BUG-017-record-hygiene-residue.md)。
- **BUG-016**（2026-10-12）：converge 自述三处对齐——未知旗标 fail-loud（`--plan` 即拒）、dev-loop §12 与 checks/README 改无参计划口径、动作清单/完成 TODO 对齐 journal-only 与 `--charter-backfill`。详见 [卡](BUG-016-converge-self-description-drift.md)。
- **BUG-015**（2026-10-12）：backfill 证据目录按 slug 解析真实收敛目录（`tools/lib/company/converge-rules.mjs` `resolveEvidenceDir`：多日取最新、无证据 fail-loud）——隔天补登不再写断链。详见 [卡](BUG-015-charter-backfill-evidence-date-coupling.md)。
- **BUG-014**（2026-10-12）：backfill 查重改条目行锚（`charterHasEntry`），COO 缺失的 ai-sprint-2026 历史纪要已补登；回归锚 = `tests/tools/converge-rules.spec.ts`。详见 [卡](BUG-014-charter-backfill-dedupe-false-skip.md)。
- **BUG-013**（2026-10-12）：runtime/e2e/assembly-e2e-driver.mjs untrack + `.gitignore` 显式规则——观察窗 token 出库（重启即轮换，无历史重写）；规则防再犯。详见 [卡](BUG-013-e2e-driver-token-committed.md)。
- **BUG-010**（2026-10-11）：HITL 前排空的行为验证落地（`probes/session-context/hitl-dispatch-order-probe.mjs`）：V4 = `ask-before-dispatch`，新场景 = `dispatch-before-ask`（ask 前已建 10 个任务）。
- **BUG-009**（2026-10-11）：对账回合的行为验证落地（`probes/session-context/reconcile-round-probe.mjs`）：V4 = `no-reconcile`，新场景 = `reconciled`（CEO 双向转述对方数值）。
- **BUG-012**（2026-10-11）：5 份带「AI 使用声明」的模板各加「复核独立性层级」与「边际宽度」两栏；`tests/content/templates.spec.ts` keyless 断言守（删栏位即红）。行为面等下一份带复核的 final 观察。
- **BUG-011**（2026-10-11）：派活行扩可选 `｜假设：<待证/内容>` 段（`checks/lib/candidate-scan.mjs` 解析出该字段）；`tests/tools/candidate-scan-labels.spec.ts` 断言新旧行都解析。统计面等下一场派活跑法。
- **BUG-023**（2026-10-18，2026-11-09 由 `settled_issues` 改归）：查证为**误报**——浮窗功能正常，"点了没反应"来自探针跨轮复用稳定 id 撞上上一轮遗留的 `method-<id>` 目录（host 明确拒绝，行内原话一直在）。修复落在**探针卫生**：每轮唯一 id + 失败路径必读行内原话 + 收尾连方法层残留一起清，改完 S4b 从已知缺陷档恢复硬判并 PASS。详见 [卡](BUG-023-cultivation-float-actions-dead.md)。
- **BUG-026**（2026-10-19，2026-11-09 由 `settled_issues` 改归）：查证为**误报**——wire 视图 `ownerName` 273/273 齐全，卡读的是 projcache 的 **state** 行（`TeamTaskSnapshot` 本就不含 `ownerName`/`ready`）。修复落在**防复发判据**：`tests/lib/board.spec.ts` 以真 wire 形状断言 owner 解析不丢、非 pending 任务 `ready === false`。失败类 = 读盘上存了什么 ≠ 读消费者那一层。详见 [卡](BUG-026-owner-missing-from-team-projection.md)。
- **BUG-008**（2026-10-10）：deliverables-check 归档件存量降 `legacy-archive` 观察项（exit 1→0）；原 recon-pack 判据漂移清零。

## 历史修复交接批

> 以下为 2026-11-12 至 2026-12-01 已结修复批次的原始交接记录（2026-12-03 自 [`../../bugs/README.md`](../../bugs/README.md) 迁出，仅保留历史索引，活跃缺陷清零）。

## 2026-12-01 修复交接（取证通道口径批次：BUG-425 / 427 / 426）

**用户指令（2026-12-01）**：「那现在bug要修啊，按照我们的流程」→「另外两个也按照我们的流程修复」。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 网络通道口径（规则 + 守卫）** | [425](../_archive/fixed_bugs/BUG-425-approval-storm-bash-curl-probe.md)（已修 `5b26cbbc`） | 2026-10-10 一次无沙箱环境的实测被写成产品事实（「shell 出网不受限」/「能力探针 = web_search + bash curl」），`8668655b` 只清了技能面；规则条（`docs/policy.md` P4 第 4 条）与内容面守卫未落 | 零审批纪律入 policy（理由住 Note）；内容面钉一条 keyless 不变量 `tests/presets/network-channel.spec.ts`（不算出网不受限 / 探针不教 bash·curl / 首通道 = 工具通道），还原 `8668655b^` 正文见红 | 1 |
| **2 出厂手册同口径** | [427](../_archive/fixed_bugs/BUG-427-handbook-permits-bash-channel-conflict.md)（已修 `81df7612`） | 同一决定的第三个消费者：`content/AGENTS.md` 仍把「approved `bash`/`browser` channels」列为取证通道，与技能相反；system prompt 比按需 skill 更靠前 ⇒ 老行为复燃 | 手册改成「工具通道 + 需人显式开通道才谈 bash」，与 `fact-finding-playbook` 同口径；守卫扩到 content 面 | 2 |
| **3 录制回放对齐** | [426](../_archive/fixed_bugs/BUG-426-replay-fixture-stale-skill-catalog.md)（已修 `81df7612`） | `8668655b` 改了 skill 描述，但 `snapshots/replay/company-handbook-smoke` 的录制轨迹未刷新（技能目录 + 手册文本都随 system-reminder 回放）⇒ replay 判据对着旧组合报红 | 刷新录制资产（`workspace.expected/` 独立编写不随之改写），跑 replay 判据核红→绿 | 3 |

**顺序依赖**：427 改手册 → 426 的录制必须在其后刷新（否则两次覆盖同一份回放资产）。

**终点**：3 张带实跑红→绿证据迁入 `fixed_bugs/`；1 篇共用 [Note](../../notes/implemented/process/2026-12-01-network-never-via-bash.md)（425/427 = 同一决定的规则面与手册面，426 = 机械刷新走 commit）；`pnpm verify` / `pnpm test` / `pnpm typecheck` / `pnpm lint` 与 `preset.entry.mjs` 全绿。

## 2026-11-28 修复交接（UX/UI 二期 + 多角色运行态收口批次：BUG-412..423）

**用户指令（2026-11-28）**：系统性聚类修复 `_backlog/bugs` 下全部 12 张活跃缺陷（`BUG-412..423`），按根因与依赖序 setup goal 静默自主推进，遇阻自行解决直至全绿收口。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 原语样式与窄屏/主题几何** | [412](../_archive/fixed_bugs/BUG-412-hovercard-light-contrast-unreadable-and-rightbar-clipping.md)（已修 `690360ad`） + [413](../_archive/fixed_bugs/BUG-413-cultivation-revoke-modal-fullwidth-and-masked-error.md)（已修 `690360ad`） + [414](../_archive/fixed_bugs/BUG-414-narrow-en-overflow-tag-wrap-and-hq-cultivation-blank-pane.md)（已修 `690360ad`） | 固定深底 `HoverCard` 混用反转字色、右栏 `compact` 无钳制；撤回 `<Modal>` 沿用 `width: 100%` 且错未进弹窗；四段 `SegmentedControl`/长 `<Tag>`/工坊右侧空态与 `出处：` 窄屏英文溢裁或掉出首屏 | 脉搏卡用静态高对比浅色与折行；成品预览切 `inline`；撤回 `<Modal>` 去 `width: 100%` 并内显 `role="alert"`；四段外框滚动/紧凑、`openSubagentAside` 窄屏禁分屏、`.wk-hq-cultivation-chat` `sticky` 保首屏、长 `<Tag>`/`Journal`/`Feedback`/`出处：` 加换行与列表类 | 1 |
| **2 跨会话/归档生命周期与资源协议** | [415](../_archive/fixed_bugs/BUG-415-archived-session-kickout-workshop-lifecycle-and-en-cjk-excerpt.md)（已修 `1a73a218`） + [416](../_archive/fixed_bugs/BUG-416-resource-tabs-role-ledger-mismatch-and-archived-motion-check.md)（已修 `1a73a218`） | 侧栏与 HQ 未过滤 `archivedSessionIds`、`roleStatusMap` 漏算运行子代理、受控角色/无 `cwd`/`localStorage` 漏护、`pickSessionTurn`/`secretLikeFindings` 缺英文分流；高管档案漏全员动议/倒取最老/缺会话 URI、卷宗对归档与前缀 `dir` 误判 | 全链路排除已归档并计入子代理、`HqCultivationWorkshop` 复位受控角色/保护无 `cwd` 与 `localStorage`、`pickSessionTurn`/`secretLikeFindings` 按语言切换；高管档案认全员动议/倒取最近 8 条/带会话 URI、卷宗归一单段 `dir` 并禁归档检核 | 2 |
| **3 对话流边界、档案搜索与 DAG 无障碍** | [417](../_archive/fixed_bugs/BUG-417-user-text-sentence-period-hijack-and-turn-tail-accounting.md)（已修 `40bf09cd`） + [418](../_archive/fixed_bugs/BUG-418-archive-search-empty-focus-and-dag-a11y-overflow.md)（已修 `40bf09cd`） | `@role.`/`REQ-001.md` 与 `fileReferenceRule` 边界错配、`TurnTail` 误读 `event.surface`/计入报错/按名压缩/非公司误弹；`LedgerTab`/`DeliverablesTab` 缺空态与搜索复位、`DagPanel`/`DelegationFlowPanel` 缺键盘/session 隔离与 SVG 右溢 | 收紧 `companyRoleUserTextRule`/`companyReqUserTextRule` 左右边界、`TurnTail` 对齐 `surfaceOp`/跳过 `isError`/按 `callId` 计数且限公司会话；两档案页签补齐空态、切会话与聚焦清搜、滚动高亮；DAG 与委派补键盘可达、切会话复位与 `<clipPath>` 防溢 | 3 |
| **4 高频表单竞态与双签焦点隔离** | [419](../_archive/fixed_bugs/BUG-419-strategy-panel-wiki-race-and-signoff-composer-key-focus.md)（已修 `14a34e75`） | `StrategyPanel` Wiki 状态芯片挤垮输入框、`onBlur` 先禁掉「自动」按钮、`reload` 缺并发/切会话中止锁、缺 `<label>`；`SignoffComposerCard` 缺 `matched.key` 隔离与焦点接管 | `StrategyPanel` 芯片拆行、`onBlur` 避让重置、加 `inFlightRef`+受控 `AbortController`、报错代码化+IME/`Escape`/`label`；`SignoffComposerCard` 按 `matched.key` 隔离实例/请求代次并保障 `(Enter)`/`(Esc)` 可达及只读提示 | 4 |
| **5 需求规则互通、交付闸门与角色技能** | [420](../_archive/fixed_bugs/BUG-420-req-prd-nogo-deadlock-chinese-separator-and-defer-rule.md)（已修 `96ff6f45`） + [421](../_archive/fixed_bugs/BUG-421-prd-gate-omits-req-delivery-checks-silent-skip-and-agent-check-gap.md)（已修 `96ff6f45`） | `requirements-check` 无视 MRD `no-go` 豁免导致与 `prd-check` 互锁、`.split(',')` 不认中文 `、` / `，`、`defer` 未对齐 `status`/`P1`；`present` 闸门漏检 `/req check` 与 `/delivery check` 且吞错、4 份 skill 要角色跑操作员命令诱导越界 | `no-go` 豁免下游必覆盖并记报告、`prd-check` 统一兼容 `,`/`，`/`、`、`defer` 统一为 `P2 \| status=deferred`；抽共享 `delivery-check` 接入 `prd-gate` 并同检 `req`/`delivery`/错位或缺失 `meta.md`+打日志，4 份 skill 与 `delivery-rules.json` 对齐单一事实 | 5 |
| **6 v3 审计脚本与真实事件诊断** | [422](../_archive/fixed_bugs/BUG-422-audit-scripts-v3-blind-unbounded-scan-and-silent-false-green.md)（已修 `5ba430dd`） + [423](../_archive/fixed_bugs/BUG-423-session-diagnose-shadow-question-event-and-teammate-identity-blind.md)（已修 `5ba430dd`） | `authorship-audit` 写死平铺路径/全盘解压/漏 `bash` 写盘、`deliverables-check --only` 0 命中 exit 0、`journal-audit` 写死 `company-workspace`；`session-diagnose` 听影子事件 `user-questions/request` 且丢 `parentSession`/`children` | 三支审计脚本接 v3 双根 + 目标 workspace bucket + 日期前缀 `--only` + 0 命中/未知参数 fail-loud + `bash` 写盘告警；`session-diagnose` 改按 `tool/call(ask_user_question)` ↔ `tool/result`/`user-question-reply` 配对并透出 `parentSession`/`delegationDepth`/`children` | 6 |

**终点**：12 张卡全部带实跑红→真绿证据迁入 `fixed_bugs/` + 1 篇[批次伞形 Note](../../notes/archived/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md) + 全套门禁/`coverage-ratchet`/5 条 keyless 浏览器车道 + `preset.entry.mjs` 全绿 + 独立只读 `research` 子代理盲审 0 阻断并 `push`。

## 2026-11-28 修复交接（UX 实图复核深扫批次：BUG-408..411）

**用户指令（2026-11-28）**：「好的，全部直接修掉吧。我觉得还是显性化，留个痕吧」。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 培养跨角色只读真相** | [408](../_archive/fixed_bugs/BUG-408-hq-cultivation-readonly-false-count-dangling-pointer-and-pronoun-mismatch.md)（已修 `acbeb827` / `a586b619`） | `CultivationInbox` 以全盘 `records.length` 充当单角色已处理数并写死「在下面」，`readOnlyRole` 复用第一人称标题/空态/人类自纠正行文案 | 按角色下方真实可见集合去重计数区分「本角色已处理 N 条见下方」与「他角色共有 N 条」，`readOnlyRole` 全块及人类自纠正行切第三人称只读双语词表 | 1 |
| **2 总部投影与冷态会话契约** | [409](../_archive/fixed_bugs/BUG-409-hq-ledger-and-deliverables-missing-use-projection-pulse.md)（已修 `acbeb827` / `a586b619`） + [410](../_archive/fixed_bugs/BUG-410-hq-cold-start-history-session-shows-workspace-basename.md)（已修 `acbeb827` / `a586b619`） | `CompanyHqPage` 强转漏传 `useProjection` 致 `companySessionPulse` 失效；会话标题优先消费 `displayTitle` 目录名兜底且漏覆盖 `blank=false` | 从 `projectionsBySession[primaryId]`（按 key 回退 `projectionValues` 并支持二参 `selector`）透传 `useProjection` 至 `DeliverablesTab`/`LedgerTab`；严格对齐上游 `SessionSummary.title` 与 `tree.ts` 契约 | 2 |
| **3 资源页签交互视觉与满数据实拍** | [411](../_archive/fixed_bugs/BUG-411-resource-tabs-draft-affordance-and-recent-motions-layout.md)（已修 `acbeb827` / `a586b619`） | 草稿按钮用无框 `ghost`、高管档案近期动议复用定宽 flex `.wk-row-name(11rem)`、`.wk-hq-row` 长文案把「进入会话」压折两行，此前实拍未覆盖满数据作战室与运行态双签 | 草稿切 `outline` + 文档图标；近期动议改 `.wk-role-motions` 两行堆叠并锁日期不换行；`.wk-hq-row > :not(.wk-hq-row-label)` 锁 `flex: none; white-space: nowrap`；升级隔离 Chromium 实拍覆盖无遮挡 Hero 与满数据多成员/待办/看板/DAG/待拍板双签/委派轨迹 | 3 |

**终点**：4 张全部带真红→真绿证据与独立只读盲审迁入 `fixed_bugs/`，回链 [旗舰 UX/UI Note](../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)，全套门禁 + 双语多视口 + 满数据 Chromium 实拍全绿，并重启干净可写的 Web 观察窗实例。

**按根因聚类摘要（供下轮修复排期）**：
- **组 1 · 交互安全与宿主生命周期**（[392](../_archive/fixed_bugs/BUG-392-signoff-composer-enter-focus-trap-and-answerable-guard-gaps.md)、[393](../_archive/fixed_bugs/BUG-393-hq-rightbar-no-surface-crash-and-embedded-workshop-lifecycle.md)、[396](../_archive/fixed_bugs/BUG-396-context-picker-arrow-trap-modal-shortcuts-and-stacked-drag.md) 快捷键部分）：容器级键盘未豁免可聚焦控件/`modal`/`terminal`，HQ 全局面板呼唤右栏漏切回会话，内嵌工坊未清理会话 Hero/Chrome；
- **组 2 · 跨会话/跨盘状态重置与异步竞态**（[394](../_archive/fixed_bugs/BUG-394-cross-session-brand-text-and-startup-abort-state-leaks.md)、[395](../_archive/fixed_bugs/BUG-395-dag-empty-mount-never-scales-and-deliverables-hidden-filter-trap.md)）：`sessionId`/`cwd` 切换缺状态清理、`AbortError` 误折失败、`DagPanel` 早退跳过 observer、`DeliverablesView` 隐藏激活态；
- **组 3 · 文案热切换、契约承诺与无障碍打磨**（[396](../_archive/fixed_bugs/BUG-396-context-picker-arrow-trap-modal-shortcuts-and-stacked-drag.md) Picker/拖拽部分、[397](../_archive/fixed_bugs/BUG-397-live-locale-lag-in-cultivation-errors-and-remaining-raw-labels.md)、[398](../_archive/fixed_bugs/BUG-398-contextual-actions-drop-ref-dead-float-save-and-hero-draft-overwrite.md)）：`CULTIVATION_COPY` 单例与残留英文标签、上下文动作/浮窗存储只写半截。

**Round 2 实证排查但不立 BUG 卡项（防误判/不重复）**：
- `390px` 窄屏非 Hub 右栏页签（如 `final.md`）未挂 `[data-company-narrow-close]`：实测上游右栏顶条原生提供 `退出全屏` 与 `收起右侧边栏` 按钮，无困死（`R3_390_non_hub_final_md_close`）；
- `960px` Dark Mode HQ 双栏与 `.wk-hq-card` 长路径：`overflowX=false`，`boardW=489` / `chatW=361` 正常换行无撑爆（`r2p2-05` / `r2p2-06`）；
- 普通非公司会话 `AssistantCultivateAction`（`count=0`）、已停止子代理 `openMemberAside` 打开（正常打开且有历史损坏提示）、`LedgerTab` 转义竖线 `\|`（正确解析展示）、以及真模型 `request_signoff` **拒绝**回执（`outcome=rejected`，工具卡转「已拒绝」）。

**历史排除（Round 1 已登记，探针自身过时 / 测试脚本环境问题，不立产品 Bug 卡）**：`probes/browser-visual/` 中 6 支过时探针（`sidebar-role-mark`、`cultivation-ux-walkthrough`、`cultivation-ux-scenarios`、`presence-panel`、`deliverables-catalog`、`dag-midflight`）以及 `checks/lanes/attention-e2e.entry.mjs`（找旧 `待办` 与 `Allow once`）/`human-loop-e2e.entry.mjs`（缺冷 profile 两段跳转与中文公告关闭）均属 S1–S4 改版或启动序列变化导致的测试脚本陈旧，已记录于本次走查问题卡；另 `attention-panel-probe.mjs` 触发的 `BUG-328` 边界留白问题已并入 [BUG-388](../_archive/fixed_bugs/BUG-388-attention-live-approval-duplicate-and-boundary-blank-void.md)。

**本轮查过但不入卡**：第七轮 7 张修复已逐条复核（`numbering` 引号/注释/占位符/空格变体、`layers` 方括号、围栏内 `productType`、meta 三分家、CEO 身份与回放、`/delivery` 结构行判据）**全部绿**；`delivery-rules` 的模板路径按模式目录解析且 `content-contract` 已校验存在（初查误报，已核）；`/company-settings` 的并发读改写实测无丢失（Node 单线程 + 同步读写，已核）；`requiredFields` 仍属「未声明要校验」不入卡。

**本轮查过但不入卡**（避免下轮重复排查）：`delivery-rules` 的 `requiredFields` 没有任何检查器消费，但 `content/delivery-modes/*/document-map.md` 只声明 `documents.file` 与 `requiredSections` 会被 `/delivery check` 校验——属「未声明要校验」，不是缺陷；`catalog` 的 2000 行读上限在 ~153 条成品处触发但已有专档文案（第六轮已记）；`TEAM_TOOL_KEYS`（9 个）与 vendor `tool-agent-team` 的工具名逐字一致（已核）；`DELEGATION_TOOL_KEYS` 与 preset `toolName:` 声明一致（已核）；`formatTokens`/`firstText`/`yamlScalar`/`instance-guard` 四处上一轮修复经本轮复核未见回归。

## 2026-11-27 修复交接（Round 3 UX/UI 盲区与回归深扫批次：BUG-399..405）

**用户指令（2026-11-27）**：系统性看 `_backlog/bugs` 最近发现的缺陷，按根因聚类与修复次序使用 goal 静默自主全部修复并归档收口。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 跨表面守卫与意图/路径闭环** | [399](../_archive/fixed_bugs/BUG-399-final-md-cultivate-absolute-ref-rejected-and-open-surface-bypasses.md)（已修 `dd20d299`） | 存档路径 `.dsh-company/deliverables-archive/` 未纳入终稿归一；6 处 `openTab`/快捷键绕过 `openOnSessionSurface`；`openDeliverables` 异步前预判 Toast；双挂载 `CultivationCompose` 抢消费 | `deliverables-focus-store.ts` 与 `contextual-actions.tsx` 扩 `deliverables-archive`；`openOnSessionSurface` 增 `onSuccess` 回调，全部 6 处入口改走 `openOnSessionSurface`；`composeIntentStore` 增 `target: 'hq' \| 'sidebar'` 作用域隔离 | 1 |
| **2 环境状态同源与培养异步竞态** | [400](../_archive/fixed_bugs/BUG-400-embedded-workshop-status-pill-leak-and-cultivation-race-gaps.md)（已修 `cc9da514`） + [404](../_archive/fixed_bugs/BUG-404-stale-zero-badges-after-reload-and-mine-revoked-tag.md)（已修 `cc9da514`） | `ComposerStatusPill` 漏内嵌工坊守卫、`HeroMotionOptions` 无公司角色守卫、`workshop-sessions` 无订阅；环境角标未合流 `pageHistory` 历史审批；`CultivationMine` 漏判 `revokedAt`、看板 `records===null` 空白、撤回取消未禁用、Picker 缺 `.catch()`、`visibilitychange` 后台乱读 | 抽共享 `createMergedAttentionObservable`（live+history 去重）接回环境角标；工坊/角色守卫收全并可订阅；`CultivationAdopted`/`Feedback`/`Mine`/`Picker`/`cultivation-data` 补齐加载态、互斥锁定、`.catch()` 与 `visible` 过滤 | 2 |
| **3 运行期边界防崩、终态标签与错误环** | [401](../_archive/fixed_bugs/BUG-401-panel-nan-null-crashes-signoff-error-tag-and-question-id-mismatch.md)（已修 `dfbaed24`） | `TasksTableView` 与 `BudgetPanel` 假设投影字段完备有限；`SignoffToolView` 忽略非决策 `error`/`stopped` 终态；`pendingQuestions` 错失 `data.id !== callId` 问询已答事件；`error-ring` 乱序卸破坏全局句柄、`relay` 抛错前 `shift` 丢队列 | 展示层加 `Array.isArray`/`Number.isFinite` 及动画插值连续 ref；`SignoffToolView` 区分失败/中断终态徽标；`pendingQuestions` 兼容跨键已答清理；`installErrorCapture` 按栈恢复、`createErrorRelay` 先发送再出队（单次重试保队列） | 3 |
| **4 视觉对比度、窄屏溢框、浮窗与 ARIA** | [402](../_archive/fixed_bugs/BUG-402-light-mode-layer2-invisible-highlight-and-390-textarea-overflow.md)（已修 `aa8d8cc3`） + [403](../_archive/fixed_bugs/BUG-403-floating-pane-dead-close-draft-loss-dangling-aria-and-zindex.md)（已修 `aa8d8cc3`） | Light 模式 `--dsw-alias-bg-layer-2` 同 `#fff` 致高亮/轨道隐身；`.wk-cultivation-body-input` 缺 `border-box`；浮窗未认 `panel.id` 留死按钮；Hub 子页卸载丢草稿；`SegmentedControl` 悬空 `aria-controls`；横幅/顶带 `z-index` 压 `Modal`；`GuideHub` 缺 `replaceTab` | 替换为 Light 可区分设计系统令牌并补 `border-box`；对齐 `z-index: 900 < Modal(1000)`；按 `panel.id.startsWith('float')` 隐藏浮窗冗余按钮；`ArchiveHubTab` 首次访问后保活隐藏；补全全部 `tabpanel` `id`；`GuideHub` 加 `{ replaceTab: true }` | 4 |
| **5 Host 命令与底层错误双语闭环** | [405](../_archive/fixed_bugs/BUG-405-host-cultivation-command-and-errors-unlocalized-and-live-en-lag.md)（已修 `1db6d6e7`） | `/cultivation` 漏用 `registerLocalizedCommand` 导致 `en` 命令栏仍显中文；`readContext`/`cultivation-context`/`company-root`/`write-gate`/`runtime-guard` 硬编码中文报错 | `/cultivation` 接入 `registerLocalizedCommand`；按 `language` / `lang` 参数实现 `readContext`、`cultivation-context`、路径与写闸双语错误分流（默认保持 `zh` 向后兼容，`en` 零中文泄漏） | 5 |

**终点**：7 张全部带实跑红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note（收口时同 diff 落盘）；全套门禁（`verify`/`typecheck`/`lint`/`dup`/`test`/`coverage:ratchet`）+ 5 条 keyless 浏览器车道 + Round 3 实证复验全绿 + 独立只读 `research` 子代理盲审 0 阻断并 `push`。

## 2026-11-27 修复交接（Round 2 UX/UI 盲区深扫批次：BUG-392..398）

**用户指令（2026-11-27）**：系统性看 `_backlog/bugs` 最近发现的缺陷，按根因聚类与修复次序使用 goal 静默自主全部修复并归档收口。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 P0 交互安全与 HQ/右栏生命周期** | [392](../_archive/fixed_bugs/BUG-392-signoff-composer-enter-focus-trap-and-answerable-guard-gaps.md)（已修 `1d9368a1`） + [393](../_archive/fixed_bugs/BUG-393-hq-rightbar-no-surface-crash-and-embedded-workshop-lifecycle.md)（已修 `1d9368a1`） | 签字确认卡键盘处理器未对齐上游 5 道护栏（`summary`/拒绝按钮 Enter 劫持、IME/`repeat`/修饰键/同步防重入/`answerable`）；HQ 全局面板与会话右栏切换未过 `selectPanel(null)` + `mounted` 守卫，内嵌培养工坊挂 Hero Chrome 且 `started`/重试失效 | 392：`SignoffComposerCard` 补 `waitingRef`/`activeRef`/IME/修饰键/子控件豁免/`answerable` 禁用；393：抽出 `openOnSessionSurface` 统一收口 4 处右栏入口，`HqCultivationWorkshop` 解耦 `retryNonce`、按 `mainSessionId` 复位、内嵌槽改 `phase:'active', hero:false` 并隐藏顶层动议带，HQ 总览接入 `pageHistory` | 1 |
| **2 P1 跨盘/切会话状态复位与面板寿命** | [394](../_archive/fixed_bugs/BUG-394-cross-session-brand-text-and-startup-abort-state-leaks.md)（已修 `e2337ab8`） + [395](../_archive/fixed_bugs/BUG-395-dag-empty-mount-never-scales-and-deliverables-hidden-filter-trap.md)（已修 `e2337ab8`） | 失败/取消/切换窗口未清旧态（品牌读取失败保留旧部署名、`useWorkspaceText` 切会话滞留旧盘、`loadStartup` 吞并 abort 写坏全局仓、`StrategyPanel` 留错）；空图/空筛退化未绑定重挂载与隐藏激活态回正 | 394：身份读取失败或缺失回落 `FALLBACK_IDENTITY`、`useWorkspaceText` 切 `sessionId` 即刻归 `loading`、`loadStartup` 双检 `signal.aborted`、`StrategyPanel` 随 `sessionId` 清错与重建行；395：`DagPanel` `ResizeObserver` 依 `hasNodes` 重挂并 `useId()` 隔离 marker，`DeliverablesView` 归零筛选回正 `'all'` | 2 |
| **3 P1 键盘与无障碍交互** | [396](../_archive/fixed_bugs/BUG-396-context-picker-arrow-trap-modal-shortcuts-and-stacked-drag.md)（已修 `28e0398d`） | 快捷键与弹窗/输入控件抢键：全局快捷键未挡 `modal`/`terminal`；背景选择器输入区拦截上下键且关闭丢焦点；培养主视图堆叠模式缺垂直拖拽与指针异常清理 | `registerCompanyShortcuts` 增加 `modal`/`terminal` 守卫；`CultivationContextPicker` 区分输入框与选项列表方向键、关闭还焦点给触发按钮；`CultivationView` 堆叠模式支持 `ArrowUp`/`ArrowDown` + `clientY` 拖拽并挂 `pointercancel`/`blur` 清理 | 3 |
| **4 P2 热切语、残留标识、动作贯通与样式** | [397](../_archive/fixed_bugs/BUG-397-live-locale-lag-in-cultivation-errors-and-remaining-raw-labels.md)（已修 `bec52daf`） + [398](../_archive/fixed_bugs/BUG-398-contextual-actions-drop-ref-dead-float-save-and-hero-draft-overwrite.md)（已修 `bec52daf`） | 翻译冻结在组件 state + 二级展示面漏翻；上下文快捷动作仅 toast 未入表单、浮窗悬停与 `saveFloatRect` 脱节、模板覆盖草稿、CSS 缺项/重定义 | 397：培养错误改存结构化码渲染期解析、`DelegationFlowPanel` 翻 role/mode、`CultivationInbox` 翻 `roleLabel`、`tasks.col.owner` 中译、`DeliverablesTab` 世界时与金样对齐、`shortSessionId` 去 `session-`、`instance-guard` 监听切语；398：`composeIntentStore` 与 `deliverablesFocusStore` 贯通、移除 `panel.floatTitle` 虚假位置记忆承诺、Hero/Dock 保留非空草稿、补 `.wk-command-scope-hint` 并去重 `.wk-guide-entry` | 4 |

**终点**：7 张全部带实跑红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note（收口时同 diff 落盘）；全套门禁（`verify`/`typecheck`/`lint`/`dup`/`test`/`coverage:ratchet`）+ 5 条 keyless 浏览器车道 + Round 2 深扫脚本复验全绿 + 独立只读 `research` 子代理盲审 0 阻断并 `push`。

## 2026-11-27 修复交接（UX/UI 深度走查批次：BUG-384..391）

**用户指令（2026-11-27）**：系统性聚类修复 `_backlog/bugs` 下全部 8 张 UX/UI 走查缺陷（`BUG-384..391`），按根因与依赖序静默自主推进至全绿收口。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 HQ 工坊状态与语言接线** | [384](../_archive/fixed_bugs/BUG-384-hq-cultivation-workshop-infinite-session-create-loop.md)（已修 `4711f9d3`） + [385](../_archive/fixed_bugs/BUG-385-hq-cultivation-board-ignores-locale-stays-chinese-in-en.md)（已修 `4711f9d3`） | `CompanyHqPage` 把按 `updatedAt` 倒序的 `sessionList[0]` 当 `mainSessionId` 喂给工坊，新建培养会话反推改写主会话触发死循环；`HqCultivationWorkshop` 漏接培养板语言同步 | 384：排除已知培养会话并锚定 `pinnedSessionId`，新建培养会话先登记再打开；385：`<CultivationBoard>` 增加 `language` prop 并在 HQ/Tab/View 统一透传同步 | 1 |
| **2 窄屏响应式与不换行护栏** | [386](../_archive/fixed_bugs/BUG-386-inline-controls-and-presence-aside-wrap-vertical-crushed.md)（已修 `abec0ad5`） + [387](../_archive/fixed_bugs/BUG-387-mobile-390-hq-cultivation-overflow-and-rightbar-occlusion.md)（已修 `abec0ad5`） | 内嵌 slot 包装类与旁路按钮缺 `white-space: nowrap; flex-shrink: 0`，在场列头与行尾不对齐；HQ 培养双栏网格缺 `@media (max-width: 820px)` 折叠，`<768px` 右栏全屏缺显式收起入口 | 386：CSS 护栏固定不换行与 `min-width: 0`，`PresenceTab` 补齐 `.wk-row-aside-cell`；387：HQ 加窄屏单列断点与 `min(100%, 300px)`，Hub 在 `fullscreen` 下提供「收起侧栏」并禁用窄屏双分屏 | 2 |
| **3 跨源审批去重与边界空态** | [388](../_archive/fixed_bugs/BUG-388-attention-live-approval-duplicate-and-boundary-blank-void.md)（已修 `0a04d1e2`） | 上游 `approval/request` 只带 `callId` 无 `id`，丢弃 `callId` 导致 live↔history 无法消重；零待办且有边界时小节标题下返回 `null` 留白 | 透传 `callId` 并在 `mergeAttention` 按 `callId` / 内容配额 1:1 消重；`AttentionTab` 在 `hasBoundary` 时渲染带边界限定的诚实空态 | 3 |
| **4 契约与表达层收口** | [389](../_archive/fixed_bugs/BUG-389-signoff-composer-card-ignores-display-reason-and-duplicates-toolview.md)（已修 `fd4efc02`） / [390](../_archive/fixed_bugs/BUG-390-unlocalized-raw-identifiers-and-clock-locale-leaks.md)（已修 `11764dd1`） / [391](../_archive/fixed_bugs/BUG-391-literal-markdown-asterisks-and-dead-hq-float-button.md)（已修 `cc3878ed`） | 决策卡漏接 `displayReason` 且全展开重复；4 处暴露内部标识与宿主时钟 locale；3 处字典字面量含 `**`；HQ 传 `noopFloat` 留死浮出按钮 | 389：注入 `resolveReason` 并默认折叠补充上下文；390：补 `section`、映射 `lead`/工具名/HQ 类型标签、剥离 `session-`、统一 24h/locale 时钟；391：去 `**`、隐藏无 `floatTab` 时的浮出按钮并刷 UI 金样 | 4 |

**终点**：8 张全部带红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note；全套门禁 + 真浏览器 `client-load`/`ui-scene`/`phase2-audit` 复验全绿 + 独立只读 `research` 子代理盲审 0 阻断并 `push`。

## 2026-11-24 修复交接（第八轮构造场景批次：BUG-377..383）

**用户指令（2026-11-24）**：修最新一批缺陷；先按根因聚类立批次计划，再建 goal 按 REPO 流程推进。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 降级而非毁掉/崩溃** | [377](../_archive/fixed_bugs/BUG-377-gov-export-drops-ledger-snapshot-on-missing.md)（已修 `db1fbb11`） + [378](../_archive/fixed_bugs/BUG-378-record-stamp-rollover-deletes-corrupt-archive.md)（已修 `db1fbb11`） + [379](../_archive/fixed_bugs/BUG-379-load-records-throws-on-unreadable-file.md)（已修 `db1fbb11`） | 整目录替换把「源缺失」当「目标应为空」；坏日期被 Date 进位成合法时间；单文件读失败穿透整盘 | 377：`missing` 与 `corrupt` 同处理（沿用旧快照 + warning，无旧快照才静默）；378：`recordStampOf` 加日期往返校验，坏 timestamp 返回 null（purge/archive 跳过）；379：`loadRecords` 包 try、读失败计 `broken`（或 `unreadable`）不抛；三卡各自红→绿 + 真入口用例 | 1 |
| **2 结构敏感一致** | [380](../_archive/fixed_bugs/BUG-380-required-sections-heading-level-mismatch.md)（已修 `6dd7676c`） + [381](../_archive/fixed_bugs/BUG-381-tools-meta-parsers-fence-blind.md)（已修 `6dd7676c`） + [382](../_archive/fixed_bugs/BUG-382-retired-word-scan-fence-blind.md)（已修 `6dd7676c`） | 声明支持 1–6 级标题但 `sectionRange` 只认 `##`；tools 两份 meta 解析不看围栏；退役词/区间扫描是裸全文 | 380：`sectionRange` 加 level 参数（`#{1,6}`），`sectionStructuralText` 透传，`hasStructuralSection` 用层级；381：tools 的 `converge.metaField`/`deliverables.parseMeta` 用 `scanDocumentDetailed` 结构行（复用 `markdown-shape-core.js`）；382：退役词/区间改用结构行（围栏+行内代码豁免，正文仍禁）；三卡表驱动用例 | 2 |
| **3 账本结论反转** | [383](../_archive/fixed_bugs/BUG-383-presented-false-overridden-by-slug-after-archive.md)（已修 `b5a3ea4b`） | `setPresentedAudit(false)` 只写 path，不撤 `slugs[slug]`；归档后 slug 旧 true 胜出 | false 时写 `slugs[slug]=false`（显式否决），`presentedOf` 的 slug 分支返回 false；`presentedFromLegacyCatalog` 同步；补「true → false → 归档」序列用例 + 既有 true 延续回归 | 3 |

**横向原则**：单源缺失/单文件失败只能降级为「保留旧值 + 可读信号」，不许静默毁数据或整盘抛；结构判据（标题层级/围栏/行内代码）只有一套；账本 false 是一等结论，必须能随路径迁移延续。
**终点**：7 张全部带红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note；378/381/383 的删除/解析/账本判据过独立只读盲审；`verify`/`test`/`typecheck`/`lint`/`dup`/`coverage-ratchet` 与 client 真加载冒烟全绿并 `push`。批次外新卡不动。

## 2026-11-24 修复交接（第七轮构造场景批次：BUG-370..376）

**用户指令（2026-11-24）**：修最新一批缺陷；先按根因聚类立批次计划，再建 goal 按 REPO 流程推进。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 元数据字段解析单一来源** | [370](../_archive/fixed_bugs/BUG-370-numbering-parser-differs-from-yaml-scalar.md)（已修 `d700c76a`） + [374](../_archive/fixed_bugs/BUG-374-req-declared-layers-splitter-diverges.md)（已修 `d700c76a`） + [375](../_archive/fixed_bugs/BUG-375-meta-field-parsers-fence-blind.md)（已修 `d700c76a`） | `meta.md` 同一族字段各写一套解析：numbering 裸正则、layers 裸拆分、productType/deliveryMode 围栏不感知；标量口径与结构口径都分叉 | 抽 `metaField(text, name)`（`metaFieldLines` 结构行 + `yamlScalarOrProblem` + 占位符）与 `metaListField`（复用 `parseList`），`numberingMarker`/`parseProductType`/`parseDeliveryMode`/`hasDeclaredDeliveryMode`/`parseDeclaredLayers` 全部改用它；表驱动用例覆盖引号/注释/冒号前空格/围栏/`[…]` | 1 |
| **2 元数据形状校验单一判据** | [371](../_archive/fixed_bugs/BUG-371-meta-shape-validators-three-way-split.md)（已修 `7d81872c`） | 面板 `metaProblemsOf` 与仓库审计 `validateMeta` 各自演化，缺 slug/日期前缀/空 result 三处裁决相反 | 以 `metaProblemsOf` 为唯一判据（tools 侧 parity 引用），统一「空值与缺行」语义：`result` 空=合法、`kickoff`/`type` 空=缺行、`slug` 允许回退但日期前缀判红；三输入 parity 用例 | 2 |
| **3 在场身份 live/replay 一致** | [372](../_archive/fixed_bugs/BUG-372-diff-activity-shows-raw-lead-owner.md)（已修 `7e35a053`） + [376](../_archive/fixed_bugs/BUG-376-replay-lead-row-loses-current-tasks.md)（已修 `7e35a053`） | 同一 `lead` 特殊值两条消费路径：`diffActivity` 硬编码 `teammate`；回放 lead 行手拼 `inactive/currentTasks:null`，与 live 投影不一致 | 抽共享 `ownerDisplayName` 与「任务 → owner 的 currentTasks」helper；`diffActivity`/`tasksFromTeamView`/`presenceFromEvents` 同用；lead 行状态与 live 同口径并补 live↔replay 对比用例 | 3 |
| **4 交付小节结构敏感** | [373](../_archive/fixed_bugs/BUG-373-delivery-check-required-sections-substring-only.md)（已修 `df7bfda8`） | `/delivery check` 用裸 `includes` 判必填小节，围栏/注释里的样例也算 | `requiredSections` 改为结构行匹配（标题用 `scanDocument`/`sectionStructuralText`，表格行用 `splitTableRow` + 结构扫描）；围栏/注释两份绕过文档用例 + 正常文档回归 | 4 |

**横向原则**：同一份文件/字段的解析、形状、结构判定各只有一份实现；提醒/闸门等消费面只选「怎么显示」，不另写判据；未知/坏形状保持 fail-closed 且有信号。
**终点**：7 张全部带红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note；370/371/376 的跨模块解析/校验/回放判据过独立只读盲审；`verify`/`test`/`typecheck`/`lint`/`dup`/`coverage-ratchet` 与 client 真加载冒烟全绿并 `push`。批次外新卡不动。

**2026-11-24 第六轮探查的排除项**（看过但不入卡，避免下一轮重复排查）：`BoardPanel`/`DagPanel` 的 `未分配` 已在 `BUG-358` 修复（本轮复核为绿）；成品目录 `CATALOG_READ_LIMIT` 与生成器行数的关系在 ~153 条处触发，但已有「超出读取上限」专档文案，属设计边界；`enumerateStartupOptions` 跳过 symlink 内容目录（包内内容，非模型可写）；`rotating-log` 轮转按「写入前」判大小，最多超一行。

**2026-11-23 E2E 第六轮（目标 8–10，只立卡不修）**：316–324 由并行修复进程收掉后，本轮从「319 的问询历史身份」「320 的当前/历史 cap 分流」「316 的注册元数据」「en 列表分隔符」四个接缝切，立 325–332 八张，均 `status: 调查中`。根因：同一实体两套身份（325）、边界状态只接一条消费路径（327/328）、数据类别扩了文案/字段没跟（330/331）、保守窗口覆盖明确完整信号（332）。不碰修复进程代码，也不在同一 diff 修产品。

**2026-11-22 E2E 第五轮（目标 8–10，只立卡不修）**：307–315 由并行修复进程收掉后，本轮转攻「host 文案」「注意力读取上限」「预览窗口」三组，立 316–324 九张，均 `status: 调查中`。根因：host 命令面无 locale（316）、注意力读取上限/候选集无边界状态（317–320、323）、预览窗口被当格式判据（321/322）、宽松字段归一化（324）。不碰修复进程代码，也不在同一 diff 修产品。

**2026-11-22 E2E 第四轮（目标 8–10，只立卡不修）**：并行进程收掉 301–306 后，本轮补主视图/对话面板/表单形状/解析边界/折叠计数五组，立 307–315 九张，均 `status: 调查中`。三组根因：声明约束没有唯一消费点（307/315）、表达层/投影箱重复（308/309/312）、宽松解析吞坏形状（310/311/313/314）。不碰修复进程代码，也不在同一 diff 修产品。

**2026-11-22 E2E 第三轮（只立卡不修）**：293–300 已由并行修复进程处理；本轮继续在隔离实例上找 6 个，立 301–306（301–305 为缺口，306 为死上限），均 `status: 调查中`。四组根因：策略输入重置语义（301）、表达层 helper 未本地化（302）、读/解析/分页的静默缺口（303/304/305）、声明上限未接（306）。不碰修复进程的代码，也不在同一 diff 修产品。

**2026-11-22 E2E 第二轮（只立卡不修）**：用户在 293–296 修复流水线之外要求「继续找 3–5 个」；本轮在隔离实例上补了策略读坏、读上限、长台账/长记录/大索引、同摘要双审批、时间口径五组场景，立 297–300 四张，均 `status: 调查中`。293–296 已由并行修复进程处理并归档；本批不碰那四张，也不在同一 diff 修产品代码。

**本轮已修并迁出**：BUG-294（培养页四态矩阵第四格：有记录但零待办说「没有需要你处理的记录」；真页面复核）、BUG-295（`attentionSummary` 把外部长文本折叠到 160 字，活体与历史同源、去重键一致；全文降为 `detail`）。

**更早本轮已修**：BUG-296（真页面车道先过构建指纹，stale → EXIT=2；`node checks/lanes/ui-scene.entry.mjs --isolated` 重建后 ALL PASS）、BUG-293（命令作用域提示接回真实 `sessions.list`；spec 4/4 + 真页面两态 + `consoleProblems` 空）。

**本轮批次（2026-11-21 E2E 设计轮，只立卡不修）**：组 A「真页面判据的字节新鲜度」= 293 + 296（共同根因：源码改了、产物没重建，真页面判据对着旧 `lib/client.js` 报绿；293 是 296 藏住的那个回归）；组 B「摘要/空态把人话与内部字段混同」= 294 + 295（共同根因：读模型把「全量/详情」字段直接当「待办/摘要」渲染，空态与摘要各自说了假话）。用户的指令 = 「发现问题直接报 bug，别急着修」——四张 `status: 调查中`，本轮不改产品代码；E2E 设计/证据见 [E2E 设计卡](../_archive/settled_issues/2026-11-21-company-e2e-test-design.md)。

**已结**：BUG-288（原主张被反证——`ask` 策略下的真实挂起审批，后开的页面**能看到**，历史重建本来就生效；lane 长期红是环境 `never`。残留的跨会话缺口已另立 BUG-292）。

**本轮批次**：下方「## 2026-11-24 修复交接（第六轮构造场景批次：BUG-360..369）

**用户指令（2026-11-24）**：修 `_backlog/bugs` 最新发现的问题；先按根因聚类立批次计划，再建 goal 按 REPO 流程推进。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 全局安装幂等** | [363](../_archive/fixed_bugs/BUG-363-error-capture-install-not-idempotent.md)（已修 `105010d2`） | 全局 monkey-patch 每次安装都叠加包装、卸载不收敛 | 在 target 上记原始 `console.error` + 安装计数；重复安装只换环引用，计数归零才恢复原始函数；happy-dom 复现用例红→绿 | 1 |
| **2 有界流与作用域** | [365](../_archive/fixed_bugs/BUG-365-company-data-unbounded-event-accumulation.md)（已修 `64fc1a5f`） + [366](../_archive/fixed_bugs/BUG-366-context-candidates-fail-open-on-unknown-cwd.md)（已修 `19b95966`） | 无限流原样累积进 state；作用域过滤把「未知」当「匹配」（fail-open） | `useCompanyData` 在写入点按窗口裁剪并保留 `capped/total`；`projectContextSessions` 与 `historyCandidates` 同口径 fail-closed（cwd 未知不产候选、行 cwd 缺失排除、canonical 比较）；两侧各补窗口/未知 cwd 用例 | 2 |
| **3 工具/命令语言面** | [367](../_archive/fixed_bugs/BUG-367-signoff-tool-result-and-reason-always-chinese.md)（已修 `fe4ffe2e`） | 工具面与 `/company-diagnostics` 没有语言注入面（BUG-338 只收了五个斜杠命令） | `signoffDecisionNote`/`signoffReason` 出 `{zh,en}` 或 `text(zh,en)`；`registerSignoffTool` 按公司语言取值并订阅切换；诊断命令改走 `registerLocalizedCommand`；en 用例断言零中文 | 3 |
| **4 坏形状/缺失值单一判据** | [362](../_archive/fixed_bugs/BUG-362-ledger-slugs-accept-malformed-rows.md)（已修 `c62865ac`） + [368](../_archive/fixed_bugs/BUG-368-yaml-scalar-unbalanced-quote-kept-and-trailing-dropped.md)（已修 `5d877e75`） + [369](../_archive/fixed_bugs/BUG-369-workspace-doors-unset-preset-chinese-placeholder.md)（已修 `bbf4dc79`） | 同一数据两种解析器；宽容解析把语法错误折成好值；缺失值编码成展示串 | slug 集合复用 `parseMotionLedger` 的行有效性（列数/空行）；`yamlScalar` 增结构化 `problem` 版本、未闭合/带尾巴按坏形状处理，`parseCompanyIdentity` 拒绝坏标量；`DoorRow.preset` 改 `string | null`、工具 schema 允许 null；TS/JS 双份同步 | 4 |
| **5 时间双边窗口** | [364](../_archive/fixed_bugs/BUG-364-instance-guard-future-heartbeat-never-expires.md)（已修 `1d7e92e0`） | 新鲜度只防旧不防未来（负年龄恒新鲜） | `shouldWarn` 加下界（`ts <= now + SKEW`），`writeBeat` 顺手裁掉过期/超前邻居；未来心跳/真新鲜/过期三态用例 | 5 |
| **6 文本与格式归一** | [361](../_archive/fixed_bugs/BUG-361-first-text-keeps-crlf-carriage-return.md)（已修 `c585eb9a`） + [360](../_archive/fixed_bugs/BUG-360-format-tokens-1000k-instead-of-1m.md)（已修 `c585eb9a`） | 取首行未做换行归一；格式化档位用原始值判、输出用舍入值 | `firstText` 先归一 `
?`→`
` 再切行并 trim；`formatTokens` 对舍入结果再判档（999 950+ 进 M）；共享 helper 用例覆盖边界 | 6 |

**横向原则**：① 未知 / 坏形状不折成「匹配」或「好值」（fail-closed + 结构化 problem）；② 缺失值用 `null`，不拿展示串当数据；③ 全局安装必须可逆、幂等；④ 可见/模型可见文案一律经语言注入面。
**终点**：10 张全部带红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note（362/366/368/369 的跨模块判据过独立只读盲审）；`verify`/`test`/`typecheck`/`lint`/`dup`/`coverage-ratchet` 与 client 真加载冒烟全绿并 `push`。批次外新卡不动。

## 2026-11-24 修复交接（新发现批次：BUG-351..359）

**用户指令（2026-11-24）**：修 `_backlog/bugs` 最新发现的问题；先按根因聚类立批次计划，再建 goal 按 REPO 流程推进。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 P1 v3 双根** | [353](../_archive/fixed_bugs/BUG-353-converge-and-journal-audit-broken-on-v3-dot-dsh-company.md)（已修 `7010fa85`） | `converge.mjs` / `journal-audit.mjs` 绕过 `resolveRunRoots` 仍拼扁平根 | 复用 `workspaceRoot`/`companyRoot` 双根；`DELIVERABLES_WS_REL` 传外层根、文件操作走 companyRoot；临时 v3 盘 e2e（计划/索引/审计） | 1 |
| **2 P1 采用回路** | [351](../_archive/fixed_bugs/BUG-351-method-skill-text-unescaped-yaml-description.md)（已修 `b781937f`） | 自拼 YAML frontmatter 未编码任意用户输入；adopt 不校验产物 | `methodSkillText` 用 JSON/YAML 双引号标量编码 `description`；写入前用共享 frontmatter 解析器自检，失败则拒绝 adopted；host spec 红→绿 | 2 |
| **3 表达层** | [354](../_archive/fixed_bugs/BUG-354-presence-activity-unassigned-owner-leaks-chinese-in-en.md)（已修 `39e5acab`） + [358](../_archive/fixed_bugs/BUG-358-board-unassigned-label-chinese-in-en-and-missing-role-label.md)（已修 `9c27cb8c`） | `lib` 把「未分配」折进 token/label；`BoardTab` 漏接 `roleLabel` | token 改无 owner 专用键 / `ownerLabel: null` 由 client 渲染；`BoardTab` 补 `roleLabel`；`UNASSIGNED_LABEL` 退役；en 满态零 CJK | 3 |
| **4 台账/成品身份** | [356](../_archive/fixed_bugs/BUG-356-motion-ledger-escaped-pipe-row-dropped.md)（已修 `ed54ef17`） + [357](../_archive/fixed_bugs/BUG-357-presented-slug-carryover-broken-by-custom-meta-slug.md)（已修 `07f90eb3`） | 表格方言两套解析；成品身份写入用目录名 slug、读取用 `deliverableSlug` | 4 处裸 `split('|')` 统一到 `splitTableRow`；presented 写入读 `meta.md` 取 `deliverableSlug` + 旧账本回退；归档后仍 `presented: true` | 4 |
| **5 注意力身份** | [359](../_archive/fixed_bugs/BUG-359-attention-same-millisecond-stream-items-collapse.md)（已修 `0ab2f43d`） | 无 id 条目用毫秒时间当身份；`mergeAttention` 流内误去重 | `AttentionEventLike.seq` → `eventKey`；`attentionItemKey` 优先 eventKey；merge 只跨源去重；AttentionTab key 同步 | 5 |
| **6 客户端异步** | [355](../_archive/fixed_bugs/BUG-355-cultivation-data-stale-feedback-abort-problem-and-load-race.md)（已修 `ebe92e7c`） | 切换会话缺态复位；中止后写 problem；并发 `load()` 无代次 | `setFeedback(null)`；中止判定先于 state 写入；单调 `loadSeq` 丢弃过期结果；happy-dom 三场景 | 6 |
| **7 诊断 schema** | [352](../_archive/fixed_bugs/BUG-352-session-diagnose-reads-flat-team-member-shape.md)（已修 `8b5a92c8`） | 诊断器读想象扁平形状，夹具同款（BUG-030 同族） | 解包 `data.member.{phase,name,id,error}`，扁平仅退化兼容；夹具换真实 v2；`tests/session` 红→绿 | 7 |

**终点**：9 张全部带红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note（含 356/357/359 独立只读盲审）；`verify` / `test` / `typecheck` / `lint` / `dup` / `coverage-ratchet` 与 client 真加载冒烟全绿并 `push`。批次外新卡（若并发出现）不动。

## 2026-11-23 修复交接（质量防线与探查批次：BUG-333..350）」

## 2026-11-23 修复交接（质量防线与探查批次：BUG-333..350）

**用户指令（2026-11-23）**：批准批次计划并启动 `/goal` 推进（「按已批准的 BUG-333..350 批次计划（顺位 1→6：342 → 341 → 345/346/344/343/349 → 348/350/335 → 333+334+336+337/338 → 347/339 → 340）逐单元执行……并落 1 篇批次伞形 Note」）。

| 组 / 顺位 | 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 P1 安全与冷启动** | [342](../_archive/fixed_bugs/BUG-342-handbook-override-follows-symlinks-and-crashes-on-dir.md)（已修 `4ee3c49c`），[341](../_archive/fixed_bugs/BUG-341-cold-boot-company-identity-skipped-and-quoted-empty-product-name.md)（已修 `1b48e829`） | `342` 读可写 override 绕过 `readCompanyFile`；`341` 冷启动漏订 `sessions.list` 且未复用 `yamlScalar` | `342` 改走 `readCompanyFile` + warn 降级；`341` 订阅 `sessions.list` + `yamlScalar` 解引号（记入批次伞形 Note） | 1 |
| **2 Host 独立修复** | [345](../_archive/fixed_bugs/BUG-345-lease-reentrant-release-leaks-heartbeat-interval.md)（已修 `40a751cc`），[346](../_archive/fixed_bugs/BUG-346-presented-ledger-concurrent-write-lost-update.md)（已修 `bbb13b8d`），[344](../_archive/fixed_bugs/BUG-344-subagent-retry-reports-zero-attempts-when-second-start-aborts.md)（已修 `4a6f464e`），[343](../_archive/fixed_bugs/BUG-343-req-command-delivery-mode-bypasses-safe-content-id.md)（已修 `2c760f7a`），[349](../_archive/fixed_bugs/BUG-349-cultivation-revoke-overwrites-already-revoked-records.md)（已修 `011e15bf`） | 各自独立；`343`/`349` 先于 `338` 收口同文件校验/过滤口径 | 抽共享 `releaseLease` / 串行写队列+UUID tmp / `childIds.length` / `isSafeContentId` / `isActiveAdoptedRecord`（各自 `commit <sha>`） | 2 |
| **3 Client 生命周期与边界** | [348](../_archive/fixed_bugs/BUG-348-cultivation-chat-panel-creates-orphan-session-after-unmount.md)（已修 `b28716fc`），[350](../_archive/fixed_bugs/BUG-350-cultivation-compose-stale-target-role-across-session-switch.md)（已修 `b46caa24`），[335](../_archive/fixed_bugs/BUG-335-cultivation-invalid-decided-at-nan.md)（已修 `51e38f8b`） | 各自独立；`335` 紧邻 `334` 同改培养看板与 `timeParts` | 异步恢复 `cancelled` 守卫 / 会话+视角 `key` / `Number.isFinite` 回退（各自 `commit <sha>`） | 3 |
| **4 表达层双语闭环** | [333](../_archive/fixed_bugs/BUG-333-team-tool-card-deps-chinese-in-en.md)（已修 `a02b996a`） + [334](../_archive/fixed_bugs/BUG-334-cultivation-record-problems-i18n-and-unrendered-context.md)（已修 `dd019422`） + [336](../_archive/fixed_bugs/BUG-336-presence-message-activity-chinese-in-en.md)（已修 `d3386c23`） + [337](../_archive/fixed_bugs/BUG-337-delegation-flow-missing-tag-not-localized.md)（已修 `e88459fa`），[338](../_archive/fixed_bugs/BUG-338-host-commands-and-cultivation-source-bilingual-gaps.md)（已修 `fc963758`） | `client`/`lib`/`host` 字典与结构化 token 缺口（须先清存量再收紧顺位 6 R2） | 补齐 token/字典与 `contextProblem` 渲染；其余 host 命令接 `CompanyLanguageState` + `blockedCompanyTextPair`（记入批次伞形 Note） | 4 |
| **5 读模型契约与 TS/JS 单源** | [347](../_archive/fixed_bugs/BUG-347-tools-deliverables-catalog-empty-slug-dropped-by-client.md)（已修 `2eeee377`），[339](../_archive/fixed_bugs/BUG-339-parsers-edge-malformed-inputs-silent-fold.md)（已修 `f3c4f821`） | `tools` 未对齐 `BUG-232` 空 `slug:` 判据；四大解析器边缘坏形状静默吞错 | 对齐 `deliverableSlug` + 收紧 4 处边界校验并扩入 `parsers-fuzz`（记入批次伞形 Note） | 5 |
| **6 静态防线加固** | [340](../_archive/fixed_bugs/BUG-340-static-audit-r1-r2-bypass-gaps.md)（已修 `7c795245`） | `company-static-audit` R1/R2 6 条可绕过缝隙 | 修左枝/解构/全字段/新边界类型 + 收窄 `cultivation-actions.ts` + 纳管 `src/host/**`（记入批次伞形 Note + 独立只读盲审） | 6 |

**终点**：18 张卡全部带红/绿真证据迁入 `fixed_bugs/`，1 篇批次伞形 Note（含 P5 盲审），`verify` / `test` / `typecheck` / `lint` / `dup` / `coverage:ratchet` 与 client 双语/挂载冒烟全绿并 `push`。

## 2026-11-23 修复交接（E2E 第六轮：BUG-325..332）

**用户指令（2026-11-23）**：「我们有新发现的bug……第一是修的次序。二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看……先出一个计划 回头要靠 setup goal 来修。」——本句即本轮授权（材料性：八张都改 client 读面/呈现面/公开文案，326 触及 host 元数据；留痕 = 批次 Note [2026-11-23-e2e-round6-one-boundary-object](../../notes/implemented/bug-fix/2026-11-23-e2e-round6-one-boundary-object.md)）。

**起点事实（已核）**：327 = 面板只读 `history.approvalsCapped`，当前会话 `pendingAsks(...).capped` 被丢；328 = 空态压制只认三个边界，漏 `candidates.capped`/`window`/`workspaceUnknown`；330 = question 已并入 waiting，字段仍叫 `approvalsCapped`、四条文案仍只写「审批」；325 = 问询活体 id 是 `question:<ms>:<seq>`（312）、历史是 `callId`（319），`mergeAttention` 按 id 去重 → 同一条两行；332 = `records.length >= 800` 当截断，恰好一页误报；331 = 多问题只读 `questions[0]`；326 = 命令 description/hint、`writeBlocked` 文案、`UnsafeCultivationPathError`/`CompanyWriteBlockedError` 的 message 仍中文；329 = en 面板四处列表用中文顿号「、」。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 序 |
|---|---|---|---|---|
| **S 一条管线一个边界对象** | [327](../_archive/fixed_bugs/BUG-327-attention-current-approval-cap-still-silent.md) + [328](../_archive/fixed_bugs/BUG-328-attention-empty-state-ignores-boundaries.md) + [330](../_archive/fixed_bugs/BUG-330-attention-question-copy-and-cap-still-approval-only.md) | 边界值分成三个变量、各自被部分消费 | `AttentionBoundaries` 单一对象（events/candidates/asksCapped/window/failed/workspace），一处算、一处渲染、一处决定空态；字段与文案统一到「等你处理/asks」 | 1 |
| **I 身份跨源一致** | [325](../_archive/fixed_bugs/BUG-325-attention-question-live-history-id-mismatch.md) | 两套 id 各自正确、拼起来错 | `mergeAttention` 增**跨源**去重（live↔history 问询按内容），源内仍按 id（保 312） | 2 |
| **B 启发式可证伪** | [332](../_archive/fixed_bugs/BUG-332-attention-exact-800-window-false-positive.md) | 用「拿满一页」猜「还有更早」 | `hasMore` 优先；退化时多取一条（limit+1），绝不用 `>= limit` | 3 |
| **功能缺口** | [331](../_archive/fixed_bugs/BUG-331-attention-multi-question-request-only-first.md) | 多问题请求只取第一个 | 一条条目 + 「共 N 个问题」，`detail` 放全部问题；活体与历史同源 | 4 |
| **E 表达层（元数据/标点）** | [326](../_archive/fixed_bugs/BUG-326-cultivation-command-description-inner-errors-chinese.md)，[329](../_archive/fixed_bugs/BUG-329-cultivation-en-list-delimiters-chinese.md) | i18n 只做了句子，没做元数据与分隔符 | 命令 description/hint、两类错误 message 走 `t`；四处列表分隔符按 locale | 5 → 6 |

**次序 = 327+328+330 → 325 → 332 → 331 → 326 → 329**：前四张同文件同状态，一次收；326/329 是独立的表达层收口。

**证据口径**：每卡红→绿同一条可执行命令；先落代码提交拿 sha → 翻 `修复已落地` / 写 `## 修复证据` / 归档。**验收标准升级**：注意力卡必须跑**边界组合矩阵**（6 个边界 × 空/有项），断言提示行出现且空态被压住；字段名必须与内容一致（并入 question 后不许再叫 `approvals*`）；启发式不许猜「还有更多」。真页面证据过构建指纹；`coverage:ratchet` 只升不降（双语别复制分支）；**只 `git add <paths>`**；`push` 前先 `source tools/dev/env.sh`。

**终点** = 8 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡四行证据与 `审查：` 齐；五连 + `coverage:ratchet` 绿；`client-load`/`ui-scene --isolated` 真绿（带指纹）；一篇批次 Note 记 S/I/B/E 与元层（上轮把「报出边界」当目标，真正目标是「所有边界进同一个状态、名字与内容一致」）。

**收口（2026-11-23）**：8 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，每卡 `审查：` + 四行证据齐。
证据提交 = `fa7a7a8c`（327+328+330）/ `0b3b6428`（325+331+332）/ `6964b619`（326）/ `2e65049c`（329）。
判据落地：**边界组合矩阵**（六档 × 空/有项）、**跨源身份去重**（live↔history 内容、源内 id）、
**窗口只看 `hasMore`**、**分隔符与命令元数据 i18n**。
收尾：`test` 2604 · `verify` ALL PASS · `coverage-ratchet` PASS（211 文件）。

## 2026-11-22 修复交接（E2E 第五轮：BUG-316..324）

**用户指令（2026-11-22）**：「我们有新发现的bug……第一是修的次序。二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看……先出一个计划 回头要靠 setup goal 来修。」——本句即本轮授权（材料性：九张都改 client 读面/呈现面/公开文案，316 触及 host 结果面；留痕 = 批次 Note [2026-11-23-e2e-round5-boundary-pipeline-asks](../../notes/archived/bug-fix/2026-11-23-e2e-round5-boundary-pipeline-asks.md)）。

**起点事实（已核）**：317 = `AttentionTab` 只留最近 `MAX_EVENTS=1000` 条当前会话事件，旧 `approval/asked` 被截、空态仍说「没有等你的事」；318 = 候选 `slice(0, HISTORY_SCAN_CAP=20)` 无边界提示；320 = `STREAM_ITEM_CAP=5` 把第 6 条挂起审批静默截掉；319 = `pendingApprovals` 只重建审批，question 只靠活体登记，刷新即丢；323 = `currentCwd === undefined` 时 filter 把「未知」当匹配，跨工作区会话全部被扫；321 = `readRecordHead` 只读 60 行，合法长 frontmatter 记录被判坏；322 = journal `readHead` 240 字窗口吞掉标题；324 = catalog 的 `root`/`ledgered`/`presented` 形状坏被静默归一；316 = `/cultivation` 回执/错误串全中文。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 序 |
|---|---|---|---|---|
| **O 过滤器 fail-closed** | [323](../_archive/fixed_bugs/BUG-323-attention-history-cross-workspace-leak.md) | 未知输入被当成「都匹配」（唯一「多」方向） | cwd 未解析 ⇒ **不扫**（候选 0）+ 面板「工作区未就绪，暂不跨会话」 | 1 |
| **D‴ 边界沿管线传递** | [317](../_archive/fixed_bugs/BUG-317-attention-current-session-1000-cap-silent.md) + [318](../_archive/fixed_bugs/BUG-318-attention-history-candidate-cap-silent.md) + [320](../_archive/fixed_bugs/BUG-320-attention-approval-cap-five-silent.md)，[321](../_archive/fixed_bugs/BUG-321-cultivation-record-head-60-lines-false-broken.md) + [322](../_archive/fixed_bugs/BUG-322-cultivation-journal-head-240-title-fallback.md)，[324](../_archive/fixed_bugs/BUG-324-deliverables-catalog-field-shape-silent.md) | 边界在每一层被重新丢掉 | 注意力管线带 `{ eventsTruncated, candidates, approvalsCapped }` 一路到面板；读面窗口不得当格式判据；catalog 字段形状进 `skipped`/`fieldProblems` | 2 → 5 |
| **F‴ 重建面覆盖全部类型** | [319](../_archive/fixed_bugs/BUG-319-attention-questions-not-rebuilt-after-reload.md) | 只重建审批，问询只靠活体 | `pendingApprovals` → `pendingAsks`（asked/answered 配对，两种类型共用） | 3 |
| **H″ 宿主文案可翻译** | [316](../_archive/fixed_bugs/BUG-316-cultivation-host-command-texts-not-localized.md) | host 回执是中文串 | host 返回结构化结果或 client 对已知 kind 做 typed 映射 + 原文兜底（不伪造翻译） | 6 |

**次序 = 323 → 317+318+320 → 319 → 321+322 → 324 → 316**：323 是唯一越界方向先止血；三个注意力上限同管线一次改完；319 紧接同文件；321/322 同文件；324 单文件；316 跨面最贵。

**证据口径**：每卡红→绿同一条可执行命令；先落代码提交拿 sha → 翻 `修复已落地` / 写 `## 修复证据` / 归档。**修类不修卡**：每卡多跑同类组合（317/318/320 的边界 / 边界+1；321 的 59/60/61 行；322 的 239/240/241 字）。真页面证据过构建指纹。`coverage:ratchet` 只升不降。**只 `git add <paths>`**。`push` 前先 `source tools/dev/env.sh`。

**终点** = 9 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡四行证据与 `审查：` 齐；五连 + `coverage:ratchet` 绿；`client-load`/`ui-scene --isolated` 真绿（带指纹）；一篇批次 Note 记 D‴/F‴/O/H″ 与元层（边界一旦在某一层被丢掉，下游就只能靠猜），并落地三条判据：边界汇总类型、fail-closed 过滤器、问询重建。

**收口（2026-11-23）**：9 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，每卡 `审查：` + 四行证据齐。
证据提交 = `1d563e89`（323）/ `ceb575dd`（317+318+320）/ `86408cc2`（319）/ `bdda0759`（321+322）/ `0802185b`（324）/ `4f1ad457`（316）。
判据落地：**边界汇总**（事件窗 / 候选 capped / 审批流 capped 一路到面板 + 压住空态）、
**fail-closed 过滤器**（cwd 未知 ⇒ 候选 0）、**问询重建**（tool/call ↔ tool/result 配对）。
收尾：`test` 2574 · `verify` ALL PASS · `coverage-ratchet` PASS（210 文件）。

## 2026-11-22 修复交接（E2E 第四轮：BUG-307..315）

**用户指令（2026-11-22）**：「我们有新发现的bug……第一是修的次序。二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看……先出一个计划 回头要靠 setup goal 来修。」——本句即本轮授权（材料性：九张都改 client 读面/呈现面/公开文案/布局；留痕 = 批次 Note [2026-11-22-e2e-round4-parse-boundary-declaration-identity](../../notes/archived/bug-fix/2026-11-22-e2e-round4-parse-boundary-declaration-identity.md)）。

**起点事实（已核）**：307 = 我 306 的回归（两个子列表各折 5 条、`capControl` 的 total 用两者之和：4+4 全显示还挂「显示全部（共 8 条）」）；309 = self-rejected 记录同时进 `processedForViewer` 与 `mine`；310 = 成品索引坏 entry 静默丢；311 = 台账表头 typo 走「零行」不报错；312 = question 活体无 id、`attentionItemKey` 回落摘要（299 的兜底缺陷）；313 = options 字段类型坏被说成「没有可选项」；314 = startup.json 字段类型坏折成「全自动」（诊断器只查 `v`）；315 = 768px 下 board 210.16 < `BOARD_MIN` 380、chat 176.84 < `CHAT_MIN` 280；308 = 对话面板 en 出整段中文、zh 出裸 `session:`。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 序 |
|---|---|---|---|---|
| **I′ 声明约束必须强制执行** | [307](../_archive/fixed_bugs/BUG-307-cultivation-mine-cap-control-combined.md) + [309](../_archive/fixed_bugs/BUG-309-cultivation-self-record-listed-twice.md)，[315](../_archive/fixed_bugs/BUG-315-cultivation-full-view-min-widths-ignored.md) | 声明了常量/上限，消费点按另一种算法（或根本不消费） | 307：控件 total 改成「两个子列表实际隐藏数」；309：按身份去重只留一行；315：`BOARD_MIN`/`CHAT_MIN` 成为 CSS 与测量的唯一来源 | 1 → 6 |
| **D″ 解析层必须报 skipped** | [310](../_archive/fixed_bugs/BUG-310-deliverables-index-silent-entry-drop.md) + [311](../_archive/fixed_bugs/BUG-311-ledger-header-mismatch-silent-empty.md) | 解析只返回成功项，失败形态换了就不说话 | 共用 `{ parsed, skipped }`；成品坏 entry、台账坏表头各出「跳过了 N 条（原因）」 | 2 |
| **E′ 配置诊断到字段级** | [313](../_archive/fixed_bugs/BUG-313-startup-options-bad-shape-silent-empty.md) + [314](../_archive/fixed_bugs/BUG-314-startup-settings-bad-shape-silent-auto.md) | 诊断器只查 `v`，字段类型坏折成空/auto | `parseStartup*State` 报 field-problem（字段名 + 期望类型），面板说「字段 X 类型不对」 | 3 |
| **H′ i18n 判据扩面** | [308](../_archive/fixed_bugs/BUG-308-cultivation-chat-panel-i18n-leaks.md) | 对话面板文案没进 typed 字典（双向漏） | en 无 CJK、zh 无裸 `session:`；判据从培养面板扩到该面板 | 4 |
| **F″ 身份不许回落内容** | [312](../_archive/fixed_bugs/BUG-312-attention-question-duplicate-key.md) | 问询活体无 id，key 回落摘要 | 登记时合成 id（session + 时间戳 + 序号）；`attentionItemKey` 不再用摘要兜底 | 5 |

**次序 = 307+309 → 310+311 → 313+314 → 308 → 312 → 315**：同一块的先一起改（307+309 同组件）；解析层与配置层各是同族两卡；i18n 必须在 301/306 那类文案改动之后；312 是 299 的 refinement；315 要真浏览器测量，独立收尾。

**证据口径**：每卡红→绿同一条可执行命令；先落代码提交拿 sha → 翻 `修复已落地` / 写 `## 修复证据` / 归档。**修类不修卡**：每卡验收必须多跑同类组合（307 的 4+4 / 5+0 / 6+1；312 的同文两条 / 不同文两条；313/314 的数组/对象/数字）。真页面证据必须过构建指纹（`node tools/dev/build-client.mjs`）。`coverage:ratchet` 只升不降。**只 `git add <paths>`**。`push` 前先 `source tools/dev/env.sh`。

**终点** = 9 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡四行证据与 `审查：` 齐；五连 + `coverage:ratchet` 绿；`client-load`/`ui-scene --isolated` 真绿（带指纹）；一篇批次 Note 记 D″/I′/F″/H′/E′ 与元层（七张是「取了子集/声明了东西/兜了个底但没人说出来或执行」），并落地三条判据：解析器必须报 `skipped`、布局下限三档测量、en 渲染无 CJK 扩到对话面板。

**收口（2026-11-22）**：9 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，每卡 `审查：` + 四行证据齐。
证据提交 = `1fcd9497`（307+309）/ `272fd450`（310+311）/ `c94655f1`（313+314）/ `4fce3944`（308）/ `0025679b`（312）/ `170be97a`（315）。
判据落地：解析层必须报 `skipped`（310/311）、`LIST_CAPS` 每键必须有消费点、en 渲染无 CJK 扩到对话面板（308）、
布局下限三档（`splitLayout` 单测 + 真 Chromium 量真规则；整页测量列未覆盖轴）。
收尾：`test` 2548 · `verify` ALL PASS · `coverage-ratchet` PASS（210 文件）。

## 2026-11-22 修复交接（E2E 第三轮：BUG-301..306）

**用户指令（2026-11-22）**：「我们有新发现的bug……第一是修的次序。二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看……先出一个计划 回头要靠 setup goal 来修。」——本句即本轮授权（材料性：六张都改 client 读面/呈现面/公开文案；留痕 = 批次 Note [2026-11-22-e2e-round3-boundary-language-declaration](../../notes/archived/bug-fix/2026-11-22-e2e-round3-boundary-language-declaration.md)）。

**起点事实（已核）**：303 = `parseMotionLedger` 在 `cells.length !== HEADER.length` 时静默 `continue`（`lib/accounting/ledger.ts:46`）；304 = `readSessionEvents` 只取游标处一页 `maxMessages=800`，更早的挂起审批看不见；305 = `readPendingAcrossSessions` 把每个会话失败 `catch` 成 `[]`，全部失败仍返回空数组；306 = `LIST_CAPS.mine=5` 声明了、`capList`/`capControl` 支持，但 `CultivationMine` 从不调用；301 = 策略 wiki 输入非受控，重置后仍显示旧值、blur 会把旧值写回；302 = `timeLabel` 与 `listDir` 只写中文，en 界面出现「刚刚 / 7 小时前 / 列目录被拒（…）」。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 序 |
|---|---|---|---|---|
| **D′ 取子集必须报边界** | [304](../_archive/fixed_bugs/BUG-304-attention-history-window-misses-old-approvals.md) + [305](../_archive/fixed_bugs/BUG-305-attention-history-all-read-fail-silent-empty.md)，[303](../_archive/fixed_bugs/BUG-303-ledger-malformed-rows-silent-drop.md) | 读/解析只返回子集，不返回「这是子集」 | `readPendingAcrossSessions` → `{ items, scanned, failed, windowTruncated }`（窗口保留 800，面板说「只扫了最近 800 条」；单会话失败降级、全失败报错行）；`parseMotionLedger` → `{ rows, badRows }`（坏行带行号），面板说「跳过 N 行」 | 1 → 2 |
| **H 表达层 helper 结构化** | [302](../_archive/fixed_bugs/BUG-302-english-ui-chinese-time-and-reason.md) | 共享 helper 只写中文，被所有语言共用 | `timeLabel`/`decidedAtLabel` 产出结构化值、`listDir` 失败原因给结构化 kind，翻译在调用方 typed 字典做（lib 不反向依赖 client 字典）；判据 = en 渲染无 CJK | 3 |
| **I 声明必须有唯一消费点** | [306](../_archive/fixed_bugs/BUG-306-cultivation-mine-list-cap-dead.md) | 配置声明了但渲染面从不调用 | `CultivationMine` 接 `capList('mine')` + `capControl`；判据 = 6 条时出现展开控件 | 5 |
| **J 受控输入** | [301](../_archive/fixed_bugs/BUG-301-strategy-wiki-input-stale-after-reset.md) | 值来自 store 却用非受控输入：重置不刷新、blur 回写 | wiki 输入改受控（store 是唯一真相），spec 覆盖「reset 后 blur 不写回」 | 4 |

**次序 = 304+305 → 303 → 302 → 301 → 306**：304/305 同文件同契约一次改完（危害最高：审批被藏）；303 同族解析层紧随；302 宽而浅且必须在 301/306 之前（否则 en 真页面要重复核对）；301 会写回错误数据（高于 306 的排版）；306 纯渲染接线最后收。

**证据口径**：每卡红→绿同一条可执行命令；先落代码提交拿 sha → 翻 `修复已落地` / 写 `## 修复证据` / 归档。真页面证据必须过构建指纹（`node tools/dev/build-client.mjs`）。`coverage:ratchet` 只升不降（新分支同 diff 带断言，别用 `??` 造死分支）。**只 `git add <paths>`，永不 `git add -A`**。`push` 前先 `source tools/dev/env.sh`。

**终点** = 6 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡四行证据与 `审查：` 齐；五连 + `coverage:ratchet` 绿；`client-load`/`ui-scene --isolated` 真绿（带指纹）；一篇批次 Note 记 D′/H/I/J 与元层（4/6 是「取子集或声明了东西但没人把它说出来」），并落地两条判据：en 渲染无 CJK、`LIST_CAPS` 每个键必须被渲染路径引用。

**收口（2026-11-22）**：6 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，每卡 `审查：` + 四行证据齐。
证据提交 = `51747ad0`（304+305）/ `1a2a0eb7`（303）/ `2899fd4`… → `c2899fd4`（302）/ `40be5b63`（301）/ `dff4e34b`（306）。
两条新判据落地：**en 渲染无 CJK**（`cultivation-board.spec.ts` 两条）、**`LIST_CAPS` 每个键必须有消费点**
（`tests/client/cultivation/cultivation-data.spec.ts`，红证 = 删 `capControl('mine'` 那行）。
收尾：`test` 2520 · `verify` ALL PASS · `coverage-ratchet` PASS（210 文件）· `client-load` / `ui-scene --isolated --expected` 真绿（指纹 3c38f472）。

## 2026-11-22 修复交接（E2E 第二轮：BUG-297/298/299/300）

**用户指令（2026-11-22）**：「我们有新发现的bug……第一是修的次序。二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看……先出一个计划 回头要靠 setup goal 来修。」——本句即本轮授权（材料性：四张都改 client 读面/呈现面与公开文案；留痕 = 批次 Note [2026-11-22-e2e-round2-read-state-identity](../../notes/archived/bug-fix/2026-11-22-e2e-round2-read-state-identity.md)）。

**起点事实（已核）**：298 = `readWorkspaceText` 丢弃 vendor 的 `eof`、返回裸 string/null，三处消费方各自猜「读完没」→ 300 行台账显示 236 场、2050 行记录显示 1989 行且 `bodyTruncated` 被写 false、2087 行合法索引报「形状不符」；297 = `loadStartup` 用宽松解析丢弃诊断（`parseStartupSettingsState` 带 `problem` 却全仓 client 未调用），坏 JSON/目录都静默回显 auto；299 = `AttentionItem` 无 id、`mergeAttention` 按 `kind+jumpTo+what`（160 字摘要）去重会吞掉同摘要的不同审批，且 `live.map` 丢了 `detail`（**上一轮 295 引入/放大的回归**）；300 = 培养采纳/拒绝时间直出 ISO。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 序 |
|---|---|---|---|---|
| **D 读面契约** | [298](../_archive/fixed_bugs/BUG-298-fixed-read-limits-silent-truncation.md) → [297](../_archive/fixed_bugs/BUG-297-strategy-read-failure-silently-auto.md) | 读取只带回内容、不带状态（`eof`/失败原因），每个消费方自己猜 | `readWorkspaceText` 返回结果态 `{ text, eof, problem }`；消费方显式声明策略：台账「只读了前 N 行」、记录 `bodyTruncated = !eof`、索引「超出上限 ≠ 形状不符」；297 用同一契约区分「缺失 = 合法 auto / 损坏 / 不可读」 | 1 → 2 |
| **E 静默回退** | （297 见上） | 坏配置折成合法 auto | 接上已有的 `parseStartupSettingsState` + `StartupFace.settingsProblem` + 面板错误行 zh/en | 2 |
| **F 身份键** | [299](../_archive/fixed_bugs/BUG-299-attention-dedupe-by-summary-drops-distinct-approvals.md) | 去重键选了摘要而非稳定身份 | `AttentionItem.id` + 按 `id+kind+jumpTo` 去重 + 列表 key 用 id + `detail` 透传；无 id 回落 `kind+jumpTo+time+seq`，**绝不回落摘要** | 3 |
| **G 人话面** | [300](../_archive/fixed_bugs/BUG-300-cultivation-decided-at-raw-iso.md) | 机器时间直出人话面 | `decidedAt` 走 `timeLabel`，ISO 放 `title`，解析失败回落原值 | 4 |

**次序 = 298 → 297 → 299 → 300**：298 定义读面契约，297 直接吃它（否则读失败判定要写两遍）；299 独立但属「静默丢事实」，且是上轮回归，单独一提交补身份键；300 纯文案收尾。

**证据口径**：每卡红→绿同一条可执行命令；先落代码提交拿 sha → 翻 `修复已落地` / 写 `## 修复证据` / 归档。真页面证据必须过构建指纹（`node tools/dev/build-client.mjs`，车道会自拦 stale）。`coverage:ratchet` 只升不降（新分支同 diff 带断言，别用 `??` 造死分支）。**只 `git add <paths>`，永不 `git add -A`**（共享工作区有并行 agent）。`push` 前先 `source tools/dev/env.sh`。

**终点** = 4 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡四行证据与 `审查：` 齐；五连 + `coverage:ratchet` 绿；`client-load`/`ui-scene --isolated` 真绿（带指纹）；一篇批次 Note 记 D/E/F/G 与元层教训（读面必须自带状态：291 空≠不可达 → 294 四态 → 298 截断≠完整）。

**收口（2026-11-22）**：4 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，每卡 `审查：` + 四行证据齐。
证据提交 = `cb15f92c`（298）/ `b144371c`（297）/ `f996ac03`（299）/ `d27c508a`（300），
另 `b9bc8792` 把 297 的「缺失 vs 不可读」收窄成存在性探针（金样复核发现的第一版假错误行）。
三族机制与输掉的方案 = 上面的批次 Note。收尾：`test` 2504 · `verify` ALL PASS ·
`coverage-ratchet` PASS（210 文件）· `client-load` / `ui-scene --isolated --expected` 真绿（指纹 abe19fce）。

## 2026-11-22 修复交接（E2E 设计轮遗留：BUG-293/294/295/296）

**用户指令（2026-11-21/22）**：「我们有新发现的bug……第一是修的次序。二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看……是个漫长的计划，所以先出一个计划 回头要靠 setup goal 来修。」——本句即本轮授权（材料性：293/294/295 改 client 公开行为与文案、296 改真页面车道判据；留痕 = 批次 Note [2026-11-22-e2e-round-byte-freshness-state-matrix-summary](../../notes/archived/bug-fix/2026-11-22-e2e-round-byte-freshness-state-matrix-summary.md)）。

**起点事实（已核，勿再猜）**：293 = `28b19a52` 把 `CommandScopeHint` 注册体的 `list` 写成 `undefined as never`（`CommandScopeHint.tsx:72`）——单测 4/4 绿、真页面每次加载 `slot entry crashed`；296 = 真页面车道只查 `lib/client.js` 存在、不查新鲜，昨日那两条「真绿」跑在 22:05 的旧产物上（重建后 `ui-scene --isolated` EXIT=1）；294 = BUG-291 的三态漏了「有记录但无待办」；295 = 待办把整段 `reason` 当摘要（既有面，被跨会话聚合放大）。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 序 |
|---|---|---|---|---|
| **A 字节新鲜度** | [296](../_archive/fixed_bugs/BUG-296-real-page-lanes-stale-client-bundle.md) → [293](../_archive/fixed_bugs/BUG-293-command-scope-hint-slot-crash.md) | 判据跑在旧字节上 ⇒ 假绿；293 正是被它藏住的那个回归 | 296：构建指纹（复用 `devBuildFingerprint` 口径）写 `lib/.build-fingerprint`，三条真页面入口启动前比对、不一致 fail-loud；293：把 `scoped.sessions.list` 真实传入注册体，判据改为「渲染真实 inject 产物」 | 1 → 2 |
| **B 状态空间没穷举** | [294](../_archive/fixed_bugs/BUG-294-cultivation-no-pending-lies-about-empty-workspace.md) | 空态三元链只覆盖两态 | 四态矩阵：`records === null` 加载 ／ `recordsProblem` 不可达 ／ `records.length === 0` 目录空 ／ 有记录但 `needsDecision` 空；新文案 zh+en | 3 |
| **C 摘要边界** | [295](../_archive/fixed_bugs/BUG-295-attention-item-unbounded-approval-reason.md) | 外部长文本（模型写的 `reason`）直接进摘要字段 | `summary`（限长）+ `detail`（全文）分家；活体与历史**同源截断**；去重键用截断值；列表钳制 + 全文可读（照 `LedgerSummary`） | 4 |

**次序 = 296 → 293 → 294 → 295**：296 是「判据的判据」，不先修它，其余三张的「已修」都可能再跑在旧字节上；293 是用户可见崩溃、也是 BUG-290 那半条交付的前提；294 是「说假话」（重于 295 的可读性）；295 要动去重键，单独收。

**证据口径**：每卡红→绿同一条可执行命令；先落代码提交拿 sha → 翻 `修复已落地` / 写 `## 修复证据` / 归档。**真页面证据必须带产物新鲜度**：296 落地前贴 `stat packages/company-pack/lib/client.js` 与 `git log -1 -- packages/company-pack/src/client`，落地后由指纹自动拦。`coverage:ratchet` 只升不降（新增面必须带判据）；`push` 前先 `source tools/dev/env.sh`（pre-push 的 client-load 依赖 `DSH_HOME`）。

**终点** = 4 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：` 与四行证据齐；`typecheck`/`test`/`verify`/`lint`/`dup` + `coverage:ratchet` 绿；`client-load` 与 `ui-scene --isolated` 真绿且产物新鲜；一篇批次 Note 记 A/B/C 三族与元层教训（「绿的证据形状」）。

**收口（2026-11-22）**：4 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，每卡 `审查：` + 四行证据齐。
证据提交 = `4308138d`（296）/ `e3588ecc`（293）/ `81b7f82a`（294+295）。三族机制与输掉的方案 = 上面的批次 Note。
`test` 2456 · `verify` ALL PASS · `coverage-ratchet` PASS（208 文件）· `ui-scene --isolated --expected` 金样一致。

## 2026-11-21 修复交接（e2e 验收遗留：BUG-286/288/290/291）」= 组 A–D、顺序 286 → 一次实起三诊断 → 291 → 290 → 288。

**本轮已修并迁出**：BUG-292（待办空态声明作用域：本会话的挂起项都在这里；跨会话聚合需宿主查询面，记在卡与 Note 里）、BUG-288 → 已结（反证，见上）、BUG-290（会话未开始时 composer 旁给「命令要等会话开始」提示 + tooltip，会话开始即消失；vendor 的静默丢弃记上游提案）、BUG-291（培养页点名 workspace + 空/不可达/读取中三态；两盘对照 + `vitest run tests/client/cultivation/cultivation-board.spec.ts` 4/24 红 → 24/24 绿）、BUG-286（`deliverables-check` 认两个根 + present 前缀归一 → 真盘 assessed:true；`vitest run tests/tools/deliverables-audit.spec.ts` 4/45 红 → 45/45 绿）、BUG-289（human-loop 判据停留在 v3 前的 journal 路径 → 改用 `.dsh-company/kb/<role>/journal`；同命令 12/12 绿）、BUG-287（探针/车道写死英文可访问名 → 14 文件双语正则；attention-e2e 由卡搜索框推进到门A PASS）、BUG-283（dev wrapper `--home` 缺失目录无诊断）、BUG-284（wrapper 不转发信号 ⇒ 孤儿持 writer lease）、BUG-285（upgrade 守卫冻结已废止身份语义）——见 [fixed_bugs](../_archive/fixed_bugs/README.md)。

**上一轮收口**：C17 20 张（BUG-263..282）已于 2026-11-19 修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)，见下方「## 2026-11-19 修复交接（根因组 A–G：BUG-263..282）」的收口行。C16 20 张（BUG-243..262）已于 2026-11-18 修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；BUG-212 挂起在 [suspended_bugs](../_archive/suspended_bugs/BUG-212-pre-push-and-release-tail-budget-overrun.md)。

**已挂起**：BUG-212（收尾验证链偏长）——docs-only 快速路径已修；pre-push 46s 是成本-only，迁 [suspended_bugs](../_archive/suspended_bugs/BUG-212-pre-push-and-release-tail-budget-overrun.md)，触发器见卡尾。

**上一轮收口**：2026-11-17 C12 归属波次探索（focus v7）的 10 张（BUG-202..211）已由 2026-11-17 用户指令授权本轮修复并全部迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；批次计划与根因组见下方「## 2026-11-17 修复交接（根因组 A–C：BUG-202..211）」。

**上一轮收口**：2026-11-16 C11 二轮（修复后的守卫面）的 10 张（BUG-192..201）已于 2026-11-16 全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；见下方「## 2026-11-16 修复交接（根因组 A–E：BUG-192..201）」。

**上一轮收口**：2026-11-15 C11 搬移副作用探索（focus v6）的 8 张（BUG-184..191）已于 2026-11-16 全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；见下方「## 2026-11-16 修复交接（根因组 A–D：BUG-184..191）」。上一轮 focus v5 的 8 张已全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)（见下方「## 2026-11-14 修复交接（根因组 A–D：BUG-176..183）」）。

**上一轮收口**（2026-11-14 focus v4）：8 张已全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)（见下方「## 2026-11-14 修复交接（根因组 A–C：BUG-168..175）」）。

**更早收口**（2026-11-14 focus v3）：8 张已全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)（见下方「## 2026-11-14 修复交接（根因组 A–D：BUG-160..167）」）。

**最早收口**（2026-11-13 focus v2）：8 张已于 2026-11-14 全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)（见下方「## 2026-11-14 修复交接」）。

## 2026-11-21 修复交接（e2e 验收遗留：BUG-286/288/290/291）

**用户指令（2026-11-21）**：「好好盘算盘算 `_backlog/bugs`，第一是修的次序，二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看，如何修复……是个漫长的计划，所以先出一个计划，回头要靠 setup goal 来修。」三个选择已定：BUG-288 = A（补历史重建）、BUG-290 = B（无会话时明确提示 + 可操作新建入口）、范围 = 4 张 + 两族合同。本句即本轮授权（材料性：288/290/291 会改 client 公开文案与空态语义；留痕 = 批次 Note（落 `notes/implemented/`，2026-11-21））。

四张不是四个补丁，是**三族的见证**：F2 静默失败（290/291）、F3 根/路径各自派生（286）、F4 只覆盖在线期的活体状态（288）。判据面近 70 张（C13–C17）未改一行产品代码，而 9 轮真产品验收立刻出 9 个缺陷——本批是产能转回产品面的第一单：先修族、再修卡。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 |
|---|---|---|---|---|
| **A 判据输入根** | [286](../_archive/fixed_bugs/BUG-286-deliverables-check-v3-layout-unusable.md) | v3 布局后「文件根」与「会话根」不再重合，脚本仍当同一个：judge 以 `deliverables/` 前缀过滤，入口又按外层 workspace 派生 `sessions/` 目录名 | 文件根自动识别 `<ws>/.dsh-company`（存在 deliverables 时），会话根仍用外层 `<ws>`；比对前归一 `.dsh-company/` 前缀；空盘/错根仍 fail-loud（exit 2） | 1 |
| **B 读面静默** | [291](../_archive/fixed_bugs/BUG-291-cultivation-records-unreadable-in-panel.md) | `list` 成功但返回空——既可能是真空目录，也可能是读到了**另一个 workspace**（`runtime/rehearsal-workspace/.dsh-company/cultivation/records` 存在但 0 文件、同盘 31 篇 journal；`company-workspace` 2 条）。**后者待一次实起取证，未证不写成事实** | 打印原始 `entries` + `result.value.path` + 实际 scope 定性；修法 = 空/不可达必须点名「哪个 workspace + 什么原因」 | 3 |
| **C 命令无反馈** | [290](../_archive/fixed_bugs/BUG-290-text-command-silent-no-op-without-session.md) | 无会话时命令结果无处可落；「client 丢结果」与「host 未挂会话」两假设未分 | B 政策：client 在无会话时给「命令需要会话」提示 + 新建入口，保留「命令是会话级」不变量 | 4 |
| **D 投影不完整** | [288](../_archive/fixed_bugs/BUG-288-attention-panel-list-missing.md) | 待办只来自本页在线期的活体 waterfall 拦截 + 内存登记处；`streamAttention` 只重放升级/present，不重建 `approval/asked`。半修后 lane 仍红 ⇒ 根因还差一层（帧内容 vs 页签 sessionId 绑定） | A 政策：补 pending 重建器并入 `mergeAttention`；空态文案保持「没有等你的事」为真 | 5 |

**次序 = A(286) → 一次实起三诊断(B/C/D) → B(291) → C(290) → D(288)**：
286 先修——它不需要实例，且是 `demo-scenes` 收场验收第 8 步（现 exit 2），不修它后面任何真验收都收不了场；顺带产出「临时 workspace + `.dsh-company/deliverables`」夹具供 291 复用。291/288/290 都要真实例 + CDP + **同一次** client bundle 重建，诊断合并到一次 bring-up，三份证据互为对照实验。修的顺序 = 291（先落「可诊断失败」约定）→ 290（复用同一约定）→ 288（唯一要真模型 + 真浏览器验收，放最后但必须真绿）。

**证据口径**：先落代码提交拿 sha → 再翻 `修复已落地` / 写 `## 修复证据` / `git mv` 归档；每卡红/绿写同一条可执行命令（286 = `vitest run tests/tools/deliverables-audit.spec.ts`；291 = `tests/client/cultivation/` 下的读面 spec；290 = 客户端无会话提交的 spec；288 另以 `node checks/lanes/attention-e2e.entry.mjs` 真绿为准，**不放宽断言**）。守卫标题带 `BUG-nnn` 须等卡已归档再补 `// 负例留证` 行。日志落 `runtime/tmp/bug-286-291/`（gitignored，不入库）。

**终点** = 4 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：` + 四行证据齐；`pnpm verify`/`test`/`typecheck`/`lint`/`dup` 绿；`deliverables-check` 真盘 assessed；一条隔离实例上「培养页说得清 records 归属 / 空白页命令有明确反馈 / 待办页刷新后仍显示已挂起审批」。两族合同（F2 可诊断失败、F4 投影完整）各落 spec + 批次 Note。

**2026-11-21 中途修订（D 组）**：BUG-288 的 lane 红已定性为**环境缺口**——本机 `sandbox-exec` 被禁，
`tools/dev/env.sh` 因此导出 `danger-full-access`，而该模式把审批策略推成 `never`，于是 `request_signoff` 的
`approval/asked` 与 `approval/decided(rejected)` 落在**同一毫秒**（会话日志原话见卡），**不存在「等人批」的挂起项**。
lane 的「批准之前断言待批」在本机不可满足；卡的处置 = 留 `调查中` + 触发句（换有围栏的机器或显式 `ask`）。
另：跨会话历史重建**不能**走 `session/follow`（未打开的会话零 history 帧，两轮实跑取证），要换 `session/page` 或宿主查询——需立项。

**2026-11-21 补（跨会话聚合落地）**：BUG-292 的 A 路线当晚落地——用 `remote.session.page`（网关按
`gateway` source 读未打开会话）重建同工作区 root 会话的挂起项，cap 20、15s 慢周期；真页面证据 =
在会话「连通性检查问候」的待办里看到另一条会话的待批项。留痕 = `notes/implemented/feature/2026-11-21-cross-session-pending-approvals.md`。

**本节是立项与交接，不是落地**：只记批次计划，未改任何系统面。

## 2026-11-17 修复交接（根因组 A–C：BUG-202..211）

**用户指令（2026-11-17）**：「_backlog/bugs 里面有最近 exploratory test 发现的 bugs，你琢磨一下，看看是否能系统性修起来。计划有了后 setup goal 逐步按 REPO 的流程来推进。」——本句即本轮授权（材料性：新增/改判据门禁、覆盖率棘轮语义、pre-push 面规则、docs 合同与 shipped 字节；留痕 = 批次 Note `notes/archived/bug-fix/2026-11-17-c12-ownership-wave-repairs.md`）。
终点 = 活跃清单清零、10 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent（独立盲审）` 与 `## 修复证据`（改动面/红/绿/提交）齐。

十张不是十个补丁，是 **三个「绿」的制造者没随搬移一起改**：oracle 的判别面、守卫的扫描面、live/shipped 声明。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A oracle / 棘轮判别面** | [202](../_archive/fixed_bugs/BUG-202-refactor-drift-title-hash-and-duplicate-mask.md) / [203](../_archive/fixed_bugs/BUG-203-coverage-ratchet-rename-resets-floor.md) / [204](../_archive/fixed_bugs/BUG-204-ledger-branches-floor-cold-only.md) | oracle 名字声称的面大于实现；改名/冷环境被当成「变好」或「无变化」 | 202：测试体 AST 指纹 + **多重集**比较（纯逻辑进 `checks/lib/refactor-drift.mjs`）；203：基线键消失 = 红，`--rename`/`--drop` 显式迁移地板；204：补无尾竖线纯测试，冷/暖同形、地板回 100 |
| **B 守卫扫描面** | [205](../_archive/fixed_bugs/BUG-205-live-pointer-faces-miss-moved-libs.md) / [206](../_archive/fixed_bugs/BUG-206-coveredby-evidence-does-not-execute.md) / [207](../_archive/fixed_bugs/BUG-207-retired-path-misses-wave-renames.md) / [208](../_archive/fixed_bugs/BUG-208-face-boundaries-computed-imports.md) | `FACES` / `RETIRED_PATH_PREFIXES` / `coveredBy` 是手写清单，未随 63 lib + 77 renames 扩面；计算型 import 不可见 | 205：FACES 纳入 `tools/lib`、`checks/lib`、`probes/lib`、`tests/support` + 每面非空；206：新增入口 import 图 spec（本地 import 目标必须存在），`probes/**` 的 coveredBy 改「真执行该 spec」的 `coverage:ratchet`；207：退役面从 git 历史自动推导近期 rename/delete（脚本注释面）+ 手工表自检；208：`face-boundaries` 读 `unresolvedImports`，五个面空集断言 |
| **C live / shipped 声明** | [209](../_archive/fixed_bugs/BUG-209-live-declarations-stale-after-split.md) / [210](../_archive/fixed_bugs/BUG-210-shipped-comments-dev-only-paths.md) / [211](../_archive/fixed_bugs/BUG-211-tools-readme-lib-purity-contradiction.md) | 手抄面表/件数随树漂；shipped 注释指不随包路径；归属纯度句与实盘矛盾 | 209：删 `tests/README.md` 手抄面表（只留唯一源链接）+ Note 去件数；210：shipped 注释加「不随包分发」限定 + shipped-comments spec + 重建 `_dist`；211：纯度句改「不直接 import/调用；进程由调用方注入，靠评审」 |

**次序 = A1(204) → A2(203) → A3(202) → B1(208) → B2(205) → B3(206) → B4(207) → C1(209/211) → C2(210)**：
A 先修「判绿的人」（覆盖率地板 → oracle）；B 先补无判据的语法形式（208），再扩清单面（205），再让 coveredBy 有执行证据（206），最后改退役登记（207，会扫全树注释）；
C 文档/发布面最后落，`_dist` 同批重建。证据口径 = 先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；每卡红/绿写同一条可执行命令；日志落 `runtime/tmp/c12-fix/`。

**收口（2026-11-17）**：10 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `eccd5f16`。
`pnpm test` 260 files / 2200 tests、`verify` ALL PASS（retired-path 自动面 ×259 文件 + 558 脚本注释）、`typecheck`/`lint`/`dup`/`smoke:fast`/`test:checks` 全绿、`coverage:ratchet` PASS（198 文件）、`release --prepare` 重打 0.11.9。
共享机制决定与输掉的方案 = [批次 Note](../../notes/archived/bug-fix/2026-11-17-c12-ownership-wave-repairs.md)。

## 2026-11-17 收尾验证链成本（BUG-212，调查中）

**用户指令（2026-11-17）**：「感觉上我们东西都修完了，准备提交, 但是在尾巴上验证的 CI 啊，过程是不是比较长啊？如果过长, 你还是需要提交一个 BUG，这里不能过长呢, 毕竟经常用啊。」——本轮只立卡不修；实测与修法建议 = [BUG-212](../_archive/suspended_bugs/BUG-212-pre-push-and-release-tail-budget-overrun.md)。

| 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|
| [212](../_archive/suspended_bugs/BUG-212-pre-push-and-release-tail-budget-overrun.md) | pre-push 六段无机械预算；release stamp 把 docs-only 的 gitSha 过期与全量 verify 绑死 | 暖树全链 ~46s（覆盖率 21.8s / verify 11.1s）；docs-only 收尾要分钟级 `--verify` | P2 |

## 2026-11-17 修复交接（C13 运行时/发布面：BUG-213..222）

**用户指令（2026-11-17）**：「_backlog/bugs 里面有最近 exploratory test 发现的 bugs，你琢磨一下，看看是否能系统性修起来。计划有了后 setup goal 逐步按 REPO 的流程来推进。」——本句即本轮授权（材料性：发布形状/manifest、shipped 文本、client 注入声明、release 管线与 docs 合同；留痕 = 批次 Note `notes/implemented/process/2026-11-17-shipped-package-boundary.md`）。BUG-212 已挂起（见 suspended_bugs）。

这十张不是十个补丁，是**发布面没有自己的构建产物**：tarball 是仓库树的子集，`files`/manifest/README/注释/client 声明各自手写，于是同一道边界在五个载体上漏水。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 发布字节** | [213](../_archive/fixed_bugs/BUG-213-tarball-ships-type-dts-majority.md) / [220](../_archive/fixed_bugs/BUG-220-sourcemap-url-missing-maps.md) | `files`/构建产物清单把 dev 字节当运行时 | 类型只 ship `exports` 可达闭包（实测 3 个 `.d.ts`，import 改 `.js`）；tsdown `sourcemap: false`，bundle 无 `sourceMappingURL` |
| **B manifest** | [214](../_archive/fixed_bugs/BUG-214-shipped-prepack-missing-scripts.md) / [219](../_archive/fixed_bugs/BUG-219-shipped-devdeps-workspace-protocol.md) | dev lifecycle/元数据原样进 tarball | tarball manifest 去 `scripts` 与 `devDependencies`（source 保留）；`prepack` 仍由仓库打包前跑 |
| **C client 声明** | [217](../_archive/fixed_bugs/BUG-217-client-inject-missing-primitives.md) / [221](../_archive/fixed_bugs/BUG-221-client-inject-over-declared.md) / [222](../_archive/fixed_bugs/BUG-222-client-react-not-declared.md) | inject/peer 手写，不是从 bundle require 派生 | `dsh.client.inject` = 实际 package row（primitives）+ 8 条有 peer 背书的组合/排序边（删除会让 company-client-composition 红）；primitives 进 peer；react/react-jsx-runtime 由 vendor `PLATFORM_MODULES` 基线提供并在 README/checker 可追溯 |
| **D shipped 文本** | [215](../_archive/fixed_bugs/BUG-215-shipped-readme-dev-links.md) / [216](../_archive/fixed_bugs/BUG-216-shipped-comments-dev-paths.md) / [218](../_archive/fixed_bugs/BUG-218-readme-pnpm-runtime-prereq.md) | README/注释按仓库树写；pnpm 被写成包运行时前置 | shipped 专用 `README.shipped.md`（包内链接/外链，不含 dev 路径）；bundle/声明注释剥离；`cordis.patch.yml`/presets 注释加「不随包」；pnpm 改成「DSH 插件安装器使用 pnpm；缺失时 DSH 打印 `dsh: pnpm was not found…`」 |
| **E 门禁** | 全组 | 发布面没有机械判据，`release --check` 只看源码指纹 | 新 `tools/release/shipped-shape.mjs`（sanitizer + checker）+ `pnpm release:shape`；`export-dist` 在替换 `_dist` 前先 sanitize 再 check；spec 用合成 fixture 锁每条判据 |

**次序 = E(先红) → A/B/C/D 实现 → 重建 `_dist` → E(绿) → 真入口**：
先让 checker 对当前旧 tarball 列出全部 10 类违规（红），再在 `export-dist` 里加 sanitize（manifest/类型/注释/README），并改 source `package.json`/tsdown/cordis/presets；重建后同一命令绿。证据口径 = 先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；每卡红/绿写同一条命令 `pnpm release:shape`（旧 tarball 红 / 新 tarball 绿），另附解包/假 module table/真入口补充。

**终点** = C13 10 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent（独立盲审）` + `## 修复证据`；`pnpm verify`/`test`/`typecheck`/`coverage:ratchet` 绿；`_dist` 重打且 `release:shape` 绿。BUG-212 已挂起（见 suspended_bugs）。

**收口（2026-11-17）**：10 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `f1629047`。
`pnpm release --prepare` ALL PASS（shipped-shape 137 entries）；`release:shape` PASS；`company-entry`/`client-load` ALL PASS；`pnpm test` 262 files / 2218 tests；`verify`/`typecheck`/`lint`/`coverage:ratchet`（200 文件）绿。
共享机制决定 = [shipped package boundary Note](../../notes/implemented/process/2026-11-17-shipped-package-boundary.md)。

## 2026-11-18 修复交接（C16 管线指纹 + 关键件闭包 + 低置信运行态：BUG-243..262）

**用户指令（2026-11-18）**：「继续新的bug……看看是否能系统性修起来。计划有了后 setup goal 逐步按REPO的流程来推进。」——本句即本轮授权（材料性：发布管线指纹、shipped 关键件/schema/YAML、dev 命令、lease/bundle/catalog/presence、content manifest；留痕 = 批次 Note `notes/archived/process/2026-11-18-pipeline-fingerprint-and-runtime-closure.md`）。BUG-212 已挂起（见 suspended_bugs）。

20 张分八组：
A 管线指纹（243）；B 关键件/JSON/YAML（244-250）；C dev 命令（251/252）；D allow-stale 结构化（253）；E lease/bundle（254-256）；F presence 未知/删除（257/258）；G catalog 空 final/symlink（259/260）；H content manifest 对账/引用（261/262）。

| 组 | 卡 | 修法（唯一事实源） |
|---|---|---|
| A 管线指纹 | 243 | release manifest 增 `pipelineFingerprint`（sanitizer/export-dist/pack-source），`release:shape` 与 sourceFingerprint 一起比 |
| B 关键件/schema | 244-250 | 从 `content/manifest.json` 新增 `inventory` 派生全部 content 件；JSON 按 delivery-rules/seed/check-rules 最小 schema；preset YAML 用 js-yaml parse |
| C dev 命令 | 251/252 | vp-eng persona 改成运行时「安装方法包」；`checkSourceShape` 扫非注释行的 `pnpm <script>`/`node tools|checks|tests`/`tools/dev/env.sh`（安装器/`pnpm plugin` 白名单） |
| D 降级 | 253 | `--allow-stale=<sha>:<reason>` 结构化，裸/任意词红，CI 禁 |
| E lease/bundle | 254-256 | lease 读失败 fail-closed；bundle createdAt ISO 往返；pack name/version 与当前 pack 对账 |
| F presence | 257/258 | 未知 status 不静默丢（保留/标 unknown）；deleted 只在无更高证据时终态，允许显式 recreate |
| G catalog | 259/260 | final 零字节 → warning/无 final；catalog.json symlink → warning + 拒绝覆盖 |
| H content manifest | 261/262 | inventory 与盘面双向对账；tiers 引用安全/存在/在 inventory 内 |

**次序 = A/B → C/D → E → F/G/H → 重打 `_dist` → 真入口**。证据 = 先代码提交 sha → 每卡 `## 修复证据`（改动面/红/绿/提交）→ 归档；A/B = `pnpm test tests/repo/release/shipped-shape.spec.ts` + `release:shape`；C/D = `pnpm verify` / CLI；E = 临时 home；F = 纯函数；G = 临时 home；H = `pnpm verify` + spec。

**终点** = 20 张全部迁 fixed_bugs、每卡盲审 + 证据；`verify`/`test`/`typecheck`/`coverage` 绿；`_dist` 重打且 `release:shape` 绿。BUG-212 已挂起（见 suspended_bugs）。

**收口（2026-11-18）**：20 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `21ff3ee7`。
`pnpm release --prepare` ALL PASS（137 entries）；`release:shape` PASS（source+pipeline）；`company-entry`/`client-load` ALL PASS；`pnpm test` 262 files / 2277 tests；`verify`/`typecheck`/`lint`/`coverage:ratchet`（200 文件）绿。
盲审 blocker（v3 pack version 变化被误判 corrupt）已修：同 name 版本变化走 upgrade 保留 id/createdAt；S1–S5 记录/处置。
共享机制决定 = [pipeline fingerprint + runtime closure Note](../../notes/archived/process/2026-11-18-pipeline-fingerprint-and-runtime-closure.md)。


## 2026-11-19 C17 门禁残余面 + 运行态边界

**用户指令（2026-11-19）**：「至少抓到 20 个再停，尤其找发虚领域」——本组 20 张已于 2026-11-19 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；证据 = [C17 卡](../_archive/settled_issues/2026-11-19-guard-residuals-and-runtime-edges.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A pipeline 文件集 | [263](../_archive/fixed_bugs/BUG-263-pipeline-install-manual.md) / [264](../_archive/fixed_bugs/BUG-264-pipeline-market-index.md) | pipeline 指纹是手写 5 条 | install-manual/market-index 变化不改指纹 | P2 ×2 |
| B inventory/清单 | [265](../_archive/fixed_bugs/BUG-265-inventory-backslash-path.md) / [266](../_archive/fixed_bugs/BUG-266-inventory-symlink-file.md) / [267](../_archive/fixed_bugs/BUG-267-manifest-version-unvalidated.md) / [273](../_archive/fixed_bugs/BUG-273-content-required-dirs.md) / [274](../_archive/fixed_bugs/BUG-274-inventory-duplicate-gate.md) | inventory 安全/完整性仍是手写 | 反斜杠/ symlink/version/目录/重复 | P2 ×5 |
| C schema/dev 命令 | [268](../_archive/fixed_bugs/BUG-268-seed-target-unsafe.md) / [269](../_archive/fixed_bugs/BUG-269-delivery-documents-refs.md) / [270](../_archive/fixed_bugs/BUG-270-check-rules-values.md) / [271](../_archive/fixed_bugs/BUG-271-dev-command-pnpm-forms.md) / [272](../_archive/fixed_bugs/BUG-272-dev-command-probes.md) | 最小 schema/命令正则只挡上一轮形状 | seed target/交付引用/规则值/pnpm 形式/probes | P2 ×5 |
| D catalog/presence/bundle | [275](../_archive/fixed_bugs/BUG-275-catalog-whitespace-final.md) / [276](../_archive/fixed_bugs/BUG-276-catalog-json-unreadable-silent.md) / [277](../_archive/fixed_bugs/BUG-277-presence-revision-gap-not-consumed.md) / [278](../_archive/fixed_bugs/BUG-278-presence-unknown-status-label.md) / [279](../_archive/fixed_bugs/BUG-279-bundle-upgrade-no-backup.md) | 修复字段/降级未到消费面 | 空白 final/索引静默/gap 未消费/升级无备份 | P2 ×5 |
| E release docs-only | [280](../_archive/fixed_bugs/BUG-280-release-docs-only-manual.md) / [281](../_archive/fixed_bugs/BUG-281-release-docs-only-rename.md) / [282](../_archive/fixed_bugs/BUG-282-release-stamp-check-asymmetry.md) | docs-only 快速路径边界 | 生成手册/rename/stamp-check 不对称 | P2 ×3 |

本组是 Round 108–109 的产出；真实 tarball/合成包/纯函数/临时 home/静态对账均已实跑或对读，未修任何产品代码。

## 2026-11-18 C16 门禁管线指纹 + 运行时发虚面

**用户指令（2026-11-18）**：「至少抓到 20 个再停，尤其找心里发虚的领域」——本组 20 张已于 2026-11-18 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；证据 = [C16 卡](../_archive/settled_issues/2026-11-18-pipeline-fingerprint-and-runtime-exploratory.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A 管线/关键件 | [243](../_archive/fixed_bugs/BUG-243-pipeline-fingerprint-sanitizer.md) / [244](../_archive/fixed_bugs/BUG-244-required-shipped-misses-generic-content.md) / [245](../_archive/fixed_bugs/BUG-245-required-shipped-misses-product-docs.md) / [246](../_archive/fixed_bugs/BUG-246-required-shipped-misses-delivery-templates.md) / [247](../_archive/fixed_bugs/BUG-247-required-shipped-misses-content-templates.md) / [248](../_archive/fixed_bugs/BUG-248-required-json-schema-only-parse.md) / [249](../_archive/fixed_bugs/BUG-249-seed-json-empty-object-passes.md) / [250](../_archive/fixed_bugs/BUG-250-preset-yaml-not-parsed.md) | 发布指纹/关键件只覆盖上一轮想到的形状 | sanitizer 不在指纹；4 类内容族漏关键件；JSON/YAML 只 parse | P2 ×8 |
| B 运行时指令/降级 | [251](../_archive/fixed_bugs/BUG-251-persona-pnpm-methods-init.md) / [252](../_archive/fixed_bugs/BUG-252-source-shape-no-dev-command-scan.md) / [253](../_archive/fixed_bugs/BUG-253-allow-stale-arbitrary-reason.md) | 文本门禁不判 dev 命令；降级理由无约束 | persona 让 operator 跑 pnpm methods:init；--allow-stale=x 可过 | P2 ×3 |
| C lease/bundle | [254](../_archive/fixed_bugs/BUG-254-lease-unreadable-lock-takeover.md) / [255](../_archive/fixed_bugs/BUG-255-bundle-created-at-invalid.md) / [256](../_archive/fixed_bugs/BUG-256-bundle-pack-mismatch.md) | fail-open / 只判存在 | 不可读 live lease 被抢占；bad createdAt/pack 仍 ok | P2 ×3 |
| D presence/catalog | [257](../_archive/fixed_bugs/BUG-257-presence-unknown-status-ignored.md) / [258](../_archive/fixed_bugs/BUG-258-presence-deleted-no-reopen.md) / [259](../_archive/fixed_bugs/BUG-259-catalog-empty-final.md) / [260](../_archive/fixed_bugs/BUG-260-catalog-json-symlink.md) | 未知/终态/空文件被折成正常 | 未知 status 丢弃；deleted 不可重开；空 final；symlink 替换 | P2 ×4 |
| E content manifest | [261](../_archive/fixed_bugs/BUG-261-content-manifest-extra-drift.md) / [262](../_archive/fixed_bugs/BUG-262-content-manifest-refs-not-checked.md) | 清单与盘面/引用无对账 | 50 vs 84；tiers 缺文件/`..` 不判 | P2 ×2 |

本组是 Round 105–107 的产出；真实 tarball/纯函数/临时 home/CLI 均已实跑，未修任何产品代码。

## 2026-11-18 修复交接（C15 门禁闭环 + 不可读/部分输入：BUG-233..242）

**用户指令（2026-11-18）**：「下一波bug来了，你也一块儿去改吧 继续下一波……看看是否能系统性修起来。计划有了后 setup goal 逐步按REPO的流程来推进。」——本句即本轮授权（材料性：shipped 关键件/组合集合、源码指纹、降级门禁、catalog 坏形状、presence 部分 wire；留痕 = 批次 Note `notes/archived/process/2026-11-18-shipped-key-closure-and-unreadable-inputs.md`）。BUG-212 已挂起（见 suspended_bugs）。

C15 十张是 C14 新判据的「再闭包」+ 三类坏输入：
A 组是 checker 只到「关键件在不在/glob 非空」；B 组是源码指纹与降级理由；C/D 是 catalog 不可读、presence 部分 wire。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A shipped 关键件/集合** | [233](../_archive/fixed_bugs/BUG-233-required-shipped-misses-runtime-content.md) / [234](../_archive/fixed_bugs/BUG-234-preset-set-completeness-unchecked.md) / [237](../_archive/fixed_bugs/BUG-237-required-shipped-empty-file.md) | REQUIRED 只列 12 条、patch 只逐个校验、存在 ≠ 非空 | `REQUIRED_SHIPPED` 扩到 templates/contracts/delivery-modes/product-types/methods/kb/state/wiki；`EXPECTED_PATCH` 12 个组合目标；关键件 trim 非空 + JSON 可解析 |
| **B 指纹/降级** | [235](../_archive/fixed_bugs/BUG-235-source-fingerprint-includes-dev-readme.md) / [236](../_archive/fixed_bugs/BUG-236-allow-stale-no-reason.md) | dev README 误入指纹；`--allow-stale` 无理由仍绿 | 从 `PACKAGE_SOURCE_FILES` 移除 dev `README.md`（保留 `README.shipped.md`）；`--allow-stale=理由` 必填，CI 禁止 |
| **C catalog 不可读** | [238](../_archive/fixed_bugs/BUG-238-catalog-unreadable-throws.md) / [239](../_archive/fixed_bugs/BUG-239-catalog-unreadable-final-silent.md) | plainFileProblem 不查可读；读点无 catch | meta/ledger 读取 try/catch → warning + 无 meta/空账本；final `accessSync(R_OK)` 失败 → warning + 无 final |
| **D presence 部分 wire** | [240](../_archive/fixed_bugs/BUG-240-team-event-reopens-in-progress.md) / [241](../_archive/fixed_bugs/BUG-241-presence-unknown-phase-diverges.md) / [242](../_archive/fixed_bugs/BUG-242-presence-message-content-missing.md) | 状态序只保护 completed；两读模型各写映射；content 假设数组 | 缺 revision 按 pending→in_progress→completed→deleted 状态序只进不退；事件板与 live 共用 `presenceStatusFromPhase`（active 显式 durable inactive）；`firstText` 接受 undefined/非数组 → `''` |

**次序 = A/B(检查器) → C/D(运行态) → 重打 `_dist` → 真入口**：
先补 checker 的声明面并让合成/真实包红→绿；再修指纹/降级；C/D 用临时 companyHome + 纯函数最小输入。证据口径 = 先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；A/B = `pnpm test tests/repo/release/shipped-shape.spec.ts` + `pnpm release:shape`；C = `pnpm test tests/host/ledger/catalog.spec.ts`；D = `pnpm test tests/lib/presence/presence-board.spec.ts`。

**终点** = C15 10 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent（独立盲审）` + `## 修复证据`；`pnpm verify`/`test`/`typecheck`/`coverage:ratchet` 绿；`_dist` 重打且 `release:shape` 绿。BUG-212 已挂起（见 suspended_bugs）。

**收口（2026-11-18）**：10 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `56e4f986`。
`pnpm release --prepare` ALL PASS（shipped-shape 137 entries）；`release:shape` PASS；`company-entry`/`client-load` ALL PASS；`pnpm test` 262 files / 2252 tests；`verify`/`typecheck`/`lint`/`coverage:ratchet`（200 文件）绿。
盲审 B1（seed 源漏收）/B2（组合目标空文件）已修；S1–S5 已记录/处置。
共享机制决定 = [shipped key closure Note](../../notes/archived/process/2026-11-18-shipped-key-closure-and-unreadable-inputs.md)。

## 2026-11-18 C15 修复后门禁的新面 + 不可读/部分输入

**用户指令（2026-11-18）**：「bug 都修好了只剩一个，再来一轮，至少 10 个，尤其找发虚领域」——本组 10 张已于 2026-11-18 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；证据 = [C15 卡](../_archive/settled_issues/2026-11-18-guard-closure-and-unreadable-inputs.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A 关键件/集合完整性 | [233](../_archive/fixed_bugs/BUG-233-required-shipped-misses-runtime-content.md) / [234](../_archive/fixed_bugs/BUG-234-preset-set-completeness-unchecked.md) / [237](../_archive/fixed_bugs/BUG-237-required-shipped-empty-file.md) | REQUIRED 列表与集合断言只覆盖上一轮想到的形状 | 缺 template 仍绿；patch 裁到 6 条仍绿；空 charter 仍绿 | P2 ×3 |
| B 指纹/降级 | [235](../_archive/fixed_bugs/BUG-235-source-fingerprint-includes-dev-readme.md) / [236](../_archive/fixed_bugs/BUG-236-allow-stale-no-reason.md) | 指纹边界与降级理由无判据 | dev README 假过期；--allow-stale 无理由仍 PASS | P2 ×2 |
| C catalog 不可读 | [238](../_archive/fixed_bugs/BUG-238-catalog-unreadable-throws.md) / [239](../_archive/fixed_bugs/BUG-239-catalog-unreadable-final-silent.md) | 可读性不在坏形状判据 | meta/ledger 抛 EACCES；final 静默 present | P2 ×2 |
| D presence 部分 wire | [240](../_archive/fixed_bugs/BUG-240-team-event-reopens-in-progress.md) / [241](../_archive/fixed_bugs/BUG-241-presence-unknown-phase-diverges.md) / [242](../_archive/fixed_bugs/BUG-242-presence-message-content-missing.md) | 类型必填当运行必填；两读模型不同映射 | in_progress 被打回；未知 phase 分叉；缺 content 抛 | P2 ×3 |

本组是 Round 103–104 的产出；真实 tarball/纯函数/临时 home 均已实跑，未修任何产品代码。

## 2026-11-18 修复交接（C14 守卫面 + 低置信运行态：BUG-223..232）

**用户指令（2026-11-18）**：「再来一波 _backlog/bugs 里面有最近 exploratory test 发现的 bugs，你琢磨一下，看看是否能系统性修起来。计划有了后 setup goal 逐步按 REPO 的流程来推进。」——本句即本轮授权（材料性：发布门禁/source shape、presence/catalog 运行态、docs 合同；留痕 = 批次 Note `notes/archived/process/2026-11-18-shipped-shape-closure-and-low-confidence-runtime.md`）。BUG-212 已挂起（见 suspended_bugs）。

十张不是十个症状，是**上一轮修复造出的新判据面** + **四个低置信运行态**：
A 组是 `shipped-shape` 只拒 C13 见过的形状（glob/content/无扩展名目录/patch 目标）；B 组是真实 tarball 检查只在 release 且不比对源码；C/D 是 presence/catalog 对「缺字段、缺 revision、坏形状」的静默。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A checker 闭包** | [223](../_archive/fixed_bugs/BUG-223-shipped-shape-globs-unchecked.md) / [224](../_archive/fixed_bugs/BUG-224-shipped-shape-text-face-misses-content.md) / [225](../_archive/fixed_bugs/BUG-225-shipped-shape-extensionless-dev-paths.md) / [226](../_archive/fixed_bugs/BUG-226-shipped-shape-bundle-patch-unchecked.md) | `files` glob/TEXT_FACE/DEV_PATH/patch 目标只覆盖上次样本 | checker 对每个 glob 求至少 1 命中；content/presets 关键件在；`dsh.bundle.patch` 目标逐个在 entries；TEXT_FACE 加 content；无扩展名目录 dev 路径按「仓库根前缀 + 路径形状」判，tools/pre-execute/tools/skills/tests/simulation 白名单 |
| **B 新鲜度/接线** | [227](../_archive/fixed_bugs/BUG-227-release-shape-stale-dist.md) / [228](../_archive/fixed_bugs/BUG-228-shipped-shape-not-in-verify.md) | `release:shape` 不读源码指纹；真实 tarball 检查只在 release | `release:shape` 比对 `sourceFingerprint`（不等即红，`--allow-stale` 显式降级）；新增 `checkSourceShape` spec，进 `pnpm test`/coverage:ratchet，覆盖 README.shipped/presets/cordis/content/patch 目标；`README.shipped` 的 coveredBy 指向真执行它的步骤 |
| **C presence 读模型** | [229](../_archive/fixed_bugs/BUG-229-diff-activity-partial-view.md) / [230](../_archive/fixed_bugs/BUG-230-team-event-overrides-missing-revision.md) | 类型必填当运行必填；缺 revision 无判据 | `diffActivity` 对 members/tasks `?? []`；`teamWithEventTasks` 在投影 revision 缺失时保留投影（不让旧事件覆盖 completed）；补最小输入负例 |
| **D catalog 派生** | [231](../_archive/fixed_bugs/BUG-231-catalog-silent-symlink-dir.md) / [232](../_archive/fixed_bugs/BUG-232-catalog-empty-slug.md) | 坏形状静默 | 子目录 symlink → warning + 不纳入；`slug` 空/空白 → 回退目录名 + warning；补临时 home 负例 |

**次序 = A(红) → A 实现 → B → C/D → 重建 `_dist` → 真入口**：
先让 checker 对 C14 的合成包/旧 tarball 红，再补闭包；B 用同一 checker 的 source 面 + fingerprint；C/D 是独立纯函数/盘面修复。证据口径 = 先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；每卡红/绿写同一条可执行命令（A/B = `pnpm test tests/repo/release/shipped-shape.spec.ts` 与 `pnpm release:shape`；C = `pnpm test tests/lib/presence/presence-board.spec.ts`；D = `pnpm test tests/host/ledger/catalog.spec.ts`）。

**终点** = C14 10 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent（独立盲审）` + `## 修复证据`；`pnpm verify`/`test`/`typecheck`/`coverage:ratchet` 绿；`_dist` 重打且 `release:shape` 绿。BUG-212 已挂起（见 suspended_bugs）。

**收口（2026-11-18）**：10 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `87d8b15d`。
`pnpm release --prepare` ALL PASS（shipped-shape 137 entries）；`release:shape` PASS；`company-entry`/`client-load` ALL PASS；`pnpm test` 262 files / 2236 tests；`verify`/`typecheck`/`lint`/`coverage:ratchet`（200 文件）绿。
盲审 B1（README.shipped 不在 sourceFingerprint）已修：`PACKAGE_SOURCE_FILES` 纳入它，重打后 fingerprint 变化；S1–S5 已处置。
共享机制决定 = [shipped shape closure Note](../../notes/archived/process/2026-11-18-shipped-shape-closure-and-low-confidence-runtime.md)。

## 2026-11-18 C14 修复后的守卫面 + 低置信运行态

**用户指令（2026-11-18）**：「你找那 bug 都修好了，咱们再来一轮，至少抓到 10 个再停下来，尤其找那些你心里比较发虚的领域」——本组 10 张已于 2026-11-18 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；证据 = [C14 低置信卡](../_archive/settled_issues/2026-11-18-low-confidence-runtime-exploratory.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A 新 checker 面 | [223](../_archive/fixed_bugs/BUG-223-shipped-shape-globs-unchecked.md) / [224](../_archive/fixed_bugs/BUG-224-shipped-shape-text-face-misses-content.md) / [225](../_archive/fixed_bugs/BUG-225-shipped-shape-extensionless-dev-paths.md) / [226](../_archive/fixed_bugs/BUG-226-shipped-shape-bundle-patch-unchecked.md) | checker 只拒 C13 当时见过的形状 | files glob / content 文本面 / 目录级 dev 路径 / bundle.patch 四类空绿 | P2 ×4 |
| B 发布新鲜度/接线 | [227](../_archive/fixed_bugs/BUG-227-release-shape-stale-dist.md) / [228](../_archive/fixed_bugs/BUG-228-shipped-shape-not-in-verify.md) | 真实 tarball 检查只在 release，且不比对源码 | 旧 `_dist` PASS；source 泄漏过 verify/pre-push | P2 ×2 |
| C 读模型 | [229](../_archive/fixed_bugs/BUG-229-diff-activity-partial-view.md) / [230](../_archive/fixed_bugs/BUG-230-team-event-overrides-missing-revision.md) | 类型必填当运行必填；缺 revision 无判据 | 部分视图抛错；旧事件覆盖 completed | P2 ×2 |
| D catalog 派生 | [231](../_archive/fixed_bugs/BUG-231-catalog-silent-symlink-dir.md) / [232](../_archive/fixed_bugs/BUG-232-catalog-empty-slug.md) | 坏形状静默 | symlink 子目录消失；空 slug 当已声明 | P2 ×2 |

本组是 Round 100–101 的产出；10 张已于 2026-11-18 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)。

## 2026-11-17 C13 运行时/发布面分离（focus v8）

**用户指令（2026-11-17）**：「我们不少脚本/代码，其实发布到运行时的不应该那么多，运行时的代码/脚本不应该依赖开发时刻的脚本，比如测试、设置环境等未来测试/验证什么的……沿着这个方向探索探索挖掘挖掘，再来一轮，至少 10 个」——本组 10 张已于 2026-11-17 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；证据 = [C13 探索卡](../_archive/settled_issues/2026-11-17-runtime-shipped-boundary-exploratory.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A tarball 内容 | [213](../_archive/fixed_bugs/BUG-213-tarball-ships-type-dts-majority.md) | `files` 把类型面当运行时面 | 135 个 `.d.ts` vs 2 个运行时 JS | P2 |
| B package metadata | [214](../_archive/fixed_bugs/BUG-214-shipped-prepack-missing-scripts.md) / [219](../_archive/fixed_bugs/BUG-219-shipped-devdeps-workspace-protocol.md) | dev lifecycle/元数据泄漏进发布 manifest | `prepack` 指不存在的 scripts；`workspace:*` 让解包 npm 安装失败 | P2 ×2 |
| C 运行时 import | [217](../_archive/fixed_bugs/BUG-217-client-inject-missing-primitives.md) / [221](../_archive/fixed_bugs/BUG-221-client-inject-over-declared.md) / [222](../_archive/fixed_bugs/BUG-222-client-react-not-declared.md) | client 声明不是从 bundle require 派生 | 缺 primitives/react，过报 8 条 inject | P2 ×3 |
| D shipped 文本 | [215](../_archive/fixed_bugs/BUG-215-shipped-readme-dev-links.md) / [216](../_archive/fixed_bugs/BUG-216-shipped-comments-dev-paths.md) | README/注释按仓库树写 | README 5/5 链接断；76 处 dev 路径 | P2 ×2 |
| E 安装形状 | [218](../_archive/fixed_bugs/BUG-218-readme-pnpm-runtime-prereq.md) / [220](../_archive/fixed_bugs/BUG-220-sourcemap-url-missing-maps.md) | 安装前置/产物清单与运行时面不一致 | pnpm 成运行时前置；sourceMappingURL 无 map | P2 ×2 |

本组是 Round 97–99 的产出；tarball/解包/假 module table 均已实跑，未修任何产品代码。

## 2026-11-17 C12 归属波次探索（focus v7）

**用户指令（2026-11-17）**：「利用这个思路做 exploratory test……找到差不多10来个的时候收手，bug直接报，别试图去修整这些bug」——本组 10 张已于 2026-11-17 全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；证据 = [探索卡](../_archive/settled_issues/2026-11-17-ownership-wave-exploratory.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A oracle 判别力 | [202](../_archive/fixed_bugs/BUG-202-refactor-drift-title-hash-and-duplicate-mask.md) | `--hashes` 只取 `titlePath`；`--compare` 用集合差 | 改断言仍报零测试体改动；重复测试删一条仍报零删除 | P2 |
| B 覆盖率地板 | [203](../_archive/fixed_bugs/BUG-203-coverage-ratchet-rename-resets-floor.md) / [204](../_archive/fixed_bugs/BUG-204-ledger-branches-floor-cold-only.md) | 单一基线同时服务暖/冷形状；改名只发 note | 改名重置高地板；ledger 暖树留 6 点盲区 | P2 ×2 |
| C 守卫扫描面 | [205](../_archive/fixed_bugs/BUG-205-live-pointer-faces-miss-moved-libs.md) | `FACES` 手写清单未随 63 个 lib 搬家扩面 | 新家注释里的死 spec 不扫 | P2 |
| D 证据执行 | [206](../_archive/fixed_bugs/BUG-206-coveredby-evidence-does-not-execute.md) | `coveredBy` 是声明，不是执行证据 | 探针/工具入口坏了 pre-push 仍绿 | P2 |
| E 退役登记 | [207](../_archive/fixed_bugs/BUG-207-retired-path-misses-wave-renames.md) | 退役前缀表是手写数组，未随 77 renames 更新 | 脚本注释里的旧家仍称「零残留」 | P2 |
| F 依赖图 | [208](../_archive/fixed_bugs/BUG-208-face-boundaries-computed-imports.md) | 只消费字面量 import；checks/probes lib 无图守卫 | 计算型反向 import 可绕过归属方向 | P2 |
| G live 声明 | [209](../_archive/fixed_bugs/BUG-209-live-declarations-stale-after-split.md) | 手写面表/件数无生成器 | tests/README 的 lib→replay 与 Note 件数仍按旧树 | P2 |
| H shipped 面 | [210](../_archive/fixed_bugs/BUG-210-shipped-comments-dev-only-paths.md) | 只清旧家，未区分 dev-only 同源说明 | 安装包里注释指向不存在的 tools/lib | P2 |
| I 归属规则 | [211](../_archive/fixed_bugs/BUG-211-tools-readme-lib-purity-contradiction.md) | 纯度句未随 probe/ 纳入 lib 更新 | 「lib 不启动进程」与 probe-web 矛盾 | P2 |

本组是 Round 94–96 的产出；9 条安装形状 lane、7 件 analyze 探针与 `smoke:all` 已实跑 PASS；10 张已于 2026-11-17 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；clean worktree 未跑，见探索卡。

## 2026-11-16 修复交接（根因组 A–E：BUG-192..201）

**用户指令（2026-11-16）**：「_backlog/bugs 这里头又有不少当借助 exploratory test 发现的 bug，你系统性地看一看，考虑考虑怎么修复，他们给你 setup goal 目标是修复所有的 bug，你有足够的预算」——本句即本轮授权（材料性：新增结构门禁 `surface-coverage`、pre-push fail-closed 行为、各守卫 spec 的判据面；留痕 = 一篇批次 Note）。
终点 = 活跃清单清零、10 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent（独立盲审）` 与 `## 修复证据`（改动面/红/绿/提交）齐。

这十张是 Round 93 的产出，**共同根因**：上一轮守卫把「判据面」写成**上次出事的样本 / 后缀 / 文件清单**，不是载体的全集；选择器边界又让缺口不可见（unseen 不阻断、`--paths` 不归一、证据标签不可执行）。判据名 > 判据面 = 与 BUG-186 同族的假绿。

| 组 | 卡 | 同一根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 面规则/选择器** | [192](../_archive/fixed_bugs/BUG-192-surface-rules-tracked-path-completeness.md) / [199](../_archive/fixed_bugs/BUG-199-pre-push-unseen-exits-zero.md) / [201](../_archive/fixed_bugs/BUG-201-pre-push-paths-dot-prefix-unseen.md) | 完备性只抽样；未分类不阻断；入口不归一 | 新门禁 `checks/gates/surface-coverage.mjs`（`git ls-files` 全集）+ 19 条路径登记；pre-push 对 `unseen` 退出非零；`--paths` 归一 `./`/反斜杠/`a//b` |
| **B 阈值键** | [193](../_archive/fixed_bugs/BUG-193-vitest-threshold-guard-accepts-directory.md) | 「命中真实文件」只查 `existsSync` | 三个守卫统一 `statSync().isFile()`（阈值 / 活指针 / 构建字面量）；负例 = 目录键红 |
| **C 活指针守卫** | [194](../_archive/fixed_bugs/BUG-194-live-pointer-guard-misses-js-source.md) / [195](../_archive/fixed_bugs/BUG-195-live-pointer-guard-misses-presets-skills.md) | 载体后缀/集合是白名单 | 源码面补 `.js/.mjs`；新增 `presets/**` 与 `.agents/skills/**` 两面；`FACES` 单一表 |
| **D 文档/构建字面量守卫** | [196](../_archive/fixed_bugs/BUG-196-typecheck-claim-guard-misses-checks-readme.md) / [197](../_archive/fixed_bugs/BUG-197-built-path-guard-misses-docs-ts.md) / [198](../_archive/fixed_bugs/BUG-198-built-path-guard-false-red-js-source.md) | 扫描面按上次事故文件；源码候选只认 `.ts/.tsx` | 计数面补 checks / run / runtime 的 README + `.agents/skills`；构建字面量面扩到 live 文本（md/ts/tsx/mjs/js/sh/yml）；源码候选补 `.js/.mjs` |
| **E 证据标签** | [200](../_archive/fixed_bugs/BUG-200-coveredby-coverage-ratchet-not-executable.md) | 人读标签 ≠ 可执行命令 | 词表标签改 `coverage:ratchet` + spec 断言每条标签都是 `package.json` 脚本 |

**次序 = B → E → C → D → A**：B/E 是单点（文件类型、标签可执行）；C/D 扩载体面互相独立；A 最后落——它把 pre-push 改成 fail-closed 并新增全 tracked 门禁，blast radius 最大，必须在其余判据先绿时才收紧。
**证据口径**：先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；每卡红/绿写同一条可执行命令。

**收口（2026-11-16）**：10 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `34f84fd2`。
`pnpm test` 253 files / 2153 tests、`verify` ALL PASS（新门禁 surface-coverage ×1900+、gate 总数 75）、`typecheck`/`lint`/`dup`/`smoke:fast`/`test:checks` 全绿、`coverage:ratchet` PASS（asset-lanes 98.33 / backlog-liveness 93.89 分支覆盖，均高于基线）。
共享机制决定与输掉的方案 = [守卫判据面 Note](../../notes/implemented/process/2026-11-16-guard-surfaces-not-samples.md)。

## 2026-11-16 C11 二轮探索（修复后的守卫面）

**用户指令（2026-11-16）**：「你发现的 bug 全全修好了……我需要你继续这样一口气能继续 exploratory test 找到 10 个 bug」——本组 10 张全部 `调查中`，只开卡不修；证据 = [探索卡 Round 93](../_archive/settled_issues/2026-11-12-deep-surface-continuous-bug-hunt.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A 面规则/选择器 | [192](../_archive/fixed_bugs/BUG-192-surface-rules-tracked-path-completeness.md) / [199](../_archive/fixed_bugs/BUG-199-pre-push-unseen-exits-zero.md) / [201](../_archive/fixed_bugs/BUG-201-pre-push-paths-dot-prefix-unseen.md) | 完备性 spec 只抽样；unseen 不阻断；入口不归一 | 19 条 tracked 路径 unseen；未分类可 push；`./` 前缀假阴性 | P2 ×3 |
| B 阈值键 | [193](../_archive/fixed_bugs/BUG-193-vitest-threshold-guard-accepts-directory.md) | 「命中真实文件」只查 existsSync | 目录键仍绿，阈值失效 | P2 |
| C 活指针守卫 | [194](../_archive/fixed_bugs/BUG-194-live-pointer-guard-misses-js-source.md) / [195](../_archive/fixed_bugs/BUG-195-live-pointer-guard-misses-presets-skills.md) | 守卫的载体后缀/集合不完备 | `.js` 源码与 presets/skills 里的旧 spec 路径仍绿 | P2 ×2 |
| D 文档/构建字面量守卫 | [196](../_archive/fixed_bugs/BUG-196-typecheck-claim-guard-misses-checks-readme.md) / [197](../_archive/fixed_bugs/BUG-197-built-path-guard-misses-docs-ts.md) / [198](../_archive/fixed_bugs/BUG-198-built-path-guard-false-red-js-source.md) | 扫描面按白名单；sourceCandidates 只认 .ts/.tsx | 导航文档/文档字面量漏扫；合法 `.js` 产物假红 | P2 ×3 |
| E 证据标签 | [200](../_archive/fixed_bugs/BUG-200-coveredby-coverage-ratchet-not-executable.md) | 人读标签 ≠ 可执行命令 | `coverage-ratchet` 照跑即失败 | P2 |

## 2026-11-16 修复交接（根因组 A–D：BUG-184..191）

**用户指令（2026-11-16）**：「_backlog/bugs 这里头有不少当借助 exploratory test 发现的 bug，你系统性地看一看，考虑考虑怎么修复，他们给你 setup goal 目标是修复所有的 bug，你有足够的预算」——本句即本轮授权（材料性：docs 合同 `docs/testing.md` + `notes/implemented` 活文档 + pre-push 面规则；留痕 = 一篇批次 Note）。
终点 = 活跃清单清零、8 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent（独立盲审）` 与 `## 修复证据`（改动面/红/绿/提交）齐。

这八张是 C11 首轮的产出，**共同根因**：三批纯搬移（`29ae8c94` tests 分轴 → `1eb14f46` src↔tests 对齐 → `57d34a34` tools 四组）之后，静态 import 之外的四类消费者——配置键（阈值 / 面规则）、动态 import 字面量、注释与 Note 里的路径、文档里的手写计数——没有随迁，而门禁的扫描面不覆盖它们；消费者对未命中一律静默。

| 组 | 卡 | 同一根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 验证面静默失效** | [184](../_archive/fixed_bugs/BUG-184-vitest-coverage-thresholds-stale-host-paths.md) / [186](../_archive/fixed_bugs/BUG-186-pre-push-surface-rules-miss-src-lib-tools.md) | 配置注册表随文件搬移漂移，消费者对缺失键/未命中静默 | 阈值键改现行路径 + `tests/repo/budget/vitest-coverage-thresholds.spec.ts`；`SURFACE_RULES` 补 `src/lib → replay`、其余面用 `coveredBy` 申报无条件证据 + `selectSurfaces` 返回 `covered/unseen` + `asset-lanes.spec.ts` 覆盖面判据 |
| **B 真入口** | [185](../_archive/fixed_bugs/BUG-185-replay-lane-stale-built-presence-import.md) | 构建产物路径字面量未随 src/lib 分组更新 | replay 动态 import 指到 `lib/types/lib/presence/presence.js` + `tests/repo/structure/built-path-literals.spec.ts` |
| **C 活指针** | [187](../_archive/fixed_bugs/BUG-187-module-comments-stale-spec-paths.md) / [188](../_archive/fixed_bugs/BUG-188-implemented-note-ui-surface-stale-command.md) / [189](../_archive/fixed_bugs/BUG-189-implemented-note-generic-english-stale-path.md) / [190](../_archive/fixed_bugs/BUG-190-candidate-scan-comment-stale-spec.md) | spec 搬移/退役后，注释与决策记忆里的路径未更新；门禁不扫这些载体 | 5 条源码注释 + 2 条 Note + 1 条 audit 注释改现行家 + `tests/repo/docs/live-pointer-paths.spec.ts`（src / notes/implemented / checks/audit 三面） |
| **D 文档计数** | [191](../_archive/fixed_bugs/BUG-191-typecheck-coverage-counts-stale-docs.md) | 会漂的分数字面量无单一来源 | 两处 `x/y spec` 改成 include 减 exclude 公式 + `tests/repo/docs/typecheck-coverage-claim.spec.ts` |

**次序 = B → A1 → A2 → C → D**：B 是 P1 真入口（确定性红）；A1 是 A2 的同类存量（配置键）；A2 用 A1 的「登记表必须命中消费者」语义扩到面规则；C、D 独立但共用同一「活载体不在扫描面」诊断。共享机制决定一篇 Note，独立机械修复用 commit——本批只剩一篇批次 Note。
噪声/陷阱：**不**把 weekly 慢档（company-entry / release）塞进 pre-push——`company-entry` 要 `_dist` tarball（缺则 exit 2）且 ~1–2 min，成本边界与开发树可用性都否掉它；无额外 lane 的面写 `coveredBy`（词表 + hook 原文核对），不写空规则。
**证据口径**：先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；每卡红/绿写同一条可执行命令。

**收口（2026-11-16）**：8 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `713acc60`。
`pnpm test` 253 files / 2145 tests、`verify` ALL PASS、`typecheck`/`lint`/`dup`/`smoke:fast`/`test:checks` 全绿、`coverage:ratchet` PASS（asset-lanes 98.33 / backlog-liveness 93.89 分支覆盖，均高于基线）、`node checks/lanes/replay.e2e.mjs` ALL PASS。
共享机制决定与输掉的方案 = [搬移副作用 Note](../../notes/implemented/process/2026-11-16-move-side-effects-and-live-pointers.md)。

## 2026-11-15 C11 搬移副作用探索（focus v6）

**用户指令（2026-11-15）**：「用这个新的 exploratory test 来做寻找 bug……找到 bug 就直接报，希望你能找到七八个吧」——本组 8 张全部 `调查中`，只开卡不修；证据 = [探索卡 Round 92](../_archive/settled_issues/2026-11-12-deep-surface-continuous-bug-hunt.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A 验证面静默失效 | [184](../_archive/fixed_bugs/BUG-184-vitest-coverage-thresholds-stale-host-paths.md) / [186](../_archive/fixed_bugs/BUG-186-pre-push-surface-rules-miss-src-lib-tools.md) | 配置注册表（阈值键 / 面规则）未随搬移扩面，消费者对未命中静默 | 5 个覆盖率阈值死键；pre-push 对 src/lib / tools 零真入口 | P2 ×2 |
| B 真入口 | [185](../_archive/fixed_bugs/BUG-185-replay-lane-stale-built-presence-import.md) | 构建产物路径字面量未随 src/lib 分组更新 | replay 车道确定性 MODULE_NOT_FOUND | P1 |
| C 搬移后活指针 | [187](../_archive/fixed_bugs/BUG-187-module-comments-stale-spec-paths.md) / [188](../_archive/fixed_bugs/BUG-188-implemented-note-ui-surface-stale-command.md) / [189](../_archive/fixed_bugs/BUG-189-implemented-note-generic-english-stale-path.md) / [190](../_archive/fixed_bugs/BUG-190-candidate-scan-comment-stale-spec.md) | spec 搬移/退役后，注释/Note/审计脚本里的路径未更新；门禁不扫这些载体 | 3 条模块头注 + 2 条 Note + 1 条 audit 注释 | P2 ×4 |
| D 文档计数 | [191](../_archive/fixed_bugs/BUG-191-typecheck-coverage-counts-stale-docs.md) | 会漂的分数字面量无单一来源 | 两份 live 文档停在 227/245、226/244（实测 231/249） | P2 |

## 2026-11-14 focus v5 探索（post-fix 3）

**用户指令（2026-11-14）**：「你发现的问题全修好了，继续往前，Exploratory test去寻找更多的bug」——本组 8 张全部 `调查中`，只开卡不修；证据 = [探索卡 Round 91](../_archive/settled_issues/2026-11-12-deep-surface-continuous-bug-hunt.md)。

| 组 | 卡 | 一句话 | 级别 |
|---|---|---|---|
| A 共享形状层 | [176](../_archive/fixed_bugs/BUG-176-json-fence-example-extracted.md) / [181](../_archive/fixed_bugs/BUG-181-multiline-code-span.md) | 围栏示例 JSON 盖过真账本；跨行 code span 里的标题被当定义 | P2 ×2 |
| B 三态/平台路径 | [179](../_archive/fixed_bugs/BUG-179-internal-dotdot-over-rejected.md) / [180](../_archive/fixed_bugs/BUG-180-walk-company-dirs-windows-dotdot.md) | 内部 `..` 误杀；Windows `..\` 绕过 `..` 闸 | P2 / P1 |
| C fix-evidence 边界 | [177](../_archive/fixed_bugs/BUG-177-fix-evidence-valid-command-forms.md) / [178](../_archive/fixed_bugs/BUG-178-fix-evidence-section-in-code-block.md) / [182](../_archive/fixed_bugs/BUG-182-fix-evidence-noop-commands.md) | 合法命令被拒；代码块里的节标题截错；空操作命令也过 | P2 ×3 |
| D notes-tree 根 | [183](../_archive/fixed_bugs/BUG-183-notes-root-symlink-followed.md) | `notes/` 根本身是 symlink 仍被跟随 | P2 |

## 2026-11-14 修复交接（根因组 A–D：BUG-176..183）

**用户指令（2026-11-14）**：「你看，又发现了一些bug，你系统性地思考完了之后，看看怎么处理吧」。
本句即本轮授权（材料性：company-pack 公开行为 + 门禁判据 + docs），留痕 = Note。
终点 = 活跃清单清零、8 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent` 与 `## 修复证据` 齐。

这八张是**同一批层被推到边界后再推一层**：形状层的「容器/跨行」、路径层的「分隔符/规范化」、门禁读卡与命令解析。

| 组 | 卡 | 同一根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 形状层容器与跨行** | [176](../_archive/fixed_bugs/BUG-176-json-fence-example-extracted.md) / [181](../_archive/fixed_bugs/BUG-181-multiline-code-span.md) | `extractJsonBlock` 仍整篇找第一个 json 块（围栏示例先命中）；code span 只在单行找闭合 | `scanDocumentDetailed` 产出**顶层围栏块**（info + content + 行号），`extractJsonBlock` 只取顶层 json 块；行内代码状态跨行维护（EOF 无闭合按字面） |
| **B 路径段语义** | [179](../_archive/fixed_bugs/BUG-179-internal-dotdot-over-rejected.md) / [180](../_archive/fixed_bugs/BUG-180-walk-company-dirs-windows-dotdot.md) | `..` 判定从「全拒绝」到「只按 `/` 切」：内部 `..` 被误杀、Windows `..\` 又漏判 | 平台无关分隔符切段 + 栈式消解：栈空再遇 `..` 才 unsafe，内部 `..` 规范化后照常走 |
| **C fix-evidence 读卡与命令** | [177](../_archive/fixed_bugs/BUG-177-fix-evidence-valid-command-forms.md) / [178](../_archive/fixed_bugs/BUG-178-fix-evidence-section-in-code-block.md) / [182](../_archive/fixed_bugs/BUG-182-fix-evidence-noop-commands.md) | 命令解析不认 `run`/`--filter`/`--import` 的值；节标题不区分围栏；空操作命令（`sh -c`/`git`/任意 `node` 文件）也能过 | 按命令语法解析「选项+值 / script / path」；节标题只在非围栏行匹配；拒绝 `sh -c`/`git`，`node`/`sh` 目标限定在测试/工具面 |
| **D notes 根** | [183](../_archive/fixed_bugs/BUG-183-notes-root-symlink-followed.md) | 子条目 symlink 拦了，根没拦；`statSync` 跟随链接 | 两处入口先 `lstat` 判 `notes` 根：symlink → 红；status 不跟随 |

**次序 = A → B → C → D**：A 先把形状层的「容器/跨行」收成闭集；B 独立；C 用 A 的围栏语义做门禁读卡；
D 独立。**证据口径**：先落代码提交拿 sha → 再归档补 `## 修复证据`；红/绿同一条可解析命令。

**收口（2026-11-14）**：8 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent` + `## 修复证据`（改动面/红/绿/提交）齐，
证据提交 = `8a95fc51`。`pnpm test` 247 files / 2074 tests、`test:checks` 5 PASS、`typecheck`/`lint`/`dup`/`verify` 全绿。
证据与未覆盖轴 = [Note](../../notes/archived/process/2026-11-14-shape-fences-and-gate-parsing.md)。

## 2026-11-14 focus v4 探索（post-fix 2）

**用户指令（2026-11-14）**：「继续再来……探索抓更多的bug」——本组 8 张全部 `调查中`，只开卡不修；证据 = [探索卡 Round 90](../_archive/settled_issues/2026-11-12-deep-surface-continuous-bug-hunt.md)。

| 组 | 卡 | 一句话 | 级别 |
|---|---|---|---|
| A 共享形状层边界 | [168](../_archive/fixed_bugs/BUG-168-markdown-inline-code-comment.md) / [169](../_archive/fixed_bugs/BUG-169-markdown-unclosed-comment.md) / [172](../_archive/fixed_bugs/BUG-172-split-table-row-double-backslash.md) / [173](../_archive/fixed_bugs/BUG-173-legacy-json-in-comment.md) | 行内代码 `<!--` 起注释；未闭合注释吞后文；`\\|` 不切列；注释里的 legacy JSON 仍解析 | P2 ×4 |
| B 三态读契约 | [170](../_archive/fixed_bugs/BUG-170-read-company-file-dotdot-subclass.md) | `../` 越界路径 missing 与 unsafe 子类不稳定 | P2 |
| C 新门禁覆盖 | [171](../_archive/fixed_bugs/BUG-171-fix-evidence-deletion-surface.md) / [174](../_archive/fixed_bugs/BUG-174-notes-tree-symlink-invisible.md) / [175](../_archive/fixed_bugs/BUG-175-fix-evidence-fake-command.md) | fix-evidence 拒删除型修复；notes-tree 忽略 symlink；假命令也能过 fix-evidence | P2 ×3 |

## 2026-11-14 修复交接（根因组 A–C：BUG-168..175）

**用户指令（2026-11-14）**：「_backlog/bugs 现有大量刚才经过exploratory test发现的bug，你全部扫描完之后，系统地思考思考如何修复它们，按照我们的研发流程」。
本句即本轮授权（材料性：company-pack 公开行为 + 门禁判据 + docs），留痕 = Note。
终点 = 活跃清单清零、8 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent` 与 `## 修复证据`（改动面/红/绿/提交）齐。

这八张全在**上一轮自己新建的层**上找边界：共享形状状态机、三态读契约、两道新门禁。

| 组 | 卡 | 同一根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 形状状态机** | [168](../_archive/fixed_bugs/BUG-168-markdown-inline-code-comment.md) / [169](../_archive/fixed_bugs/BUG-169-markdown-unclosed-comment.md) / [172](../_archive/fixed_bugs/BUG-172-split-table-row-double-backslash.md) / [173](../_archive/fixed_bugs/BUG-173-legacy-json-in-comment.md) | 共享层只处理了「块级容器」，没处理行内代码/未闭合/双转义；JSON 提取器另走原始文本 | `scanDocument` 增行内代码 span 与未闭合检测（`scanDocumentDetailed`）；`splitTableRow` 先 `\\` 后 `\|`；`extractJsonBlock` 吃注释掩码 |
| **B 三态子类** | [170](../_archive/fixed_bugs/BUG-170-read-company-file-dotdot-subclass.md) | `walkCompanyDirs` 对不存在的中间段早退，`..` 段没被判定，越界折成 missing | 逐段拒绝 `..`（越界一律 unsafe，missing 只表示「根内真没有」） |
| **C 新门禁** | [171](../_archive/fixed_bugs/BUG-171-fix-evidence-deletion-surface.md) / [174](../_archive/fixed_bugs/BUG-174-notes-tree-symlink-invisible.md) / [175](../_archive/fixed_bugs/BUG-175-fix-evidence-fake-command.md) | 门禁只按「文件存在/命令前缀」判，没覆盖删除、symlink、假命令 | 删除改由「提交 changed 列表」对账；notes-tree 遇 symlink 直接红；命令按 `package.json` scripts / 本地 bin / 路径真实性解析 |

**次序 = A → B → C**：A 先把共享层边界补齐（c 依赖同一形状语义）；B 独立；C 收尾门禁自身。
**证据口径**：按新流程「先落代码提交拿 sha → 再归档补 `## 修复证据`」；每卡红/绿写同一条可执行命令。

**收口（2026-11-14）**：8 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent` + `## 修复证据`（改动面/红/绿/提交）齐，
证据提交 = `d6aa860d`。`pnpm test` 247 files / 2072 tests、`test:checks` 5 PASS、`typecheck`/`lint`/`dup`/`verify` 全绿。
证据与未覆盖轴 = [Note](../../notes/implemented/bug-fix/2026-11-14-shape-state-machine-and-gate-edges.md)。

## 2026-11-14 focus v3 探索（post-fix 回归）

**用户指令（2026-11-14）**：「继续再来……探索抓更多的bug」——本组 8 张全部 `调查中`，只开卡不修；证据 = [探索卡 Round 89](../_archive/settled_issues/2026-11-12-deep-surface-continuous-bug-hunt.md)。

| 组 | 卡 | 一句话 | 级别 |
|---|---|---|---|
| A 文本形状层未共享 | [160](../_archive/fixed_bugs/BUG-160-req-check-raw-text-bom-fence.md) | `/req check` 仍读原始文本：BOM 缺头、围栏示例成幽灵需求 | P2 |
| B pre-push merge | [161](../_archive/fixed_bugs/BUG-161-pre-push-merge-commit-surface-skip.md) | 逐提交 `diff-tree` 漏 merge 提交的合并结果 | P1 |
| C PRD 结构容器/身份/格式 | [162](../_archive/fixed_bugs/BUG-162-prd-html-comments-parsed-as-definitions.md) / [164](../_archive/fixed_bugs/BUG-164-req-in-multiple-slices.md) / [165](../_archive/fixed_bugs/BUG-165-slices-escaped-pipe.md) / [166](../_archive/fixed_bugs/BUG-166-prd-changelog-format.md) | HTML 注释当定义；REQ 跨 slice 重复；转义竖线拆列；changeLog 日期/作者不校验 | P2 ×4 |
| D notes-tree lifecycle/日期 | [163](../_archive/fixed_bugs/BUG-163-notes-tree-rejected-status-unguarded.md) / [167](../_archive/fixed_bugs/BUG-167-notes-tree-invalid-calendar-date.md) | `rejected/` 状态行被跳过；日期只验形状不验日历 | P2 ×2 |

## 2026-11-14 修复交接（根因组 A–D：BUG-160..167）

**用户指令（2026-11-14）**：「能提交的先提交掉，然后你继续做。现在有新的一轮，又有新的bug上来了，准备修复新的bug吧」。
本句即本轮授权（材料性：company-pack 公开行为 + 门禁判据），留痕 = Note。
终点 = 活跃清单清零、8 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent` 与红→绿证据齐。

这八张是上一轮修复后的**回归扫**：四处仍是「同一事实有两个解释」，各收成一个来源：

| 组 | 卡 | 同一根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 文档文本形状层** | [160](../_archive/fixed_bugs/BUG-160-req-check-raw-text-bom-fence.md) / [162](../_archive/fixed_bugs/BUG-162-prd-html-comments-parsed-as-definitions.md) | `/prd check` 与 `/req check` 各有一套行假设；`prd-check` 的围栏状态没覆盖 HTML 注释 | 新 `lib/markdown-shape.ts`（归一化 + 围栏 + HTML 注释），两个命令同读；注释片段从行文本移除而不是只加一个 bool |
| **B push 范围** | [161](../_archive/fixed_bugs/BUG-161-pre-push-merge-commit-surface-skip.md) | merge 提交在 `diff-tree` 下没有输出，逐提交取变更漏掉合并结果 | `commitPaths()` 对 merge 用 `git diff <first-parent> <sha>`；非 merge 不变 |
| **C PRD 结构与字段** | [164](../_archive/fixed_bugs/BUG-164-req-in-multiple-slices.md) / [165](../_archive/fixed_bugs/BUG-165-slices-escaped-pipe.md) / [166](../_archive/fixed_bugs/BUG-166-prd-changelog-format.md) | 归属/表格/字段解析只验形状不验语义：REQ 可跨 slice、`\|` 不识别、changeLog 只看分三段 | slice 解析维护 `reqOwner`；`splitRow` 扫描转义；changeLog 校验真实日历 + 非空作者/变更 |
| **D notes-tree** | [163](../_archive/fixed_bugs/BUG-163-notes-tree-rejected-status-unguarded.md) / [167](../_archive/fixed_bugs/BUG-167-notes-tree-invalid-calendar-date.md) | 门禁声称覆盖全 lifecycle/全日期，实际漏 rejected 与日历语义 | lifecycle 循环含 `rejected` 并校验 `rejected` 状态词；日期做真实日历往返，生效比较用解析值 |

**次序 = B → A → C → D**：B 独立且 P1；A 先立共享扫描层（C 的三个解析器都改在同一文件，依赖它）；C 随后；
D 是独立门禁面。

**收口（2026-11-14）**：8 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent` + 红→绿证据齐、
`## 已修判定` 落卡。`pnpm test` 247 files / 2057 tests、`pnpm test:checks` 4 PASS、
`typecheck`/`lint`/`dup`/`verify` 全绿。证据与未覆盖轴 = [Note](../../notes/implemented/architecture/2026-11-14-shape-layer-and-structure-semantics.md)。


**上一轮收口**（2026-11-13 第四轮）：BUG-147..149 已迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；
BUG-150 复核不成立，迁 [settled_issues](../_archive/fixed_bugs/BUG-150-company-root-safety-spec-wrong-api-root.md)；
BUG-151 由 Safety 矩阵首跑发现，同轮修并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)。

## 2026-11-13 focus v2 探索（C8/C9/C10）

**用户指令（2026-11-13）**：「对，抓到bug之后不要改，直接报就行了」——本组 8 张全部 `调查中`，只开卡不修；证据 = [探索卡 Round 86](../_archive/settled_issues/2026-11-12-deep-surface-continuous-bug-hunt.md)。

| 组 | 卡 | 一句话 | 级别 |
|---|---|---|---|
| A PRD parser 形状 | [152](../_archive/fixed_bugs/BUG-152-prd-headings-crlf-bom.md) / [153](../_archive/fixed_bugs/BUG-153-prd-headings-fenced-code-blocks.md) | CRLF/BOM 假红；围栏示例被当定义 | P2 / P2 |
| B PRD gate 边界 | [154](../_archive/fixed_bugs/BUG-154-prd-gate-numbering-empty-value.md) / [155](../_archive/fixed_bugs/BUG-155-prd-gate-stale-session-cwd.md) / [156](../_archive/fixed_bugs/BUG-156-prd-gate-symlink-unreadable-fail-open.md) | numbering 空值放行；header cwd 与 present 分叉；symlink 不可读当旧动议 | P1 ×3 |
| C PRD 身份 | [157](../_archive/fixed_bugs/BUG-157-prd-duplicate-ac-slice-ids.md) | AC/slice 重号不判红 | P2 |
| D pre-push 范围 | [158](../_archive/fixed_bugs/BUG-158-pre-push-zero-sha-range.md) | 新分支只看 tip；删分支崩 | P1 |
| E client 错误环 | [159](../_archive/fixed_bugs/BUG-159-client-error-ring-empty-object-message.md) | `{}` 吞掉 event.message | P2 |



## 2026-11-14 修复交接（根因组 A–D：BUG-152..159）

**用户指令（2026-11-14）**：「_backlog/bugs 现有大量刚才经过exploratory test发现的bug，你全部扫描完之后，系统地思考思考如何修复它们，按照我们的研发流程」。
本句即本轮授权（材料性：company-pack 公开行为 + 命令面 + client UI），留痕 = Note。
终点 = 活跃清单清零、8 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent` 与红→绿证据齐。

八张卡不是八个补丁，是**四个「两套事实」根因**——每处都是同一个功能的两个载体各有一套解释：

| 组 | 卡 | 同一根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 文档文本形状层** | [152](../_archive/fixed_bugs/BUG-152-prd-headings-crlf-bom.md) / [153](../_archive/fixed_bugs/BUG-153-prd-headings-fenced-code-blocks.md) / [157](../_archive/fixed_bugs/BUG-157-prd-duplicate-ac-slice-ids.md) | headings 解析器把「原始字节」当「文档结构」：行尾 CR/BOM 改文本、围栏示例改结构、重复 id 改身份 | 入口归一化（去 BOM / CRLF→LF）+ 围栏感知扫描（三反引号 / 三波浪号）+ AC/slice `seen` 集合；`prd-check.ts` 一套扫描层，三个消费者都读它 |
| **B 交付闸门的事实源** | [154](../_archive/fixed_bugs/BUG-154-prd-gate-numbering-empty-value.md) / [155](../_archive/fixed_bugs/BUG-155-prd-gate-stale-session-cwd.md) / [156](../_archive/fixed_bugs/BUG-156-prd-gate-symlink-unreadable-fail-open.md) | 闸门自带第二套判据：自己的 numbering 正则、自己的 cwd（header 而非 projection）、自己的「读不到就放行」 | numbering 复用 `numberingMarker()`（/req check 同源）；cwd 复用 `ctx.workingDirectory.ensure`（present 同源）；读取用 `readCompanyFileAt()` 三态（missing 才豁免，unsafe 一律 deny）并登记载体 |
| **C push 范围** | [158](../_archive/fixed_bugs/BUG-158-pre-push-zero-sha-range.md) | zero-SHA 被当成「没有范围」而不是「范围未知」：新分支只看 tip，删 ref 仍去 diff | remote 全零 = `rev-list <local> --not --remotes` 覆盖整个出站提交集；local 全零 = 跳过该 ref |
| **D client 错误文本** | [159](../_archive/fixed_bugs/BUG-159-client-error-ring-empty-object-message.md) | `JSON.stringify` 的 `{}` 真值短路了 `event.message`；跨 realm Error 也只被当普通对象 | `textOf` 先从对象取 `message`/`reason`/`name`，取不到才回退 JSON/未知 |

**次序 = B → C → A → D**：B 是 P1×3 且同一函数，先立「闸门与命令同源」的骨架；C 独立收口另一条 P1；
A 是同一解析层三张 P2，一次改完；D 独立。

**收口（2026-11-14）**：8 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent` + 红→绿证据齐，
`## 已修判定` 落卡。`pnpm test` 247 files / 2046 tests、`pnpm test:checks` 4 PASS、
`typecheck`/`lint`/`dup`/`verify` 全绿。证据与未覆盖轴 = [Note](../../notes/implemented/bug-fix/2026-11-14-eight-bug-second-sources.md)。

**2026-11-13 第三轮收口**：BUG-114..139、141..145 已迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；BUG-140 撤回 settled。

**2026-11-12 收口**：BUG-080..089 已迁 [fixed_bugs](../_archive/fixed_bugs/README.md)。

## 2026-11-13 修复交接（第四轮，根因组 G：BUG-147..149）

**用户指令（2026-11-13）**：「_backlog/bugs 这里又找到一堆bug……直到所有bug解决了」。三张 P1 同根：
**写 gate 与 residency 分离**——`exportGovernance` / bundle-manifest / cultivation-storage / revoke-journal /
upgrade log 仍直接拼 `.dsh-company`，根 symlink 时写到 workspace 外。本轮把它们全部迁到 `company-root`
（`ensureCompanyRoot/ensureCompanyDir/writeCompanyAtomic/readCompanyText`）并保留 write-gate；读面（bundle/
`readLedgerExport`）同步安全读。留痕 = Note。

**收口**：3 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；BUG-150 复核不成立（spec 已传 workspace，55 passed）迁 settled。`pnpm test` 240 files / 1896 tests、
`typecheck`/`lint`/`dup`/`verify` 全绿。证据 = [Note](../../notes/archived/bug-fix/2026-11-13-last-direct-writers.md)。

## 2026-11-13 修复交接（第三轮，根因组 A–F：BUG-114..145）

**用户指令（2026-11-13）**：「_backlog/bugs 这里又找到一堆bug……setup goal 静默，自主执行……直到所有bug解决了」；
本轮 30 张卡 + 期间新增 144/145，BUG-140 由探索复核撤回（测试选址，非产品缺陷）。本句即授权，留痕 = Note。
终点 = 活跃清单清零、卡全部迁 [fixed_bugs](../_archive/fixed_bugs/) 且 `审查：`/证据齐。

| 组 | 卡 | 同一根因 | 修法 |
|---|---|---|---|
| **A 状态根/形状** | 122/128/129/131/132/134/135/136/137/142/143/133/138/125 | `.dsh-company` 根/中间目录/叶子被 symlink 或文件替换，各自 join 后直读直写 | 共享 `company-root`（逐级 lstat + realpath + 原子写）；catalog/ledger/startup/bootstrap/命令统一 |
| **B 写 gate/lease** | 115/119/121/124/144 | lease 只在 boot 取一次；gate 靠调用点记得调 | `write-gate` + heartbeat token 校验 + 锁路径 lstat；旧写入口全接 gate |
| **C startup** | 120/123 | 坏 JSON 当 auto；危险 cwd 写盘 | `parseStartupSettingsState` + `resolveStartupWorkspace` + writable |
| **D 培养边界** | 117/127/130/139/141 | typed error 只在部分命令收口；adopt 可选短语缺参静默；verify 不看 revoked | 命令边界统一 catch；严格 adopt 形状；revoke 后拒 verify |
| **E 客户端/workflow** | 118/126/140/145 | 投影缺席/partial 崩；同名并发配对互换；任务板只信 store | null/partial 基座补 member；FIFO 配对；槽 projection 兜底 |
| **F 发布/导出** | 114/116 | 整目录替换删旧件；发布清单漏模板/共享 skill | staging 带旧件；must + release-smoke 断言 |

**收口**：`pnpm test` 238 files / 1827 tests、`typecheck`/`lint`/`dup`/`verify` 全绿。
证据与未验面 = [Note](../../notes/archived/bug-fix/2026-11-13-state-root-write-gate-sweep.md)。

## 2026-11-13 修复交接（第二轮，根因组 S1–S6：BUG-104..113）

**用户指令（2026-11-13）**：「_backlog/bugs 这里又找到一堆bug，系统性地思考好怎么把这些bug能修好吧 setup goal 静默，自主执行……直到所有bug解决了……我给你最多的轮次」。
本句即本轮授权（材料性：host/client 行为 + docs 合同 + 命令面），留痕 = Note。
终点 = 活跃清单清零、10 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/) 且 `审查：`/证据齐。

| 组 | 卡 | 同一根因 | 修法 |
|---|---|---|---|
| **S1 任务板 merge/流错误** | [104](../_archive/fixed_bugs/BUG-104-team-task-merge-no-revision-null-view.md) / [112](../_archive/fixed_bugs/BUG-112-team-task-unassign-keeps-old-owner.md) / [105](../_archive/fixed_bugs/BUG-105-stream-error-not-rendered-in-board-dag-tasks.md) | merge 无 revision/基座、owner 缺席语义错；流错误只有 Presence 渲染 | revision + null 基座 + 缺席清 owner；三页签统一 StreamErrorNotice |
| **S2 symlink 穿透** | [108](../_archive/fixed_bugs/BUG-108-catalog-symlink-final-outside.md) / [113](../_archive/fixed_bugs/BUG-113-command-doc-symlink-outside-workspace.md) | workspace 可写目录的 symlink 被跟随读 | `safe-file`：lstat 非 symlink + realpath 在 root；catalog + 三条命令统一 |
| **S3 持久化/导出原子性** | [110](../_archive/fixed_bugs/BUG-110-governance-export-rm-before-rename.md) / [111](../_archive/fixed_bugs/BUG-111-saved-workspace-non-atomic-write.md) | 先删再 rename；settings 直接写 | 整 exports staging + backup 回滚；saved temp+rename + corrupt 可诊断 |
| **S4 warnings 传播** | [109](../_archive/fixed_bugs/BUG-109-catalog-warnings-dropped-in-audit-present.md) | 新增 warnings 只有 boot 消费 | audit 回执计数 + present/回扫逐条 warn |
| **S5 路径空白** | [107](../_archive/fixed_bugs/BUG-107-deliverables-audit-multi-space-path.md) | split+join 折叠连续空格 | 取原始剩余串 |
| **S6 lease PID 复用** | [106](../_archive/fixed_bugs/BUG-106-lease-pid-reuse-blocks-writer.md) | 只用 PID 存活判 stale | heartbeat mtime + 过期接管 + warning |

**收口**：10 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；`pnpm test` 238 files / 1827 tests、
`typecheck`/`lint`/`dup`/`verify` 全绿。证据与未验面 = [Note](../../notes/implemented/bug-fix/2026-11-13-followup-bug-sweep.md)。

## 2026-11-13 修复交接（根因组 G1–G7：BUG-090..103）

**用户指令（2026-11-13）**：「_backlog/bugs 这里又找到一堆bug，系统性地思考好怎么把这些bug能修好吧」+
「setup goal 静默，自主执行……直到所有bug解决了」「bug数量众多，所以我给你最多的轮次……直到那个所有的bug解决了」。
本句即本轮授权（材料性：host 行为 + 随包内容 + docs 合同 + 命令面），留痕 = Note。
终点 = 活跃清单清零、14 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/) 且 `审查：`/证据齐。

| 组 | 卡 | 同一根因 | 修法 |
|---|---|---|---|
| **G1 不可信 id 进路径** | [094](../_archive/fixed_bugs/BUG-094-bundle-manifest-id-path-traversal.md) / [102](../_archive/fixed_bugs/BUG-102-req-delivery-rule-path-traversal.md) | 模型可写 id 直接 `join` 进 home/pack 路径 | 单段 slug + residency 前缀 + 成员校验 |
| **G3 培养作用域/对账** | [090](../_archive/fixed_bugs/BUG-090-cultivation-revoke-unreachable-records-deletes-method.md) / [091](../_archive/fixed_bugs/BUG-091-cultivation-check-revoked-broken-unsafe.md) | home 方法层 vs workspace records；破坏性命令把空视图当全局空 | reachable 前置 + `--orphan` 显式确认；check 显式分 revoked/broken/invalid |
| **G2 存在≠可读** | [096](../_archive/fixed_bugs/BUG-096-deliverables-catalog-directory-eisdir.md) / [099](../_archive/fixed_bugs/BUG-099-deliverables-audit-nonexistent-final.md) | `existsSync` 当可读文件；审计不验当前对象 | `isFile()` + warnings + boot catch；audit 目标必须存在且是普通文件 |
| **G4 写入/迁移目标域** | [092](../_archive/fixed_bugs/BUG-092-cultivation-propose-empty-fields.md) / [093](../_archive/fixed_bugs/BUG-093-cultivation-legacy-migration-invalid-slug.md) | 工具入口只靠 schema required；迁移搬旧非法键 | trim 非空 + 往返校验；非法 slug 隔离 `.legacy-invalid/` |
| **G5 状态/事件配对** | [097](../_archive/fixed_bugs/BUG-097-workflow-runs-mispair-failed-call.md) / [098](../_archive/fixed_bugs/BUG-098-presence-pending-transition-shows-deleted.md) / [103](../_archive/fixed_bugs/BUG-103-tasks-tab-empty-despite-team-task-events.md) | 配对只看名字+顺序；状态迁移 else 兜底；任务板只信投影快照 | 用「产生 run 的证据」配对；状态显式分派；事件流补任务板 |
| **G6 发布失败路径/smoke** | [100](../_archive/fixed_bugs/BUG-100-export-dist-deletes-old-before-pack.md) / [101](../_archive/fixed_bugs/BUG-101-concurrent-home-smoke-stale-v2-and-lease-timing.md) | 先删后建；smoke 旧 schema + 单次快照 | staging→全成功再替换；smoke v3 + 轮询 lease |
| **G7 危险落点** | [095](../_archive/fixed_bugs/BUG-095-workspace-resolution-accepts-tmp-root.md) | 手写枚举漏 tmpdir | `dangerousRoots()` 从平台事实派生 |

**次序 = G1 → G3 → G2 → G4 → G5 → G6 → G7**（P1 先收口；同组先扫同类载体）。
**收口（2026-11-13）**：14 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；`pnpm test` 236 files / 1788 tests、
`typecheck`/`lint`/`dup`/`verify` 全绿；`concurrent-home-smoke` 与 `release-smoke` ALL PASS。
证据与未验面 = [Note](../../notes/archived/bug-fix/2026-11-13-deep-surface-bug-sweep.md)。

## 2026-11-12 修复交接（根因组 W/L/F/V：BUG-080..089）

**用户指令（2026-11-12）**：「_backlog/bugs 都有不少bug，你好好看一看，我们怎么系统性地把这些bug给解决了，它终点是所有bug都得解决，想清楚了之后就set up一个goal」
本句即本轮授权（材料性：host 模型可见文案/行为 + client UI + 随包内容 + docs 合同 + `notes/implemented` 决定），留痕 = Note。
终点 = 本文件活跃清单清零、十张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/) 且`审查：`与证据齐；`pnpm verify` / `pnpm test` / `pnpm typecheck` / `pnpm lint` 全绿。

十张卡同出 [启动策略 + wiki 回归/探索卡](../_archive/settled_issues/2026-11-12-startup-strategy-wiki-regression-exploration.md)（A1–A5 / H1–H13）。
按**根因**分四组，不逐症状打补丁：每组先定唯一事实源，再让所有载体消费它；每卡仍按「已修判定」留真红→绿证据。
逐卡修之前先做一次**同类载体扫描**（同组其它手写清单 / 词法路径 / 固定上限 / 整块排除面），把类修掉而不是只修点。

| 组 | 卡 | 同一根因 | 唯一事实源 / 修法 |
|---|---|---|---|
| **W workspace 权威与新鲜度** | [081](../_archive/fixed_bugs/BUG-081-strategy-panel-reads-session-workspace-command-writes-host.md) / [089](../_archive/fixed_bugs/BUG-089-boot-without-workspace-settings-not-injected.md) / [082](../_archive/fixed_bugs/BUG-082-strategy-panel-stale-wiki-check.md) | 同一份 `.dsh-company/startup.json` 有四处解释：面板按 Lead 会话盘读、命令/注入按 boot workspace、boot 无 workspace 时 section 根本不注册、派生 `wikiCheck` 无新鲜度契约 | 新增 `startupWorkspace(boot, agent)`：**会话 cwd 优先、boot 回退**，命令与 section 共用；section 无条件按 agent 注册并在 `agent/created` 补派生；派生检查带 `checkedAt`，过期只在「未刷新」态出现、绝不冒充当前可写/只读 |
| **F 盘上事实** | [084](../_archive/fixed_bugs/BUG-084-wiki-pointer-lexical-path-permission.md) / [085](../_archive/fixed_bugs/BUG-085-startup-options-read-limit-fixed-fixture.md) / [087](../_archive/fixed_bugs/BUG-087-wiki-template-copy-path-repo-only.md) | 用字符串/固定常量冒充盘上事实：词法路径判权限、64 行读上限对照内容增长、仓库相对路径给安装用户 | 权限判据 = 真实路径（`realpath`）+ `statSync().isFile()`；读上限从写方形状派生、截断 fail-loud + 内容预算门禁；模板按安装根给可执行路径，面板给当前部署的绝对路径 |
| **L 表达层单一源** | [080](../_archive/fixed_bugs/BUG-080-en-tab-title-map-missing-strategy.md) / [083](../_archive/fixed_bugs/BUG-083-company-settings-host-command-strings-mixed-language.md) | 页签/命令文案有第二份手写或单语载体：探针 `EN_TAB_TITLES`、host 命令 `description` / `SETTINGS_USAGE` / 未知字段错误 | 探针 en 标题从 `locales.ts` 同一份字典派生（不再手维护）；host 命令文案进同一字典、按语言注册/重注册；en 无 CJK 的 keyless 断言 |
| **V 验证面** | [088](../_archive/fixed_bugs/BUG-088-shipped-links-excludes-wiki-template.md) / [086](../_archive/fixed_bugs/BUG-086-strategy-button-tooltip-no-values.md)（+ 各组守卫） | 门禁为消假红整块排除，测试只证「在场」不证承诺行为 | 模板按模板自身根验链（不再整目录排除）；tooltip 值进 spec + 真页面断言；每组新 spec/门禁都留红证 |

**次序 = W → F → L → V**：W 先定 workspace/新鲜度契约（后面几组的读路径依赖它）；F 在同一 startup 模块收口盘上事实；
L 依赖 `settings-command` 的 W 重构后再动命令文案；V 独立收口并在每组补守卫。

**已定产品口径（BUG-081）**：启动策略跟随**会话所在项目**（Lead 会话 cwd；子会话继承 parent cwd，见 vendor
`packages/subagent/subagent/src/child-agent.ts`），boot workspace 只在会话无 cwd 时回退。面板本来就按 Lead 读；
命令与注入改齐即可，不为同一事实再造第二套解析。输掉的方案 = 「面板改读 host workspace」——需要新的
host→client 读面，且会话在别的项目时会显示另一个项目的策略；`/req` / `/prd` 的 `commandWorkspace` 不动
（公司数据根 ≠ 项目策略根）。本决定落 Note。

**逐卡收口**：先写 `## 已修判定`（可点名验证搭载的工作）再翻 `修复就绪`；落树翻 `修复已落地` 并记 `审查：agent` +
红→绿证据；最后 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/) 并同步两张索引。真页面/安装面按卡点名：
`ui-scene-smoke --isolated --lang en`（080/086）、`release-smoke`（087）、模板内坏链接红证（088）。

**收口（2026-11-12）**：十张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，两张索引同步；
`pnpm test` 236 files / 1761 tests、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm verify` 全绿；
`ui-scene-smoke --isolated --lang en` 10/10 无中文、`release-smoke` ALL PASS。
决定、红→绿证据与未验面 = [Note](../../notes/archived/bug-fix/2026-11-12-startup-strategy-wiki-bug-sweep.md)。

**2026-11-11 根因组 A（产品类型轴三处各自为政）——已收口**：允许值、默认值、播种各有一份事实。
三张卡已修并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；次序 = 先定单一来源 → 再校准默认 →
再让播种消费；证据 = [Note](../../notes/implemented/architecture/2026-11-11-product-type-single-source.md)。

| 卡 | 一句话 | 严重级 |
|---|---|---|
| —（本轮） | BUG-079 已修并迁 [fixed_bugs](../_archive/fixed_bugs/BUG-079-ceo-teammate-spawn-header-no-child-channel.md)：spawn/fork/retry 按 `childDepth > depth` 门控，control 消费同一座位；见 [Note](../../notes/implemented/architecture/2026-11-11-seat-spawn-depth.md) | — |
| —（本轮） | BUG-076 / 077 / 078 已修并迁 [fixed_bugs](../_archive/fixed_bugs/)：座位矩阵第二层（team 拆协作/spawn、九件套 guard + seat note、control 按 child 能力）；见 [Note](../../notes/implemented/architecture/2026-11-11-seat-matrix-team-collaboration.md) | — |
| —（本轮） | BUG-071 / 072 / 073 / 075 已修并迁 [fixed_bugs](../_archive/fixed_bugs/)：能力事实四载体（安装 / 座位 / header / 文档+内容）对齐；见 [Note](../../notes/implemented/architecture/2026-11-11-capability-seat-single-source.md) | — |
| —（本轮） | BUG-074 复核为**误报**（WeakSet 不挡 re-provide；`ctx.set` 不是 re-provide），已迁 [fixed_bugs](../_archive/fixed_bugs/BUG-074-per-agent-inject-not-reinstalled-on-service-change.md)：保留 guard + 注释 + 真 Cordis spec；见 [Note](../../notes/implemented/bug-fix/2026-11-11-inject-reentrancy-false-positive.md) | — |
| —（历史） | BUG-067 / BUG-068 / BUG-069 / BUG-070 已修并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)：pack 路径 / tier / 政策数字 / 委派真值四类声明↔载体对账；见 [Note](../../notes/archived/process/2026-11-11-declaration-carrier-gates.md) | — |
| —（历史） | BUG-064 / BUG-065 / BUG-066 已修并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)：方法契约（类型适用性 + 事实载体 + fail-closed）+ `method-contract` 门禁；见 [Note](../../notes/implemented/feature/2026-11-11-method-contract-type-facts.md) | — |
| —（历史） | BUG-056 已修并迁 [fixed_bugs](../_archive/fixed_bugs/BUG-056-quality-loop-verdict-hash-trailing-newline.md)：质量环裁决头哈希改由 pack 内 `verdict-hash.mjs` 回填；`未复验` 成为 audit warning | — |
| —（历史） | BUG-054 / BUG-055 已修并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)：dev/rehearsal kb 改由 seed.json 派生；team 角色包补任务书路径 + 署名行只抄真实文件 | — |
| —（历史） | BUG-051 / BUG-052 / BUG-053 已修并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)：worker family 的 control 过滤 + fan-out 诚实声明；`subagent_retry` 取消收敛 | — |
| —（历史） | BUG-050 复核为**环境陈旧误报**（dev profile 安装副本未更新），已迁 [fixed_bugs](../_archive/fixed_bugs/BUG-050-retry-depth-fix-fails-in-real-assembly.md)；BUG-045 / 046 / 047 / 048 / 049 已修 | — |
| —（历史） | BUG-045 / BUG-046 / BUG-047 / BUG-048 / BUG-049 全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)：retry 注册面/深度单源 + 越界可见拒绝；`list_subagents` 暴露引擎身份；handbook 按 worker family 派生；UI 金样随显示名收窄刷新 | — |
| —（历史） | BUG-034 / BUG-035 已修并迁 [fixed_bugs](../_archive/fixed_bugs/)：SA/SQA 证据链必查（时间源 + 故障路径耐受）+ 审计 Q8–Q11；2026-11-07 E2E v8 验收 | — |

## 2026-11-11 修复交接（根因组 S：BUG-076 / 077 / 078）

**用户指令（2026-11-11）**：「现在你再看看bug里头有3个新的bug……把这3个bug都修了，系统性的先看看明白。」
本句即本轮授权（材料性：host 模型可见文案/行为 + content + docs），留痕 = Note。

三张卡同一根因 = **座位矩阵只建了一半**：BUG-072 只建模了“能不能 spawn”一个布尔，其余座位面仍按
preset 或单一 Lead 布尔推导：
- **076** = support root 只撤了 spawn 守卫；vendor `team:policy`/`team:identity` 与任务/消息面仍在（ghost task）；
- **077** = 一个 `team` 通道同时表示“Lead 的 spawn 权”与“成员的协作面”，teammate 被误伤；
- **078** = 控制工具按 preset 装，不看这个座位有没有 child（CEO teammate 拿到死工具）。

修法不逐卡打补丁：先建一个 `DelegationSeat`（lead/teammate/support + teamLead/teamCollaborate/controlsChildren），
header/section、guard、control 三处都读它；team 在 header 拆成 `team collaboration` 与 `team spawn (Lead only)`；
guard 从 spawn 扩到九件套；control 按“这个座位能不能拥有 child”装（不按 preset/角色一刀切）。
次序 = seat 判据 + spec → header/section/guard → control → 文档与 Note。

**收口（2026-11-11）**：三张卡已修并迁 [fixed_bugs](../_archive/fixed_bugs/)，两张索引同步；
`pnpm test` 199 files / 1594 tests、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm verify`、`preset-smoke` 全绿。
证据 = [座位矩阵 Note](../../notes/implemented/architecture/2026-11-11-seat-matrix-team-collaboration.md)。

## 2026-11-11 修复交接（根因组 F/G/H：BUG-071..075）

**用户指令（2026-11-11）**：「_backlog/bugs 有不少bug你要看看……最后把所有的bug都修了吧，你先盘算盘算。」
本句即本轮授权（材料性：host 模型可见文案 + company-pack 公开行为 + preset skill + 文档），留痕 = Note。

五张卡按**根因**分三组，不逐症状打补丁：

| 组 | 卡 | 同一根因 | 修法 |
|---|---|---|---|
| **G 注入生命周期** | [074](../_archive/fixed_bugs/BUG-074-per-agent-inject-not-reinstalled-on-service-change.md) | 原假设 = 把可重入的 `ctx.inject` 当成“每 Agent 跑一次”的 setup；**实测证伪** = WeakSet 只挡重复 `agent/created`，re-provide 仍重跑；卡里的 `ctx.set` 复现不是 re-provide | 保留三个 WeakSet 在正确位置 + 注释；真 Cordis spec 钉「re-provide 重装 / `ctx.set` 不通知 / 重复 created 不重复装」；红证 = 把 WeakSet 挪进 callback 即红 |
| **F 座位能力面** | [071](../_archive/fixed_bugs/BUG-071-capability-header-not-installed-wording.md) / [072](../_archive/fixed_bugs/BUG-072-support-root-can-spawn-team.md) / [073](../_archive/fixed_bugs/BUG-073-readme-one-shot-child-team-tools-stale.md) | 同一个能力事实有四个载体（工具安装 / 座位权限 / header 文案 / README+合同），各说各话 | 071 = 文案改“本座位不可用”（安装 ≠ 可用）；072 = support preset 不作 team 座位（header/section 不列）+ per-agent `spawn_teammate` guard；073 = README 已知限制改现行事实并回链守卫 |
| **H 内容单源** | [075](../_archive/fixed_bugs/BUG-075-eng-teaming-schema-rule-duplicated.md) | 合同缩编只搬长段、没扫表格短句，形成“声明不复述 + 实际复述” | 五档表删 schema 引擎句，只留用法判据；全 preset 扫描同型残留 |

**次序 = G → F → H**：G 先做（独立；结论 = 误报，保留 guard + 补真 Cordis spec）；F 再动 header/guard/文档；H 最后收内容。
**收口（2026-11-11）**：五张卡已修/已证伪并迁 [fixed_bugs](../_archive/fixed_bugs/)，两张索引同步；
`pnpm test` 198 files / 1581 tests、`pnpm typecheck`、`pnpm lint`、`pnpm verify`、`preset-smoke` 全绿。
证据 = [座位 Note](../../notes/implemented/architecture/2026-11-11-capability-seat-single-source.md) ·
[注入生命周期 Note](../../notes/implemented/bug-fix/2026-11-11-inject-reentrancy-false-positive.md)。

**2026-11-11 后续（E5–E11，根因组 B/C/D/E）——已全部收口**：经营组 B/E（064–066）与
内容/门禁组 C（067–069）+ 委派语义（070）均已修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；
证据 = [经营组 Note](../../notes/implemented/feature/2026-11-11-method-contract-type-facts.md) ·
[声明↔载体 Note](../../notes/archived/process/2026-11-11-declaration-carrier-gates.md)。

## 2026-11-11 修复交接（内容/门禁组 C + D：BUG-067 / 068 / 069 / 070）

**用户指令（2026-11-11）**：按审计建议 064 → 065/066 → 067–069 → 070 排期继续收口。
四张卡同型 = 声明↔载体漂移（pack 路径 / tier 标签 / 政策数字 / `maxDepth` 例子）；
修法 = 新 `pack-content-paths` + `content-manifest` tier 对账 + `content-single-home` 派生词表 +
`base-clean` 个案语言 denylist + 委派真值表 spec；留痕 = Note。

| 卡 | 根因 | 修法 | 留痕 |
|---|---|---|---|
| [BUG-067](../_archive/fixed_bugs/BUG-067-process-docs-dead-pointers.md) | pack-relative 死指针 | 新门禁 `pack-content-paths`；4 处 process-docs 指针改类型包 | Note |
| [BUG-068](../_archive/fixed_bugs/BUG-068-base-clean-deployment-case-language.md) | 门禁判据窄于教义 | 服务类附赠整块搬 policy-lines；`base-clean` 加 charter 个案语言 denylist | Note |
| [BUG-069](../_archive/fixed_bugs/BUG-069-tier-policy-gate-coverage.md) | tier / 政策数字自由文本 | `content-manifest` 解析 `加载：` 对账；`content-single-home` 从 policy-lines 派生词表 | Note |
| [BUG-070](../_archive/fixed_bugs/BUG-070-delegation-maxdepth-example-wrong.md) | 文档例子违背绝对语义 | `delegation.md` 真值；vendor `resolveChildDepth` keyless spec | Note |

**收口（2026-11-11）**：四张卡已修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；`pnpm verify` / `pnpm test` /
`pnpm typecheck` / `pnpm lint` 绿；决定与红→绿证据 = [Note](../../notes/archived/process/2026-11-11-declaration-carrier-gates.md)。

## 2026-11-11 修复交接（经营组 B/E：BUG-064 / 065 / 066）

**用户指令（2026-11-11）**：「没事，出来的继续做……都修好」「按审计建议 064 → 065/066 → 067–069 → 070 排期」——
本句即本轮授权（材料性：presets / content / docs）。三张卡同型 = 方法没有声明类型 / 事实、缺了不 fail-closed；
修法 = 方法契约 + 事实载体（`kb/rates.md` / `kb/roster.md`）+ `method-contract` 门禁；留痕 = Note。

| 卡 | 根因 | 修法 | 留痕 |
|---|---|---|---|
| [BUG-064](../_archive/fixed_bugs/BUG-064-methods-not-product-type-aware.md) | 方法不随类型 | 10 个经营侧 skill 加方法契约；项目制方法只适用 hardware-software，business-software fail-closed；三个 workflow 加类型分派 | Note |
| [BUG-065](../_archive/fixed_bugs/BUG-065-cfo-rate-card-missing.md) | 费率无出处 | 新增 `content/company/rates.md` → seed `kb/rates.md`；CFO 方法改读；`<待填>` = 配置缺口 | Note |
| [BUG-066](../_archive/fixed_bugs/BUG-066-coo-person-level-staffing-without-roster.md) | 证据粒度错位 | 新增 `content/state/roster.md` → seed `kb/roster.md`；COO 三态区分配置缺口 / 真没人 | Note |

**收口（2026-11-11）**：三张卡已修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；`pnpm verify` / `pnpm test` /
`pnpm typecheck` 绿、`preset-smoke` ALL PASS；决定与红→绿证据 = [Note](../../notes/implemented/feature/2026-11-11-method-contract-type-facts.md)。

## 2026-11-11 修复交接（根因组 A：BUG-061 / 062 / 063）

**用户指令（2026-11-11）**：「_backlog/bugs 也发现了几个bug，你看一看，判断一下修的次序，我们把它都修好吧」——本句即本轮授权。
三张卡同根因（产品类型轴三处各自为政：允许值 / 默认值 / 播种），按「先定单一来源 → 再校准默认 → 再让播种消费」
次序修复；修复触碰 `presets/_shared/skills/product-definition/`、`content/{charters,templates,state,kb-setup,product-types}/`、
`docs/guides/` 与 host 代码（company-pack 公开行为 + docs 合同 = 材料性），按章程「材料性修复不自授权」本应请示；
用户本轮明确点名修复，按「已由用户授权的工作按原授权继续」执行；留痕 = Note。

| 次序 | 卡 | 根因 | 修法 | 留痕 |
|---|---|---|---|---|
| 1 | [BUG-061](../_archive/fixed_bugs/BUG-061-product-type-allowed-values-drift.md) | 允许值多源 + 幽灵第三类 | 类型目录 = 唯一枚举；agent 面改指针；新门禁 `product-type-sources`；`project-services` 标未来类型（沿用 2026-11-10 决定） | Note |
| 2 | [BUG-062](../_archive/fixed_bugs/BUG-062-default-product-type-contradicts-business.md) | 默认值不随业务 | 默认改 `business-software`；`/req check` 回执点名 company 回落来源 | Note |
| 3 | [BUG-063](../_archive/fixed_bugs/BUG-063-bootstrap-process-docs-always-hardware.md) | 播种不看类型 | seed 用 `{productType}` 占位；bootstrap/tools 解析 + 缺/未知 fail-closed | Note |

**收口（2026-11-11）**：三张卡已按上述次序修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；
`pnpm verify` / `pnpm test` / `pnpm typecheck` 绿、`preset-smoke` ALL PASS；决定与红→绿证据 =
[Note](../../notes/implemented/architecture/2026-11-11-product-type-single-source.md)。

**收口要求**：每卡按「已修判定」留真红→绿证据与 `审查：` 记录，再 `git mv` 到
[fixed_bugs](../_archive/fixed_bugs/) 并同步两张索引；`pnpm verify` + `pnpm test` 全绿
（TS 面加 `pnpm typecheck`）；改 preset skill 后跑 `preset-smoke`。

## 2026-11-10 修复交接（BUG-057）

**用户指令（2026-11-10）**：「先修 BUG-057；058 留决策」——本句即授权。BUG-057 触碰 pack 公开命令面
（`/req check` / `/prd check`），属材料性；留痕 = Note。

| 根因 | 卡 | 留痕 | 收口方式 |
|---|---|---|---|
| 操作员 slug 直接 `join` 进 deliverables 路径 | [BUG-057](../_archive/fixed_bugs/BUG-057-command-slug-path-traversal.md) | [Note](../../notes/implemented/architecture/2026-11-10-command-slug-boundary.md) | 共享 host-only `resolveDeliverablePath`（单段正则 + `relative` 纵深）；两条命令 spec 红→绿 + 真入口复跑 |
| dataBlocked 压成布尔、回执说「无 … 问题」 | [BUG-058](../_archive/fixed_bugs/BUG-058-command-datablocked-reason.md) | [Note](../../notes/implemented/bug-fix/2026-11-10-command-blocked-reason.md) | `CompanyRuntime.blockedReason` + `blockedCompanyText` 四处共用；guard/命令 spec 红→绿 + 无 workspace 真入口复跑 |
| 质量环 audit 的原文索引跨轮全局 | [BUG-059](../_archive/fixed_bugs/BUG-059-quality-loop-audit-r2-session-index.md) | commit 86410729 | `Map<sessionId,index>`；R2 新 verifier session 合成红→绿 + 真盘 R2 audit ALL PASS |
| 只读命令被启动态 dataBlocked 挡住 | [BUG-060](../_archive/fixed_bugs/BUG-060-readonly-command-session-workspace.md) | [Note](../../notes/implemented/bug-fix/2026-11-10-readonly-command-session-workspace.md) | `commandWorkspace` 用会话 cwd；`/req`/`/prd` 红→绿 + 无 workspace 启动真入口 success；写命令不改 |

## 2026-11-10 修复交接（第二轮：BUG-054 / BUG-055）

**用户指令（2026-11-10）**：「我有两个bug，你看一看，按照我们的流程把它修了吧」——本句即本轮授权。
BUG-055 触碰 `presets/` + `content/generic/`（company-pack 公开行为 = 材料性），按章程「材料性修复
不自授权」本应请示，但用户已在本轮明确点名修复，按「已由用户授权的工作按原授权继续，不重复请求批准」
执行；留痕按材料性规则给 Note。BUG-054 只动 `tools/` + tests + 指南事实句，非材料性，留痕记
`commit 684d09db`（工作树另有并发会话的 BUG-056 卡与 issue 卡改动，未纳入该提交）。

| 根因 | 卡 | 留痕 | 收口方式 |
|---|---|---|---|
| 旁路 fixture 与生产 seed 三份清单漂移（mirror 10 件 vs seed 14 件） | [BUG-054](../_archive/fixed_bugs/BUG-054-dev-rehearsal-kb-policy-lines-missing.md) | commit 684d09db | 新增 `tools/lib/core/kb-seeds.mjs`；mirror / `bundle-init` 只从 seed.json 派生；parity spec 钉同清单/同字节/only-fill |
| 角色包缺任务书字段、署名行写死默认路径 | [BUG-055](../_archive/fixed_bugs/BUG-055-team-role-packet-missing-taskbook.md) | [Note](../../notes/implemented/feature/2026-11-10-team-role-packet-taskbook.md) | 角色包加 `任务书` + `署名行`；spawn 前先落 `drafts/ceo.md`；署名行只抄真实路径；presets spec + 真模型探针 |

## 2026-11-10 修复交接（第三轮：BUG-056）

**用户指令（2026-11-10）**：「你这两个半修好了之后，现在又有多余的一个新的bug了，你就继续修」——
BUG-056 是第八轮 exploratory 中发现的 P2；本轮修复触碰 `presets/_shared/skills/quality-loop` 与
pack 内新脚本（company-pack 公开行为 = 材料性），用户点名即授权。留痕 = Note。

| 根因 | 卡 | 留痕 | 收口方式 |
|---|---|---|---|
| 裁决头 hash 靠手算（`tail \| shasum` 含尾随换行）；裁决后改产物无可见标记 | [BUG-056](../_archive/fixed_bugs/BUG-056-quality-loop-verdict-hash-trailing-newline.md) | [Note](../../notes/archived/feature/2026-11-10-quality-loop-verdict-hash.md) | pack 内 `verdict-hash.mjs`（`--fix`/`--check`/`--body`）+ skill/guide 只教工具 + audit `post-verdict-unverified` warning；keyless + self-test + 真盘 evidence |

**2026-11-10 修复交接（第一轮：BUG-051/052/053，已收口）**：

**用户指令（2026-11-10）**：「_backlog/bugs 里面还有3个bug，如法炮制，先琢磨清楚之后按照我们这个repo的来修复吧，你来看看系统性的是不是有些规律，而不是一个一个修」。
三张卡按根因分两组修复并归档；本轮真装配探针另确认：只跑 `tsc -b` 不会更新 `lib/index.js`，
必须先 `tsdown` 重建 bundle（BUG-050 同型教训）。

| 根因 | 卡 | 收口方式 |
|---|---|---|
| E 声明面 / 执行面分裂（capability surface 两份事实） | [BUG-051](../_archive/fixed_bugs/BUG-051-worker-orchestrator-leaf-cap-contract.md) ✅ + [BUG-052](../_archive/fixed_bugs/BUG-052-worker-leaf-control-surface.md) ✅ | 051 = 诚实声明（模型 `fanOut: parent-brief`，preset 不再承诺 1–2 硬数字，spec 钉文案）；052 = 硬过滤（control 工具 per-agent 安装，跳过 `WORKER_FAMILY_PRESETS`） |
| F 阻塞原语没有取消语义 | [BUG-053](../_archive/fixed_bugs/BUG-053-cancel-does-not-abort-subagent-retry.md) ✅ | `abortable` race + `ctx.subagents.interrupt(child)`，返回 `aborted`；keyless + 真装配 cancel 探针（35ms 收敛、无残留） |

**2026-11-09 修复后回归**：BUG-050 初报“retry 深度修复在真实装配失效”经复核为**环境陈旧误报**——
dev profile 的 `node_modules/dsh-company-pack` 是旧安装副本，`plugin add link:` 到当前源码后
CMO depth 2 正常返回 `depth-exceeded`。教训：真模型/真入口探针前先确认 profile 安装是当前源码/构建；
`pnpm test` + 重建 `lib` 都不能替代那一步。

**2026-11-08 六张卡同轮来源**：workflow + subagent 探索性测试（问题卡
[exploratory bug hunt](../_archive/settled_issues/2026-11-08-workflow-subagent-exploratory-bug-hunt.md)）。发现方向 =
R2 强制 workflow + 缺失/坏源（036）、R3 委派深度链（037）、R5 W 分支内再委派（038）、
R7 原样返回全量 rows 的溢出压力（039）、R10 后台 W 中模型自选文本回答（040）、RS1 宿主重启（041）；同轮当场修掉的两条（命名 child 双重回执、CEO sleep 轮询）
记在 [探索 Note](../../notes/archived/testing/2026-11-08-workflow-subagent-exploration-fixes.md) 与
[研究材料结果节](../_archive/research/workflow-subagent-exploration/2026-11-08-exploration-plan.md)。

**2026-11-07 BUG-034/035 收口**：两张 P1 同源——「属性没人测 = 属性不存在」。修法 = 两侧 skill 各加两条条件必查
（记录与时间可信、故障路径的耐受）+ `sa-sqa-quality-audit` 新增 Q8–Q11（SA 侧 + SQA 侧）+ 两条 keyless 用例；
E2E `2026-11-07-portable-overload-detection-v8` 的 SA/SQA 产物 Q1–Q11 全 PASS、收口审计 10/10。
顺带修掉一个让所有 skill 改动都失效的前置缺陷：两个子人格 preset 缺 `tool-skill`、persona 未点名先加载，
技能正文从没被模型读到（run#3/run#4 日志 0 次 skill 名）。教训同 2026-10-19 三张卡：
**量得再准，量的也可能是别的东西**——这次是「技能装上了 ≠ 模型读到了」。

**2026-10-19 BUG-028 收口**：闸门④认总锚（title 或 prompt 点名即算，依赖链一并传递），lingang-recon 由 3 条误报 → 0 条违规；
守卫 = `tests/tools/deliverables-audit.spec.ts` 两条 keyless 断言（锚粒度 + 依赖链）。教训同 BUG-014：
**锚的粒度选错**——判据把纪律的意图（有真跟进为证）翻译成了一种形状（每个 T 号各一条锚），
于是纪律自己鼓励的"一条复查盯全部缺料"反倒撞红。

**2026-10-19 三张卡收口**：BUG-025 四条判定逐条成立，已修迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；
BUG-026 经实证为**误报**（wire 视图 ownerName 273/273 齐全，卡读的是 projcache 的 **state** 行）
已修迁 [fixed_bugs](../_archive/fixed_bugs/BUG-026-owner-missing-from-team-projection.md)（2026-11-09 由 `settled_issues` 改归：误报卡仍进已修缺陷表）；
BUG-027 症状真实但**根因不成立**（`ready ?? readyOf()` 在真 wire 上不可达），按真根因（徽章渲染门槛不看
status）修复后迁 [fixed_bugs](../_archive/fixed_bugs/BUG-027-false-dependency-ready-badge.md)。

⚠ **三张卡共用的教训**：复现脚本必须指到**消费者真正读的那一层**。025 量的是盘上的 deliverables
（面板读的是动议表）、026/027 量的是 projcache 的 state（浏览器收的是 wire 视图）——
量得再准，量的也是别的东西。

BUG-001..022 已修迁、BUG-023 误报 [fixed_bugs](../_archive/fixed_bugs/BUG-023-cultivation-float-actions-dead.md)（2026-11-09 由 `settled_issues` 改归）、BUG-024 已修 [fixed_bugs](../_archive/fixed_bugs/README.md)。

## 2026-11-09 修复交接（本轮）

**用户指令（2026-11-09）**：「按照我们的流程排一个计划，之后逐一修复吧」「最好是系统性地看明白了，
从根上去解决……放在一块儿看看根上可能有问题，导致了两个现象或者三个现象」。五张卡（BUG-045..049）
已翻 `修复就绪`；本次修复触碰 company-pack 公开行为 / docs 合同，正常自授权不覆盖——本节用户明确指示
即授权（截至 2026-11-09 的授权记录）。修复按根因分组，不逐症状打补丁：

| 根因 | 卡 | 收口方式 |
|---|---|---|
| A 唯一期望源不覆盖后加能力面（声明↔运行时双源） | [BUG-049](../_archive/fixed_bugs/BUG-049-model-contract-retry-drift.md) ✅ + [BUG-045](../_archive/fixed_bugs/BUG-045-subagent-retry-depth-budget-bypass.md) ✅ | 模型声明合同载体与 retry 注册面/深度（从 `depthRows.subagent` 派生）；pack `SUBAGENT_RETRY_SURFACE` 成唯一运行时表；`subagent_retry` 按调用者 preset 预算放行/可见拒绝 |
| B worker family 边界按 ID 白名单 | [BUG-047](../_archive/fixed_bugs/BUG-047-worker-family-handbook-scope.md) ✅ | 模型声明 handbook 归属（archetype 派生）；pack 默认按 worker family 派生 skip 集合 |
| C 模型可见面窄于引擎 durable 语义 | [BUG-046](../_archive/fixed_bugs/BUG-046-parent-cannot-verify-child-preset-depth.md) ✅ | `list_subagents` 读 child header 暴露 `agentPreset`/`delegationDepth`，缺失显式 `unavailable` |
| D 显示名变化未触发 UI 金样刷新 | [BUG-048](../_archive/fixed_bugs/BUG-048-ui-golden-brand-name-drift.md) ✅ | 确认意图后刷新金样；补 content→金样同 diff 映射 |

**收口要求**：每卡按「已修判定」留真红→绿证据与 `审查：` 记录，再 `git mv` 到
[fixed_bugs](../_archive/fixed_bugs/) 并同步两张索引；`pnpm verify` + `pnpm test` 全绿（TS 面加
`pnpm typecheck`）；不修改 `vendor/dsh/`。

## 2026-11-08 修复交接（另一 Agent）

**用户指令（2026-11-08）**：“那这样我们可以先停一下，让另外一个Agent去修复发现的所有的bug。”
本区 6 张卡已翻 `修复就绪`：该翻转即门票；**因为修复会触碰 company-pack 公开行为 / docs 合同 /
常设指令，正常自授权不覆盖——本节的用户明确指示才是授权**。修卡不重新推敲范围，按各卡「已修判定」收口。

| 卡 | 级别 | in-repo 修复面（可改） | vendor 侧（只提上游，不改 `vendor/dsh`） |
|---|---|---|---|
| [BUG-036](../_archive/fixed_bugs/BUG-036-workflow-schema-enum-type.md) ✅ | P2 | 已修（2026-11-08）：`eng-teaming` 四条子集约束 + 合同钉子 `tests/contract/json-schema-subset.spec.ts` | `tool-workflow` 的 model-facing description / 子集校验提示（提案待上游） |
| [BUG-037](../_archive/fixed_bugs/BUG-037-root-team-tool-shadowing.md) ✅ | P2 | 已修（2026-11-08）：新增 `list_subagents` / `send_to_subagent`（官方 `ctx.subagents`，名字不被团队版 shadow）+ docs/§4 + `eng-teaming` | agent-team 的 `tryMembership` shadow（提案待上游；修好后退役两工具） |
| [BUG-038](../_archive/fixed_bugs/BUG-038-workflow-branch-nested-delegation-result.md) ✅ | P2 | 已修（2026-11-08）：`eng-teaming` 分支叶子规则 + 真跑观察（模型首轮自纠）+ 钉子 `workflow-contract-smoke` 第 6 条 | `workflow-ptc` 分支结果只取最后一轮结论（提案待上游） |
| [BUG-039](../_archive/fixed_bugs/BUG-039-workflow-result-truncation-lossy-spill.md) ✅ | P1 | 已修（2026-11-08）：vp-eng preset 抬 `maxResultChars` 到 200k；探针证 spill 全文 71,677 字符可读；钉子 `tests/contract/workflow-result-budget.spec.ts` | `tool-workflow` 默认值下先截断再落盘的语义（提案待上游） |
| [BUG-040](../_archive/fixed_bugs/BUG-040-workflow-schema-text-answer-discarded.md) ✅ | P2 | 已修（2026-11-08，产品规避）：`eng-teaming` 分支禁传 schema、改单行 JSON + 父 parse；smoke 第 7 条 | `runtime.ts` 缺形状不匹配诊断（上游提案保留，恢复 schema 前必须有） |
| [BUG-041](../_archive/fixed_bugs/BUG-041-host-restart-orphans-inflight-child.md) ✅ | P1 | 已修（2026-11-08）：`list_subagents` 带 `lastTurnEnd`（durable 日志读，RS1 实测 interrupted）；ops 部署前置一行 | resume 时补 `subagent/end` 通知（体验增强，不再阻塞） |

**收口要求**：每卡修完翻 `修复已落地`，写 `## 已修判定` 对应的真红→绿证据与 `审查：` 记录，再 `git mv`
到 [fixed_bugs](../_archive/fixed_bugs/) 并同步两张索引；`pnpm verify` + `pnpm test` 全绿；
不修改 `vendor/dsh/`（vendor 侧写清上游提案即可）。探索轮已落地的缓解（skill/docs/注释）不重复做，
先核对再补缺口；证据落 `runtime/tmp/explore/`（gitignored）或新 keyless spec。

## 2026-11-19 修复交接（根因组 A–G：BUG-263..282）

**用户指令（2026-11-19）**：「继续新的bug, _backlog/bugs 里面有最近exploratory test 发现的bugs, 你琢磨一下, 看看是否能系统性修起来. 计划有了后 setup goal 逐步按REPO的流程来推进。」——本句即本轮授权（材料性：门禁判据、发布管线与 docs-only 边界、content 合同、client 用户可见面；留痕 = 批次 Note `notes/archived/process/2026-11-19-guard-residuals-closure.md`）。BUG-212 仍挂起（见 suspended_bugs）。

20 张不是 20 个补丁。C17 的七条轴收成 **七个「判据的输入集靠人写」的根因**：每个守卫/降级面都只闭了上一轮被想到的形状，没闭「谁来决定输入集」。修法一律是**把输入集变成派生量或单一纯函数**，不是再补两条路径/两个 if。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 |
|---|---|---|---|---|
| **A 发布输入集** | [263](../_archive/fixed_bugs/BUG-263-pipeline-install-manual.md) / [264](../_archive/fixed_bugs/BUG-264-pipeline-market-index.md) | `RELEASE_PIPELINE_FILES` 是手写 5 条；改 install-manual/market-index 指纹不变（`107c586152b7` 前后同一值） | `releasePipelineFiles(root)` = `tools/release/*.mjs` + `tools/lib/release/*.mjs` 目录派生 ∪ 显式跨目录字节决定者（`pack-source` / `pin`）；spec 断言「目录里每个 .mjs 都在集内」+ 逐文件改字节指纹必变 | 1 |
| **B content 合同单一实现** | [265](../_archive/fixed_bugs/BUG-265-inventory-backslash-path.md) / [266](../_archive/fixed_bugs/BUG-266-inventory-symlink-file.md) / [267](../_archive/fixed_bugs/BUG-267-manifest-version-unvalidated.md) / [268](../_archive/fixed_bugs/BUG-268-seed-target-unsafe.md) / [269](../_archive/fixed_bugs/BUG-269-delivery-documents-refs.md) / [270](../_archive/fixed_bugs/BUG-270-check-rules-values.md) / [273](../_archive/fixed_bugs/BUG-273-content-required-dirs.md) / [274](../_archive/fixed_bugs/BUG-274-inventory-duplicate-gate.md) | 同一份 content 合同有**两份实现**（`checks/gates/content-manifest.mjs` vs `tools/lib/release/shipped-shape.mjs` 的 `contentManifestProblems`/`jsonSchemaProblem`），且跨引用判据只活在源树门禁（`seed-integrity`/`delivery-mode-sources`）里；重复项两门结论相反 | 新纯模块 `tools/lib/company/content-contract.mjs`：`contentRelProblem`（POSIX+反斜杠+盘符+NUL）、`contentManifestProblems({manifest,files,symlinks,read,requiredFiles,requiredDirs})`（version=1 / inventory 双向对账 / tiers / 必需目录由关键件派生 / JSON 跨引用）、`contentJsonProblems({rel,value,files})`（seed target 在 `.dsh-company/` 内且 source 在 inventory、delivery documents 的 `template` 与 `entry` 在场、check-rules `files` 形状与 `layers` 覆盖）；gate、`delivery-mode-sources` 与 shipped checker 同调一份，`files/symlinks` 由 `listContentFiles` 适配（symlink 显式拒绝） | 2 |
| **C dev 命令解析** | [271](../_archive/fixed_bugs/BUG-271-dev-command-pnpm-forms.md) / [272](../_archive/fixed_bugs/BUG-272-dev-command-probes.md) | `DEV_COMMAND` 是手写正则白名单；`pnpm -s test` / `pnpm exec` / `npm run` / `node probes/` 不在判据 | 新纯模块 `tools/lib/core/dev-command.mjs`：按**首词 + 包管理器子命令**解析（`pnpm\|npm\|yarn\|npx` × 旗标 × `run\|exec\|dlx\|<package.json scripts 名>`），`node\|tsx` 认 `tools\|checks\|tests\|probes/`，脚本名从 root `package.json` 派生；`checkSourceShape` 改为调用它 | 3 |
| **G release docs-only 边界** | [280](../_archive/fixed_bugs/BUG-280-release-docs-only-manual.md) / [281](../_archive/fixed_bugs/BUG-281-release-docs-only-rename.md) / [282](../_archive/fixed_bugs/BUG-282-release-stamp-check-asymmetry.md) | docs-only 判据 = `git diff --name-only` + 手写路径正则，**只看新路径**、把生成手册当 docs；`stamp`/`check` 两入口各写一份判据 | 新纯模块 `tools/lib/release/docs-only.mjs`（`--name-status -z` 解析、rename 的**旧路径也算**、生成物不在集合内）+ `tools/lib/release/readiness.mjs`（stamp/check 共用的就绪判据，含「手册 = 当前模板产物」同源校验，`dist-manual` 同调一份） | 4 |
| **D catalog 降级** | [275](../_archive/fixed_bugs/BUG-275-catalog-whitespace-final.md) / [276](../_archive/fixed_bugs/BUG-276-catalog-json-unreadable-silent.md) | 「可展示」被折成非空字节；读索引失败被当成空索引静默覆盖 | `final` 判据到 `trim()`；`readCatalogState` 为 corrupt/unsupported 时 warning + 旧索引备份后再写 | 5 |
| **F bundle 升级留痕** | [279](../_archive/fixed_bugs/BUG-279-bundle-upgrade-no-backup.md) | 升级路径只备份 v2（`legacyPath` 只在 legacy 分支），v3 版本升级直接覆盖 | v3 版本升级也返回版本化备份路径（`bundle.json.v3-<oldVersion>.bak`），写前 rename（writer 已有该分支） | 6 |
| **E gap 到 UI** | [277](../_archive/fixed_bugs/BUG-277-presence-revision-gap-not-consumed.md) / [278](../_archive/fixed_bugs/BUG-278-presence-unknown-status-label.md) | C16 修了读模型（`revisionGap`），**消费面没接**：`tasksFromTeamView` 丢掉 gap、未知 status 静默折成「待办」 | `TaskRow`/`BoardCard` 带 `revisionGap`/`statusGap`；任务板 + 看板各出一条 zh/en 成对文案（`company-ui-change-definition`）；读模型纯函数可测 | 7 |

**次序 = A → B → C → G → D/F → E → 重打 `_dist` → 证据/归档**：A 先立「发布字节由谁决定」的地基；B/C 同改 `tools/lib/release/shipped-shape.mjs`，背靠背做；G 收发布入口；D/F 是 host 运行时（与发布面正交，可并行）；E 动 client + 需要重建 `lib/client.js` 与刷新金样，放在重打前最后一步。一次重打覆盖 A/B/C/G 的 pipeline 指纹变化（同版用 `--prepare --force`）。

**证据口径**：先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；每卡红/绿写**同一条**可执行命令（B/C/A/G = 对应面的 keyless spec；D/F = 对应 host spec；E = `pnpm test tests/lib/presence tests/client`）；日志落 `runtime/tmp/c17-fix/`。批次 Note = 共享机制决定（七组七节：输入集派生 vs 逐条补路径、单一纯函数 vs 两处判据、UI 消费 vs 只修读模型）。

**终点** = 20 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡盲审 + `## 修复证据`；`pnpm verify` / `test` / `typecheck` / `coverage:ratchet` 绿；`_dist` 重打且 `release:shape` / `release --check` 绿。


**收口（2026-11-19）**：20 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `d13a0eb0`（主体）或 `4bc09e0c`（盲审收口时落地的 268/269/274/276/282）。
`pnpm release --prepare --force` 重打 0.11.9（137 entries，shipped-shape PASS）；`pnpm release --verify` 7 项真入口全绿（verify/test/release-smoke/company-entry/client-load/preset/present-catalog）；`pnpm release --check --allow-pre-publish-index` READY（`market-index.staged.json` 是仓库既有发布态，门禁默认要求显式确认）。
`pnpm test` 265 files / 2324 tests；`pnpm verify` ALL PASS；`typecheck`/`lint`/`dup`/`coverage:ratchet`（204 文件）绿；`ui-scene-smoke --isolated --expected` 金样一致（10 页签）。
独立盲审 = 两份互不知情的只读子代理，结论均 approve-with-notes（无产品 blocker；notes 已在 `4bc09e0c` 收口：seed 等价矩阵、delivery 单一判据、verify 前置、不可读索引 rename 兜底）。
共享机制决定、输掉的方案与未覆盖轴 = [批次 Note](../../notes/archived/process/2026-11-19-guard-residuals-closure.md)。
