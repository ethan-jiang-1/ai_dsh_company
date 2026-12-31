# src/ —— 本包源码面（host 半 + client 半）

> 什么时候读：改 host/client 源码、找注册入口 / 读模型 / 渲染实现时。
> 编码与 UI 红线 = [pack AGENTS](../AGENTS.md) · [host-and-lib.md](../../../docs/contracts/host-and-lib.md) · [client-ui.md](../../../docs/contracts/client-ui.md) · [company-ui-change-definition](../../../.agents/skills/company-ui-change-definition/SKILL.md)。
**布局**（2026-11-11 按盘重校；host 组路径以 [host/README](./host/README.md) 为准）：

- `index.ts` —— **host 注册入口**（bundle 行 `company-client` 指向它）：`inject = ['tools','approval','commands','workspaceRegistry']`
  声明依赖、`apply(ctx)` 编排签字工具（`request_signoff`）、工作区门投影工具（`workspace_doors`）、培养工具/命令
  （接线在 `host/cultivation/cultivation.ts`）、公司盘首启自举（接线在 `host/run-bundle/bootstrap.ts`）与成品目录生成/present 投影
  （接线在 `host/ledger/catalog.ts`）；公开面只导出 loader 需要的 `apply`/`inject`（0.8.0 收窄，读模型走内部 import）。消费方向 = vendor runtime → 本入口。
- `host/` —— **host-only 逻辑**（用 node 内建，浏览器面不许进），按关切分目录，**组清单 = `host/` 目录本身**
  （不抄计数——本行曾写「9 组」而盘上 11 个目录；组地图与每组职责 = [host/README](./host/README.md)）。
  公开入口 = `index.ts`。
  **为什么单开一层**：`src/lib/` 同时被 client 叶编译（`tsconfig.client.json`），带 node 内建的模块住那儿
  会让 client 叶报 TS2591（2026-10-13 现场）——host-only 的东西住 `host/`。
- `lib/` —— **host/client 共享读模型与纯逻辑**，按域分十组，**组清单 = `src/lib/` 目录本身**
  （不抄枚举——本行曾写「十一模块」漏 `deliverables-catalog`）：presence（在场/看板/依赖图/工卡/门投影）·
  cultivation（培养）· docs（PRD、需求、文档形状、YAML）· deliverables（成品目录与地址）· delegation（委派能力/面/树/重试）·
  prompt（零 vendor 纯提示词文本构造器）· startup（启动策略）· accounting（账本/预算/签署）· company（公司底牌/红线/跨盘计数）· shared（跨域叶子：不随单一域而变的小件，准入 = 删除后复杂度散回 ≥2 个域）。
  `tests/lib/` 与这十组同名对应，镜像由 [mirror.spec.ts](../../../tests/repo/structure/mirror.spec.ts) 的断言守；
  已知依赖链 = `dag → board → presence`、`presence → presence-status`（`presence` 是 facade），跨组依赖以各文件 import 为准；
  另有大量模块经 `tests/host/`、`tests/client/` 的立面覆盖。
  （`client/contract/cultivation-actions`＝人侧动作面纯模块：命令线构造 + host 结果折算 + 文案表；
  `client/cultivation/CultivationCompose.tsx`＝创作面表单——2026-10-17 培养 GUI 卡）
