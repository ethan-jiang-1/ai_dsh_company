# Client UI 与 DSH 原生扩展架构（`src/client/`）

> **读法**：理解或修改浏览器端（client）扩展架构、DSH 槽位注册、界面布局或文案/样式约束时读。
> 上游总纲 = [architecture.md](../architecture.md)；完整 12 项能力对照导览与模块地图 = [src/README](../../packages/company-pack/src/README.md)；实施决策 = [2026-11-28-flagship-ux-ui-dsh-showcase](../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md) ·
> [2026-11-26-dsh-native-ux-upgrade](../../notes/implemented/architecture/2026-11-26-dsh-native-ux-upgrade.md)。

## 1. 总体装配与隔离边界

- **入口与模块组**：`src/client/index.ts`（导出 `apply` 与 `inject = ['slots', 'remote', 'sessions', 'locale']`）在 `apply` 闭包内初始化 `attention`、`hubStore`、`startupStore`（**严禁模块级可变单例**），再按服务可用性独立 `ctx.inject([...], ...)` 装配各目录组（清单 = `src/client/` 目录本身）。
- **平台白名单**：client 半经 `tsdown` 打包为 `lib/client.js`，runtime import 严守浏览器 `PLATFORM_MODULES` 11 包白名单与 `package.json` `dsh.client.inject` 到达边，其余 `@deepseek-ai/dsh-*` 仅允许 `import type`（依赖语义见 [run-ops.md §2](../guides/run-ops.md#2-调试阶梯组合层--会话层不跳层)）。
- **零 `vendor/dsh/` 修改**：全部交互收敛在 DSH 官方 L0/L1 扩展契约面；禁止重复 `$mount` 官方 `ui-agent-team` 产生的 Team Remote。

## 2. 4 幕渐进式原生扩展面（现行架构）

- **0s · Hero 与品牌**：`sidebar.brand.mark` / `conversation.hero.brand.mark` 统一梦之队徽标（`ui/Brand.tsx`），`conversation.hero.options` 收敛为单枚「动议模板」`Menu` 触发器，960/1280/1440px 零溢框。
- **10s · 主对话流与签字拦截**：
  - `ux/company-user-text.tsx` 注册 `uiConversation.userText`（`order: 20/25`）+ `conversation.user.text.node` 将 `@role` 与 `REQ-###`/`MR-###` 渲染为可点 `ReferenceChip`，与 `@file`/`/cmd` 共存。
  - `ui/TeamToolCard.tsx`（`priority: -1`）将轮询类工具退为 24px `DisclosureRow`/`TextShimmer` 轻行，委派与沟通保留聚焦卡；`ux/signoff-card.tsx` 精确拦截 `request_signoff` 双签，其余审批返回 `null` 透传上游。
  - `ux/company-turn-tail.tsx` 仅对含委派/双签/终稿产出的回合渲染 R16 + 40px 瓦片里程碑卡；`conversation.input.left` 挂接策略按钮与活跃态紧凑检核菜单。
- **30s · 右栏双页签、自定义协议与左栏悬停**：
  - `tabs/company-tab-registration.ts` 注册 **2 个常驻聚合页签**——**作战室**（`dsh-company-pack/ops`：在场/待办/看板/依赖图）与**档案室**（`dsh-company-pack/archive`：成品/台账）；回归原生 `GuideBody`（`sidebar.right.tab.guide.entry`），分屏/收起迁入 `sidebar.right.tab.menu.item`。
  - `ux/company-resources.tsx` 注册 `company-motion://`（草稿优先 `drafts/`，空时回退根目录 `.md` 排除 `final/meta.md`）与 `company-role://`（透传 `roleId` 至 HQ 培养）；作战室节点直开 `subagentchat://` 子会话。
  - `ux/session-chrome.tsx` 注册 `sidebar.session.row.hover` 组织脉搏卡与 `sidebar.workspaces.session.menu.item`（`order: 350/360`）；`sidebar.right.tab.document.actions` 仅守卫 `deliverables/**/final.md`。
- **60s · 梦之队总部 HQ（960px 居中流）**：`ux/company-hq.tsx` 注册 `sidebar.panellist` + `main`（`dsh-company-pack/hq`），承载 6 色高管墙、3 项 Day-0 样板动议、通栏档案室、等宽原生 `Menu` 策略区与轻量化培养工坊（6 角色只读切换、默认折叠 `journal`、`PathLabel`、`<Modal>` 撤回确认与 `embedded` 会话）。

## 3. 安全红线与设计语言守卫

- **禁碰 L2/L3 独占面**：禁止注册 `uiConversation.groups('chat')`、`conversation.approval.detail`、`sidebar.toggle.badge` 或无路径守卫的 `.md` `documentPreviews`。
- **零脆弱债与设计语言对齐**：禁止 `dockkit-float` DOM 穿透、禁止隐藏原生输入框、禁止培养/策略业务组件 `useSyncExternalStore`、禁止裸十六进制色值与 `--dsw-alias-bg-layer-2`、禁止 `<select>` 与未令牌化像素圆角（严格对齐 `vendor/dsh/docs/ui-radius.md`），统一 `0.5px` 边框与 `<= 500` 字重；由 `tests/client/ui/client-css.spec.ts` 与 `probes/browser-visual/cdp-probe.mjs --audit-layout` 强守。

## 4. 投影驱动数据流、错误回传与双层双语

- **读写分离与投影去轮询**：读盘经 `remote.workspaceFiles`（强制消费 `eof`/`skipped`/`headerOk`/`badRows`），写动作经 `remote.commands.execute`。Host 只读投影 `companySessionPulse`（`src/host/delegation/company-session-pulse.ts`）随 `sessions.list` 推送修订号驱动失效重读，配合 `document.visibilityState` 门控消除后台盲轮询；跨会话待办重建见 [D67](../decisions.md#d67)。
- **双层双语表达**：主视图克制人话零黑话，审计与边界详情留 `Tooltip` 或折叠块；文案 `zh`/`en` 对称（默认 `zh`）住 `src/client/locales.ts`，角色表达走 `src/client/roles.ts`（[i18n-pilot](../../notes/implemented/feature/2026-11-12-i18n-expression-role-pilot.md)，流程 = `company-ui-change-definition` skill）。
  - 响应与本地化历史收口见 [r1](../../notes/implemented/bug-fix/2026-11-27-ux-ui-audit-batch-fixes.md) · [r2](../../notes/implemented/bug-fix/2026-11-27-ux-ui-round2-batch-fixes.md) · [r3](../../notes/implemented/bug-fix/2026-11-27-ux-ui-round3-batch-fixes.md)。
- **错误环回传**：异常进 `window.__DSH_COMPANY_ERRORS__`（过滤策略见 [benign-notices](../../notes/implemented/bug-fix/2026-11-13-client-error-ring-benign-notices.md)），节流经 `/company-diagnostics` 写 `$DSH_HOME/logs/company-client-errors.log`。
- **多视口几何与开发者导览**：`cdp-probe.mjs --audit-layout` 守卫 `1440×900` / `1280×800` / `960×720` × `Light / Dark` 零溢出与主对话高度 ≥ 65%；完整 12 项「体验 ↔ DSH API ↔ 源码入口」对照表见 [src/README](../../packages/company-pack/src/README.md#dream-team--dsh-客户端能力对照导览12-项示范矩阵)。
