# Agent Note: BUG-384..391 批次收口：HQ 状态锁定、响应式护栏、跨源审批去重与表达层收口

Status: implemented
Archived: 2026-11-30

> （2026-11-27）；批准：用户 2026-11-27 指令「系统性组织并全部修复 _backlog/bugs」
> 上游 = [BUG-384](../../../_backlog/_archive/fixed_bugs/BUG-384-hq-cultivation-workshop-infinite-session-create-loop.md)、[BUG-385](../../../_backlog/_archive/fixed_bugs/BUG-385-hq-cultivation-board-ignores-locale-stays-chinese-in-en.md)、[BUG-386](../../../_backlog/_archive/fixed_bugs/BUG-386-inline-controls-and-presence-aside-wrap-vertical-crushed.md)、[BUG-387](../../../_backlog/_archive/fixed_bugs/BUG-387-mobile-390-hq-cultivation-overflow-and-rightbar-occlusion.md)、[BUG-388](../../../_backlog/_archive/fixed_bugs/BUG-388-attention-live-approval-duplicate-and-boundary-blank-void.md)、[BUG-389](../../../_backlog/_archive/fixed_bugs/BUG-389-signoff-composer-card-ignores-display-reason-and-duplicates-toolview.md)、[BUG-390](../../../_backlog/_archive/fixed_bugs/BUG-390-unlocalized-raw-identifiers-and-clock-locale-leaks.md)、[BUG-391](../../../_backlog/_archive/fixed_bugs/BUG-391-literal-markdown-asterisks-and-dead-hq-float-button.md)

## 决定

1. **HQ 主会话锁定与培养语言显式同步（[BUG-384](../../../_backlog/_archive/fixed_bugs/BUG-384-hq-cultivation-workshop-infinite-session-create-loop.md) / [BUG-385](../../../_backlog/_archive/fixed_bugs/BUG-385-hq-cultivation-board-ignores-locale-stays-chinese-in-en.md)）**：
   - `CompanyHqPage` 通过 `readKnownCultivationIds`（扫描 `localStorage` `dsh-company-hq-cultivation:*` 前缀并合并内存 `createdCultivationIdsRef`）排除已知培养会话，并由 `pickPrimarySession` 优先选 `mainView` 会话、其次保持已锚定的 `pinnedSessionIdRef`，确保新建培养会话即使以最新 `updatedAt` 排到 `sessions` 首位也绝不反推覆盖 `mainSessionId`；`HqCultivationWorkshop` 创建会话后立刻回调 `onCultivationSessionCreated` 并写入 `storageKey`，且对已知培养会话直接 `open` 不再套娃创建；
   - `CultivationBoardProps` 新增可选 `language?: 'zh' | 'en'` prop，并在 `CultivationBoard` 入口同步 `setCultivationLanguage(language)`，`HqCultivationWorkshop`、`CultivationTab`、`CultivationView` 三处宿主统一透传，消除“直开 HQ 培养工坊时模块语言未切换导致整块面板滞留中文”的隐式耦合。
2. **内嵌不换行护栏、在场列对齐与窄屏 HQ/全屏右栏出口（[BUG-386](../../../_backlog/_archive/fixed_bugs/BUG-386-inline-controls-and-presence-aside-wrap-vertical-crushed.md) / [BUG-387](../../../_backlog/_archive/fixed_bugs/BUG-387-mobile-390-hq-cultivation-overflow-and-rightbar-occlusion.md)）**：
   - `styles.ts` 给 5 处内嵌 slot 包装类及其按钮/胶囊统一加 `flex-shrink: 0; white-space: nowrap`（`.wk-doc-actions` 允许整按钮 `flex-wrap: wrap` 换行而不截断单字）；`.wk-row-button` 去掉 `width: 100%` 并补 `min-width: 0`，`PresenceTab` 在开启旁路按钮时在表头、Lead 与 Teammate 行尾统一渲染 `.wk-row-aside-cell` 保持列线对齐；
   - `.wk-hq-grid` 改用 `minmax(min(100%, 300px), 1fr)` 并补 `@media (max-width: 820px)` 将 `.wk-hq-cultivation-split` 折叠为单列；因上游 `vendor/dsh` `SidebarRight` 在 `<768px` 自动切入 `fullscreen: true`，公司侧三大聚合 Hub（`OpsHubTab`/`TeamHubTab`/`ArchiveHubTab`）在 `fullscreen` 下隐藏无效双分屏按钮并提供 `[data-company-narrow-close]`「收起侧栏」出口，同时 `openSplitPreset` 在 `<768px` 跳过 `preferNewPane: true`。
