# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN>-<slug>.md`，新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 523；已分配 BUG-001..522。本目录与 [已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 一起算，取已分配最大号加一；编号在本文件维护。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

**活跃缺陷 50 张（第二轮探索合计 `BUG-473..522`）**：

| 编号 | 级别 | 状态 | 发现 | 领域 | 标题与文件 |
|---|---|---|---|---|---|
| BUG-473 | P1 | 调查中 | 2026-12-04 | client/presence | [`BUG-473`：`collectNonCompanySessionIds`/`subagentHistoryTargets` 读不存在的 `parentSessionId`（真实字段 `parentId`）](./BUG-473-client-subagent-isolation-and-history-reads-nonexistent-parentSessionId.md) |
| BUG-474 | P1 | 调查中 | 2026-12-04 | host/ledger | [`BUG-474`：`ensureSecondaryWorkspaceCatalog` 读废弃盘内文件而非 v3 账本，清空次盘呈递标记](./BUG-474-secondary-catalog-backfill-reads-deprecated-file-instead-of-v3-ledger.md) |
| BUG-475 | P1 | 调查中 | 2026-12-04 | host/workspace | [`BUG-475`：`workspace_doors` 冷水合漏读空白切 preset 投影且未排除已归档会话](./BUG-475-workspace-doors-cold-hydration-misses-preset-projection-and-archived-sessions.md) |
| BUG-476 | P1 | 调查中 | 2026-12-04 | host/delegation | [`BUG-476`：`compliance-guards` 用冻结 `header.cwd` 解析路径，`cd` 后可绕过交付写守卫](./BUG-476-compliance-guards-resolves-relative-paths-against-frozen-header-cwd.md) |
| BUG-477 | P1 | 调查中 | 2026-12-04 | host/run-bundle | [`BUG-477`：运行期丢 lease 后 `presented`/`/deliverables` 仍可写、未持锁卸载清锁且写败报成功](./BUG-477-runtime-lease-loss-write-gate-bypass-and-catalog-write-false-success.md) |
| BUG-478 | P1 | 调查中 | 2026-12-04 | host/ledger | [`BUG-478`：`applyAuditToLedger(..., true)` 未清旧 `dirVeto=false`，归档后成品被翻案退回未呈递](./BUG-478-audit-true-fails-to-clear-stale-dir-veto-on-archive.md) |
| BUG-479 | P1 | 调查中 | 2026-12-04 | host/ledger | [`BUG-479`：`presented-domain` 异步 `open()` 后调 `ctx.effect()`，重载期间抛 `INACTIVE_EFFECT` 并漏关句柄](./BUG-479-presented-domain-async-effect-throws-and-leaks-open-handle-on-reload.md) |
| BUG-480 | P1 | 调查中 | 2026-12-04 | host/cultivation | [`BUG-480`：`cultivation` `sessionFaceOf` 读冻结 `header.agentPreset`/`cwd`，切预设后权限校验错乱](./BUG-480-cultivation-session-face-reads-frozen-header-preset-instead-of-composed-preset.md) |
| BUG-481 | P1 | 调查中 | 2026-12-04 | host/cultivation | [`BUG-481`：`cultivation` `companyScopeOf` 死绑启动主盘，次工作区培养采纳/拒绝/提案全部被拒](./BUG-481-cultivation-blocks-all-secondary-company-workspaces-via-boot-root-check.md) |
| BUG-482 | P2 | 调查中 | 2026-12-04 | client/wiring | [`BUG-482`：`openContext(session)` 未关 HQ 遮罩且培养工坊取消竞态在返回前写入 `localStorage`](./BUG-482-open-context-session-leaves-hq-open-and-workshop-persists-cancelled-session.md) |
| BUG-483 | P1 | 调查中 | 2026-12-04 | client/i18n | [`BUG-483`：`baseHubInject` 用恒定引用 `ctx.locale.bind` 覆盖槽位 `t`，右栏热切语言失灵](./BUG-483-base-hub-inject-overwrites-reactive-slot-t-breaking-live-locale-switch.md) |
| BUG-484 | P1 | 调查中 | 2026-12-04 | client/hq | [`BUG-484`：`CompanyHqPage` 缺 `keepAliveVisited` 且 `ISessions` 无 `rename`，中断创建留 `"未命名"` 会话](./BUG-484-hq-cultivation-cancel-mid-create-skips-rename-leaving-unnamed-session.md) |
| BUG-485 | P1 | 调查中 | 2026-12-04 | client/cultivation | [`BUG-485`：`CultivationCompose` 因 `capped === 0` 门控在超 8 个会话时丢弃点中的 `messageId`](./BUG-485-cultivation-compose-drops-clicked-message-context-when-over-8-sessions.md) |
| BUG-486 | P1 | 调查中 | 2026-12-04 | client/delegation | [`BUG-486`：`openSubagentAside`/`openMemberAside` 硬编码 `continuable` 与 `leadOf` 破坏只读与嵌套路由](./BUG-486-subagent-aside-hardcodes-continuable-mode-and-root-parent.md) |
| BUG-487 | P1 | 调查中 | 2026-12-04 | client/ui | [`BUG-487`：`.wk-hq-cultivation-chat` 缺有限高度 flex 布局，破坏内嵌聊天输入框吸底与视口变量](./BUG-487-hq-cultivation-chat-breaks-embedded-conversation-sticky-composer.md) |
| BUG-488 | P1 | 调查中 | 2026-12-04 | client/ui | [`BUG-488`：`.wk-session-pulse-tag-outline` CSS 优先级低于 `Tag.module.css`，浅色主题对比度不足](./BUG-488-session-pulse-outline-tag-loses-css-specificity-causing-low-contrast.md) |
| BUG-489 | P2 | 调查中 | 2026-12-04 | client/ux | [`BUG-489`：`MotionDossierTab`（`keepMounted: true`）切动议不重置检查态且缺异步竞态保护](./BUG-489-motion-dossier-retains-stale-check-state-across-address-switches.md) |
| BUG-490 | P2 | 调查中 | 2026-12-04 | client/cultivation | [`BUG-490`：`hasActiveCompanySession` 放行无 preset 会话致意图滞留，重试按钮丢 `Escape` 焦点](./BUG-490-has-active-company-session-allows-presetless-and-picker-retry-loses-focus.md) |
| BUG-491 | P1 | 调查中 | 2026-12-04 | lib/docs | [`BUG-491`：`requirements-check` 在含 `TC` 时将上游 `MR`/`REQ`/`IF` 全部要求被 `TC` 直接覆盖，且绕过 `downstreamLayer` 相邻层覆盖检查](./BUG-491-requirements-check-tc-scope-breaks-transitive-and-adjacent-coverage.md) |
| BUG-492 | P1 | 调查中 | 2026-12-04 | lib/docs | [`BUG-492`：`requirements-check` 将末尾非需求小节（如 `## Open items`）吞入最后一个 `REQ`/`IF` 定义导致字段覆盖与虚假编号错误](./BUG-492-requirements-check-trailing-non-req-heading-bleeds-into-last-definition.md) |
| BUG-493 | P1 | 调查中 | 2026-12-04 | host/delegation | [`BUG-493`：`company-session-pulse` 孤儿后台 `wf:*` 永久锁死子代理跟踪且 `spawn_teammate` 结束后即丢失活跃计数](./BUG-493-company-session-pulse-orphan-workflow-blocks-subagents-and-misses-teammate-active-tracking.md) |
| BUG-494 | P1 | 调查中 | 2026-12-04 | host/commands | [`BUG-494`：`prd-gate` 调用 `checkReq` 时未传入产品类型规则选项，导致 `present` 门禁放行 `/req check` 会拒绝的非法 `productType` 与越权需求层](./BUG-494-prd-gate-omits-product-type-and-rules-options-from-check-req.md) |
| BUG-495 | P2 | 调查中 | 2026-12-04 | lib/docs | [`BUG-495`：`prd-check` 的 `parsePrdSlices` 拒绝标准带对齐冒号的 Markdown 表格分隔行（`\|:---\|` / `\|:---:\|`）](./BUG-495-prd-check-rejects-gfm-aligned-table-separator-lines.md) |
| BUG-496 | P2 | 调查中 | 2026-12-04 | presets | [`BUG-496`：`worker-researcher` preset 系统提示仍引用已卸掉的 `session_search` 能力](./BUG-496-worker-researcher-preset-mentions-unmounted-session-search.md) |
| BUG-497 | P1 | 调查中 | 2026-12-04 | host/cultivation | [`BUG-497`：`cultivation` 对 `.dsh-company` 符号链接抛未捕获 `UnsafeCompanyPathError` 且只读穿透](./BUG-497-cultivation-uncaught-unsafe-company-path-error-and-symlink-blind-reads.md) |
| BUG-498 | P1 | 调查中 | 2026-12-04 | host/cultivation | [`BUG-498`：`readSessionContext` 泄漏 `observeSession` 租约，冷会话永久钉死内存](./BUG-498-read-session-context-leaks-observe-session-lease-pinning-cold-sessions.md) |
| BUG-499 | P1 | 调查中 | 2026-12-04 | host/cultivation | [`BUG-499`：`readDeliverableContext` 空白 `label` 写入空 `title` 致 `contexts` 损坏](./BUG-499-read-deliverable-context-emits-empty-title-corrupting-saved-contexts.md) |
| BUG-500 | P2 | 调查中 | 2026-12-04 | lib/cultivation | [`BUG-500`：`collectSessionTurns` 仅认字符串时间，丢弃真实 v4 数值时间戳 `at`](./BUG-500-collect-session-turns-ignores-numeric-event-time-on-real-v4-events.md) |
| BUG-501 | P1 | 调查中 | 2026-12-04 | host/delegation | [`BUG-501`：`subagent-retry` 重试抛错泄漏首轮输出且虚增失败启动的 `attempts`](./BUG-501-subagent-retry-leaks-previous-attempt-output-on-error-and-miscounts-failed-start.md) |
| BUG-502 | P2 | 调查中 | 2026-12-04 | lib/deliverables | [`BUG-502`：`deliverables-catalog` `parseMeta` 未剥围栏与 HTML 注释（与 `BUG-381` 分叉）](./BUG-502-deliverables-catalog-parse-meta-ignores-fences-and-html-comments.md) |
| BUG-503 | P2 | 调查中 | 2026-12-04 | lib/docs | [`BUG-503`：`markdown-shape-core` 跨行内联 HTML 注释闭合行吞掉 `-->` 后结构文本](./BUG-503-markdown-shape-drops-trailing-content-after-multiline-inline-comment-close.md) |
| BUG-504 | P1 | 调查中 | 2026-12-04 | lib/docs | [`BUG-504`：`requirements-check` 表格行把 `V&V` 矩阵里上游编号误注册成重复定义](./BUG-504-requirements-check-table-rows-registers-upstream-ids-as-vv-definitions.md) |
| BUG-505 | P2 | 调查中 | 2026-12-04 | lib/docs | [`BUG-505`：`requirements-check` `metaLayers` 静默吞 `layers:` 坏标量并回退 `DEFAULT_LAYERS`](./BUG-505-requirements-check-meta-layers-silently-ignores-malformed-scalar-and-falls-back.md) |
| BUG-506 | P2 | 调查中 | 2026-12-04 | lib/docs | [`BUG-506`：`prd-check` 英文模式下漏出中文报错且 `- acceptance:` 下空行截断 AC](./BUG-506-prd-check-leaks-chinese-errors-and-truncates-acceptance-on-blank-lines.md) |
| BUG-507 | P1 | 调查中 | 2026-12-04 | host/run-bundle | [`BUG-507`：`bootstrap` `planBootstrap` 用 `existsSync` 放行 symlink 且 `planRoleBackfill` 遇目录抛 `EISDIR`](./BUG-507-bootstrap-exists-sync-bypasses-symlink-checks-and-plan-role-backfill-crashes-on-dir.md) |
| BUG-508 | P1 | 调查中 | 2026-12-04 | host/workspace | [`BUG-508`：`syncSecondaryCompanyWorkspace` 向 `corrupt`/`unsupported` 次工作区回填写入](./BUG-508-sync-secondary-workspace-writes-into-corrupt-or-unsupported-bundle.md) |
| BUG-509 | P2 | 调查中 | 2026-12-04 | host/ledger | [`BUG-509`：`resolveEventWorkspace` 对公司工作区子目录会话静默丢弃 `deliverables/presented`](./BUG-509-resolve-event-workspace-drops-presented-events-from-subdirectories.md) |
| BUG-510 | P2 | 调查中 | 2026-12-04 | host/commands | [`BUG-510`：五个斜杠命令未接 `blockedReasonEn`，英文模式下 `dataBlocked` 回执泄漏中文](./BUG-510-five-slash-commands-omit-blocked-reason-en-leaking-chinese-in-en-mode.md) |
| BUG-511 | P2 | 调查中 | 2026-12-04 | host/commands | [`BUG-511`：`/company-settings` 英文写败漏中文、`unsafe` 误报损坏且 `<path>` 占位回执撒谎](./BUG-511-settings-command-leaks-chinese-errors-misreports-unsafe-and-lies-on-placeholder-wiki.md) |
| BUG-512 | P1 | 调查中 | 2026-12-04 | host/commands | [`BUG-512`：`/delivery check` 将 symlink/越界文件折算为 `missing` 且 `unsafe` 提示硬编码英文](./BUG-512-delivery-command-collapses-unsafe-paths-into-missing-and-hardcodes-english-unsafe-msg.md) |
| BUG-513 | P1 | 调查中 | 2026-12-04 | host/commands | [`BUG-513`：`/req check` 静默忽略不安全 symlink 文档，且 `ensureCompanyRoot` 在英文下漏中文](./BUG-513-req-check-ignores-unsafe-symlink-docs-and-leaks-chinese-root-errors.md) |
| BUG-514 | P1 | 调查中 | 2026-12-04 | host/commands | [`BUG-514`：`registerLocalizedCommand`/`signoff-tool` 非原子 `dispose(); register()` 在卸载期抛 `INACTIVE_EFFECT`](./BUG-514-localized-command-and-signoff-tool-non-atomic-reregister-throws-inactive-effect.md) |
| BUG-515 | P2 | 调查中 | 2026-12-04 | client/ui | [`BUG-515`：`TeamToolCard` 的 `interrupt_agent` 误读 `args.name` 且漏译 3 个 `team_task_update` 动作](./BUG-515-team-tool-card-reads-wrong-arg-for-interrupt-and-misses-task-actions.md) |
| BUG-516 | P1 | 调查中 | 2026-12-04 | client/ux | [`BUG-516`：`SignoffComposerCard` 因 `matched.answer` 引用变重置锁且缺宽度/内滚限高](./BUG-516-signoff-composer-resets-submit-lock-on-answer-ref-and-lacks-scroll-width-bounds.md) |
| BUG-517 | P2 | 调查中 | 2026-12-04 | client/tabs | [`BUG-517`：`DeliverablesTab` 切会话不重置 `filter` 且漏掉 `active`/`archive` 空计数恢复](./BUG-517-deliverables-tab-retains-stale-active-or-archive-filter-across-session-switches.md) |
| BUG-518 | P1 | 调查中 | 2026-12-04 | client/entry | [`BUG-518`：`registerSidebarIdentity` 跨盘错抓首会话品牌且 `registerTitle` 离席后滞留 `document.title`](./BUG-518-sidebar-identity-pick-target-cross-workspace-brand-and-stale-document-title.md) |
| BUG-519 | P1 | 调查中 | 2026-12-04 | content | [`BUG-519`：公司手册 `content/AGENTS.md` 误教成员写 `type` 而非 `productType` 至 `meta.md`](./BUG-519-company-handbook-agents-md-instructs-writing-type-instead-of-product-type-in-meta.md) |
| BUG-520 | P1 | 调查中 | 2026-12-04 | presets/content | [`BUG-520`：`quality-loop` 等技能仍要求跑 `node`/shell 测试，但全公司已摘除 `tool-bash`（`BUG-428`）](./BUG-520-quality-loop-and-producer-skills-require-bash-commands-without-tool-bash.md) |
| BUG-521 | P2 | 调查中 | 2026-12-04 | presets/skills | [`BUG-521`：`vp-eng` 技能 `tech-feasibility-review` 硬编码过时「8 人无运维」，与 16 人 + 2 SRE 冲突](./BUG-521-vp-eng-tech-feasibility-skill-hardcodes-stale-8-person-no-ops-headcount.md) |
| BUG-522 | P2 | 调查中 | 2026-12-04 | client/ux | [`BUG-522`：`RoleProfileTab` 过滤 `motion-ledger.md` 漏掉 `VPE`/`VPS` 缩写与中文角色名](./BUG-522-role-profile-tab-ledger-filter-misses-role-short-abbreviations-and-zh-labels.md) |

