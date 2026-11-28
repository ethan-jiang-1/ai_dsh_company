# 梦之队旗舰 UX/UI 重塑与 DSH 客户端高阶能力标杆示范（W0–W5）

状态：implemented（2026-11-28）；批准：用户 2026-11-28 启动 `/goal` 按实施卡执行 W0–W5 并授权全部收尾；部分取代：[2026-11-26-dsh-native-ux-upgrade](2026-11-26-dsh-native-ux-upgrade.md)（右栏 3→2 收敛、撤回 Guide 整页 chain 覆写回归原生 `GuideBody`、撤除 `SidebarFooterCompanyAction` 与原生 `<select>`）。

上游 = [已结实施卡](../../_backlog/_archive/settled_issues/2026-11-28-flagship-ux-ui-dsh-showcase.md) · [P1–P2 原型差距收口精修卡](../../_backlog/_archive/settled_issues/2026-11-28-ux-prototype-gap-closure.md)；依据 = [ux-ui-rethink 调研题](../../_backlog/_archive/research/ux-ui-rethink/README.md)（含 [现状评估与 DSH 深度能力盘点](../../_backlog/_archive/research/ux-ui-rethink/2026-11-28-ux-ui-baseline-and-dsh-leverage.md)、[W0 实机探针与上游反哺清单](../../_backlog/_archive/research/ux-ui-rethink/2026-11-28-w0-dsh-capability-probes.md)）· [flagship-ux-prototype 调研题](../../_backlog/_archive/research/flagship-ux-prototype/README.md)。

## 决定

在严格守住**零 `vendor/dsh/` 修改**、**零 L2/L3 碰撞**、**`PLATFORM_MODULES` 11 包白名单**与 **`policy §P2` 资产封顶**的前提下，以「4 幕渐进式高光示范（0s Hero → 10s 主对话流 → 30s 右栏与左栏悬停 → 60s 960px 总部）」分 W0–W5 六波完成梦之队虚拟公司驾驶舱的旗舰 UX/UI 重塑与 DSH 标杆示范建设：

1. **Wave W0 · DSH 高阶能力真实装配探针（`5b91956a`，零改产品包）**：
   - 在真实 `bootClient` + `WEB_PROFILE_BUNDLES` 下实证验证 `uiConversation.userText`（`order: 20/25`）、`ctx.resources` 自定义协议（免 runtime import protocol 包 + 自动 `pin`/保活/卸载清理）、`hero.brand.mark`/原生 `GuideBody`（阈值 4）与 Host `sessionProjections`，锁定 W1–W4 边界并产 3 项《上游 DSH 能力反哺清单》。
2. **Wave W1 · 信息架构减法、原生设计语言对齐与双层去黑话（`9992eabf`）**：
   - 右栏 3 页签收敛为 **2 常驻页签**（**作战室** `dsh-company-pack/ops` / **档案室** `dsh-company-pack/archive`）；撤掉重复 `TasksAction`、退化的 `conversation.view` 培养页签、漂浮 `SidebarFooterCompanyAction`、空白态矛盾常驻 40px `MotionCommandDock` 以及整页 `CompanyGuideHub` 覆写（回归原生 `GuideBody`）；`HeaderAttentionUtility` 改为 `pending > 0` 才现身；分屏/收起迁入 `sidebar.right.tab.menu.item`。
   - `conversation.hero.brand.mark` 植入 [`DreamTeamHeroMark`](../../packages/company-pack/src/client/ui/Brand.tsx)，`conversation.hero.options` 收缩为单枚紧凑「动议模板」`Menu` 触发器；[`TeamToolCard.tsx`](../../packages/company-pack/src/client/ui/TeamToolCard.tsx) 将查询轮询类工具降噪为 24px `DisclosureRow` + `TextShimmer`，委派/双签保留聚焦卡；清除 `.wk-pane-strip`、离标与字面像素圆角（全面令牌化对齐 `vendor/dsh/docs/ui-radius.md`）、全部 `<select>` 与原始 `<table>`；清洗 [`locales.ts`](../../packages/company-pack/src/client/locales.ts) 与培养文案中的工程黑话及 `Lead` 裸英文（本地化为 `牵头`/`Lead`），审计边界保留在 `Tooltip` / 折叠块。