3. **跨源无 id 审批去重与有界空态占位（[BUG-388](../../../_backlog/_archive/fixed_bugs/BUG-388-attention-live-approval-duplicate-and-boundary-blank-void.md)）**：
   - `AttentionItem`、`LivePending`、`approvalFromPayload`、`pendingApprovals` 与 `registerAttentionObservers` 透传 `callId`（不伪造 `id`），`mergeAttention()` 对活体审批优先按 `(jumpTo, callId)` 精确去重，对既无 `id` 又无 `callId` 的兜底活体审批按内容 1:1 预算抵消，避免同摘要不同 `callId` 被塌缩；
   - `AttentionTab` 在 `waiting.length === 0 && hasBoundary(boundaries)` 时不再返回 `null` 留白，改为渲染 `[data-attention-empty-bounded]`（`attention.emptyWaitingBounded`）以诚实交代扫描边界。
4. **双签决策卡 `displayReason`、上下文折叠与工具 schema 去混排（[BUG-389](../../../_backlog/_archive/fixed_bugs/BUG-389-signoff-composer-card-ignores-display-reason-and-duplicates-toolview.md)）**：
   - `registerWaveS1Ux` 在 `conversation.composer` 槽注入封装 `ctx.locale.resolveText` 的 `resolveReason`，`SignoffComposerCard` 通过 `resolveSignoffReason` 优先消费 `matched.displayReason`（未注入 `resolveReason` 时按 `t('meta.language')` 取 `{ zh, en }`，缺失时回退 `matched.reason`），并将补充上下文 `parsed.detail` 收纳入默认折叠的 `<details data-signoff-detail-toggle>`；`signoff-tool` 参数 `line` 描述移除中英 `/` 混排示例。
5. **内部标识符、短会话 ID 与时钟语言收口（[BUG-390](../../../_backlog/_archive/fixed_bugs/BUG-390-unlocalized-raw-identifiers-and-clock-locale-leaks.md)）**：
   - 新增 `shortSessionId` 剥离 `session-` 前缀后再截 8 位；`@` 角色触发器候选项附带 `section: t('trigger.companyRoles')` 使上游 `MenuView` 渲染本地化分组名；`TasksTab` 新增 `memberRoleText`、`presenceFromEvents` 对 `lead` / `teamId` 传 `'lead'` 映射为 CEO；
   - `AttentionTab` 导出 `ATTENTION_KEYS` 供 HQ 总览待办卡片复用，并将 `request_signoff` 映射为「高管双签 / Executive signoff」；`formatWhen` 与 `StrategyPanel.formatCheckedAt` 显式按公司语言切 `zh-CN`（`hour12: false`）/ `en-US`。
6. **纯文本去裸星号与 HQ 隐藏死浮出按钮（[BUG-391](../../../_backlog/_archive/fixed_bugs/BUG-391-literal-markdown-asterisks-and-dead-hq-float-button.md)）**：
   - 清除 `cultivation-copy.ts` 中英文 `journalNote` 与 `locales.ts` `deliverables.footer` 中的裸 Markdown `**` 星号并刷新 `ui.expected.json`（diff 仅去掉 `**`）；
   - 将 `PanelFrameProps`、`LedgerTabInjected`、`DeliverablesTabInjected`、`StrategyPanelInjected` 的 `floatTab` 收窄为可选；`PanelFrame` 在 `floatTab === undefined` 时不渲染浮出按钮，`CompanyHqPage` 移除 `noopFloat`。

