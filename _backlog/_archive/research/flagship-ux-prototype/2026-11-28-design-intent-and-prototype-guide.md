---
topic: flagship-ux-prototype
intent: 说明梦之队旗舰 UX/UI 单文件交互 HTML 原型的设计意图、四幕体验架构、DSH 能力透视映射与后续演进对照
---

# 梦之队旗舰 UX/UI 完整交互原型与设计意图说明

> **直接打开原型**：双击或浏览器打开同目录 [`dream-team-flagship-prototype.html`](dream-team-flagship-prototype.html)（零外部 CDN/字体依赖，100% 离线可运行）。
> **对应真实现**：[`notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md`](../../../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md) · [`docs/contracts/client-ui.md`](../../../../docs/contracts/client-ui.md) · [`packages/company-pack/src/README.md`](../../../../packages/company-pack/src/README.md)。

## 1. 为什么单独沉淀一份完整 HTML 原型

真实插件代码跑在 `vendor/dsh` 运行时内，受限于历史数据、模型是否在线与单次演示视口，很难一眼把「0s → 10s → 30s → 60s」四幕完整设计意图、每个微交互状态（悬停、下钻、双签审批、检核回执、撤回弹窗）以及 **DSH 12 项高阶能力的对应关系** 同时摊开评审。

这份交互原型忠实复刻 `vendor/dsh/packages/client/ui-theme/src/styles/design-platform.css` 与 `base.css` 的全部 `--dsw-*` 设计令牌（浅色蓝灰 / 暗色石墨、0.5px 细线、R4/R8/R12/R16/R20/R28 圆角标尺、字重 ≤ 500）与 [`packages/company-pack/src/client/ui/styles.ts`](../../../../packages/company-pack/src/client/ui/styles.ts) 的 6 位高管 WCAG AA 色系，作为**设计意图的活蓝图**与后续 UX/UI 精修的视觉/交互基准。

## 2. 顶部原型控制台（不侵入产品本体）

原型顶部的 38px 控制台仅用于设计走查，可随时切换：

- **4 幕场景切换**：
  - **0s · Hero 首屏**：梦之队六边形徽标（`DreamTeamHeroMark`）、极简输入区、单枚不溢框「动议模板 ▾」菜单、右栏原生 `GuideBody` 引导态（含 R20 居中入口与原生工具透传）。
  - **10s · 主对话流 & 双签**：高信噪比协作流——6 色 `@role` / `REQ-###` 可点语义芯片、24px `DisclosureRow` + `TextShimmer` 流光折叠轮询行、高管委派聚焦卡、**真实可点击批准/拒绝的红线双签审批卡（`request_signoff`）**、R16 + 40px 瓦片回合里程碑卡、单行零折底栏（`策略：自动` 菜单 + `检核 ▾` 执行器 + 极简 `CEO` 胶囊）。
  - **30s · 作战室 & 档案室联动**：右栏 2 常驻页签（作战室 / 档案室）+ 动态资源协议页签（`company-motion://` 动议卷宗、`company-role://` 高管档案、`subagentchat://` 高管旁路现场）+ 交互式 SVG DAG 依赖链高亮 + 左侧会话悬停组织脉搏卡与 `...` 菜单 + 右栏 Tab `...` 分屏布局菜单。
  - **60s · 960px 梦之队总部 HQ**：960px 居中流（960px 视口自动 2×3）、6 高管名片墙、3 项 Day-0 样板动议一键启动、通栏档案室、纯原生 `Menu` 启动策略（零 `<select>`）与左右分栏轻量化培养工坊（`PathLabel` + 原生 `<Modal>` 撤回确认 + 可发消息的内嵌培养对话）。
- **主题 / 语言 / 视口**：实时切换 **Light / Dark**、**中文 / EN** 与 **自适应 / 1440×900 / 1280×800 / 960×720** 真机画框，直观检验零溢框与对话区高度占比。
- **DSH 能力透视镜（X-Ray）**：默认关闭（呈现纯粹克制的产品态）；一键开启后在 12 处高光舞台浮现编号标牌 `①`–`⑫`，点击可查看对应的 DSH 官方 API/扩展槽、设计意图、以及当前实现与上游理想态的边界说明。

## 3. 设计核心原则（克制 × 深度示范）

1. **一处功能一个家**：右栏收敛为「作战室 + 档案室」2 常驻页签；低频跨会话管理全部收拢进总部 HQ；0 待办时顶栏待办角标隐身。
2. **对话流信噪比分层**：轮询/等待/查表类团队工具降为安静 24px 披露行，只把卡片视觉权重留给「委派高管、红线双签、回合里程碑」三类董事长真正需要关注的组织事件。
3. **双层文案、诚实不吵**：主画面只讲业务人话（动议、高管、成品、拍板），技术路径、截断窗口与审计口径收进 `Tooltip`、`PathLabel` 与可折叠说明。
4. **全链路无死胡同**：对话芯片 `@role` → 高管档案、`REQ-###` → 档案室搜索高亮、台账/成品行 → `company-motion://` 动议卷宗、DAG/委派节点 → 高亮依赖链 + `subagentchat://` 实时现场、终稿/回复 → 总部培养工坊。

## 4. 原型理想态 vs W0–W5 当前实现对照

| 维度 | W0–W5 当前实盘状态（`dsh-v0.2.1-rc.5`） | 原型中展示的理想北极星细节 | 差距归因 |
|---|---|---|---|
| 品牌换装与 4 幕布局 | 全部落地并经 42 项多视口几何与 3 轮盲审通过 | 同架构呈现，并演示分屏预设（督战 / 审稿 / 专注）的连续切换体验 | 实盘一致；分屏宽度依赖 DockKit 拖拽手势 |
| 语义芯片 6 角色色标 | 外层 `.wk-role-chip-wrap::before` 6px WCAG 色标圆点 + 原生 `ReferenceChip` | 原型同步展示色标圆点（并在 X-Ray 标注上游理想态可支持 `ReferenceChip` 角色色调变体） | DSH 上游 `ReferenceChip` 外观为封闭联合类型 |
| Host 态势推送 | `companySessionPulse` 随 `sessions.list` 推送修订号驱动失效刷新 | 原型通过「模拟委派完成 / 双签审批」实时递增脉冲修订号 `rev #N` 直观呈现无轮询联动 | 跨会话磁盘直接编辑需上游工作区文件事件通道 |
| 动议卷宗 & 规范检核 | `company-motion://` 已接真实 `/req`·`/prd`·`/delivery` 命令与严格 fail-closed 展示 | 原型内建可点击运行的三项检核回执，便于评审检核结果的视觉层级 | 实盘一致 |