（前期归档：`BUG-448..472` 已于 2026-12-04 整批按 6 组根因修毕带证并归档至 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md)，共 25 张；`BUG-432..447` 已归档，共 16 张。）

## 修复交接 · 2026-12-04 新界面探索三批（进行中）

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-503 / BUG-502 / BUG-492 / BUG-504 / BUG-505 / BUG-491 / BUG-495 / BUG-506 | `markdown-shape-core` 跨行注释吞尾、`deliverables-catalog` 裸 `split`、需求/PRD 解析切片与 `tcScope` 传递/相邻层覆盖断裂、GFM 对齐与空行/双语漏接 | 修 `markdown-shape-core` 闭合行切片并让 `parseMeta` 复用 `scanDocumentDetailed`；收口 `requirements-check` 标题截断、`V&V` 首列 `TC` 识别、`layers:` 坏标量与正交传递 `tcScope`；`prd-check` 认 GFM 对齐分隔行、跳过 `acceptance`/列表块内空行并补齐 `tr` | 1 | 待实施 |
| B | BUG-475 / BUG-476 / BUG-480 | `workspace_doors`、`compliance-guards` 与 `cultivation` `sessionFaceOf` 读冻结创建头 `header.agentPreset`/`header.cwd` 并漏滤归档会话 | 对齐 `composedPresetOf`、`agent-preset/selected` 投影、`workingDirectory` 实时工作目录与 `archivedSessionIds` | 2 | 待实施 |
| C | BUG-474 / BUG-481 / BUG-508 / BUG-509 | 次工作区与子目录同步/事件路径绕开 v3 `ledgerForWorkspace`、`bundle.json` 损坏/高版本守卫、`.dsh-company` 驻留校验与祖先工作区归位 | 次盘补建目录接入 `ledgerForWorkspace`；`syncSecondaryCompanyWorkspace` 加驻留与 `readBundleManifestState` 守卫；`resolveEventWorkspace` 与 `companyScopeOf` 对齐合法次盘与子目录归位 | 3 | 待实施 |
| D | BUG-477 / BUG-479 / BUG-514 | 运行期 `write-gate` 锁态与 `!lease.acquired` 卸载脱节、catalog 写败假成功，以及异步打开/语言订阅回调在 Cordis `UNLOADING` 期触发 `INACTIVE_EFFECT` | 为 `write-gate` 加 owner token 并全链路实时校验、catalog 写败报 error；`presented-domain` 与 `localized-command`/`signoff-tool` 同步注册 `effect` 清理与活跃守卫 | 4 | 待实施 |
| E | BUG-507 / BUG-512 / BUG-513 / BUG-494 / BUG-510 / BUG-511 | `bootstrap`/斜杠命令用 `existsSync`/`readTextInside` 折叠 `unsafe` 为 `missing`/`EISDIR`、`prd-gate` 漏传 `productType` 规则、5 命令漏 `blockedReasonEn` 及 `/company-settings` 状态与回显失真 | `bootstrap`/命令统一改用 `lstat`/边界安全读（`readCompanyFileAt`）与 `{ lang }`；抽取 `prd-gate` 与 `/req check` 共享规则选项构建；全量接入 `blockedReasonEn` 并修 `settings-command` `unsafe` 与 `<placeholder>` 一致性 | 5 | 待实施 |
| F | BUG-493 / BUG-501 | `company-session-pulse` 孤儿 `wf:*` 阻塞 `subagent/catalog` 且缺 `team/member` 追踪；`subagent-retry` 重试异常继承旧 `last` 且虚增失败启动 `attempts` | 移除 `hasActiveWorkflow` 阻塞并按 `team/member` 状态追踪活跃成员；`subagent-retry` 每轮清零 `last` 并在 `startActivation` 成功后再计 `attempts` | 6 | 待实施 |
| G | BUG-497 / BUG-498 / BUG-499 / BUG-500 | `cultivation` 漏抓 `UnsafeCompanyPathError` 且读路径绕过 `.dsh-company` symlink、`readSessionContext` 漏放 `observeSession` 租约、`readDeliverableContext` 空白 `label` 写入空 `title`、`collectSessionTurns` 丢数字时间戳 | 统一转译/捕获 `UnsafeCompanyPathError` 并守卫读路径 `.dsh-company`；`try/finally` 释放租约；`trim()` 判空回退与 `eventTimeIso` 兼容数字毫秒时间 | 7 | 待实施 |
| H | BUG-473 / BUG-486 / BUG-518 / BUG-482 / BUG-484 / BUG-485 / BUG-490 / BUG-483 / BUG-489 / BUG-517 / BUG-516 | 客户端读 `parentSessionId` 假字段与硬编码 `continuable`/`leadOf`、跨盘品牌串台/标题滞留、工坊创建与取消竞态、`capped > 0` 丢消息上下文、`baseHubInject` 覆盖响应式 `t`、`keepMounted` 状态/锁/过滤残留 | 对齐 `parentId`/真实 `node.mode`/`node.parentId` 与工作区绑定的品牌/标题还原；修 `openContext`/`HqCultivationWorkshop`/`CompanyHqPage`/`CultivationCompose`/`hasActiveCompanySession` 竞态与筛选；移除 `baseHubInject` `t` 覆盖并按 `address`/`sessionId`/`matched.key` 重置 | 8 | 待实施 |
| I | BUG-487 / BUG-488 / BUG-515 / BUG-522 | `.wk-hq-cultivation-chat` 缺有限高度 flex 布局、`.wk-session-pulse-tag-outline` CSS 特异性不足、`TeamToolCard` 错读 `args.name` 与漏译动作、`RoleProfileTab` 漏 `ROLE_SHORT`/中文别名 | 补齐 `.wk-hq-cultivation-chat` flex 限高与 `.wk-session-pulse` 高权重选择器；`TeamToolCard` 读 `target` 并补双语枚举；`RoleProfileTab` 复用 `ROLE_COPY`/`ROLE_SHORT` 全别名匹配 | 9 | 待实施 |
| J | BUG-519 / BUG-496 / BUG-520 / BUG-521 | `content/AGENTS.md` 字段名错写 `type`、preset/技能文稿残存已卸载 `session_search`/`tool-bash` 与过时 8 人编制 | 修正 `content/AGENTS.md` 为 `productType`（守预算）、清理 `worker-researcher` 与 `tech-feasibility-review` 过时引用、提供无 shell 的 `quality_loop` 校验工具/技能指引并同步 replay sidecar | 10 | 待实施 |