- `client/` —— **client 注册入口与浏览器面**，按三层组织：`contract/`（Layer 0 共享基座：上下文、槽位注册表、`cx`/`RoleBadge`/`PanelFrame`/`tab-icons`/样式挂载体与原 `data/`、`presence/` 共享模块）→ 7 个互斥业务域（`wiring/` · `ui/` · `tabs/` · `ux/` · `cultivation/` · `preset-picker/` · `startup/`）→ 顶层装配（`index.ts`、`locales.ts`（locales.zh/en.ts 的出口 facade）、`roles.ts`）；**跨兄弟域依赖 0 边 / 0 环**（由 [src-layering](../../../checks/gates/src-layering.ts) 硬门禁）。每个域的组件样式放在域目录 `*.module.css`（`lightningcss` `[hash]_[local]` 隔离 + `data-plugin` HMR 卸载），仅全局/宿主选择器驻 [`ui/global.css`](./client/ui/global.css)（[组件与图形决定](../../../notes/implemented/architecture/2026-12-08-ts-align-phase2-client-css-modules-and-domain-graph.md)）。
  - `contract/` —— Layer 0：`company-data-plane`、`use-company-data`、`deliverables-index`、`workspace-text`、`session-source`、`company-session-adapters`、`float-geometry`、`hub-subview-store`、`tab-copy`、`cultivation-actions|data|context-data`、`startup-store`、`read-limits`、`team-tool-keys`、`context-wiring`、`company-slot-register`、`attention-registry`/`attention-history`、`workshop-sessions`、`scoped-store`、`global-style-mount`、`pane-role`、`dom-anchors`、`cx`、`RoleBadge`、`PanelFrame`、`tab-icons` 等共享契约与横切原语。
  - `wiring/` —— 运行期组合与副作用：`attention-observers`、`member-navigation`、`title-state`、`title-wiring`、`error-text`、`instance-guard`、`error-ring`、`sidebar-tree-keyboard`、`delegation-keys`、`dock-tab-strip-in-view`、`new-session-focus-return`、`session-archive-fallback`。
  - `ui/` —— 共用视觉件：`global.css`（全局宿主选择器 + `:root`）、`Brand`、`Brand.module.css`、`DelegationCard` / `TeamToolCard`、`delegation-cards.module.css`。
  - `tabs/` —— 页签面：`company-tabs`、`company-panels`（看板/依赖图）、`company-hub-tabs`
    （右栏 2 合一聚合页签 `OpsHubTab` 作战室 / `ArchiveHubTab` 档案室 + `CompanyTabMenuItems`）、
    `company-tab-registration`（2 常驻页签目录 + `sidebar.right.tab.menu.item`）、`DeliverablesTab` / `LedgerTab` / `AttentionTab` / `DelegationFlowPanel` / `live-matter-desk`。
  - `ux/` —— DSH 原生 L0/L1 高阶扩展：
    - `register-s1-ux`..`register-s4-ux`（四波槽装配）、`surface-purification`（Layer 0 四处 `priority: -1` 零 CSS 遮蔽）、`ambient-chrome`（推进态直接「交付前复核 / 阅卷档案 / 本案现场」菜单与顶栏按需待办角标；零半截斜杠命令注入）；
    - `board-decision-card`（闸门 A：`conversation.composer` `priority: -1` 董事会分歧拍板桌，100% 复用 `ctx.userQuestions` 且对普通提问/`plan-review` 零劫持）、`signoff-card`（闸门 B：`request_signoff` 红线标尺/高管立场/最小化/「退回并说明条件」先审计后预填）；
    - `company-user-text`（`@role`/`REQ-###`/`MR-###` 语义芯片）、`company-resources`（`company-motion://` 置顶一分钟摘要/草稿溯源切稿高亮/一键复制/修订/合一交付前复核/缺料恢复与折叠技术元信息 + `company-role://`）；`company-resources` 已拆 `motion-dossier-tab`（卷宗）/`role-profile-tab`（档案）/`company-resources-plumbing`/`company-resource-refresh`；`company-hq` 的 id 与槽拆在 `company-hq-slots`、分区 store 在 `hq-section-store`；
    - `session-chrome`（左侧会话按组织信号显形的悬停卡 + 总部入口菜单；培养已收归 HQ）、`company-hq`（左栏热冷分层：左上 `sidebar.panellist` 三条[梦之队总部 / 公司角色 / 公司与红线] + 左下 `sidebar.footer.action` 档案室[1320px 主从原位阅卷台 `hq-archive-reader`，与右栏同名同源]，各独立 `main`；总部含语义简报、直派条、就地采纳待批规矩建议、trailing 待拍板角标与 6 高管快捷席位；角色页含默认角色桥、整卡下钻、6 角色顶栏快切、原位职责档案与只读联动公司红线；公司与红线页含页内只读源文件预览抽屉、去运维注释档案、审批门禁/职能护栏两级分组与按高管定向商议、底部可折叠工作区运行覆盖；四页头 `companyScope` 公司盘菜单 + 0 会话单按钮空态）、`inline-coaching-overlay`（`shell.overlay` 一句话直立 `/cultivation enact` + Toast 一键撤销）；
    - `company-turn-tail`（R16 里程碑卡，含 `present` 交付回合收敛单行胶囊）、`onboarding-state` / `onboarding-ux`（`conversation.input.placeholder` 六高管占位 + 用户级自动退场的 Day-0 `conversation.input.dock` 预填胶囊）、`hq-sample-preview`（5 秒只读成品样例预览与顶栏使用速查弹窗）、`command-views`、`contextual-actions`、`company-toast`、`company-triggers-shortcuts`。
  - `cultivation/` —— 培养域：看板/收件箱/创作（`PathLabel` + 原生 `Modal` 撤回确认）/背景选择器、`use-cultivation-board`、`cultivation.module.css`（全页壳 `CultivationView`/`CultivationTab` 已随 HQ 收归删除，BUG-640）。
  - `preset-picker/` —— **精选角色选择器**：数据驱动（`CuratedPresetPickerConfig`）经 `ui-slots` `priority: -1` 遮蔽 `conversation.hero.agentPreset`、`conversation.session.header.actions`（`id: 'agent-preset'`）与 `company.hq.roles.default`（公司角色页默认角色槽；`settings.section` 的 `agent-presets` 已撤，配合 `cordis.patch.yml` 禁用 `ui-agent-preset` 零冲突接管），分组展示 CEO 统筹与 5 位高管直聊并对白名单外既有会话只读回退。
  - `startup/` —— 启动策略面：`StrategyPanel` / `StrategyButton` / `CommandScopeHint`（纯 `ui-primitives` `Menu`/`Input`/`Button`，零 `<select>`）、`startup-handlers`、`startup-load`（健康面住 `host/startup/preset-health.ts`）。
  Cordis 各槽仍各自等待声明并负责卸载/重装；构建走 tsdown client 半（产物 `lib/client.js`）。