3. **Wave W2 · DSH 独门高光机制与交互闭环（`4171c443` + W5 盲审加固）**：
   - [`company-user-text.tsx`](../../packages/company-pack/src/client/ux/company-user-text.tsx)：注册 `company-role`（`order: 20`）与 `company-req`（`order: 25`）+ `ReferenceChip` + 6 角色互异色标指示点（`.wk-role-chip-wrap::before` 消费 `--wk-chip-accent`）；点击 `@role` 直开 `company-role://`，点击 `REQ-###`/`MR-###` 自动填充档案室搜索框并高亮匹配成品行（[`DeliverablesTab.tsx`](../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx)）。
   - [`company-resources.tsx`](../../packages/company-pack/src/client/ux/company-resources.tsx)：注册 `dsh-resource://company-motion/session/<sid>/<slug>`（动议卷宗：终稿预览/打开、草稿清单、`/req`/`/prd`/`/delivery` 规范检核执行器 `makeMotionCheckRunner`、复用 [`deliverables-index.ts`](../../packages/company-pack/src/client/data/deliverables-index.ts) 本地化标签/色调与 [`read-limits.ts`](../../packages/company-pack/src/client/data/read-limits.ts)、双不可读与缺失 slug 均 fail-loud `ok: false`）与 `dsh-resource://company-role/<roleId>`（高管档案）。
   - 档案室即时搜索 + `HoverCardGroup` / `MarkdownText` 速览；作战室 [`DelegationFlowPanel.tsx`](../../packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx) 与 [`company-panels.tsx`](../../packages/company-pack/src/client/tabs/company-panels.tsx) DAG 节点点击高亮上下游依赖链（降透明落在非动画子元素 `.wk-dag-card`/`.wk-dag-node` 与 `.wk-edge` `stroke-opacity`，避开 `animation-fill-mode: both` 覆盖）并旁路打开 `dsh-resource://subagentchat/...`。
   - [`session-chrome.tsx`](../../packages/company-pack/src/client/ux/session-chrome.tsx)：`sidebar.session.row.hover` 零占地组织脉搏卡 + `sidebar.workspaces.session.menu.item`（`order: 350/360`）；[`company-turn-tail.tsx`](../../packages/company-pack/src/client/ux/company-turn-tail.tsx) 升级为 R16 + 40px 瓦片里程碑卡（无实质产出回合静默 `null`）。
4. **Wave W3 · 960px 旗舰总部 HQ、Day-0 冷启动与轻量培养工坊（`a0c22a5e`）**：
   - [`company-hq.tsx`](../../packages/company-pack/src/client/ux/company-hq.tsx) 重构为 960px 居中流（含 macOS `:root[data-platform="darwin"]` 顶栏避让与 `980px` 2 列响应式断点），内置 6 位高管名片墙、3 项对齐 `demo-scenes.md` 的 Day-0 样板动议一键启动（`uiWorkspace.startSession(undefined, { agentPreset, prompt, whenDraftExists: 'replace' })`）、通栏动议档案室与 `companySessionPulse` 脉冲联动待办刷新。
   - [`CultivationCompose.tsx`](../../packages/company-pack/src/client/cultivation/CultivationCompose.tsx) / [`CultivationBoardSections.tsx`](../../packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx) 改用 `PathLabel`、折叠说明与原生 `<Modal>` 撤回确认，隐藏 `PathLabel` 态无效果展开钮；[`StrategyPanel.tsx`](../../packages/company-pack/src/client/startup/StrategyPanel.tsx) 彻底清零 `<select>` 迁至原生 `Menu`。