## 修复交接 · 2026-12-04 新界面探索二批（已结）

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-470 / BUG-448 / BUG-455 | Host `handbook`/`startup-prompt`/`seat`、Client `company-user-text` 与 `createMergedAttentionObservable` 仅排除 support 黑名单或在预设实时切换 `standard` 时漏调 `recompute()` | 宿主与用户文本统一收口为 `isRoleId` 公司角色白名单（`handbook` 自定义 `skipPresets` 下亦拒 `standard`）；`attention-source` 在排除集变更或扫描清单归零时同步清空历史并调用 `recompute()` | 1 | commit `abe11223` / `a99be0ca` |
| B | BUG-451 / BUG-452 / BUG-465 / BUG-466 / BUG-471 | `StartupStore` 与 `useCultivationPanelData` 缺会话/工作区隔离键，Host `/req`/`/prd`/`/delivery`/`/deliverables`、live `deliverables/presented` 事件与次盘 `startup-options.json` 仍假设单启动主盘 | `StartupStore` 按 `sessionId` 键控并异步清空、`useCultivationPanelData` 按 `syncedSessionId` 原子切换；`commandWorkspace` 优先安全会话 `cwd`，新增 `createPresentedLedgerOpener` 隔离多工作区单 Domain 句柄，并在次工作区冷启接入 `startupWatch.sync` | 2 | commit `f0c9d520` |
| C | BUG-449 / BUG-453 / BUG-454 / BUG-468 / BUG-469 | `HqCultivationWorkshop` 对假 `'hq-none'` 调轮询 RPC、缓存键缺 `viewerRole`、工坊新建未命名暴露侧栏、消息培养忽略 `messageId` 且无活跃主会话仍发孤立意图并报 `success` | 门控 `enabled: mainSessionId !== undefined`、缓存键 `dsh-company-hq-cultivation:<mainSessionId>:<viewerRole>` 并校预设/归档；工坊命名持久化且分 owner 维护 `#wk-hidden-workshop-rows`；新增 `pickSessionTurnByMessageId`；双入口复用 `archivedSessionIdsFromContext` + `hasActiveCompanySession` 拦截孤立意图 | 3 | commit `98aad91d` / `a99be0ca` |
| D | BUG-450 / BUG-456 / BUG-458 / BUG-463 | 跨会话待办扫查排除 `subagent`、把 0 事件空白根会话 `past cursor -1` 当 I/O 失败、`companySessionPulse` 对后台 `workflow` `subagent/catalog` 重复计次与泄漏 `child:*`、`teamWithEventTasks` 漏 `lead` 并复用前任名字 | 纳入 `subagentHistoryTargets`/`subagentCatalogLabels`（`pulseSig` 兼容summary 回退）；`cursor < 0` 视作合法空事件流并排除 `blank: true`；`subagent/catalog` 守卫 `!hasPendingCall && !hasActiveWorkflow`；`teamWithEventTasks` 映射 `teamId -> 'lead'` 且仅同 `ownerId` 复用名字 | 4 | commit `8e2a094c` / `a99be0ca` |
| E | BUG-457 / BUG-459 / BUG-462 / BUG-467 | `presented-domain`/`mergePresented` 丢失 `dirVeto`/`dirSlugs`、`workspace-fence` 永久缓存 `wikiRoot`、`workspace_doors` 漏冷会话/`agent-preset/selected`/未规范 `cwd`、`compliance-guards`/`prd-gate` 大小写敏感 | 补齐 domain schema/`applyAuditToLedger`/`mergePresented` 的 `dirSlugs`/`dirVeto`；`wikiCache` 绑定 `startup.json` lstat 与目录存在性；`workspace_doors` 规范化 `cwd`、监听 preset 重选、去重合并冷会话；交付围栏统一大小写比对且保留 `prd-gate` symlinkTraversal 校验 | 5 | commit `96a1a2b1` / `c2b6ce6a` / `a99be0ca` |
| F | BUG-460 / BUG-461 / BUG-464 / BUG-472 | `GuideEntry` 未用 `useTabInfo(..., { replaceTab: true })` 且无视 `> 4` 省略、`openOnSessionSurface` 异步返回 `void` 使 `openContext` 假报 `ok:true`、`company-ops`/`archive` 跳转不关 HQ 遮罩、`DreamTeamBrandName` 无单行省略 | `GuideEntryWithTabInfo` 消费原窗格动作且有 `entryId` 时遵守紧凑折叠；`openOnSessionSurface` 返回 Promise 传递异常与 1500ms 超时；`company-ops`/`archive` 及 `makeOpenMember` 统一接 `returnToMain`；`Brand.tsx` 与 `styles.ts` 补 `.wk-sidebar-brand-name` 单行省略与 `title` | 6 | commit `d9edecdc` |