## Dream Team × DSH 客户端能力对照导览（12 项示范矩阵）

> 面向 DSH 外部插件开发者的实盘参考索引：每一项原生能力仅占 1 个最贴合业务心智的高光舞台，严守零 `vendor/dsh/` 修改与 `PLATFORM_MODULES` 11 包白名单。

| # | 示范舞台 | 界面体验 | DSH 官方 API / 扩展槽 | 本仓源码入口 |
|---|---|---|---|---|
| 1 | 0s · Hero、精选角色与品牌 | 全站统一徽标/标题，并以 `priority: -1` 遮蔽精选 6 高管角色选单；`hero.options` 留白归还原生白纸起手，辅以角色化 `input.placeholder` 与用户级自动退场的 Day-0 `input.dock` 预填胶囊 | `sidebar.brand.*` + `conversation.hero.brand.mark` + `conversation.hero.agentPreset` + `header.actions` + `conversation.input.placeholder` + `conversation.input.dock` | [`client/ui/Brand.tsx`](./client/ui/Brand.tsx) · [`register-curated-preset-picker.ts`](./client/preset-picker/register-curated-preset-picker.ts) · [`client/ux/onboarding-ux.tsx`](./client/ux/onboarding-ux.tsx) |
| 2 | 10s · 主对话流 | `@ceo`/`@vp-eng`/`REQ-###`/`MR-###` 可点语义芯片，与 `@file`/`/cmd` 共存 | `uiConversation.userText.register` + `conversation.user.text.node` + `ReferenceChip` | [`client/ux/company-user-text.tsx`](./client/ux/company-user-text.tsx) |
| 3 | 10s · 主对话流 | 轮询工具退 24px 流光轻行；委派与聚焦团队动作收为 1 行胶囊；推进中右栏收起呈互斥 32px 会审丝带 | `tool.call.toolview` (`priority: -1`) + `conversation.input.dock` + `DisclosureRow` | [`client/ui/TeamToolCard.tsx`](./client/ui/TeamToolCard.tsx) · [`client/ui/DelegationCard.tsx`](./client/ui/DelegationCard.tsx) · [`client/ux/huddle-ribbon.tsx`](./client/ux/huddle-ribbon.tsx) |
| 4 | 10s · 主对话流 | 双闸分治决策桌：闸门 A 董事会分歧选型/附条件批示（普通提问与 `plan-review` 100% 透传）；闸门 B 红线双签落印含标尺/立场/折叠/退回说明条件 | `conversation.composer` chain (`priority: -1` / `0`) + `ctx.userQuestions` + `displayReason` | [`client/ux/board-decision-card.tsx`](./client/ux/board-decision-card.tsx) · [`client/ux/signoff-card.tsx`](./client/ux/signoff-card.tsx) · [`host/commands/signoff-tool.ts`](./host/commands/signoff-tool.ts) |
| 5 | 10s · 主对话流 | 有实质委派/双签/终稿的回合末尾展示里程碑卡（含交付卡回合自动收敛单行防双卡打架） | `uiConversation.events.register` + `conversation.chat.turnTail` | [`client/ux/company-turn-tail.tsx`](./client/ux/company-turn-tail.tsx) |
| 6 | 30s · 右栏卷宗与档案 | 动议卷宗与高管档案支持 URI 去重聚焦、切 Tab 保活与边界告警 | `ctx.resources.register` + `sidebarRightTabs` (`keepMounted`) + `useResource` | [`client/ux/company-resources.tsx`](./client/ux/company-resources.tsx) |
| 7 | 30s · 右栏双页签 | 单一纵轴「本案现场」（卡点/席位/边跑边读/折叠依赖）+ 档案室双页签，分屏动作进 Tab `...` 菜单 | `sidebarRightTabs.register` + `sidebar.right.tab.menu.item` | [`client/tabs/live-matter-desk.tsx`](./client/tabs/live-matter-desk.tsx) · [`client/tabs/company-hub-tabs.tsx`](./client/tabs/company-hub-tabs.tsx) |
| 8 | 30s · 右栏空态案头 | 「今日案头」置顶待拍板、Day 0 软提示与近期终稿，原始文件沉底；非公司会话零泄漏 | `sidebar.right.tab.guide` chain + `sidebar.right.tab.guide.entry` | [`client/ux/company-guide.tsx`](./client/ux/company-guide.tsx) · [`client/ux/register-s2-ux.ts`](./client/ux/register-s2-ux.ts) |
| 9 | 30s · 作战室下钻 | 点击委派树 / DAG 节点高亮依赖链并侧滑打开高管子会话现场 | `sidebarRight.openResource('dsh-resource://subagentchat/...')` | [`client/tabs/DelegationFlowPanel.tsx`](./client/tabs/DelegationFlowPanel.tsx) · [`client/tabs/company-panels.tsx`](./client/tabs/company-panels.tsx) · [`client/ux/company-triggers-shortcuts.ts`](./client/ux/company-triggers-shortcuts.ts) |
| 10 | 30s · 左侧会话栏 | 普通 CEO 对话留白，推进/成品亮 12px 信号与人话悬停；`...` 菜单按需直达总部 | `sidebar.session.row.leading` + `sidebar.session.row.hover` + `sidebar.workspaces.session.menu.item` (`order: 350`) | [`client/contract/RoleBadge.tsx`](./client/contract/RoleBadge.tsx) · [`client/ux/session-chrome.tsx`](./client/ux/session-chrome.tsx) |
| 11 | 60s · 梦之队总部 HQ 与一句话立规矩 | 左上 3 条（总部/公司角色/公司与红线）+ 左下 `footer.action` 档案室各独立 main；1320px 原位阅卷台、总部直派/就地采纳规矩、角色工位原位档案与红线只读联动、公司页内源文件预览/两级红线定向商议与可折叠工作区运行覆盖；原位 `shell.overlay` `/cultivation enact` 与 Toast 撤销 | `sidebar.panellist` + `sidebar.footer.action` + `main` + `shell.overlay` + `embedded` 会话 | [`client/ux/company-hq.tsx`](./client/ux/company-hq.tsx) · [`client/ux/hq-archive-reader.tsx`](./client/ux/hq-archive-reader.tsx) · [`client/ux/register-s3-ux.ts`](./client/ux/register-s3-ux.ts) |
| 12 | 全站底层协同 | Host 只读态势投影驱动事件失效刷新 + 高级原生 UI 原语全覆盖 | Host `sessionProjections` (`companySessionPulse`) + `HoverCardGroup`/`MarkdownText`/`PathLabel`/`Modal` | [`host/delegation/company-session-pulse.ts`](./host/delegation/company-session-pulse.ts) · [`client/contract/workspace-text.ts`](./client/contract/workspace-text.ts) · [`client/tabs/DeliverablesTab.tsx`](./client/tabs/DeliverablesTab.tsx) · [`client/cultivation/CultivationBoardSections.tsx`](./client/cultivation/CultivationBoardSections.tsx) |

**UI 文案纪律（Phase 0 起）**：任何 company Web UI 文案从第一个 commit 就必须 zh+en；改 UI 前加载 `company-ui-change-definition` skill；文案只住 typed `company` 字典，纯 view model 返回 token 而不是中文。A4 未落地，勿引用；当前由 skill + review 守。

**构建**：`tsc -b packages/company-pack` + tsdown 两面（事实家 = [bootstrap](../../../docs/guides/bootstrap.md)）。
⚠ 本目录**不进 tarball**（`files` 的现行清单 = [package.json](../package.json)：只发 runtime 两半、
`presets/**`、`content/**`、`locale/`、`icon.svg`、`cordis.patch.yml`、`LICENSE`，不发 `src/**`（v3 起也没有 `workspace/**`））
——发布面是 `lib/`（generated，owner 表 = [pack README](../README.md)）。

**质量命令**：`pnpm lint`（oxlint）/ `pnpm dup`（jscpd）——范围与阈值住 [package.json](../../../package.json) scripts 与 [.jscpd.json](../../../.jscpd.json)（文档不复述枚举），取舍 = [Note](../../../notes/archived/process/2026-11-04-lint-and-dup-upstream.md)。
