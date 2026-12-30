# Agent Note: 梦之队整屏信息架构：四个一级入口、规矩归角色、待批归总部

Status: implemented

> Owns: `packages/company-pack/src/client/ux/company-hq.tsx#CompanyHqPage`
> Pin: `tests/client/ux/company-hq-ia-02.spec.ts`
> Supersedes: 部分 notes/implemented/feature/2026-12-09-hq-tab-vocabulary-and-native-page-tabs.md（四页签命名、页签控件与规矩库在底牌页的决定；12-09 的培养下钻专页决定继续有效）

> 2026-12-30；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)。
> **2026-12-31 部分取代**：左栏四入口同住 `sidebar.panellist` 与 960px 窄卡片画布已被 [`2026-12-31-hq-full-screen-ux.md`](./2026-12-31-hq-full-screen-ux.md) 取代（档案室迁至左下 `sidebar.footer.action` 并升级为 1320px 主从原位阅卷台，其余三页升级至 1120px 整屏布局）；四独立 main、无 HQ 四页签、规矩归角色、待批归总部、公司盘作用域与 0 会话单按钮空态继续有效。

## 问题

用户 2026-12-30 反馈：公司角色躲在 Settings 里，进入梦之队总部后界面很多、无所适从。Review 02 回到源码复核后发现，单挪左栏不够：HQ 四页签把「要务 / 成品 / 底牌 / 角色」四个不同问题平权；Settings 与 HQ 各有一份 6 角色 roster；规矩库在底牌页但按 `targetRole` 存；`pendingByRole` 只在培养区可见；四个入口没有公司盘作用域；0 会话时底牌/档案被「先打开一个公司会话」挡住。Review 01 还有两条事实错误（「左=工作区全量 / 右=当前会话」不成立；0 会话读取不是纯 UI 改动能做）。证据与逐条复核见 `research:hq-information-architecture`（Review 02）。

## 决定

1. **四个一级入口，撤掉 HQ 页内四页签**：档案室左完整页与右栏 `ArchiveHubTab` 共用 `hq.archive.sameSource` 的同源标注（`data-hq-archive-same-source`）；`sidebar.panellist` 注册四条——梦之队总部（`dsh-company-pack/hq`）、档案室（`…/archive`）、公司角色（`…/roles`）、底牌与红线（`…/charter`），order 20–23；每个各有自己的 `main` key。`CompanyHqPage` 从所在 main 的注入 `panelSection` 取页面（layout 的 `usePanelInfo` 仅作次选），一次只渲染一个 section。`selectSection()` 改为 `layout.selectPanel(PANEL_ID_BY_SECTION[next])`；冷启动仍落 overview。
2. **公司角色页合并三处**：Settings→公司角色、HQ「高管班子」、底牌页规矩库。`settings.section` 的 `agent-presets` 不再注册；`CuratedDefaultRoleSelect` 以新 slot `company.hq.roles.default` 挂在公司角色页（卡墙之上）；6 张高管卡保留，点角色名（`data-hq-open-role`）进单角色专页（`data-hq-cultivation-detail`，含该角色单卡、档案/立规矩/培养入口与培养工坊）。卡墙（`data-hq-exec-detail="false"`）只露「以此角色开会」；其余动作通过 `data-hq-exec-detail` 属性用 CSS 隐藏，在单角色专页（`onlyRole`）全部恢复。角色名改由按钮承担。
3. **规矩归角色**：`HqRulesLibraryCard` 从底牌页搬到公司角色页（`data-hq-rules-home`），只在未选角色的卡墙态显示；底牌页改名「底牌与红线」，只留公司底牌、签字与预算红线、默认协作策略。12-09 Note 否决「底牌与红线」的前提（规矩库在本页）随搬迁消失，本轮显式取代该备选。
4. **待批规矩建议归总部**：`overview` 新增 `data-hq-rule-proposals` 卡（取 `hqRulesData.records` 的 open 项，显示 `expectation`，点「去确认」设目标角色并 `selectSection('cultivation')`）。`pendingBadgeCount` 加入 `rulesSummary.openRuleProposalsCount`；`CompanyHqPage` 用 effect 写入 `hqSectionStore.pendingCount`，并在 `shell.overlay` 挂一个 headless `CompanyHqPage`（同一 `mainPanelInjectFields`，`panelSection: overview`，不渲染 UI）让四页与聊天状态都按同一公式重算；只有 `sidebar.panellist.trailing` 的 `HqSidebarCount` 一枚角标（`data-hq-sidebar-count`）。
5. **公司盘作用域**：`HqSectionStore.companyScope: SnapshotStore<string | null>`；四页页头同一 `HqCompanyScopeMenu`（`data-hq-company-scope`，≥2 个已初始化公司盘才可切），默认 null 跟随主会话；`effectiveCompanyCwd = companyScope ?? primaryCwd ?? mainViewCwd`，主会话、会话列表、待办过滤、角色状态、charter scope 都以它为准。选择持久化在 store 中跨四页共用。
6. **0 会话空态**：档案室与底牌页不再显示「先打开一个公司会话」；各自只给单按钮空态（`data-hq-zero-session="archive|charter"`）：档案 → 回总部开始，底牌 → 让 CEO 带你填底牌。`triggerCeoStarter`/`startRoleSession` 使用 scope 对应工作区 id（`scopeWorkspaceId`）。
7. **名称与词汇**：`hq.outcomes.title` 改「档案室」；`hq.tab.*` 与 `hq.cultivationBack`、`hq.rules.pendingCount` 等可见词统一到公司角色/底牌与红线。`docs/contracts/client-ui.md`、`docs/contracts/cultivation.md`、`packages/company-pack/src/README.md` 同 diff 更新。

