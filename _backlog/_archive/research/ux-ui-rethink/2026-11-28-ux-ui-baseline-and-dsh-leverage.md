---
topic: ux-ui-rethink
intent: 基于现行源码、真实 Chromium 渲染截屏与 vendor/dsh 客户端能力全量盘点，诊断 S1-S4 后残留的结构性 UX/UI 问题并规划 R1-R5 调研实验
---

# 梦之队 UX/UI 现状结构性评估与 DSH 平台深度利用机会

> **基线**：`vendor/dsh` 钉住版本 `dsh-v0.2.1-rc.5`（`b830ec950faba0a46dda564be3e2d854afed94f1`）；本仓 `dsh-company-pack@0.11.11`（HEAD `03312d76`）。
> **依据来源**：逐行核读 `packages/company-pack/src/client/`、`vendor/dsh/packages/client/`（含 `slot-catalog.ts` 全量 103 槽、`ui-primitives`、`ui-theme`、`ui-plugin-manager`、`ui-schedule`、`ui-conversation`、`ui-chat`、`ui-tool`、`ui-deliverables`、`ui-sidebar-right`、`resources`），并直接审阅真实 Chromium 渲染截屏（`runtime/harness-home/diagnosis/cdp-probe-2026-11-28T00-22-35-569Z/page.png`、`runtime/human-exits-evidence/*`、`runtime/tmp/ux-audit-r2/out/shots/*`、`runtime/tmp/ux-audit-r3/out/shots/*`）。

---

## 一、定位校准：双目标北极星（旗舰产品体验 × DSH 能力上限标杆示范）

`ai_dsh_company` 同时承担两个不可偏废的使命：

1. **虚拟公司旗舰体验**：通过 DSH 插件包（`packages/company-pack/`）运行一家 **6 位常驻高管（CEO / VP-Eng / VP-Sales / COO / CFO / CMO）+ 按需执行手** 构成的虚拟公司，给董事长/驾驭者提供克制、高信噪比、原生态呼吸感的工作台。
2. **DSH 平台能力上限标杆示范**：零修改 `vendor/dsh/`，仅凭外部双半（Host + Client）插件包展现 DSH 从品牌换装、语义芯片、分层工具与业务审批流、自定义资源协议多面联动、到 960px 独立 SaaS 级中控台与 AI 自我进化的完整能力上限。

破解「既要好体验、又要强示范」的关键不是把槽位铺满，而是**深度胜过宽度 + 4 幕渐进式高光示范（0s Hero 换装 → 10s 对话流编排 → 30s 多面联动与下钻 → 60s 总部大楼与培养）**：每项 DSH 高阶能力只占 1 个最高光舞台，彻底消灭业务重复与零态噪音。可执行落地方案已收敛至实施 Issue 卡：[梦之队旗舰 UX/UI 重塑与 DSH 客户端高阶能力标杆示范（W0–W5）](../../settled_issues/2026-11-28-flagship-ux-ui-dsh-showcase.md)。

用户在 Web 观察窗里扮演的角色是**董事长 / 驾驭者**，高频主旅程只有 4 条：

1. **发起动议 / 选人开会**：明确目标或指定高管角色（默认 CEO），必要时设定项目套路（产品类型 / 交付模式 / 参考资料）。
2. **观察推进与精准介入**：在主对话看清高管思考与跨角色委派脉络，仅在**红线双签（`request_signoff`）**、**关键问询**或**查看某高管现场（旁路子会话）**时低阻力介入。
3. **审阅验收与沉淀资产**：浏览并审阅正式交付终稿（`final.md`）与动议历史，核对需求/PRD/交付完整性。
4. **培养分身持续变强**：遇到不满意的行为或好做法时，以极低摩擦留下反馈与证据，确认采纳进对应高管的方法层。

---

## 二、为什么 S1–S4 + 三轮修 Bug 后体验依然“初步”：六大结构性症结

Wave S1–S4（[实施 Note](../../../../notes/implemented/architecture/2026-11-26-dsh-native-ux-upgrade.md)）与三轮修复（`BUG-384..405`）清退了脆弱 DOM/CSS Hack 并把机械正确性推到了极高水平，但它本质上是一次**“按槽位清单补齐 + 缺陷清零”的工程化迁移**，尚未完成**以用户注意力与产品美学为中心的信息架构重塑**。