5. **Wave W4 & W5 · Host `companySessionPulse` 投影去轮询、真浏览器多视口防线与开发者导览（`3b05afa3` + W5 收口提交）**：
   - [`company-session-pulse.ts`](../../packages/company-pack/src/host/delegation/company-session-pulse.ts)（注册于 [`src/index.ts`](../../packages/company-pack/src/index.ts)）：只读 Host `sessionProjections` 仅消费 `KNOWN_SESSION_EVENT_TYPES` 真实事件（`approval/asked` ↔ `approval/decided`、`ask_user_question` `tool/call` ↔ `user-question-reply`/`tool/result`、团队与 5 个命名高管委派工具 `DELEGATION_TOOL_KEYS`、`deliverables/presented`、`turn/end`），随 `sessions.list` 推送修订号驱动客户端失效重读，配合 `document.visibilityState` 门控与 `AttentionTab` 0 轮询 `subscribePending` 彻底淘汰后台盲轮询。
   - 原地扩展 [`cdp-probe.mjs`](../../probes/browser-visual/cdp-probe.mjs)（`--audit-layout`/`--evidence-shots`）、[`cdp-driver.mjs`](../../tools/drivers/cdp-driver.mjs)（`setViewport`）与 [`ui-scene.entry.mjs`](../../checks/lanes/ui-scene.entry.mjs)（隔离态预置合规双帧 v4 zstd 活跃示范会话），在 `1440×900` / `1280×800` / `960×720` × `Light/Dark` × `zh/en` 实测 Hero（含右栏开启父容器溢框）、HQ（960px/6 高管/3 示范）与真实活跃会话（`phase='active'`、真实聊天高度 `74.9%–79.9% ≥ 65%`、顶栏标题宽 181px、`[data-company-composer-dock]` 零竖折、`roleChipCount=2 / reqChipCount=1 / turnTailCount=1`）。
   - 更新现行合同 [`docs/contracts/client-ui.md`](../../docs/contracts/client-ui.md) 并在 [`packages/company-pack/src/README.md`](../../packages/company-pack/src/README.md) 补齐《Dream Team × DSH 客户端能力对照导览（12 项示范矩阵）》。
6. **P1–P2 原型差距收口精修（`e724238d` · `b3686aac` · `1e44d7a0` · `33612923`）**：
   - **P1 全站视觉与几何对齐（`e724238d`）**：补注册官方 `sidebar.brand.mark`（`DreamTeamSidebarMark`）统一全站徽标；补齐 6 高管 WCAG AA 头像色系（`.wk-role-avatar[data-role=...]`）；撑宽 `.wk-search-bar` 至 100%；右栏聚合看板 `.wk-hub-body .wk-board` 改为窄容器垂直堆叠零横滚；重构 `PresenceTab` 无框通栏 hover 行 + 角色色标徽章 + 按需旁路列（单 Lead 态零 88px 死白列）；`StrategyPanel` 增 `compact` 去双标题/去过时抽屉话术并等宽对齐 560px；`DeliverablesTab` compact 内联刷新、`LedgerTab` 消费投影实时语义、HQ 会话置顶真实标题 + 12px 色标；主对话流芯片改短名、`DelegationCard` 补色标与直达按钮、待拍板双签卡加琥珀强调边框、`SessionRowPulseHover` 补 12px 角色徽章。
   - **P2 培养工坊降噪与卷宗/角色闭环（`b3686aac` · `1e44d7a0` · `33612923`）**：`CultivationJournal` 支持 `defaultCollapseJournal` 默认折叠可达行（`unreachable` 强制展开不隐瞒，高待审沿用 `warning` 色调）；HQ 培养工坊支持受控 6 角色只读巡检（`readOnlyRole` 显式隐藏写钮、孤立创作头、跨会话误导斜杠回退与本会话赞踩，右侧空工坊居中并诚实展示活动 `viewerRole` 头像）；`CultivationInbox` 与 `CultivationAdopted` 的文件路径出处统一走 `PathLabel`；`company-motion://` 草稿扫描优先 `drafts/`、空时安全回退动议根目录 `.md`（按 `entry.path` 父目录 / `slug` 兜底绝不扫 deliverables 根，大小写无关排除 `final.md`/`meta.md`）；`company-role://` 页头左对齐并经「培养此角色」将目标 `roleId` 透传至 HQ 培养工坊。

## 输掉的方案