## 备选方案

- **只加「公司角色」第五个页签**：用户仍要「进总部→找页签」；四个不同问题仍平权。
- **只在 Settings 里保留一个跳转行**：旧路径与新路径同时存在，制造第二事实源；本轮直接删注册。
- **规矩库留在底牌页**：规矩按 `targetRole` 存，是“某位高管的习惯”，与“公司硬约束”不同家；留在这里就要在角色卡和底牌页两处找。
- **0 会话时按工作区根读盘**：客户端 `workspaceFiles.read` 的 scope 由 sessionId 解析；要 0 会话读取需另开 host 卡，本轮只给单按钮空态。
- **让四个 main 都声明同一 child slot**：DSH 的 `children` 是全局声明，第二次会抛「slot already declared」；只在公司角色 main 上声明 `company.hq.cultivation.conversation` 与 `company.hq.roles.default`，因为只有该页调用 renderSlot。
- **把所有行动按钮留在卡墙**：6 卡 24 个控件没有主次；卡墙留「开会」，其余动作移入单角色专页。

## 后果

- 拿到：左侧一眼四个入口；公司角色只有一个家（默认角色 + 6 人 + 规矩）；待批规矩建议在总部可见且角标同数；四页统一公司盘；0 会话不再出现死路；HQ 无 page tablist。
- 付出：原先「切走 HQ 子页签 keepAliveVisited 不卸载工坊」的语义随独立 main panel 结束，跨入口切换会卸载角色页；卸载路径的 create 未归/改名/释放已有 `BUG-482` 用例更新并保持绿。卡墙的隐藏动作只靠 CSS 隐藏，真实浏览器需确认；单角色专页因此多了一张 `HqExecutiveWallSection`（onlyRole）卡片。
- `settingsMode` 的 `shadow-default-only` 被 `company-role-page` 取代，相关 preset-picker 测试与 lifecycle 槽计数同 diff 更新。
- 需跟进：`决策与成品`/右栏「档案室」同源关系已改为同名同源提示（非本轮改数据）；0 会话 host 读取另开卡。

## 验证

- [`tests/client/ux/company-hq-ia-02.spec.ts`](../../../tests/client/ux/company-hq-ia-02.spec.ts)：四入口与四 main 注册、order、label、`panelSection` 与 `selectSection` 路由；无 tablist；0 会话单按钮；公司角色点卡下钻；规矩建议 + pendingCount + trailing 同 store；公司盘切换。
- 既有 `tests/client/ux/company-hq*.spec.ts` 与 `company-client-lifecycle-and-surface.spec.ts`、`company-panel-contract-generator.spec.ts`：删掉四个 main、把规矩库放回底牌页、删 0 会话单按钮、退回 Settings 入口或恢复 tablist 时这些 spec 会红；已更新到新入口的断言。
- `tests/client/preset-picker/curated-preset-picker.spec.ts`：把 `settings.section` 的 `agent-presets` 加回来或删 `company.hq.roles.default` 时会红。
- 真实浏览器走查（`checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check`，zh/en）：侧栏四条入口各有独立页头与无 tablist；`companyScope` 菜单、规则建议位移、左右档案同源标注。结果见交付回执。
