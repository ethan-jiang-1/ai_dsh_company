# Client UI 与 DSH 原生扩展架构（`src/client/`）

> **读法**：修改浏览器端扩展架构、DSH 槽位注册、界面布局或样式约束时读。
> 上游总纲 = [architecture.md](../architecture.md)；模块地图与能力导览 = [src/README](../../packages/company-pack/src/README.md)；
> 实施决策 = [v65-live-desk](../../notes/implemented/feature/2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk.md) ·
> [v65-layer0-purification](../../notes/implemented/feature/2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md) ·
> [curated-preset-picker](../../notes/implemented/feature/2026-12-06-curated-role-preset-picker.md) ·
> [manager-friendly-ux](../../notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md) ·
> [hero-headline](../../notes/implemented/feature/2026-12-03-hero-headline-brand-customization.md) ·
> [flagship-ux](../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md) ·
> [dsh-native-ux](../../notes/implemented/architecture/2026-11-26-dsh-native-ux-upgrade.md) ·
> [bilingual](../../notes/implemented/feature/2026-11-12-bilingual-company.md) ·
> [cross-session-approvals](../../notes/implemented/feature/2026-11-21-cross-session-pending-approvals.md) ·
> [remove-trajectory-ui](../../notes/implemented/simplification/2026-11-02-remove-trajectory-terminal-ui.md) ·
> [client-static-guards](../../notes/implemented/testing/2026-11-23-client-static-guards-and-contract-sweep.md) ·
> [wave3-client-seams](../../notes/implemented/architecture/2026-12-05-defense-wave3-world-matrix-client-seams-and-dual-engine.md)。

## 1. 总体装配、作用域与槽位缝

- **无全局单例**：`src/client/index.ts` 在 `apply` 闭包建仓并 `ctx.inject` 按需装配；作用域缓存经 `data/scoped-store.ts`（`createScopedStore` 按 `(workspaceRoot, sessionId)` 分桶）隔离。
- **槽位与零改 vendor**：新槽位走 `wiring/company-slot-register.ts`（`registerCompanySlot` 强挂 `locale: COMPANY_NS` 且禁静态 `t`，`withCompanySessionGuard` 拦 `standard` 会话）；`lib/client.js` 守 `PLATFORM_MODULES` 与 `package.json` `dsh.client.inject`（[run-ops.md §2](../guides/run-ops.md#2-调试阶梯组合层--会话层不跳层)），其余 `@deepseek-ai/dsh-*` 仅 `import type`；零改 `vendor/dsh/`。

## 2. 4 幕渐进式原生扩展面

- **0s · Hero/净化/选角**：`brand.*` 统一品牌，`hero.options` 留白；`cordis.patch.yml` 关 21 行工程面并设 `ui-chat` 紧凑；`surface-purification.ts` `priority: -1` 遮蔽 4 入口；`preset-picker/` `shadow-default-only` 独占设置页并分组 6 高管。
- **10s · 主对话流**：`company-user-text.tsx` 染 `@role`/`REQ-###`；`DelegationCard`/`TeamToolCard` 收 1 行胶囊；`huddle-ribbon.tsx` 在 `input.dock` 呈互斥 32px 丝带（右栏展开退让）；`signoff-card.tsx` 承 `request_signoff`；`turn-tail` 仅实质回合显形。
- **30s · 右栏与左栏**：`live-matter-desk.tsx` 单纵轴「本案现场」（卡点/席位分可直聊与只读/边跑边读/折叠依赖）+ `ArchiveHubTab`；`company-guide.tsx` 经 `tab.guide` chain 呈「今日案头」；`company-resources.tsx` 挂自定义 URI；`RoleBadge` + `session-chrome` 静默常态。
- **60s · 总部 HQ**：`company-hq.tsx` 挂 `sidebar.panellist` + `main`（`dsh-company-pack/hq`），待拍板与重点事项置顶 → 高管墙 → 折叠示例，内嵌档案、策略与工坊。

## 3. 安全红线、平台红区外挂登记与设计语言守卫

- **禁碰 L2/L3 独占面**：禁注册 `uiConversation.groups('chat')`、`conversation.approval.detail`、`sidebar.toggle.badge` 或无路径守卫的 `.md` `documentPreviews`。
- **平台红黄绿三区与现存红区外挂登记**（新 UX 动红区须先论证原生替代并登记退役条件）：
  - `ux/workshop-sessions.ts`（`#wk-hidden-workshop-rows` 动态 `<style>` + `localStorage` 藏工坊行）：**退役条件** = 上游原生支持隐藏/ephemeral 内嵌会话。
  - `ui/Brand.tsx` + `ui/styles.ts`（`DreamTeamHeroMark` `:has() + span { display: none }` 藏上游标语）：**退役条件** = 上游提供 `hero.brand.subtitle` 槽。
  - `ui/styles.ts`（`:root[data-wk-role]`/Hero 隐藏 `ContextMeter` 与 `_triggerEffort`，零 `!important`）：**退役** = 上游暴露配置/槽位。
  - **client 降级（BUG-569..573）**：`wiring/` 四模块 + `styles.ts` 窄屏块；退役/证据 = [Note](../../notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md)。
- **分段控件与滚动壳**：`[role="tablist"]`（`SegmentedControl`）禁自设 `overflow-x: auto`——滑块按 `clientWidth` 定位，须由 `.wk-tablist-scroll` 包裹层滚动（`client-css` 与 `cdp-probe` 强守）。
- **公司视图的会话隔离判据**（沿父链判公司根、归档展开、工作区 `cwd` 收口）见 [Note](../../notes/implemented/architecture/2026-12-05-company-view-isolation-lineage-and-workspace.md)。
- **设计语言**：禁 `dockkit-float` 穿透、藏输入框、培养/策略 `useSyncExternalStore`、裸 hex/`--dsw-alias-bg-layer-2`/`<select>`/未令牌圆角，统一 `0.5px` 边框与 `<= 500` 字重（[ui-defense Note](../../notes/implemented/testing/2026-12-05-ui-ux-regression-defense-seams-journeys-and-stress-browser.md) · [6 轴 DoD](../../.agents/skills/company-ui-change-definition/SKILL.md)）。

## 4. 投影数据流、错误回传与双语

- **读写分离与投影去轮询**：读盘经 `remote.workspaceFiles`（消费 `eof`/`skipped`/`headerOk`/`badRows`），写走 `remote.commands.execute`；Host 只读投影 `companySessionPulse` 配合 `visibilityState` 失效重读，跨会话待办见 [cross-session-approvals](../../notes/implemented/feature/2026-11-21-cross-session-pending-approvals.md)。
- **双语**：文案 `zh`/`en` 对称（默认 `zh`）住 `src/client/locales.ts`，角色走 `src/client/roles.ts`（[i18n-pilot](../../notes/implemented/feature/2026-11-12-i18n-expression-role-pilot.md)）。
- **错误环与几何**：异常进 `window.__DSH_COMPANY_ERRORS__`（[benign-notices](../../notes/implemented/bug-fix/2026-11-13-client-error-ring-benign-notices.md)），dev（`DSH_COMPANY_DEV=1`）经 `/company-diagnostics` 落盘；对比度由 `cdp-probe.mjs --audit-layout` 守卫。
