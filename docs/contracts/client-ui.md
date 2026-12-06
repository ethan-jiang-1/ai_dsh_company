# Client UI 与 DSH 原生扩展架构（`src/client/`）

> **读法**：修改浏览器端扩展架构、DSH 槽位注册、界面布局或样式约束时读。
> 上游总纲 = [architecture.md](../architecture.md)；模块地图与能力导览 = [src/README](../../packages/company-pack/src/README.md)；
> 实施决策 = [curated-preset-picker](../../notes/implemented/feature/2026-12-06-curated-role-preset-picker.md) ·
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

- **0s · Hero 与精选角色**：`sidebar.brand.*` 与 `conversation.hero.brand.mark` 统一徽标/标题（`ui/Brand.tsx`）；`hero.options` 留白；`preset-picker/` 用 `priority: -1` 遮蔽 `hero.agentPreset` 与 `header.actions`（6 高管白名单、`keep-upstream` 避 `ui-settings-general` nav 重复键）。
- **10s · 主对话流与按需控件**：`ux/company-user-text.tsx` 渲染 `@role`/`REQ-###` 芯片；`ui/TeamToolCard.tsx`（`priority: -1`）降噪轮询；`ux/signoff-card.tsx` 承接 `request_signoff`；`ux/company-turn-tail.tsx` 仅在含委派/双签/终稿回合渲染；`conversation.input.left` 按需静音显形。
- **30s · 右栏双页签、协议与左栏信号**：`tabs/company-tab-registration.ts` 注册作战室 `ops` 与档案室 `archive` 并回归原生 `GuideBody`；`ux/company-resources.tsx` 注册 `company-motion://`/`company-role://`；`ui/RoleBadge.tsx` + `ux/session-chrome.tsx` 对普通 CEO 留白静默、非 CEO 保角色标、推进/成品亮信号；`document.actions` 仅守 `deliverables/**/final.md`。
- **60s · 梦之队总部 HQ**：`ux/company-hq.tsx` 注册 `sidebar.panellist` + `main`（`dsh-company-pack/hq`），首屏置顶待拍板与推进/成品（滤纯对话）→ 高管直聊墙 → 可折叠示例，内嵌档案、原生 `Menu` 策略与培养工坊。

## 3. 安全红线、平台红区外挂登记与设计语言守卫

- **禁碰 L2/L3 独占面**：禁注册 `uiConversation.groups('chat')`、`conversation.approval.detail`、`sidebar.toggle.badge` 或无路径守卫的 `.md` `documentPreviews`。
- **平台红黄绿三区与现存红区外挂登记**（新 UX 动红区须先论证原生替代并登记退役条件）：
  - `ux/workshop-sessions.ts`（`#wk-hidden-workshop-rows` 动态 `<style>` 藏侧栏会话行 + `localStorage` 缓存）：临时隐藏 HQ 内嵌培养工坊会话；**退役条件** = 上游 DSH 原生支持隐藏或 ephemeral 内嵌会话标志。
  - `ui/Brand.tsx` + `ui/styles.ts`（`DreamTeamHeroMark` 以 `:has() + span { display: none }` 隐藏上游默认标语）：**退役条件** = 上游 DSH 提供官方 `conversation.hero.brand.subtitle` 替换槽。
  - **client 行为补丁（BUG-569..573）**：`wiring/` 四模块 + `styles.ts` 窄屏块；退役/证据 = [Note](../../notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md)
- **分段控件与滚动壳**：`[role="tablist"]`（`SegmentedControl`）禁自设 `overflow-x: auto`——滑块按 `clientWidth` 定位，须由 `.wk-tablist-scroll` 包裹层滚动（`client-css` 与 `cdp-probe` 强守）。
- **公司视图的会话隔离判据**（沿父链判公司根、归档展开、工作区 `cwd` 收口）见 [Note](../../notes/implemented/architecture/2026-12-05-company-view-isolation-lineage-and-workspace.md)。
- **设计语言对齐**：禁 `dockkit-float` 穿透、禁藏原生输入框、禁培养/策略 `useSyncExternalStore`、
  禁裸十六进制色值/`--dsw-alias-bg-layer-2`/`<select>`/未令牌圆角，统一 `0.5px` 边框与 `<= 500` 字重；
  见 [ui-defense Note](../../notes/implemented/testing/2026-12-05-ui-ux-regression-defense-seams-journeys-and-stress-browser.md) 与 [6 轴 UI 完成定义](../../.agents/skills/company-ui-change-definition/SKILL.md)。

## 4. 投影数据流、错误回传与双语

- **读写分离与投影去轮询**：读盘经 `remote.workspaceFiles`（消费 `eof`/`skipped`/`headerOk`/`badRows`），写走 `remote.commands.execute`；Host 只读投影 `companySessionPulse` 配合 `visibilityState` 失效重读，跨会话待办见 [cross-session-approvals](../../notes/implemented/feature/2026-11-21-cross-session-pending-approvals.md)。
- **双语**：文案 `zh`/`en` 对称（默认 `zh`）住 `src/client/locales.ts`，角色走 `src/client/roles.ts`（[i18n-pilot](../../notes/implemented/feature/2026-11-12-i18n-expression-role-pilot.md)）。
- **错误环与几何**：异常进 `window.__DSH_COMPANY_ERRORS__`（[benign-notices](../../notes/implemented/bug-fix/2026-11-13-client-error-ring-benign-notices.md)）经 `/company-diagnostics` 落盘；多视口对比度由 `cdp-probe.mjs --audit-layout` 守卫。