## 备选方案

- **只靠 `origin` 或会话标题过滤培养会话（384）**：DSH `sessions.create({ cwd, agentPreset })` 创建的是常规顶层会话，没有独立 `origin: 'cultivation'` 字段，且会话标题可随首条消息或用户改名变化；基于 `localStorage` 前缀键集合 + 内存创建登记表 + `pinnedSessionIdRef` 锚定才与平台 `sessions` 契约一致且不碰 `vendor/dsh/`。
- **只在 `HqCultivationWorkshop` 补一行 `setCultivationLanguage()` 而不改 `CultivationBoard`（385）**：三处宿主各自维护一行副作用调用容易在新容器上线时再次漏掉；在 `CultivationBoard` 加显式 `language` prop 并在三处宿主同步透传，既保持向后兼容，又把语言同步收敛到共享组件边界。
- **在公司 CSS 用 `!important` 强改上游 `AppFrame` 右栏定位（387）**：上游 `<768px` 右栏全屏由 `SidebarRight.tsx:360` 控制并遵循原生 `AppFrame` 列计算；在公司聚合 Hub 顶栏于 `fullscreen=true` 提供明确「收起侧栏」按键并在窄屏禁开双分屏，不触碰 `vendor/dsh/` 也不引入跨包 CSS 脆债。
- **给 `approval/request` 活体项伪造 `id = callId` 或继续按摘要全量去重（388）**：既会破坏 `attention-observers.spec.ts` 中「无 `id` 时 `LivePending.id === undefined`」契约，也会在无 `callId` 时吞掉同摘要的两条独立审批；透传 `callId` 并在 `mergeAttention` 分级去重（`id` → `callId` → 1:1 内容配额）可同时保住身份边界与零重复。

## 状态事实与载体

| 事实 | 唯一入口 | 读载体 / 写载体 |
|---|---|---|
| HQ 主会话锚定与培养会话排除 | [`pickPrimarySession`](../../../packages/company-pack/src/client/ux/company-hq.tsx) | `CompanyHqPage` 读取、`onCultivationSessionCreated` + `dsh-company-hq-cultivation:*` 写入 |
| 培养板语言同步 | [`CultivationBoard`](../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx) | `HqCultivationWorkshop` / `CultivationTab` / `CultivationView` 透传 `language` |
| 内嵌控件不换行与 HQ 窄屏单列 | [`styles.ts`](../../../packages/company-pack/src/client/ui/styles.ts) | `client-css.spec.ts` 守卫；`PresenceTab` 消费 `.wk-row-aside-cell` |
| 全屏右栏收起出口 | [`useSidebarFullscreen`](../../../packages/company-pack/src/client/tabs/company-hub-tabs.tsx) | `OpsHubTab` / `TeamHubTab` / `ArchiveHubTab` 渲染 `[data-company-narrow-close]` |
| 跨源审批 `callId` 去重与边界空态 | [`mergeAttention`](../../../packages/company-pack/src/lib/presence/attention.ts) | `attention-observers.ts` 写入 `callId`；`AttentionTab` 消费 `hasBoundary` 渲染 `[data-attention-empty-bounded]` |
| 双签 `displayReason` 与详情折叠 | [`resolveSignoffReason`](../../../packages/company-pack/src/client/ux/signoff-card.tsx) | `register-s1-ux.ts` 注入 `ctx.locale.resolveText`；`SignoffComposerCard` 默认折叠 `[data-signoff-detail-toggle]` |
| 短会话 ID 与 `lead`/工具/`@` 分组本地化 | [`shortSessionId`](../../../packages/company-pack/src/lib/shared/text.ts)、[`memberRoleText`](../../../packages/company-pack/src/client/roles.ts) | `AttentionTab` / `CompanyHqPage` / `TasksTab` / `presenceFromEvents` / `company-triggers-shortcuts` 消费 |
| 可选 `floatTab` 与裸星号清除 | [`PanelFrame`](../../../packages/company-pack/src/client/tabs/company-tabs.tsx) | 仅传 `floatTab` 的右栏页签渲染浮出按钮；HQ 内嵌卡片省略 `floatTab` |

