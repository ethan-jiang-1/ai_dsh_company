# fixed_bugs/ · 已修复缺陷卡

从 [`../../bugs/`](../../bugs/README.md) 迁入。卡片保留文件名和讨论正文，状态行记录修复判定，卡顶写 `留痕：` 行（`Note <路径>` / `commit <sha>` / `none — 理由`；判据 = 章程「缺陷的通道」）。编号计数器唯一家 = [`../../bugs/README.md`](../../bugs/README.md)（本文件不复述数字，避免两处漂）。归档索引 = [`../README.md`](../README.md)，制度 = [`../../README.md`](../../README.md)。

## 修复流水（倒序）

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