## 修复交接 · 2026-12-04 新界面探索批（已结）

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| 1 | BUG-432 / BUG-433 / BUG-434 / BUG-435 / BUG-436 / BUG-437 / BUG-446 | `attention.ts`、`company-session-pulse.ts` 与 `workspace-text.ts` 对 DSH v4 `tool/result`/`user-question-reply`/`subagent-settled`、`mode: timed`、`activation`/异步委派生命周期、`turn/end` 审批清算及 `signoffCount` 未对齐 | 抽共享 DSH v4 事件解析原语 `src/lib/presence/session-events.ts`，统一 `pendingQuestions`/`pendingApprovals`/`companySessionPulse` 与 `deriveCompanySessionStage` | 1 | commit `690ef1c1` / `d07067bd`（见归档各卡） |
| 2 | BUG-438 / BUG-439 / BUG-444 / BUG-445 / BUG-446(part1) | 跨会话历史扫描漏 `archivedSessionIds`、`StrategyButton`/HQ/AttentionTab 漏 `isRoleId` 守卫、非启动工作区冷启漏 `deliverables-index.json`、非 CEO 阶段徽标覆盖角色标且菜单与 HQ 谓词分叉 | `historyCandidates` 增加 `excludeIds` 并全链路接入、`StrategyButton`/HQ/`AttentionTab` 严守 `isRoleId`、Host 补建多工作区成品索引、`RoleBadge` 保留角色身份且 `SessionRowHqMenuItem` 对齐 HQ | 2 | commit `45b3d56c` / `1e335683` |
| 3 | BUG-440 / BUG-441 / BUG-447 | 侧栏信号与固定深底 HoverCard `Tag[tone=info]` 对比度不足、窄屏左槽缺 `min-width: 0` 与 `28px` 齐高、`RoleBadge`/`CommandScopeHint`/HQ 缺 ARIA、双语文案与死键未收口 | `styles.ts` 用自适应高对比令牌与弹性缩略、`RoleBadge`/`CommandScopeHint`/`ambient-chrome`/`company-hq` 补 ARIA、`locales.ts` 补单复数并清理 14 个死键与旧黑话 | 3 | commit `d7d225e7` |
| 4 | BUG-442 / BUG-443 | 除 CEO 外 5 位高管仍强制每轮读 `CHARTER`+3 篇日记并写纪要；行为评估语料 `ceo-no-ghostwriting-cmo*`/`ceo-product-def-two-piece*` 与现行单职能 `vp_cmo` 及合法过程稿规则冲突 | 5 位高管 persona 同步轻重自适应分流并刷新 replay sidecars；对齐语料单职能委派里程碑与按用例过程稿/MCP 运行态白名单（严守 `kb/`/`org.md` `Mb>=1`） | 4 | commit `f2d673e4` |