- **保留右栏 3 页签 + 整页 `CompanyGuideHub` chain 覆写**：S2 时期 3 个公司页签叠加上游工具超过 `GuideBody` 的 `MAX_DESCRIBED_ENTRIES = 4`，被迫整页接管引导态导致风格割裂；收敛为「作战室 + 档案室」双页签后直接回归原生 `GuideBody` 并零维护成本透传上游工具。
- **在 Hero 行塞多枚动议胶囊或保留空白态常驻 40px `MotionCommandDock`**：上游 `.heroWorkspaceRow` 为单行不换行布局，多胶囊在 960–1280px 及右栏展开时必裁断，且空白态斜杠指挥带与 BUG-290 提示自相矛盾；收敛为单枚紧凑「动议模板 ▾」`Menu` 与活跃态紧凑「检核 ▾」菜单彻底根治。
- **保留 2s/15s/30s 无差别前端轮询或手造自定义 WebSocket 推送通道**：前者空转耗电且切后台仍不断请求，后者突破插件扩展面与白名单；改用 Host 只读 `sessionProjections`（`companySessionPulse`）随原生 `sessions.list` 下推修订号 + 可见态门控，跨会话磁盘变更边界登记进《上游 DSH 能力反哺清单》。
- **在 `makeMotionCheckRunner` 用文本正则猜测 `/req`/`/prd`/`/delivery` 是否通过**：会误杀英文态 `kind: 'success'` 但带 `missing sow.md` 交付提醒的合法回执，并在未匹配命令（`value: undefined`）时 fail-open 报绿；改用严格 fail-closed + 直接消费 Host 权威 `result.kind === 'success'`。
- **为多视口几何检查平白新增独立门禁或探针文件**：违背 `policy §P2` 资产封顶；原地扩展既有的 `cdp-probe.mjs`、`ui-scene.entry.mjs` 与 `client-css.spec.ts`，实现 0 新增门禁/探针文件。
- **用原生 `<details>` 折叠 `CultivationJournal` 或复用 `actions === undefined` 承担跨角色只读隐藏**：前者会撞上 `cultivation-board-actions.spec.ts` 对 `boardHow` 首个 `<details>` 的既有查询且难在异步 `unreachable` 到达时自动展开；后者会破坏独立降级态的斜杠回退契约。改用可访问 `<Button data-journal-toggle aria-expanded>` 与显式 `readOnlyRole?: boolean`，既满足 fail-loud 展开又零破坏既有降级测试。

## 状态事实与载体

| 事实 | 唯一入口 | 读载体 / 写载体 |
|---|---|---|
| 4 幕客户端槽位与资源协议装配 | [`client/index.ts`](../../packages/company-pack/src/client/index.ts) + `ux/register-s[1-4]-ux.ts` | [`package.json`](../../packages/company-pack/package.json) `dsh.client.inject`；零 `vendor/dsh/` 改动 |
| 语义芯片与自定义资源协议 | [`company-user-text.tsx`](../../packages/company-pack/src/client/ux/company-user-text.tsx) · [`company-resources.tsx`](../../packages/company-pack/src/client/ux/company-resources.tsx) | `uiConversation.userText` / `ctx.resources` / `sidebarRightTabs`（`keepMounted`）；读目录/台账/草稿，检核走 `remote.commands.execute` |
| 右栏双页签目录与金样 | [`company-tab-registration.ts`](../../packages/company-pack/src/client/tabs/company-tab-registration.ts) · [`company-tab-catalog.mjs`](../../tools/lib/probe/company-tab-catalog.mjs) | 2 常驻页签（作战室 / 档案室）+ [`ui.expected.json`](../../snapshots/visual/company-shell/ui.expected.json) |
| Host 只读态势投影 | [`company-session-pulse.ts`](../../packages/company-pack/src/host/delegation/company-session-pulse.ts) | Host `sessionProjections` → `sessions.list` `projectionValues.companySessionPulse` → [`workspace-text.ts`](../../packages/company-pack/src/client/data/workspace-text.ts) / [`attention-source.ts`](../../packages/company-pack/src/client/wiring/attention-source.ts) / [`company-hq.tsx`](../../packages/company-pack/src/client/ux/company-hq.tsx) |
| 多视口几何与视觉守卫 | [`cdp-probe.mjs`](../../probes/browser-visual/cdp-probe.mjs) · [`client-css.spec.ts`](../../tests/client/ui/client-css.spec.ts) | `ui-scene.entry.mjs --isolated --audit-layout`（`zh`/`en` × 3 视口 × Light/Dark）+ `styles.ts` CSS 静态守卫 |