### 症结 1：槽位填满导致的“视觉超载”与空间挤压（Chrome 喧宾夺主）

- **Hero 首屏溢框且逻辑自相矛盾**（实证截屏：`cdp-probe-2026-11-28T00-22-35-569Z/page.png`）：
  - `HeroMotionOptions`（`src/client/ux/ambient-chrome.tsx`）把「快速发起：」+ 3 个长中文胶囊塞进 `conversation.hero.options`。但上游 `ConversationRoot.module.css`（L559–579）的 `.heroWorkspaceRow` 是单行 `flex` 且 `.heroOptions { flex: none }`，本为 1 个紧凑控件设计，导致第 3 个模板在右栏开启时**直接被裁断**（`委派团队推达` 截断）。
  - 空白会话中，输入区上方常驻 40px 高的 `MotionCommandDock`（`动议指挥带 | 需求检查 | PRD检查 | 交付检查 | 看板`），而 30px 下方输入框工具栏里挂着 `斜杠命令要等会话开始后才回话`——一个邀请点斜杠检查，一个提示斜杠不可用，直接互相矛盾。
  - Hero 视觉主体仍是上游默认鲸鱼 + 「探索未至之境 预览版」，未利用空槽 `conversation.hero.brand.mark`。
- **活跃会话上下夹击，聊天阅读区被压扁**（实证截屏：`presence-panel/desktop.png`、`deliverables-catalog/desktop.png`）：
  - **顶栏过载**：会话标题被挤到仅剩 2 字（`新产...`），因同行挤了上游 `子智能体` / `智能体团队`、公司重复的 `任务板 (1)`、以及 0 件时仍占位的 `待办 0`。外加 `conversation.view` 中已退化的 `培养` 标签，强迫每个会话头部常驻第二行 Tab 栏。
  - **底栏四层堆叠**：`TurnTail` 卡 → 消息操作行 → 上游 `TodoDock` → 常驻 40px `动议指挥带` → 输入框 → 底部 `composer.dock`（`角色：CEO 梦之队就绪` 把原生 `1 轮 18 步`、`650K tok` 挤成省略号，甚至自己被压折成两行 `色：\nCEO`）。
  - **左栏底漂浮异物**：`SidebarFooterCompanyAction`（`待办 · 看板`）无图标、与 `... 更多` 视觉失衡，且与左栏 `梦之队总部` 及右栏功能重迭。

### 症结 2：信息架构分裂——做加法没做减法，同一功能住 3–6 个家

| 领域 | 当前入口分布 | 结构问题 |
|---|---|---|
| **角色培养** | ① 对话顶栏 `培养` View（已退化为跳转占位卡） ② 右栏 `档案 → 培养` ③ 总部 `培养工坊` ④ 消息下按钮 ⑤ `final.md` 按钮 | 3 套看板壳共存，用户困惑“去哪养”；对话顶栏 `培养` 已无独立价值却占着全站头部高度 |
| **待办提醒** | ① 顶栏 `待办 0` ② 左栏底 `待办 · 看板` ③ 指挥带 ④ 输入底 `ComposerStatusPill` ⑤ 右栏 `团队 → 待办` ⑥ 总部 `总览` | 6 处重复呈现同一计数，零待办时也制造常驻噪声；反而缺少像 `ui-schedule` 那样“有事才现身”的克制 |
| **项目策略** | ① 输入框左 `策略：自动` ② 右栏 `作战板 → 策略` ③ 总部 `启动策略` | 低频项目级设置强行占用高频「作战板」子标签，又在总部原样复制一份 |
| **任务与用量** | 顶栏 `任务板` + 上游 `智能体团队` + 右栏 `看板`/`依赖图`/`任务板` + 右栏 `用量`（重复输入框底原生 Token 弹窗） | 同源数据多份平铺，3 列 Kanban 在 450px 右栏天然局促；`用量` 面板无增量信息却占一个常驻子视图 |
| **全局 HQ** | `总览`（只列会话+待办）+ `台账与成品`（原样套娃右栏两卡）+ `启动策略`（原样套娃）+ `培养工坊` | 缺“虚拟公司大楼”感——看不到 6 位高管名册/职责/能力、看不到组织状态脉冲、也无法在总部一键按角色发起动议 |

### 症结 3：对话流信噪比失衡——底层协作轮询淹没高管决策

