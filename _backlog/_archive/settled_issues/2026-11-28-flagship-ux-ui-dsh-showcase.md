---
status: 已结
opened: 2026-11-28
---

# 梦之队旗舰 UX/UI 重塑与 DSH 客户端高阶能力标杆示范（W0–W5）

> 立卡：2026-11-28 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（三轮独立只读盲审 `4bf397b5-014b-4cbb-88ad-0956a0cd1232`，0 blocker）
>
> **结论/去向**：note — [实现 Note](../../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)
> **来源调研**：[ux-ui-rethink](../research/ux-ui-rethink/README.md) · [现状结构性评估与 DSH 深度能力盘点](../research/ux-ui-rethink/2026-11-28-ux-ui-baseline-and-dsh-leverage.md)

**问题与期望结果：** Wave S1–S4 与三轮缺陷清理（`BUG-384..405`）已消除了早期 DOM/CSS 脆债，但整体仍停留在“按槽位补齐 + 缺陷清零”的工程迁移态，存在 Hero 胶囊溢框与斜杠提示自相矛盾、活跃会话顶底六层挤压、同一业务散落 3–6 处入口、团队轮询刷屏淹没决策、右栏三层叠壳与工程黑话裸露、交互只读死胡同、以及 Day-0 空盘冰冷等 6 类结构性问题。本卡目标是在**不改动 `vendor/dsh/` 一字节**的前提下，同时达成双重北极星——**① 交付旗舰级呼吸感与高信噪比的虚拟公司驾驶舱体验；② 成为 DSH 客户端+Host 双半插件能力上限的官方级标杆示范项目**（以「4 幕渐进式高光示范」取代「全槽铺满」）。
**当前情况：** `dsh-company-pack@0.11.11` 钉住 `vendor/dsh` `dsh-v0.2.1-rc.5`，仅深度使用了上游 103 个槽与核心原语/服务中的基础部分；`ctx.resources.register` 自定义协议、`ctx.uiConversation.userText.register` 语义芯片、`DisclosureRow`/`TextShimmer`/`HoverCardGroup`/`Menu`/`PathLabel`、`conversation.hero.brand.mark`、`sidebar.session.row.hover`、`sidebar.right.tab.menu.item` 等高杠杆原生能力尚未发挥。
**未决问题：** 4 项未用过的 DSH 高阶能力在本仓运行态下的精确几何/协议边界，在 W0 实机探针中先行证伪或锁定，不靠猜测编码；若遇 DSH 平台硬限制，记录进《上游 DSH 能力反哺清单》并采用本卡声明的规范降级解。
**下一步：** 按 W0 → W1 → W2 → W3 → W4 → W5 顺序，以 `/goal` 驱动逐波红→绿实施、每波独立验证提交，最终经无历史上下文只读子代理盲审清零并交付四件套人审包。

---

## 双目标设计宪法与硬性工程红线（`/goal` 全程铁律）

执行本卡的 Agent 必须全程遵守以下红线；任一条触犯即视为阻断，不得以“环境局限/弱化断言”绕过：

### 1.1 体验与示范双目标红线（Visual & Showcase Bar）
1. **深度胜过宽度（4 幕渐进式高光）**：每个 DSH 高阶能力只占 **1 个最高光、最符合业务心智的舞台**，严禁把同一功能（待办/培养/策略/任务）重复贴到 3–6 个槽。
   - **第 0 秒（Hero 空屏）**：梦之队品牌换装 + 紧凑不溢框的高管/动议起手（消除 Day-0 冰冷空壳与斜杠矛盾提示）。
   - **第 10 秒（主对话流）**：`@角色`/`REQ-###` 可点击 `ReferenceChip` + 工具分层降噪（轮询退 24px 轻行，委派/双签升聚焦卡）+ R16 交付里程碑卡。
   - **第 30 秒（右栏双屏 + 左栏悬停）**：`ctx.resources` 自定义协议动议卷宗/高管档案 + 点击委派/DAG 节点秒开 `subagentchat` 旁路现场 + 左栏会话悬停组织脉搏卡。
   - **第 60 秒（梦之队总部 HQ）**：960px 居中独立 SaaS 级中控台（6 高管名片墙 + 一键冷启动样板动议 + 动议档案室 + 一体化轻量培养工坊）。
2. **空间与几何底线**：
   - `1440×900` 与 `1280×800` 活跃会话下，主对话流可视高度占比 ≥ **65%**；
   - `1440 / 1280 / 960` 三档宽度 × `Light / Dark` 双主题下，Hero、会话顶栏、Composer 底栏、右栏、HQ 均保持 **0 横向裁断、0 异常竖折（如 `色：\nCEO`）、0 控制台 error**；
   - 容器圆角严格遵循 `vendor/dsh/docs/ui-radius.md`（仅用 `--dsw-radius-xs/sm/md/lg/xl/panel`，清除 `6px/7px/9px/10px` 离标值），中性边框 `0.5px solid var(--dsw-alias-border-l1|l2)`，字重上限 `500`，全色值走 `--dsw-alias-*`。