## 落地证据

- **逐波提交**：W0 `5b91956a` · W1 `9992eabf` · W2 `4171c443` · W3 `a0c22a5e` · W4 `3b05afa3` · W5 收口（`fb295e89`）· 原型差距精修 P1 `e724238d` · P2 `b3686aac` · 实拍像素修正 `1e44d7a0` · 盲审 B1–B5 清零 `33612923`。
- **核心改动面**：[`packages/company-pack/src/client/`](../../packages/company-pack/src/client/index.ts)、[`packages/company-pack/src/host/delegation/company-session-pulse.ts`](../../packages/company-pack/src/host/delegation/company-session-pulse.ts)、[`packages/company-pack/src/index.ts`](../../packages/company-pack/src/index.ts)、[`packages/company-pack/package.json`](../../packages/company-pack/package.json)、[`probes/browser-visual/cdp-probe.mjs`](../../probes/browser-visual/cdp-probe.mjs)、[`tools/drivers/cdp-driver.mjs`](../../tools/drivers/cdp-driver.mjs)、[`checks/lanes/ui-scene.entry.mjs`](../../checks/lanes/ui-scene.entry.mjs)、[`snapshots/visual/company-shell/ui.expected.json`](../../snapshots/visual/company-shell/ui.expected.json)、[`docs/contracts/client-ui.md`](../../docs/contracts/client-ui.md)、[`packages/company-pack/src/README.md`](../../packages/company-pack/src/README.md) 及对应 `tests/`。
- **反回归机械断言**：`git diff --name-only vendor/dsh` 为空；5 组反回归 `rg`（`data-composer-seat|data-dsh-cultivation-view|dockkit-float|#16111f`、`cultivation/startup` 内 `useSyncExternalStore`、L2/L3 禁区槽名、`styles.ts` 离标圆角、`<select`）全 0 命中。

## 验证

