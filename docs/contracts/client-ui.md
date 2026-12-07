# Client UI 与 DSH 原生扩展架构（`src/client/`）

> **读法**：修改浏览器端扩展架构、DSH 槽位注册、界面布局或样式约束时读。
> 上游总纲 = [architecture.md](../architecture.md)；模块地图与能力导览 = [src/README](../../packages/company-pack/src/README.md)；
> 实施决策 = [dsh-022-client](../../notes/implemented/feature/2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui.md) ·
> [v65-hq-coaching](../../notes/implemented/feature/2026-12-06-v65-slice4-chairman-hq-charter-and-inline-coaching.md) ·
> [v65-dual-gate](../../notes/implemented/feature/2026-12-06-v65-slice3-dual-gate-decision-desk-resilience-and-dossier.md) ·
> [v65-live-desk](../../notes/implemented/feature/2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk.md) ·
> [v65-layer0-purification](../../notes/implemented/feature/2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md) ·
> [curated-preset-picker](../../notes/implemented/feature/2026-12-06-curated-role-preset-picker.md) ·
> [manager-friendly-ux](../../notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md) ·
> [hero-headline](../../notes/implemented/feature/2026-12-03-hero-headline-brand-customization.md) ·
> [flagship-ux](../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md) ·
> [dsh-native-ux](../../notes/implemented/architecture/2026-11-26-dsh-native-ux-upgrade.md) ·
> [bilingual](../../notes/implemented/feature/2026-11-12-bilingual-company.md) ·
> [cross-session-approvals](../../notes/implemented/feature/2026-11-21-cross-session-pending-approvals.md) ·
> [client-static-guards](../../notes/implemented/testing/2026-11-23-client-static-guards-and-contract-sweep.md) ·
> [wave3-client-seams](../../notes/implemented/architecture/2026-12-05-defense-wave3-world-matrix-client-seams-and-dual-engine.md)。

## 1. 装配、作用域与槽位

- **无全局单例**：`src/client/index.ts` 在 `apply` 闭包建仓并 `ctx.inject` 按需装配；`data/scoped-store.ts` 按 `(workspaceRoot, sessionId)` 分桶隔离。
- **槽位与零改 vendor**：经 `wiring/company-slot-register.ts`（强挂 `locale: COMPANY_NS`、`withCompanySessionGuard` 拦 `standard`）；`lib/client.js` 守 `PLATFORM_MODULES` 与 `dsh.client.inject`（[run-ops §2](../guides/run-ops.md#2-调试阶梯组合层--会话层不跳层)），其余 `@deepseek-ai/dsh-*` 仅 `import type`；零改 `vendor/dsh/`。

## 2. 4 幕原生扩展面

- **0s · Hero/净化/选角**：`brand.*` 统一品牌（`priority: -1` 接管 3 品牌槽并禁用 `ui-brand-official`），`hero.options` 留白；`cordis.patch.yml` 关 23 行前端/命令面（含 0.2.2 `ui-agent-team`、`ui-brand-official`）；`surface-purification.ts` `priority: -1` 遮蔽 2 处设置入口（#3/#4 随 0.2.2 迁入只增不删 `ctx.contextMenus` 已撤，守零 CSS）；`preset-picker/` `shadow-default-only` 独占设置页并分组 6 高管。
- **10s · 主对话流**：`company-user-text` 染 `@role`/`REQ-###`；委派/团队卡收 1 行胶囊（`TeamToolCard` 优先 `args.agent` 兼容 `target`）；`huddle-ribbon` 互斥 32px 丝带；`board-decision-card`（`-1`）与 `signoff-card`（`0`）双闸可折叠；`turn-tail` 含交付收单行。
- **30s · 右栏与左栏**：`live-matter-desk` 单纵轴「本案现场」+ `ArchiveHubTab`；`company-guide`「今日案头」；`company-resources` 阅卷溯源/复制/修订/合一复核；`RoleBadge` 静默常态。
- **60s · 总部 HQ 与一句话立规矩**：`company-hq.tsx` 挂 `sidebar.panellist` + `main` 四正交空间（早报含 Day 0 `sample` 与跨盘计数不串账 / 档案 / 底牌红线活读+人话策略+规矩库 / 高管班子工坊）；`inline-coaching-overlay.tsx` 挂 `shell.overlay` 直调 `/cultivation enact` 并经原生 Toast 撤销，`AssistantCultivateAction` 轻聊静默。

## 3. 安全红线、平台红区外挂登记与设计语言守卫

- **禁碰独占面**：禁注 `uiConversation.groups('chat')`、`conversation.approval.detail`、`sidebar.toggle.badge` 或无守卫 `.md` `documentPreviews`。
- **现存红区外挂与退役条件**：
  - `ux/workshop-sessions.ts`（动态 `<style>` + `localStorage` 藏工坊行）：退役 = 上游支持隐藏/ephemeral 内嵌会话。
  - `ui/Brand.tsx` + `ui/styles.ts`（`:has() + span` 藏标语）：退役 = 上游供 `hero.brand.subtitle` 槽。
  - `ui/styles.ts`（按 `[data-conversation-content][data-company-role]` 面板隔离藏 `ContextMeter`/`_triggerEffort`，零 `!important`）：退役 = 上游暴露配置/槽位。
  - **client 降级（BUG-569/570/572/573；BUG-571 已随 0.2.2 Grid 原生响应退役）**：`wiring/` 四模块（[Note](../../notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md)）。
- **滚动与隔离**：`[role="tablist"]` 禁自设 `overflow-x: auto`，须用 `.wk-tablist-scroll` 包裹；会话隔离判据见 [Note](../../notes/implemented/architecture/2026-12-05-company-view-isolation-lineage-and-workspace.md)。
- **设计语言**：禁 `dockkit-float` 穿透、藏输入框、培养/策略 `useSyncExternalStore`、裸 hex/`--dsw-alias-bg-layer-2`/`<select>`/未令牌圆角，守 `0.5px` 边框与 `<= 500` 字重（[ui-defense](../../notes/implemented/testing/2026-12-05-ui-ux-regression-defense-seams-journeys-and-stress-browser.md) · [6 轴 DoD](../../.agents/skills/company-ui-change-definition/SKILL.md)）。

## 4. 投影、错误环与双语

- **读写**：读盘走 `remote.workspaceFiles`（守 `eof`/`skipped`/`headerOk`/`badRows`），写走 `remote.commands.execute`。
- **投影**：Host 只读投影 `companySessionPulse` + `agentTeam`（任务板）+ `subagentCatalog` v3 / `byId.agentPreset`（名册，防漏 `agent-1`）+ `visibilityState` 重读；跨会话待办见 [cross-session-approvals](../../notes/implemented/feature/2026-11-21-cross-session-pending-approvals.md)。
- **双语**：`zh`/`en` 对称住 `locales.ts`，角色走 `roles.ts`（[i18n](../../notes/implemented/feature/2026-11-12-bilingual-company.md) · [pilot](../../notes/implemented/feature/2026-11-12-i18n-expression-role-pilot.md)）。
- **错误与几何**：异常进 `__DSH_COMPANY_ERRORS__`（[benign-notices](../../notes/implemented/bug-fix/2026-11-13-client-error-ring-benign-notices.md)）；对比度由 `cdp-probe --audit-layout` 守。