（历史已结：`BUG-432..447` 已修毕带证迁入 `fixed_bugs/`，共享机制见 [Note](../../notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md)；`BUG-425..430` 已修毕带证迁入 `fixed_bugs/`，`BUG-431` 误报已结；`BUG-412..423` 共 12 张已修毕迁入 `fixed_bugs/`，去向 = [批次 Note](../../notes/archived/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)。）


历史已结批次交接日志（2026-11-12 至 2026-12-01）已归档至 [`_archive/fixed_bugs/README.md §历史修复交接批`](../_archive/fixed_bugs/README.md#历史修复交接批)。

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序。活跃状态 = `调查中`（原 `活跃`，2026-10-12 改名——与「活跃清单」撞词）/ `修复就绪` / `修复已落地` / `等人拍板`，出口值 `已修`/`待修`；翻转法与修复授权边界唯一家 = 章程「双轨状态生命周期」「缺陷的通道」。严重级为 `P0` 阻断 / `P1` 重要 / `P2` 次要——哪个级别走哪条通道见章程（severity 的消费者）。迁档时仅改 `status`，其余字段保留，状态行补 `审查：agent｜用户｜跳过 — 理由`。

```markdown
---
status: 调查中
severity: P1
opened: YYYY-MM-DD
---

# BUG-<NNN>：<一句话标题>

> 严重级别：P1（重要）｜发现：YYYY-MM-DD｜状态：调查中
>
> **留痕**：（归档时写三选一：`Note <notes/ 下真实路径>` ｜ `commit <sha>` ｜ `none — 理由`；判据 = 章程「缺陷的通道」的材料性）

## 症状
可观察的偏差、触发条件与影响面（host / client / preset / content / composition / tooling / release / vendor / environment）。

## 运行面
本缺陷落在哪个 DSH 面；这决定复现命令与证据档。面不明 = 还没到 `修复就绪`。

## 复现
最小、确定、可复跑的一条命令（**放进围栏或行内 code**；裸行不算）；修复前必须真红。贴命令与关键输出（脱敏）。

## 根因与证据
假设（可多条）→ 确认证据（会话日志 / `--dump-config` / bundle / git 历史 / 对照实验 / 真挂载）。未确认的假设留在卡上，不写成事实；翻 `修复就绪` 前必须已确认。

## 失败类与同类排查
本缺陷代表哪类失败（见 [failure classes](../../tests/failure-classes.md)）；同类调用点/载体扫了什么、结论是什么；不扫写理由。

## 修复方案与范围
根因修法（不是症状补丁）、改动面、明确不改的面、vendor 边界、材料性判断与留痕建议。

## 已修判定
修成什么算修好；可点名验证搭载的工作（其验证随那次运行给出真实答案才动）。翻转到 `修复就绪` 前必须写好——该翻转即门票且授权（限 P1/P2 修复型；排除项见[章程](../README.md)「缺陷的通道」，此处不列）。`修复就绪`/`修复已落地` 缺这一节 = `pnpm verify` 红（门禁查形状，不查判据写得对不对）。

## 修复证据
（`status: 已修` 且 `opened` ≥ 2026-11-14 必填；缺一即 `pnpm verify` 红——判据唯一家 = [章程](../README.md)「缺陷的通道」）

- 改动面：`path/to/changed`（存在，或在证据提交里被删除/重命名；不落在 `_backlog/`、`notes/`、`vendor/`）
- 红：还原什么 → 哪条断言红（实跑过的命令与结果；命令须可解析且非空操作：pnpm 脚本在 package.json、npx bin 在本地、路径存在；`sh -c`/`git` 不算）
- 绿：接回什么 → 哪条断言绿（同一命令）
- 提交：commit <sha>（红→绿所在提交；门禁对账：该提交必须真改到改动面）
```

`2026-11-15` 前的卡沿用旧节名（`根因（假设）` / `暴露的失败类` / `修复关联`），不追改；新卡按本模板。旧卡若要从 `调查中` 翻 `修复就绪`，先按新节名补齐——旧节名只在归档历史里保留。

## 修复批次模板（多卡同轮）

批次 = 本轮选择一起修的子集，不是所有活跃卡。先写这张表，再逐卡修；批次记录写进上方「修复交接」节（按日期加节），本表只是模板，卡仍是每 bug 的合同。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… / BUG-… | … | … | 1 | 同一命令 / commit … |

一个组一个根因；一张卡只进一个组；组内一提交可服务多卡，但每卡的 `## 已修判定` 与 `## 修复证据` 必须各自成立。**一个共享机制决定一篇批次 Note（多机制可伞 Note 分节）；独立机械修复用 commit。**