实证截屏 `presence-panel/desktop.png` 中，一轮团队协作在聊天流里铺满大块带 3px 粗绿左边的厚重卡片：`等成员收工 已完成`、`读任务板 已完成`、`看名册 已完成`、`等成员收工 已完成`……原因在于 `TeamToolCard` 对 `TEAM_TOOL_KEYS` 全部 9 个工具一视同仁使用了 `.wk-delegation` 卡片盒子。

对比紧邻的 DSH 原生工具行（`ToolRow` = 24px `DisclosureRow` + `TextShimmer` 流光），底层状态查询/等待类调用应该退回安静紧凑的 24px 原生披露行，把高视觉权重留给真正值得董事长关注的组织里程碑：**委派高管（`vp_*` / `spawn_teammate`）**、**跨高管重要沟通**、**红线双签（`request_signoff`）**与**终稿呈现（`present`）**。

### 症结 4：三层叠壳与“工程调试面板”美学，脱离 DSH 原生设计语言

对照 `vendor/dsh/docs/web-styling.md`、`vendor/dsh/docs/ui-radius.md`、`vendor/dsh/.agents/skills/dsh-client-ui-ux/SKILL.md` 及上游参考页（`PluginManagerPage`、`TaskManagerPage`）：

- **右栏叠壳过深**：DockKit Tab 条 + Hub `SegmentedControl` + 3px 强色横条（`.wk-pane-strip`）+ `PanelFrame` 标题/刷新/浮出栏 + 统计行 + 重复数字的筛选按钮行，动辄超过 120px 才到正文第一行。
- **几何与控件语言不一致**：`styles.ts` 中存在大量 `6px / 7px / 9px / 10px` 离标圆角（上游标尺严格为 `--dsw-radius-xs/sm/md/lg/xl/panel` = R4/R8/R12/R16/R20/R28），混用原生 `<select>` / 原始 HTML `<table>` / 裸 `<ul>`，缺少 `ui-plugin-manager` / `ui-schedule` 那种 960px 居中呼吸感、透明无框 hover 行、以及 `data-platform='darwin'` 顶栏避让。
- **工程黑话直接暴露给最终用户**：
  - 成品页：`静态索引 · 生成于 ... (世界时)`、`present 未核`、`台账外`、`meta 形状错`、底部 80 字「审计账本（domain；由 present 事件 + 操作员审计写入）」声明；
  - 待办页：`还有 2809 个会话没扫（候选按最近活跃取了前 20 个）`、`每 2 秒自动刷新`；
  - 用量页：`只显示令牌（wire 上没有金额字段，不编单价）`；
  - 培养页：`培养对象 = rehearsal-workspace × CEO`、满屏 6 条长篇说明书与 `cultivation_propose` 工具名；
  - Guide 页：`工作区与原生工具（透传）`，且覆写了原生 `GuideBody` 的居中罗盘美学与 `More tools` 扩展入口；
  - 依赖图：`终态来自 host 投影；缺时不可见`、`d0/d1/d2`、`重画`。
  - 台账元信息行仍有未清洗的裸 `**`（实证截屏 `ledger-1440.png`：`评估 (**首场多人模式**)`）。

### 症结 5：交互链路存在“只读死胡同”与高摩擦断点

- **台账 ↔ 成品未打通**：台账每行标着 `成品` 标签，却无法直接点击打开对应 `final.md`；成品目录只显示裸英文 slug，无搜索、无 `HoverCard` 速览。
- **图/树节点不可点击下钻**：`DagPanel` 与 `DelegationFlowPanel` 都是静态只读画布，点选节点既不能高亮关键路径，也不能用 `openSubagentAside` 直接在右栏旁路打开该高管的子会话。
- **培养起草阻力过高**（实证截屏 `r3-01-p1-final-md-cultivate-rejected.png`）：点「纠正 / 沉淀方法」跳去 HQ 后，面对 5 栏表单 + 完整本机绝对路径 `/Users/.../final.md` + 提交前预览表 + 右侧还要再点一次「启动培养对话」的空状态。

### 症结 6：对 DSH 平台独特能力的利用仍停留在浅层

DSH 不是普通前端外壳，而是一个具备**声明式槽树、统一资源协议、结构化用户文本芯片、共享原语库、Host 投影与动态组合**的完整运行时。目前 `company-pack` 仅使用了其 103 个槽与核心服务中的一小部分基础挂点。

