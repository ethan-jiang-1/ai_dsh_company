# Client UI 与 DSH 原生扩展架构（`src/client/`）

> **读法**：理解或修改浏览器端（client）扩展架构、DSH 槽位注册、界面布局或文案/样式约束时读。
> 上游总纲 = [architecture.md](../architecture.md)；完整 12 项能力对照导览与模块地图 = [src/README](../../packages/company-pack/src/README.md)；
> 实施决策 = [manager-friendly-ux](../../notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md) ·
> [hero-headline](../../notes/implemented/feature/2026-12-03-hero-headline-brand-customization.md) ·
> [flagship-ux](../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md) ·
> [dsh-native-ux](../../notes/implemented/architecture/2026-11-26-dsh-native-ux-upgrade.md) ·
> [bilingual](../../notes/implemented/feature/2026-11-12-bilingual-company.md) ·
> [cross-session-approvals](../../notes/implemented/feature/2026-11-21-cross-session-pending-approvals.md) ·
> [remove-trajectory-ui](../../notes/implemented/simplification/2026-11-02-remove-trajectory-terminal-ui.md) ·
> [client-static-guards](../../notes/implemented/testing/2026-11-23-client-static-guards-and-contract-sweep.md)。

## 1. 总体装配与隔离边界

- **入口与模块组**：`src/client/index.ts`（导出 `apply` 与 `inject = ['slots', 'remote', 'sessions', 'locale']`）在 `apply` 闭包内初始化 `attention`、`hubStore`、`startupStore`（**严禁模块级可变单例**），再按服务可用性独立 `ctx.inject([...], ...)` 装配各目录组（清单 = `src/client/` 目录本身）。
- **平台白名单**：client 半经 `tsdown` 打包为 `lib/client.js`，runtime import 严守浏览器 `PLATFORM_MODULES` 11 包白名单与 `package.json` `dsh.client.inject` 到达边，其余 `@deepseek-ai/dsh-*` 仅允许 `import type`（依赖语义见 [run-ops.md §2](../guides/run-ops.md#2-调试阶梯组合层--会话层不跳层)）。
- **零 `vendor/dsh/` 修改**：全部交互收敛在 DSH 官方 L0/L1 扩展契约面；禁止重复 `$mount` 官方 `ui-agent-team` 产生的 Team Remote。

## 2. 4 幕渐进式原生扩展面（现行架构）

- **0s · Hero 与品牌**：`sidebar.brand.mark` / `sidebar.brand.name` / `conversation.hero.brand.mark` 统一梦之队徽标与公司标题（`ui/Brand.tsx`）；零改 `vendor/dsh/` 下以 `styles.ts` `:has()` 隐藏上游默认标语；`conversation.hero.options` 留空归还 DSH 原生白纸起手。
- **10s · 主对话流与按需控件**：
  - `ux/company-user-text.tsx` 将 `@role` / `REQ-###` 渲染为可点 `ReferenceChip`；`ui/TeamToolCard.tsx`（`priority: -1`）将轮询类降噪为 24px 轻行；`ux/signoff-card.tsx` 拦截 `request_signoff` 拍板，其余透传。
  - `ux/company-turn-tail.tsx` 仅对含委派/双签/终稿回合渲染 R16 里程碑卡；`conversation.input.left` 按需静音（`CommandScopeHint` 仅空白态敲 `/` 现身、`StrategyButton` 仅覆盖/推进态现身、`MotionCommandDock` 仅推进/成品态显示「交付前检查」）。
- **30s · 右栏双页签、协议与左栏信号**：
  - `tabs/company-tab-registration.ts` 注册 **2 常驻页签**（作战室 `ops` / 档案室 `archive`），回归原生 `GuideBody`，分屏/收起进 Tab `...` 菜单；`ux/company-resources.tsx` 注册 `company-motion://` 与 `company-role://`，作战室直开 `subagentchat://`。
  - `ui/RoleBadge.tsx`（16px 格）与 `ux/session-chrome.tsx`（`row.hover` / `menu.item` `order: 350`）：普通 CEO 纯对话留白且悬停静默，非 CEO 单聊保留角色标，推进/成品亮 12px 信号并露总部入口（培养收归 HQ）；`document.actions` 仅守卫 `deliverables/**/final.md`。
- **60s · 梦之队总部 HQ（960px 居中流）**：`ux/company-hq.tsx` 注册 `sidebar.panellist` + `main`（`dsh-company-pack/hq`），总览首屏置顶「需要你拍板」与「正在推进与近期成品」（自动滤日常纯对话）→ 6 高管直聊墙 → 示例场景有业务后自动折叠；内嵌档案室、原生 `Menu` 策略区与培养工坊。

## 3. 安全红线与设计语言守卫

- **禁碰 L2/L3 独占面**：禁止注册 `uiConversation.groups('chat')`、`conversation.approval.detail`、`sidebar.toggle.badge` 或无路径守卫的 `.md` `documentPreviews`。
- **零脆弱债与设计语言对齐**：禁止 `dockkit-float` DOM 穿透、禁止隐藏原生输入框、禁止培养/策略业务组件 `useSyncExternalStore`、禁止裸十六进制色值与 `--dsw-alias-bg-layer-2`、禁止 `<select>` 与未令牌化像素圆角（严格对齐 `vendor/dsh/docs/ui-radius.md`），统一 `0.5px` 边框与 `<= 500` 字重；由 `tests/client/ui/client-css.spec.ts` 与 `probes/browser-visual/cdp-probe.mjs --audit-layout` 强守。

## 4. 投影驱动数据流、错误回传与双层双语

- **读写分离与投影去轮询**：读盘经 `remote.workspaceFiles`（强制消费 `eof`/`skipped`/`headerOk`/`badRows`），写动作经 `remote.commands.execute`。
  Host 只读投影 `companySessionPulse`（`src/host/delegation/company-session-pulse.ts`）随 `sessions.list` 推送修订号失效重读，配合 `document.visibilityState` 门控去后台盲轮询；跨会话待办见 [cross-session-approvals](../../notes/implemented/feature/2026-11-21-cross-session-pending-approvals.md)。
- **双层双语表达**：主视图克制人话零黑话，审计与边界详情留 `Tooltip` 或折叠块；文案 `zh`/`en` 对称（默认 `zh`）住 `src/client/locales.ts`，角色表达走 `src/client/roles.ts`（[i18n-pilot](../../notes/implemented/feature/2026-11-12-i18n-expression-role-pilot.md)，流程 = `company-ui-change-definition` skill）。
- **错误环回传**：异常进 `window.__DSH_COMPANY_ERRORS__`（过滤策略见 [benign-notices](../../notes/implemented/bug-fix/2026-11-13-client-error-ring-benign-notices.md)），节流经 `/company-diagnostics` 写 `$DSH_HOME/logs/company-client-errors.log`。
- **多视口几何与开发者导览**：`cdp-probe.mjs --audit-layout` 守卫 `1440×900` / `1280×800` / `960×720` × `Light / Dark` 零溢出与主对话高度 ≥ 65%；完整 12 项「体验 ↔ DSH API ↔ 源码入口」对照表见 [src/README](../../packages/company-pack/src/README.md#dream-team--dsh-客户端能力对照导览12-项示范矩阵)。