## 验证

- **组 1（384/385）**：`pnpm test tests/client/ux/company-hq.spec.ts` —— 还原 `pickPrimarySession` 与 `language` 同步前 2 failed（`create` 被调用 6 次陷入死循环；en 界面仍输出「我的分身」）；修复后 7/7 passed，联动 `pnpm test tests/client/cultivation/` 184/184 passed、`pnpm typecheck` 与 `pnpm lint`（`company-static-audit: scanned=160 violations=0`）全绿。
- **组 2（386/387）**：`pnpm test tests/client/ui/client-css.spec.ts tests/client/tabs/company-tabs-body.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/client/ux/company-triggers-shortcuts.spec.ts` —— 还原前 4 failed（缺 nowrap/min-width、缺 `.wk-row-aside-cell`、缺 `<= 820px` 单列折叠、缺 `[data-company-narrow-close]`）；修复后 13 个测试文件 58/58 passed（含 `tests/client/i18n/`），`pnpm typecheck` 与 `pnpm lint` 全绿。
- **组 3（388）**：`pnpm test tests/client/wiring/attention.spec.ts tests/client/presence/attention-parity.property.spec.ts tests/client/tabs/attention-tab.spec.ts` —— 还原前 5 failed（live+history `callId` 重复叠成 2 条；无 `callId` 内容配额未抵消；`[data-attention-empty-bounded]` 为 null）；修复后联动 `attention-observers.spec.ts` 与 `i18n/attention-tab.spec.ts` 共 5 文件 96/96 passed，`pnpm typecheck` 与 `pnpm lint`（`company-static-audit: scanned=160 violations=0`）全绿。
- **组 4A（389）**：`pnpm test tests/client/ux/signoff-card.spec.ts tests/host/commands/signoff-language.spec.ts` —— 还原前 2 failed（`SignoffComposerCard` 忽略 `displayReason` 回落 `stale-raw-reason`；`line.description` 含中英 `/` 混排）；修复后 2 文件 10/10 passed（联动 `contextual-actions.spec.ts` 与 `tests/client/i18n/` 共 12 文件 52/52 passed），`pnpm typecheck` 与 `pnpm lint` 全绿。
- **组 4B（390）**：`pnpm test tests/client/ux/company-triggers-shortcuts.spec.ts tests/client/tabs/company-tabs-body.spec.ts tests/lib/presence/presence-board.spec.ts tests/client/ux/company-hq.spec.ts tests/client/tabs/attention-tab.spec.ts` —— 还原前 5 failed（缺 `@` 本地化 `section`、TasksTab `lead(未知)`、动态流 `lead 上线`、HQ 现 `session-/approval/request_signoff:`、待办时间/前缀漏洞）；修复后 5 文件联动 `tests/lib/presence/` 与 `tests/client/i18n/` 共 17 文件 158/158 passed，`pnpm typecheck` 与 `pnpm lint` 全绿。
- **组 4C（391）**：`pnpm test tests/client/cultivation/cultivation-copy.spec.ts tests/client/i18n/locales.spec.ts tests/client/tabs/panel-frame.spec.ts tests/client/ux/company-hq.spec.ts` —— 还原前 4 failed（`journalNote`/`deliverables.footer` 含 `**`；`PanelFrame` 渲染空 `floatTab` 按钮；HQ 台账与策略页出现 2 颗死按钮）；修复后联动 `deliverables-catalog.spec.ts` 共 5 文件 41/41 passed，`pnpm typecheck`、`pnpm lint`、`node tools/dev/build-client.mjs` 及 `ui-scene.entry.mjs --isolated --expected` / `--lang en` 全绿（`ui.expected.json` diff 仅去除 `**`）。
- **全量浏览器与结构复验**：`pnpm verify`（ALL PASS）、`pnpm typecheck`（0 errors）、`pnpm lint`（`company-static-audit: scanned=160 violations=0`）、`pnpm dup`（PASS）、`node tools/repo/bug-coverage.mjs --write` 后 `tests/repo/budget/bug-coverage.spec.ts`（3/3 passed）；全部 5 条无密钥浏览器车道（`client-load.entry.mjs`、`ui-scene.entry.mjs --isolated --expected`、`ui-scene.entry.mjs --isolated --lang en`、`client-error-chain.entry.mjs`、`multi-window-banner.entry.mjs`）全绿；`runtime/tmp/ux-audit/phase2-audit.mjs` 复跑 **51/55 PASS**（本批次涉及的 `D1_at_mention_localized_header`、`B5_tasks_lead_label`、`B8_presence_aside_btn_no_wrap`、`C3_hq_embedded_cultivation_chat`、`E1_en_hq_cultivation_no_cjk` 全部转绿，截屏实证无 `session-`/`request_signoff:`/`AM·PM`/`**`/死浮出按钮，390px 出现 `收起侧栏` 与单列折叠；余 4 项红为 `phase2-audit.mjs` 脚本自身标题/状态前提或中文测试夹具预期）。
- **独立只读盲审**：`research` 子代理（`7ad5c423`）基于 `bc5ad6d7..HEAD` 与 `vendor/dsh` 上游契约核对全部 8 卡并复跑门禁与回归测试，裁决 **通过（0 阻断；确认 `vendor/dsh/` 零字节改动）**。