---

## 三、DSH 原生高杠杆能力盘点（均已核对 `vendor/dsh` 源码）

| # | DSH 原生能力 / 扩展点 | 上游权威源码参考 | 现状 | 梦之队高杠杆用法 |
|---|---|---|---|---|
| 1 | **`ctx.resources.register()` + `useResource` 自定义协议** | `vendor/dsh/packages/client/resources/README.md`、`ui-plan`、`ui-subagent` | 未使用 | 注册 `dsh-resource://company-motion/<slug>`（动议卷宗）与 `dsh-resource://company-role/<roleId>`（高管档案），支持跨面板共享订阅、自动去重聚焦、切换 Tab 不断流（`pin`），让台账/成品/对话流一键直达结构化右栏页签 |
| 2 | **`ctx.uiConversation.userText.register()` + `conversation.user.text.node`** | `vendor/dsh/packages/client/ui-conversation/README.md`、`ui-reference`、`ui-skill`、`ui-goal` | 未使用 | 将消息与队列中的 `@ceo`/`@vp-eng`、`REQ-xxx`、动议 slug 渲染为带角色色标与图标的可交互 `ReferenceChip`，点击直达角色档案/旁路会话或需求文档 |
| 3 | **`ui-primitives` 高级组件家族**：`DisclosureRow`、`TextShimmer`、`HoverCard`/`HoverCardGroup`、`Tooltip`、`Menu`/`MenuSurface`、`PathLabel`、`MarkdownText`、`SegmentedTabs`、`Modal`、`RiskConfirmation`、`SettingsForm` | `vendor/dsh/packages/client/ui-primitives/README.md` | 仅用 7 个基础原子 | 团队轮询工具换 `DisclosureRow` + `TextShimmer`；成品/台账摘要用 `HoverCardGroup` + `MarkdownText(compact)`；策略下拉换 `Menu`；路径全换 `PathLabel`；说明与边界进 `Tooltip`；撤回确认用 `Modal`/`RiskConfirmation` |
| 4 | **`sidebar.session.row.hover` + `sidebar.workspaces.session.menu.item` / `row.action`** | `vendor/dsh/packages/client/ui-workspace/README.md`、`ui-schedule/src/client/SessionScheduleHover.tsx` | 仅用 `row.leading` | 在左栏会话长悬停卡注入公司态势（角色全称、活跃任务、待双签摘要、所属动议）；在会话 `...` 菜单挂「在总部打开」「发起培养」等零占地入口 |
| 5 | **`conversation.hero.brand.mark` + `sidebar.brand.mark`** | `vendor/dsh/packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx`、`ui-brand-official` | 仅占 `sidebar.brand.name` | 在 Hero 空槽植入梦之队品牌徽标（保留原生悬停动效），并把 `hero.options` 收缩为 1 枚不溢框的 `Menu` 触发器或优雅空白引导 |
| 6 | **原生 `GuideBody` 协作：`sidebar.right.tab.guide.entry` + `sidebar.right.tab.menu.item`** | `vendor/dsh/packages/client/ui-sidebar-right/src/client/tabs/guide/GuideBody.tsx` | 用 chain 整页替换丢失原生罗盘与 More 菜单 | 回归原生 `GuideBody` 居中 R20 胶囊 + `ShortcutKeys` 内联提示（或严格按其视觉语言重绘），并把「浮出 / 分屏 / 刷新」等面板次要动作放进 `sidebar.right.tab.menu.item` 释放页头高度 |
| 7 | **R16 里程碑卡家族（`conversation.chat.turnTail`）+ `sidebarRight.mounted` 自动开栏** | `vendor/dsh/packages/client/ui-schedule/src/client/ScheduleTurnCard.tsx`、`ui-plan`、`ui-deliverables` | `CompanyTurnTailCard` 仅纯文本条 | 对齐 DSH 交付卡/计划卡的 R16 + 40px R10 图标瓦片视觉体系，仅为有实质产出的回合展示可点击的委派/双签/交付摘要卡 |
| 8 | **`plugins.bundle.config` / `settings.section` / `settings.general.item`** | `vendor/dsh/packages/client/ui-plugin-manager/README.md`、`ui-settings/README.md` | 未使用 | 评估将低频的「公司配置/工作区健康体检/默认启动策略」接入 DSH 原生插件配置页或设置分区 |
| 9 | **Host `projections` 推送 vs 客户端轮询** | `vendor/dsh/packages/client/ui-session`、`ui-agent-team`、`ui-goal` | 客户端 2s/15s/30s 多处轮询 | 探索 Host 侧以增量 projection 推送公司态势（当前动议、活跃委派、成品索引版本、策略状态），消除定时轮询与「每 N 秒刷新 / 静态索引」技术文案 |
| 10 | **与 `ui-agent-team` / `ui-subagent` / `ui-workflow-run` 互补而非重复** | `vendor/dsh/packages/experimental/client-ui-agent-team/README.md`、`ui-workflow-run` | 多处功能重迭 | 撤掉与官方重迭的顶栏 `任务板` 按钮与右栏 `用量` 面板，把空间全部聚焦在虚拟公司独有语义（高管角色、红线双签、动议卷宗、分身培养） |

