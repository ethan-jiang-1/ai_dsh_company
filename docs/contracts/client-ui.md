# Client UI 与 DSH 原生扩展架构（`src/client/`）

> 改浏览器扩展、槽位、布局或样式时读。上游 = [architecture.md](../architecture.md)；模块 = [src/README](../../packages/company-pack/src/README.md)；`pnpm notes:for packages/company-pack/src/client`。
> [ts-align](../../notes/implemented/architecture/2026-12-08-ts-align-phase2-client-css-modules-and-domain-graph.md) ·
> [guards](../../notes/implemented/testing/2026-11-23-client-static-guards-and-contract-sweep.md) ·
> [hero](../../notes/implemented/feature/2026-12-03-hero-headline-brand-customization.md) ·
> [w3](../../notes/implemented/architecture/2026-12-05-defense-wave3-world-matrix-client-seams-and-dual-engine.md) ·
> [dom](../../notes/implemented/architecture/2026-12-11-upstream-dom-anchors-single-home.md) ·
> [w1](../../notes/implemented/architecture/2026-12-28-wave1-client-host-seam-deepening.md) ·
> [r3-w2](../../notes/implemented/architecture/2026-12-29-r3-deep-seams-and-invariant-tests.md) ·
> [ui-ux](../../notes/implemented/feature/2026-12-30-ui-ux-surface-remediation-and-contrast-guards.md) ·
> [onboarding](../../notes/implemented/feature/2026-12-30-first-time-onboarding-ux.md)。

## 1. 装配、作用域与槽位

- **三层零环与无全局单例**：`src/client/index.ts`（Layer 2）装配 `contract/`（Layer 0）与 7 互斥域（0 跨域边/环）；`contract/scoped-store.ts` 按 `(workspaceRoot, sessionId)` 分桶。
- **槽位与零改 vendor**：经 `contract/company-slot-register.ts`（`locale: COMPANY_NS`、`withCompanySessionGuard`）；`lib/client.js` 守 `PLATFORM_MODULES` 与 `dsh.client.inject`（[run-ops §2](../guides/run-ops.md#2-调试阶梯组合层--会话层不跳层)），其余 `dsh-*` 仅 `import type`；零改 `vendor/dsh/`。

## 2. 4 幕原生扩展面

- **0s · Hero/选角/上手**：`brand.*` 3 槽（禁 `ui-brand-official`），`hero.options` 留白；`cordis.patch.yml` 关 30 项工程面；`surface-purification.ts` 遮 2 入口；`preset-picker/` 选角；`register-s2-ux` 挂 `input.placeholder`+`input.dock` Day-0 胶囊（非 `composer.dock`）。
- **10s · 主对话流**：`company-user-text` 染 `@role`/`REQ-###`；委派卡收 1 行；`huddle-ribbon` 32px 丝带；`board-decision-card`（`-1`）/`signoff-card`（`0`）可折叠；`turn-tail` 含收单行。
- **30s · 右/左栏**：`live-matter-desk`「本案现场」+`ArchiveHubTab`；`company-guide`「今日案头」；`company-resources` 阅卷/修订；`RoleBadge` 静默。
- **60s · HQ 整屏**：左上 `panellist` 3 条（总部/角色/底牌）+ 左下 `footer.action` 档案室，各独立 `main`；见 [hq-ia](../../notes/implemented/feature/2026-12-30-hq-whole-screen-ia.md) · [hq-ux](../../notes/implemented/feature/2026-12-31-hq-full-screen-ux.md)。
  划选/消息经 `inline-coaching-overlay` 调 `/cultivation enact`（Toast 撤销）；与引用共存（[drilldown](../../notes/implemented/feature/2026-12-09-cultivation-drilldown-and-scene-bubble.md) · [共存](../../notes/implemented/feature/2026-12-13-text-interaction-quote-cultivate-coexistence.md)）。

## 3. 安全红线、平台红区外挂登记与设计语言守卫

- **禁碰独占面**：禁注 `uiConversation.groups('chat')`、`conversation.approval.detail`、`sidebar.toggle.badge` 或无守卫 `.md` preview。
- **现存外挂与退役**：`workshop-sessions.ts` 藏工坊行（待上游支持隐藏嵌会）；`Brand.tsx`+`global.css` 藏标语（待 `hero.brand.subtitle`）；`global.css` 藏 `ContextMeter`/`_triggerEffort`（零 `!important`）；client 降级 `wiring/` 四模块（[Note](../../notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md)）。
- **滚动与隔离**：`[role="tablist"]` 禁自设 `overflow-x: auto`，须用 `.wk-tablist-scroll` 包裹；会话隔离判据见 [Note](../../notes/implemented/architecture/2026-12-05-company-view-isolation-lineage-and-workspace.md)。
- **样式隔离与设计语言**：全局驻 `ui/global.css`，`.wk-*` 迁 `*.module.css`（`[hash]_[local]` + `data-plugin` 卸载）；
  禁 `dockkit-float` 穿透、裸 hex/`--dsw-alias-bg-layer-2`/`<select>`，守 `0.5px` 与 `<= 500` 字重（[ui-defense](../../notes/implemented/testing/2026-12-05-ui-ux-regression-defense-seams-journeys-and-stress-browser.md) · [6 轴](../../.agents/skills/company-ui-change-definition/SKILL.md)）。

## 4. 投影、错误环与双语

- **读写**：读盘走 `remote.workspaceFiles`（守 `eof`/`skipped`/`headerOk`/`badRows`），写走 `remote.commands.execute`。
- **投影**：Host 只读 `companySessionPulse` / `agentTeam` / `subagentCatalog` v3 / `byId.agentPreset` / `visibilityState`；跨会话待办见 [cross-session-approvals](../../notes/implemented/feature/2026-11-21-cross-session-pending-approvals.md)。
- **双语**：`zh`/`en` 住 `locales.{zh,en}.ts`（`locales.ts` 出口），角色走 `roles.ts`（[i18n](../../notes/implemented/feature/2026-11-12-bilingual-company.md) · [pilot](../../notes/implemented/feature/2026-11-12-i18n-expression-role-pilot.md)）。
- **错误与几何**：异常进 `__DSH_COMPANY_ERRORS__` 落 `$DSH_HOME/logs/company-client-errors.log`（[Note](../../notes/implemented/feature/2026-12-15-production-diagnostics-default-on.md)）；对比度由 `cdp-probe` 守。