## 未覆盖轴

- [covered] 全部 8 张缺陷的源码/单测/属性与无密钥真浏览器 Chromium 复测（HQ 培养防反跳与英文直开、`<=820px` 单列与全屏「收起侧栏」、不换行 CSS 护栏、跨源审批 `callId`/配额去重与边界占位、双签 `displayReason` 与详情折叠、`@`/任务/动态/`session-`/`request_signoff`/24h 时钟、去 `**` 与 HQ 隐藏浮出按钮） → 去向：[company-hq.spec.ts](../../../tests/client/ux/company-hq.spec.ts) / [client-css.spec.ts](../../../tests/client/ui/client-css.spec.ts) / [company-hub-tabs.spec.ts](../../../tests/client/ux/company-hub-tabs.spec.ts) / [attention.spec.ts](../../../tests/client/wiring/attention.spec.ts) / [attention-tab.spec.ts](../../../tests/client/tabs/attention-tab.spec.ts) / [signoff-card.spec.ts](../../../tests/client/ux/signoff-card.spec.ts) / [presence-board.spec.ts](../../../tests/lib/presence/presence-board.spec.ts) / [panel-frame.spec.ts](../../../tests/client/tabs/panel-frame.spec.ts) / [client-load.entry.mjs](../../../checks/lanes/client-load.entry.mjs) / [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs)
- [policy] `<768px` 右栏展开时自动切入全屏遮挡左侧栏属上游 `vendor/dsh` `SidebarRight.tsx` 设计约束，公司侧不改 `vendor/`，改为在全屏 Hub 提供显式「收起侧栏」出口 → 去向：[SidebarRight.tsx](../../../vendor/dsh/packages/client/ui-sidebar-right/src/client/shell/SidebarRight.tsx)
- [environment-gap] 真付费模型会话下的 `phase3-live-ux.mjs`（实 model 现场发起 `request_signoff` 并跨页签触发 live+history 消重与 `SignoffComposerCard` 折叠）未在本批另起真 API 复跑，已由 `attention-parity.property.spec.ts`、`attention.spec.ts` 与 `signoff-card.spec.ts`（happy-dom）覆盖核心契约 → 去向：[attention-parity.property.spec.ts](../../../tests/client/presence/attention-parity.property.spec.ts) / [signoff-card.spec.ts](../../../tests/client/ux/signoff-card.spec.ts)