| 层 | 失败类 | 负控（见过红） |
|---|---|---|
| W0 实机装配探针 | `userText` 上游 `facts` 契约 | `W0-1` 初跑省略 `facts` 抛 `UserTextTransformError`（读 `facts.sessionLabels`）；补 `{ text, facts: {} }` 后 `w0-capabilities.spec.ts` **4/4 PASS**（5.22s） |
| Host 投影与单测 | 影子事件名与审批泄漏（盲审 B1） | 首轮盲审抓出虚构 `approval/answered` 及漏 5 高管工具；写实盘 `KNOWN_SESSION_EVENT_TYPES` + `DELEGATION_TOOL_KEYS` 对账单测先红后绿，[`company-session-pulse.spec.ts`](../../tests/host/delegation/company-session-pulse.spec.ts) **5/5 PASS** |
| CSS 与原语守卫 | 动画元素 `opacity` 级联覆盖与未消费变量（盲审 B3/B4/N1） | 加固 [`client-css.spec.ts`](../../tests/client/ui/client-css.spec.ts) 后当场捕获 `.wk-node[data-dimmed="true"]`、9 处字面像素圆角与未消费 `--wk-chip-accent`（4 项真红）；迁至非动画子元素与令牌化后 **17/17 PASS** |
| 客户端资源与命令契约 | 未匹配命令 fail-open 与英文提醒误杀（盲审 B5/R2-B1） | `MotionDossierTab` 裸英文/双读失败静默与 `makeMotionCheckRunner` 影子 `kind:'ok'` 均补齐负例回归，[`company-resources.spec.ts`](../../tests/client/ux/company-resources.spec.ts) **4/4 PASS**、[`deliverables-tab-states.spec.ts`](../../tests/client/tabs/deliverables-tab-states.spec.ts) **6/6 PASS** |
| 覆盖率棘轮与全量回归 | 新代码分支回归 | W4 初跑 30 文件红、W5 抽离 `deliverables-index.ts` 初跑 1 文件分支 95.77% < 98.46% 红；零削弱基线补齐真实单测后 `pnpm test`（**311 文件 / 2,960 用例**）与 `pnpm coverage:ratchet` **0 FAILURE** |
| 真实 Chromium 多视口几何与双语 | 死选择器、v4 zstd 单帧 header 与 `stream` 结算字段（盲审 B2） | 初版 `--audit-layout` 见 Hero 选择器失败、单帧 zstd 被 `assertZstdHeaderFrame` 跳过及 `assistant/message` 缺 `stream: []` 报 `corrupt`；逐一按上游真实协议修齐后，`ui-scene.entry.mjs --isolated --expected --audit-layout`（`zh`）与 `--lang en --audit-layout`（`en`）**42/42 几何检查全绿**（1440×900 聊天高度 `79.9%` / 右栏开 `75.0%`、1280×800 `77.4%`、960×720 `74.9%`、顶栏标题 181px、`roleChipCount=2 / reqChipCount=1 / turnTailCount=1`、0 console error、en 0 CJK），`client-load.entry.mjs` **ALL PASS** |
| 全仓门禁与静态检查 | 文档预算/孤岛/静态审计/重复 | `docs/contracts/client-ui.md` 初稿 5287B（<80%）并断 4 篇 Note 链致 `verify` 红；修后 `pnpm verify`（**75/75 PASS**）、`pnpm typecheck`（0 errors）、`pnpm lint`（oxlint 0/0 + static-audit 176/0）、`pnpm dup`（0 clones）、`pnpm notes:audit` 全 0 |
| P1–P2 原型精修与真机 16 页实拍 | 盲审 B1–B5（`localRole` 遮蔽重置、`CultivationInbox` 缺 `PathLabel`、单 Lead 在场 88px 死白列、空 `dir` 越界扫根、`LedgerTab` 投影文案零测试）与 `cultivation-board.spec.ts` `PathLabel` 结构变更 | 实拍目视先抓出角色页头右偏与空工坊头像不诚实（`1e44d7a0`），首轮盲审再抓 B1–B5 并补齐负例回归（`33612923`），`pnpm test`（**311 文件 / 2,968 用例**）、`pnpm coverage:ratchet`（0 回归）、`pnpm verify`（75/75）、zh/en `ui-scene.entry.mjs --audit-layout`（42/42 PASS）与 16 页实盘 Chromium 截屏（`r01`–`r16`，`presenceMetrics` 623/623 通栏、`ceoInboxPathLabelCount=1`、`consoleProblems=[]`）全绿 |

## 语义审阅