3. **双层诚实文案**：主视图 100% 克制人话、零内部工程黑话；真实审计来源、索引更新时间、扫描上限、异常元数据等诚实边界全部保留在 `Tooltip` 或折叠诊断块中（绝不伪造数据、绝不静默吞错）。

### 1.2 平台与仓库硬约束
1. **零 `vendor/dsh/` 修改**：`git diff --name-only vendor/dsh` 始终为空（`vendor-pin` / `vendor-clean` 强制）；撞到上游平台硬边界时写进《上游 DSH 能力反哺清单》并走规范降级，禁止 CSS/DOM Hack。
2. **运行时白名单（`PLATFORM_MODULES`）**：客户端 runtime import 仅允许白名单 11 包（`react`, `react/jsx-runtime`, `react-dom`, `react-dom/client`, `@deepseek-ai/cordis`, `zod`, `@tanstack/react-virtual`, `@deepseek-ai/dsh-client-store`, `@deepseek-ai/dsh-client-ui-slots`, `@deepseek-ai/dsh-client-ui-primitives`, `@deepseek-ai/dsh-client-ui-dockkit`）；其余 `@deepseek-ai/dsh-*` 仅允许 `import type`。新增依赖服务须同步写入 `packages/company-pack/package.json` 的 `dsh.client.inject`（`platform: "web"`）与 `devDependencies` / `peerDependencies`（保持 `preset-row-deps` 与 `pack-*` 门禁绿）。
3. **L2 / L3 碰撞禁区**：严禁注册 `uiConversation.groups('chat')`、`conversation.approval.detail`、`sidebar.toggle.badge`、无路径守卫的 `.md` `documentPreviews`；严禁出现 `data-composer-seat`、`data-dsh-cultivation-view`、`dockkit-float`、裸十六进制色值与组件内直调 `useSyncExternalStore`。
4. **双语纪律（`company-ui-change-definition`）**：所有新增/改动用户可见字符串从首个提交起同时维护 `zh` + `en`（默认 `zh`），走 [locales.ts](../../../packages/company-pack/src/client/locales.ts)。
5. **门禁/探针数量只降不升（[policy §P2](../../../docs/policy.md#p2-门禁准入原语垄断与资产封顶2026-09-28-立2026-11-14-升格)）**：扩展视觉几何校验优先并入既有 [cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs) 或 `tests/client/`，不平白新增活跃探针或门禁文件。
6. **`/goal` 节奏与三类停止条件（[policy §P1](../../../docs/policy.md#p1-任务入口与授权d23--d32)）**：
   - 每波按 TDD 红→绿推进，本波验收全绿即打一个清晰 commit，严禁跨波堆积未验变更；
   - **停止条件①（清单清空）**：W0–W5 全部验收全绿 + 独立只读子代理盲审 0 blocker + 收尾 Note 与人审四件套齐备 → 收口报告；
   - **停止条件②（预算耗尽）**：在当前最近一个全绿波次的干净提交点收口，汇报已完成波次与剩余项，不留半成品脏树；
   - **停止条件③（真卡住）**：任一核心机制证伪且无合法降级、或验收无法变绿、或需变更既定契约/人裁决 → 立刻停止并报告精确证据，绝不弱化断言凑绿。

---

## 12 项 DSH 原生能力示范矩阵（Showcase Matrix）

| # | DSH 原生能力 / 扩展点 | 唯一高光舞台 | 预期体验与示范价值 | 遇限制时的规范降级 |
|---|---|---|---|---|
| 1 | `conversation.hero.brand.mark` + 紧凑 `hero.options` | 0s · Hero 首屏 | 梦之队独立产品换装感，单枚紧凑动议菜单永不溢框 | 若 `hero.options` 窄屏受限则仅放 `brand.mark` + 紧凑下拉按钮 |
| 2 | `ctx.uiConversation.userText.register` + `conversation.user.text.node` + `ReferenceChip` | 10s · 主对话流 | `@ceo`/`@vp-eng`/`REQ-###`/`MR-###` 自动成带色标可点芯片，与 `@file`/`/cmd` 共存 | 仅渲染只读高亮芯片并点击复制/提示，不破坏原文 |
| 3 | `tool.call.toolview` 分层 + `DisclosureRow` + `TextShimmer` | 10s · 主对话流 | 查询/等待类轮询降为 24px 流光轻行；委派/召集/沟通/双签保留聚焦卡 | 保持 `DisclosureRow` 默认展开/折叠态 |
| 4 | `conversation.composer` chain + `request_signoff` | 10s · 主对话流 | 高管红线双签审批卡（`bash` 等其他审批 100% 透传上游） | 保持现有双签条并统一原语与 R12/R16 视觉 |
| 5 | `conversation.chat.turnTail`（R16 + 40px 瓦片） | 10s · 主对话流 | 仅为有委派/双签/终稿产出的回合展示对齐 `ui-deliverables` 的里程碑卡 | 无实质产出的回合返回 `null` 保持对话安静 |
| 6 | `ctx.resources.register` + `useResource`（`company-motion://`、`company-role://`） | 30s · 右栏卷宗与档案 | 动议卷宗（成品/草稿/校验/台账/培养）与高管档案支持去重聚焦与切 Tab 保活 | 若自定义 protocol 刷新恢复受限，回落至 session 级 `SnapshotStore` + 右栏受控 Tab，并登记上游反哺 |
| 7 | `ctx.sidebarRightTabs` + `sidebar.right.tab.menu.item` | 30s · 右栏双页签 | 3→2 页签（作战室 / 档案室），砍掉 3 层叠壳与 3px 霓虹条，浮出/分屏/刷新迁进 Tab 菜单 | 无降级障碍（`sidebar.right.tab.menu.item` 已在 `slot-catalog.ts` 核实） |
| 8 | 原生 `GuideBody`（`sidebar.right.tab.guide.entry`） | 30s · 右栏引导态 | 融入原生居中罗盘胶囊与 `ShortcutKeys` 美学，完整透传上游 `files`/`browser` | 若 `guide.entry` 能力不足以表达公司提示，保留最小化 `sidebar.right.tab.guide` chain 但严格对齐 `GuideBody` 视觉 |
| 9 | `ctx.sidebarRight.openResource('dsh-resource://subagentchat/...')` | 30s · 作战室下钻 | 点击委派树 / DAG 节点直接侧滑打开该高管实时旁路子会话 | 无对应子会话 ID 时聚焦任务详情卡并提示原因 |
| 10 | `sidebar.session.row.hover` + `sidebar.workspaces.session.menu.item` | 30s · 左侧会话栏 | 悬停会话行零占地弹出组织脉搏卡（角色/活跃任务/待双签）；`...` 菜单挂总部/培养入口 | `MenuItemButton` + `useMenuOpenState` 严格对齐上游 `ui-workspace` |
| 11 | `sidebar.panellist` + `main` 全页 HQ（960px 居中流） | 60s · 梦之队总部 | 6 高管名片墙 + Day-0 示范动议冷启动 + 通栏动议档案室 + 一体化轻量培养工坊 | 严格按 `PluginManagerPage` / `TaskManagerPage` 布局与 macOS 顶栏避让 |
| 12 | Host `sessionProjections` + `ui-primitives` 高级组件 | 全站底层协同 | 压减 `2s/15s/30s` 前端盲轮询；全站启用 `HoverCardGroup`/`MarkdownText`/`Menu`/`PathLabel`/`Tooltip`/`Modal` | 跨会话聚合受 DSH API 限制处改用可见态节流刷新 + 登记上游反哺 |

---

## 范围与排除项

**在范围内：**
- `_backlog/research/ux-ui-rethink/` 的 W0 实机探针实证报告与《上游 DSH 能力反哺清单》（如有）；
- `packages/company-pack/src/client/` 全部信息架构减法、视觉系统统一、DSH 高阶机制接入、HQ 重塑、培养工坊减阻、双层双语 `locales.ts` 改造；
- `packages/company-pack/src/host/` 必要的只读 projection / 索引增量支援（用于消除前端盲轮询与补全动议卷宗数据）；
- `packages/company-pack/package.json`（仅在新增注入服务时同步）、`tests/client/**`、`tests/host/**`、`tests/ui/**`、`tools/lib/probe/company-tab-catalog.mjs`、`probes/browser-visual/cdp-probe.mjs`、`snapshots/visual/company-shell/ui.expected.json`；
- 面向开发者的《Dream Team × DSH 客户端能力对照导览》落点更新（`docs/contracts/client-ui.md` 与 `packages/company-pack/src/README.md`，严守 `DOC_BYTE_BUDGETS`）与收口 Note（`notes/implemented/`）。

**明确排除项：**
- 不修改 `vendor/dsh/` 任何文件；
- 不修改公司角色 persona / skill 业务语义与 `content/` 手册规则（纯 UX/UI 与观测/交互层升级）；
- 不改变交付物三态契约（`drafts/` → `final.md` → CEO `present`）、签字线权限规则与既有 slash command 的命令行语义；
- 不引入第三方 UI 组件库或自定义打包绕过 DSH `PLATFORM_MODULES`。

---

## 分波实施规格（W0 → W5）

### Wave W0 · DSH 高阶能力实机探针（探路先证，零改产品包）
- **目的**：在改产品代码前，先用 `runtime/tmp/ux-rethink-probes/` 轻量实机/headless 探针把 4 项未用过的 DSH 能力跑通拿证据，杜绝盲写返工。
- **验证四项**：
  1. `ctx.uiConversation.userText.register()` + `conversation.user.text.node` + `ReferenceChip` 识别 `@vp-eng` / `REQ-001` 且与 `@file` / `/cmd` 零冲突；
  2. `ctx.resources.register({ protocol: 'company-motion' | 'company-role', open })` + `sidebarRightTabs.register` 在右栏的打开、同 URI 去重聚焦、切换 Tab 保活与卸载清理；
  3. `conversation.hero.brand.mark`、`sidebar.session.row.hover`、`sidebar.workspaces.session.menu.item`、`sidebar.right.tab.menu.item`、`sidebar.right.tab.guide.entry` 的真实渲染与 Light/Dark 几何边界；
  4. Host `sessionProjections`（参照 [delegation-terminal.ts](../../../packages/company-pack/src/host/delegation/delegation-terminal.ts)）推送公司会话态势的可行性边界。
- **产出**：在 [ux-ui-rethink](../research/ux-ui-rethink/README.md) 题目录内新增 W0 实机探针实证材料（文件命名按 `YYYY-MM-DD-w0-dsh-capability-probes.md`）并在 `ux-ui-rethink/README.md` 点名；凡发现上游平台硬限制，同篇附《上游 DSH 能力反哺清单》与选定降级策略。
- **本波出口门**：`git diff --name-only packages/ vendor/dsh` 为空；`pnpm verify` 退出码 `0`。

### Wave W1 · 信息架构大瘦身、原生设计语言对齐与文案去黑话
- **信息架构减法（唯一主入口）**：
  - 撤掉退化的 `conversation.view` `培养` 页签（释放全站对话顶栏第二行）；
  - 撤掉顶栏重复的 `TasksAction`；`AttentionBadge` 改为 `pendingCount > 0` 才显示（0 态返回 `null`）；
  - 撤掉空白会话中与输入框提示自相矛盾的常驻 40px `MotionCommandDock`（斜杠快捷入口改为仅活跃态且收敛进紧凑触发器/菜单）；
  - 撤掉左栏底部漂浮无图标的 `SidebarFooterCompanyAction`；
  - 瘦身 `ComposerStatusPill`（仅展示紧凑角色徽章 + 必要单字态势，绝不挤压原生轮次/Token 信息或产生竖折）；
  - 右栏 3 页签收敛为清爽 **2 页签**：**① `作战室`（war-room：在场 + 委派拓扑/DAG/任务紧凑视图，撤掉重复的 `用量` 与错位的 `策略`）；② `档案室`（archives：成品 + 台账统一视图，搜索与筛选去重）**。
- **视觉对齐与对话流降噪**：
  - 移除右栏三层叠壳与 3px 强色装饰横条（`.wk-pane-strip`），将「浮出 / 分屏 / 刷新」等面板次要操作迁入 `sidebar.right.tab.menu.item`；
  - [styles.ts](../../../packages/company-pack/src/client/ui/styles.ts) 全面对齐 `vendor/dsh/docs/ui-radius.md`（清零 `6/7/9/10px` 离标圆角），原生 `<select>` / 原始 `<table>` 替换为 `ui-primitives` `Menu` 与 DSH 风格透明 hover 列表行；
  - `conversation.hero.brand.mark` 植入梦之队徽标，`conversation.hero.options` 收缩为单枚不溢框紧凑菜单触发器；
  - [company-guide.tsx](../../../packages/company-pack/src/client/ux/company-guide.tsx) 优先回归 `sidebar.right.tab.guide.entry` 原生 `GuideBody` 协作（或按 W0 探针结论严格对齐原生居中胶囊美学并保持上游工具透传）；
  - [TeamToolCard.tsx](../../../packages/company-pack/src/client/ui/TeamToolCard.tsx) 9 工具分层：`wait_agent` / `list_agents` / `team_task_list` / `team_task_get` 等查询轮询改用 `DisclosureRow` + `TextShimmer` 24px 轻行；`spawn_teammate` / 关键跨角色委派 / `request_signoff` 保留聚焦业务卡。
- **双层诚实文案（`zh` + `en` 同步）**：
  - 全量清洗 [locales.ts](../../../packages/company-pack/src/client/locales.ts) 与培养文案中的工程黑话（`静态索引`、`(世界时)`、`present 未核`、`台账外`、`meta 形状错`、`domain`、`wire 上没有金额字段`、`还有 N 个会话没扫`、`host 投影`、`d0/d1/d2`、`透传`、`cultivation_propose`），并清洗台账元信息中的裸 `**`；
  - 审计来源、索引时间戳、扫描上限、异常元数据详情统一保留在 `Tooltip` 或折叠「诊断详情」内。
- **同步与验证**：更新 [company-tab-catalog.mjs](../../../tools/lib/probe/company-tab-catalog.mjs)、`tests/client/**`、`tests/ui/ui-expected.spec.ts`、`client-css.spec.ts`（加离标圆角反回归守卫），运行 `node checks/lanes/ui-scene.entry.mjs --isolated --refresh-expected` 更新 [ui.expected.json](../../../snapshots/visual/company-shell/ui.expected.json)，跑全 `pnpm typecheck && pnpm test && pnpm verify && pnpm lint && node checks/lanes/client-load.entry.mjs && node checks/lanes/ui-scene.entry.mjs --isolated`。

### Wave W2 · DSH 独门高光机制上线（示范力质变）
- **`userText` 语义芯片**：注册 `ctx.uiConversation.userText.register` + `conversation.user.text.node`，将 `@ceo`/`@vp-eng`/`@vp-sales`/`@coo`/`@cfo`/`@cmo` 与 `REQ-###`/`MR-###` 渲染为带角色色标与图标的 `ReferenceChip`，点击直达 `company-role://` 档案或关联动议卷宗/文档（单测覆盖边界符号、不截胡 `@file` 与 `/command`）。
- **`ctx.resources` 自定义资源协议**：
  - 注册 `dsh-resource://company-motion/<slug>`（**动议卷宗**：聚合 `final.md` 预览/打开、`drafts/` 列表、`/req`/`/prd`/`/delivery` 校验状态、台账元信息与一键进入培养）与 `dsh-resource://company-role/<roleId>`（**高管档案**：职责宪章摘要、红线权限、近期动议、一键发起该角色会话）；
  - 通过 `ctx.sidebarRightTabs.register` 接入右栏（确保与 [company-tab-catalog.mjs](../../../tools/lib/probe/company-tab-catalog.mjs) 的常驻页签目录边界清晰，不破坏 `ui-expected-freshness`）。
- **打通所有只读死胡同**：
  - 档案室/台账列表每行可点击直开 `company-motion://` 卷宗或 `final.md`；增加即时搜索框与 `HoverCardGroup` + `MarkdownText(variant="compact")` 悬停速览；
  - 作战室 `DelegationFlowPanel` 与 `DagPanel` 节点支持点击高亮上下游依赖链，并直接调用 `sidebarRight.openResource('dsh-resource://subagentchat/...')` 侧滑查看该高管实时子会话现场。
- **左栏零占地组织脉搏**：
  - 注册 `sidebar.session.row.hover`（悬停展示角色全称、活跃任务进度、待双签提示）与 `sidebar.workspaces.session.menu.item`（`在总部查看` / `培养此角色`）。
- **R16 里程碑收口卡**：升级 [company-turn-tail.tsx](../../../packages/company-pack/src/client/ux/company-turn-tail.tsx) 对齐 `ui-deliverables` / `ui-schedule` 的 R16 + 40px R10 图标瓦片语言，仅在产生实质委派/双签/交付时渲染，无产出回合静默返回 `null`。
- **本波出口门**：新增对应 keyless 单测覆盖 `userText` 芯片、自定义 resource 去重与保活、DAG/委派点击下钻、会话 hover/menu 与 R16 TurnTail；全跑 `pnpm typecheck && pnpm test && pnpm verify && pnpm lint && node checks/lanes/client-load.entry.mjs && node checks/lanes/ui-scene.entry.mjs --isolated`。

### Wave W3 · 梦之队总部 HQ 旗舰重塑、Day-0 冷启动与轻量培养工坊
- **960px 旗舰中控台布局**：参照 `PluginManagerPage` / `TaskManagerPage` 重构 [company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx)，支持 `data-platform="darwin"` 顶栏避让与大屏呼吸留白。
- **6 位高管名片墙**：顶部直观呈现 CEO / VP-Eng / VP-Sales / COO / CFO / CMO 的职责定位、协作状态与「以此角色开会 / 查看档案」一键动作。
- **Day-0 样板动议冷启动区**：空盘或无活跃动议时，优雅呈现对齐 [demo-scenes.md](../../../docs/guides/demo-scenes.md) 的 3 个一键示范动议（新产品立项 MRD→PRD / 周五硬期限三角色拍板 / 8.8 折双签测验），消除冰冷空态。
- **通栏动议档案室 & 轻量培养工坊**：
  - 档案室告别窄右栏卡片套娃，采用宽屏通栏检索列表，点击直达 `company-motion://` 卷宗；
  - 重构 [CultivationView.tsx](../../../packages/company-pack/src/client/cultivation/CultivationView.tsx) / [CultivationBoard.tsx](../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx)：消除 5 栏重型表单与裸本机绝对路径（来源路径换 `PathLabel`，预览折叠为按需展开），缩短为「选来源/描述问题 + 目标高管 → 一键进入右侧嵌入式培养对话并落案」，高风险撤回使用 `Modal` / `RiskConfirmation`；
  - 将「启动策略」收敛为清爽的原生控件配置区（[StrategyPanel.tsx](../../../packages/company-pack/src/client/startup/StrategyPanel.tsx) 全部原生 `<select>` 清零，并在输入框旁保留低占地快速切换入口）。
- **本波出口门**：更新 HQ 与培养单测，实跑 `pnpm typecheck && pnpm test && pnpm verify && pnpm lint && node checks/lanes/client-load.entry.mjs && node checks/lanes/ui-scene.entry.mjs --isolated`。

### Wave W4 · Host 态势投影去轮询与多视口视觉几何防线
- **Host 态势投影与节流收口**：
  - 参照 [delegation-terminal.ts](../../../packages/company-pack/src/host/delegation/delegation-terminal.ts) 评估并实现公司态势只读投影或事件驱动刷新，消除无差别 `2s / 15s / 30s` 后台空轮询（跨会话受限场景仅在目标视图可见且页面活跃时低频刷新，零静默错误，平台边界记录进上游反哺清单）。
- **升级视觉与几何真浏览器断言（不增新探针文件）**：
  - 扩展 [cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs)（或对应既有浏览器校验入口），实测并断言：
    - `1440×900`、`1280×800`、`960×720` × `Light / Dark` 双主题零横向溢出/零文本裁断/零异常换行；
    - 活跃会话主对话流可视高度占比 ≥ `65%`；
    - `zh` 与 `en` 双语全表面零缺键、零裸工程黑话、零 console error；
  - 留存 4 个黄金示范镜头真浏览器截图至 `runtime/tmp/flagship-ux-evidence/`（gitignored）作为人审依据。
- **本波出口门**：`pnpm typecheck && pnpm test && pnpm verify && pnpm lint && pnpm dup && pnpm coverage:ratchet` + 双语隔离 `ui-scene.entry.mjs` + 扩展后 `cdp-probe.mjs` 全绿。

### Wave W5 · 开发者《DSH 能力对照导览》、独立只读盲审与收口毕业
- **补齐“示范项目”最后一公里**：
  - 在 [client-ui.md](../../../docs/contracts/client-ui.md) 与 [src/README.md](../../../packages/company-pack/src/README.md) 精炼更新现行合同与「界面高光体验 ↔ DSH 官方 API/槽位 ↔ 本仓源码入口」对照表（严格遵守 `DOC_BYTE_BUDGETS` 与“只写 now”纪律）；
  - 若 W0–W4 撞到上游 DSH 平台硬限制，把《上游 DSH 能力反哺清单》完整归入调研材料供后续提上游参考。
- **验收权分立（[policy §P5](../../../docs/policy.md#p5-自主优先协议d29)）**：
  - 拉起**无历史上下文的只读 `research` 子代理**对完整改动 `git diff` + 本卡验收标准 + 现行合同 + 实跑证据做独立盲审，blocker 清零。
- **规范毕业与四件套人审交付**：
  - 按 `agent-note-definition` 与 `close-out-definition` 在 `notes/implemented/` 下落盘收口实现 Note（文件命名按 `YYYY-MM-DD-flagship-ux-ui-dsh-showcase.md`，含决定 / 输掉的方案 / 状态事实与载体 / 未覆盖轴 / 真红→真绿实跑收据）；
  - 回填本卡 `## 落地证据`、更新状态行 `审查：agent` 与 `结论/去向：note — [...]`，归档本卡至 `_backlog/_archive/settled_issues/` 并连同 `ux-ui-rethink` 调研题一并迁入归档、同步索引；
  - 输出 **§P5 四件套**：已验活的 Web 观察窗启动命令/URL + 3 分钟 4 幕走查单 + 关键截屏路径 + 收尾六行回执。

---

## 事实与读者

- **事实（新增/修改）**：
  - 新增客户端只读派生状态：动议卷宗资源流（`dsh-resource://company-motion/<slug>`）、高管档案资源流（`dsh-resource://company-role/<roleId>`）、用户文本芯片解析（`@role` / `REQ-###` / `MR-###`）、会话悬停态势摘要；
  - 修改既有呈现事实：右栏页签目录（3 → 2 静态页签 + 按需资源页签）、HQ 全页布局与 6 高管卡片、Hero 品牌与单触发器、工具分层卡片与 R16 TurnTail、双层双语字典 `locales.ts`；
  - 可选新增 Host 只读 `sessionProjections`（不改变磁盘真相源 `.dsh-company/` 格式）。
- **唯一入口**：客户端装配入口 [client/index.ts](../../../packages/company-pack/src/client/index.ts)；Host 装配入口 [src/index.ts](../../../packages/company-pack/src/index.ts)；文案字典唯一源 [locales.ts](../../../packages/company-pack/src/client/locales.ts)。
- **读载体 / 写载体**：读载体 = `.dsh-company/` 既有账本/成品/培养/策略存储 + DSH 会话/子智能体/团队状态；写载体 = 仅经既有 Host 命令/RPC（启动策略、培养提案/对话、双签应答），**零新增前端直写盘路径**。
- **环境坏法**：
  - **根**：隔离 home（`runtime/harness-home`）vs 日用 home 串台、未登记 workspace；
  - **叶**：空盘（0 成品 / 0 动议 / 0 待办）vs 满盘（多动议 / 脏 meta / 缺失 `final.md`）vs 多视口（1440 / 1280 / 960）× 双主题（Light / Dark）× 双语（zh / en）；
  - **生命周期**：切会话、切 HQ 与主对话、切右栏 Tab、关闭/重开自定义资源 Tab、插件卸载清理（零泄漏）；
  - **来源**：本机插件安装同形（`npm pack` + `plugin add file:`，不仅测 `--link`）。

---

## 验收标准

以下所有机检门禁、静态反回归断言、Keyless 单测与真实浏览器多视口验收在 W5 收口时必须全部真实通过（非 skip、非放宽断言）：

1. **零 Vendor 改动与全仓结构门禁**：
   - `git diff --name-only vendor/dsh` 输出为空。
   - `pnpm verify && pnpm typecheck && pnpm test && pnpm lint && pnpm dup && pnpm coverage:ratchet && pnpm notes:audit` 全部退出码 `0`。
2. **机械反回归断言（零脆债、零离标圆角、零主层黑话）**：
   - `rg -n "data-composer-seat|data-dsh-cultivation-view|dockkit-float|#16111f" packages/company-pack/src/client/` 返回 0 匹配（退出码 `1`）。
   - `rg -n "useSyncExternalStore" packages/company-pack/src/client/cultivation/ packages/company-pack/src/client/startup/` 返回 0 匹配（退出码 `1`）。
   - `rg -n "conversation\.approval\.detail|sidebar\.toggle\.badge|uiConversation\.groups" packages/company-pack/src/` 返回 0 匹配（退出码 `1`）。
   - `rg -n "border-radius:\s*(6|7|9|10)px" packages/company-pack/src/client/ui/styles.ts` 返回 0 匹配（退出码 `1`）。
   - `rg -n "<select\b" packages/company-pack/src/client/` 返回 0 匹配（退出码 `1`）。
3. **真浏览器同形加载、双语 Golden 与多视口几何验收**：
   - `source run/env.sh && node checks/lanes/client-load.entry.mjs` 退出码 `0`（零控制台 error、零挂载失败）。
   - `source run/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated` 与 `source run/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --lang en` 退出码均为 `0`（与新 [ui.expected.json](../../../snapshots/visual/company-shell/ui.expected.json) 完全一致，英文态零中文泄漏）。
   - `source run/env.sh && node probes/browser-visual/cdp-probe.mjs '<URL>'` 在 `1440×900`、`1280×800`、`960×720` × `Light / Dark` 断言：Hero 零横向裁断、顶栏标题不被压碎、Composer 底栏零异常竖折、活跃态主聊天可视高度占比 ≥ `65%`、console 0 error。
4. **4 幕示范与核心交互行为场景（Given/When/Then）**：
   - **Given** 空盘首启进入 Hero 与梦之队总部 HQ；**When** 查看首屏与 HQ；**Then** Hero 展示梦之队品牌徽标与不溢框的紧凑入口（无矛盾斜杠提示），HQ 展示 960px 居中的 6 位高管名片墙与 3 个一键示范动议，右栏零重复的 `0` 统计与工程黑话。
   - **Given** 活跃团队协作会话中输入含 `@vp-eng` 与 `REQ-001` 的消息并触发团队工具调用；**When** 渲染对话流；**Then** `@vp-eng` 与 `REQ-001` 渲染为可交互 `ReferenceChip`（且 `@file` 与 `/command` 不受影响），`wait_agent`/`list_agents`/`team_task_list` 渲染为 24px 轻行而非厚边框卡片，`request_signoff` 展示高管双签卡而 `bash` 100% 透传上游审批，有实质产出的回合末尾展示 R16 里程碑卡。
   - **Given** 存在动议记录、成品与委派/DAG 节点；**When** 点击台账动议、作战室拓扑节点或悬停左侧会话行；**Then** 分别触发 `dsh-resource://company-motion/<slug>` 动议卷宗（重复点击去重聚焦）、`dsh-resource://subagentchat/...` 高管旁路子会话、以及左侧零占地组织脉搏悬停卡；从成品/消息进入培养工坊无需手工填写裸路径即可一步开启嵌入式培养对话。
5. **独立盲审与文档同步**：
   - 独立只读 `research` 子代理盲审记录 0 blocker；`docs/contracts/client-ui.md`、`packages/company-pack/src/README.md` 含《DSH 能力对照导览》且 `doc-budget` 绿；收口 Note 含红→绿实跑记录与淘汰方案。

---

## 抽象度

- **换公司要改吗？** → 不会（右栏双页签、动议卷宗协议、工具分层降噪、`userText` 芯片机制、HQ 960px 布局骨架均消费 `packages/company-pack` 角色目录与 `.dsh-company/` 合同，角色元数据由单一配置派生，仅品牌徽标与文案字典属公司表达层）。
- **换产品类型要改吗？** → 不会（产品类型与交付模式选项从既有 `content/` 动态枚举）。
- **换做法要改吗？** → 不会（不硬编码特定方法步数或写作体裁，校验卡片消费命令结构化输出）。
- **只有机制本身变才改吗？** → 是（仅当 DSH 客户端槽/协议或公司展示架构本身演进时修改）。
- **第二消费者**：所有 UI 原语复用、资源协议模式与《DSH 能力对照导览》同时服务于「梦之队终端用户体验」与「DSH 外部插件生态开发者范本」两大消费者。
- **搬家成本**：客户端与 Host 扩展注册遵循现有 `src/client/` + `src/host/` 分层边界与 `src-layering` 门禁，抽象定位在“架构波次 + 契约/验收”，不锁死微观 JSX 细节。

---

## 关闭条件

1. Wave W0–W5 全部落地并独立验证，`vendor/dsh/` 零变更，且「验收标准」节全部命令与场景真实通过；
2. 独立只读子代理盲审 0 blocker，并已在 `notes/implemented/` 落盘完整实现 Note（含红→绿证据、淘汰方案、未覆盖轴与实盘文件锚点）；
3. 本卡补齐「落地证据」与 `结论/去向：note — [...]`、`审查：agent` 后归档至 `_backlog/_archive/settled_issues/`，`ux-ui-rethink` 调研题同步迁入 `_backlog/_archive/research/` 并更新索引；
4. 交付符合 [policy §P5](../../../docs/policy.md#p5-自主优先协议d29) 的四件套人审包（跑起来的实例 + 单页 4 幕走查单 + 截屏证据 + 收尾六行回执）。

---

## 落地证据

- **逐波提交**：W0 `5b91956a` · W1 `9992eabf` · W2 `4171c443` · W3 `a0c22a5e` · W4 `3b05afa3` · W5 收口同批提交（含独立三轮只读盲审 B1–B5 / R2-B1 / N1–N6 修复、开发者能力导览、实现 Note 与归档）。
- **改动的系统面**：
  - `packages/company-pack/src/client/`（4 幕原生槽位、`ux/company-user-text.tsx`、`ux/company-resources.tsx`、`ux/session-chrome.tsx`、`ux/company-hq.tsx`、`ux/company-turn-tail.tsx`、`tabs/company-hub-tabs.tsx`、`tabs/company-tab-registration.ts`、`tabs/DeliverablesTab.tsx`、`tabs/DelegationFlowPanel.tsx`、`tabs/company-panels.tsx`、`ui/styles.ts`、`ui/TeamToolCard.tsx`、`ui/Brand.tsx`、`cultivation/`、`startup/StrategyPanel.tsx`、`locales.ts`、`data/deliverables-index.ts`、`data/workspace-text.ts`）
  - `packages/company-pack/src/host/delegation/company-session-pulse.ts` 与 `packages/company-pack/src/index.ts`
  - `probes/browser-visual/cdp-probe.mjs`、`tools/drivers/cdp-driver.mjs`、`checks/lanes/ui-scene.entry.mjs`、`snapshots/visual/company-shell/ui.expected.json`
  - `docs/contracts/client-ui.md`、`packages/company-pack/src/README.md`、`notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md` 及对应 `tests/`
- **实跑命令与结果**：
  - `git diff --name-only vendor/dsh` → 空（零改动）；5 组反回归 `rg` 全 0 命中；
  - `pnpm typecheck && pnpm lint && pnpm dup && pnpm test && pnpm coverage:ratchet && pnpm verify && pnpm notes:audit` → 全部退出码 `0`（311 文件 / 2,960 用例、75/75 门禁、`coverage:ratchet` 0 回归、oxlint 0/0、static-audit 176/0、dup 0 clones）；
  - `source run/env.sh && node checks/lanes/client-load.entry.mjs` → `ALL PASS`；
  - `source run/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --expected --audit-layout --evidence-shots runtime/tmp/flagship-ux-evidence` 与 `--isolated --lang en --audit-layout` → 双语 42/42 多视口几何检查全绿（1440×900 聊天高度 `79.9%` / 右栏开 `75.0%`、1280×800 `77.4%`、960×720 `74.9%`，`roleChipCount=2 / reqChipCount=1 / turnTailCount=1`，en 零中文残留）；
  - 独立只读 `research` 子代理（`4bf397b5-014b-4cbb-88ad-0956a0cd1232`）三轮盲审（HOLD 5 blocker → HOLD 1 blocker → **`APPROVE` 0 blocker**）。