---

## 四、建议在 `_backlog/research/ux-ui-rethink/` 开展的 5 项调研与原型实验

本轮调研不直接改写产品代码，建议先以低成本、高实证密度的 5 个实验收敛关键设计决策，再立可执行 Issue / RFC：

1. **实验 R1 · 信息架构减法与「零重复」地图设计（纯设计 + 屏幕预算量化）**
   - 明确**「总部 HQ vs 右栏战术屏 vs 会话流 vs 左侧边栏」**四层各自唯一归属，画出每层的**注意力与像素预算**（明确哪些现有组件退休、哪些合并、哪些零态隐身）。
   - 核验撤销 `conversation.view` `培养` 页签、`MotionCommandDock` 常驻条、`TasksAction`、`BudgetTab` 对现有测试契约与演示场景（`docs/contracts/demo.md`、`snapshots/visual/company-shell/ui.expected.json`）的影响清单。
2. **实验 R2 · DSH 深度能力实机探针（在 gitignored `runtime/` 跑原型脚本，零改动产品包）**
   - **R2-A（`userText` 语义芯片）**：实证 `ctx.uiConversation.userText.register()` + `conversation.user.text.node` 将 `@vp-eng` / `REQ-001` 渲染为可交互 `ReferenceChip` 且不干扰上游 `@file` 与 `/command` 芯片。
   - **R2-B（`ctx.resources` 自定义协议）**：实证 `dsh-resource://company-motion/<slug>` 驱动右栏「动议卷宗」Tab 的打开、去重聚焦、切换保活与刷新恢复。
   - **R2-C（`sidebar.session.row.hover` & `sidebar.right.tab.menu.item`）**：实证会话悬停组织脉搏卡与右栏页签菜单扩展在 Light/Dark 下的真实几何表现。
   - **R2-D（`DisclosureRow` + `TextShimmer` 工具降噪）**：实证 9 个团队工具分层渲染（查询/等待 → 24px 轻行；召集/委派/双签 → 聚焦卡）在真实团队会话回放中的可读性对比。
3. **实验 R3 · 视觉系统与交互原型（HTML/Playwright 沙盒对照 + Light/Dark 双主题实拍）**
   - 参照 `PluginManagerPage` 与 `TaskManagerPage` 样式契约，产出 **3 个关键界面的高保真设计原型**：
     1. **梦之队 Hero 首屏**（品牌识别 + 角色快选 + 不溢框的动议起草入口）；
     2. **梦之队总部 HQ（960px 居中版）**（高管名片墙 + 动议档案室 + 一体化轻量培养工坊）；
     3. **去叠壳的右栏双页签**（作战室：交互式在场+委派/DAG 下钻；动议卷宗：成品+草稿+校验闭环）。
4. **实验 R4 · 文案「去工程黑话」与诚实边界分级规范**
   - 盘点 `locales.ts` 与 `cultivation-copy.ts` 中全部 480+ 条目，建立「用户态主文案（人话、克制）vs 诊断态折叠/Tooltip（精确边界、不隐藏真相）」双层规范，在不违背本仓“不撒谎/不静默吞错”铁律的前提下彻底消除首屏工程噪点。
5. **实验 R5 · 迁移波次、门禁与金样适配路线**
   - 盘点受影响的 spec、探针（含历史 6+2 过时探针的清理机会）与 `ui.expected.json`，输出可拆波执行的实施蓝图与量化验收指标（如首屏对话可视高度占比、零截断宽度下限、操作步数缩减等）。