- **首轮独立只读盲审（`4bf397b5-014b-4cbb-88ad-0956a0cd1232`，HOLD → 5 Blocker + 6 Non-blocking）**：精准指出 ① `companySessionPulse` 虚构 `approval/answered` 导致审批决断不刷修订号且泄漏、漏 5 命名高管工具（B1）；② `cdp-probe.mjs` 存在死选择器 `.wk-composer-pill` 且未进入真实活跃会话测聊天高度与右栏开启态（B2）；③ `.wk-node[data-dimmed="true"]` 写 `opacity` 被入场动画终态覆盖（B3）；④ `--wk-chip-accent` 未消费且 `REQ-###` 点击定位空转（B4）；⑤ `MotionDossierTab` 裸英文/错色、双不可读/缺 slug 静默成功、缺文档检核区（B5）；以及 N1–N6 细节漂移。
- **二轮独立只读复审（`4bf397b5-014b-4cbb-88ad-0956a0cd1232`，HOLD → 1 Blocker）**：确认 B1–B4、N1–N6、75/75 门禁及更新后 4 张真浏览器截屏全部通过，但捕获 B5 新增 `makeMotionCheckRunner` 对 `value: undefined` fail-open 且用文本正则误杀英文 `kind: 'success'` 提醒的 `R2-B1`（及 1 条非阻断边 `R2-N1`）。
- **三轮独立只读终审（`4bf397b5-014b-4cbb-88ad-0956a0cd1232`，`APPROVE` · 0 Blocker）**：核实 `R2-B1` 已彻底清零（fail-closed + 直接消费 Host 权威 `kind === 'success'` + 真实单测断言）及 `R2-N2` 同步完成，红线、12 项 Showcase 与文档 100% 对齐，予以 **`APPROVE`**。
- **P1–P2 原型精修首轮独立只读盲审（`fa018a3e-38f8-473e-8ed7-c3bce5d2b572`，HOLD → 5 Blocker + 4 Non-blocking）**：确认 `vendor/dsh/` 零字节改动、6 高管 WCAG AA 实算对比度全 ≥ 4.5 与 `1e44d7a0` 真图生效，同时抓出 ① `HqCultivationWorkshop` `localRole` 遮蔽外部 `requestedRole: null` 重置（B1）；② `CultivationInbox` 路径出处漏走 `PathLabel`（B2）；③ `r03` 错拍看板 + 单 Lead 态 `PresenceTab` 留 88px 死白列 + 缺单测（B3）；④ `company-resources.tsx` 空 `dir` 越界扫 deliverables 根且未自守 `.md`/大小写（B4）；⑤ `LedgerTab` 投影文案零测试覆盖（B5）；以及 N1–N4。
- **P1–P2 原型精修二轮独立只读复审（`fa018a3e-38f8-473e-8ed7-c3bce5d2b572`，`APPROVE` · 0 Blocker）**：逐行复核 `33612923`、3 份文档/Note 同步及 6 张重拍实盘真浏览器截屏（`r02`/`r03`/`r14`/`r15`/`r16`/`02-chat-warroom-1440.png`），确认 B1–B5 与 N1–N4 全部清零、`vendor/dsh/` 严格零字节改动且零原定验收被挪入未覆盖轴，予以 **`APPROVE`**。

## 未覆盖轴

- [covered] 4 幕原生槽位装配、自定义资源协议（`company-motion://` / `company-role://`）、`userText` 语义芯片、档案室 `REQ-###` 聚焦、DAG 下钻、960px HQ 与轻量培养工坊全量 keyless 渲染回归 → [`company-client-composition.spec.ts`](../../tests/client/company-client-composition.spec.ts)
- [covered] Host `companySessionPulse` 真实 `KNOWN_SESSION_EVENT_TYPES` 与 `DELEGATION_TOOL_KEYS` 机械对账、审批无双计/无泄漏与 `ask_user_question` 生命周期 → [`company-session-pulse.spec.ts`](../../tests/host/delegation/company-session-pulse.spec.ts)
- [covered] CSS 平台令牌、`ui-radius` 全令牌化、动画元素纯度（含属性选择器）、6 角色 `--wk-chip-accent` 消费与零脆债反回归 → [`client-css.spec.ts`](../../tests/client/ui/client-css.spec.ts)
- [covered] 真实 Chromium 同形加载、双语 2 页签金样与 `1440×900`/`1280×800`/`960×720` × `Light/Dark` Hero + HQ + 真实活跃对话流几何防线（含 4 张黄金截屏） → [`ui-scene.entry.mjs`](../../checks/lanes/ui-scene.entry.mjs)
- [policy] DSH 平台 3 项边界（`ReferenceChip` 封闭外观联合、`.heroWorkspaceRow` 单行宽度、无工作区级文件变更推送通道）均按规范降级落地且零改动 `vendor/dsh/`，反哺建议留档 → [`2026-11-28-w0-dsh-capability-probes.md`](../../_backlog/_archive/research/ux-ui-rethink/2026-11-28-w0-dsh-capability-probes.md)
- [environment-gap] 真大模型在线多角色长会话中由 LLM 实时触发 `request_signoff` 双签与 timed `ask_user_question` 超时转 `continued` 态（`R2-N1` 边缘脉搏）的端到端在线回放（keyless 回归面不调用外部 LLM API） → [`signoff-card.spec.ts`](../../tests/client/ux/signoff-card.spec.ts)
