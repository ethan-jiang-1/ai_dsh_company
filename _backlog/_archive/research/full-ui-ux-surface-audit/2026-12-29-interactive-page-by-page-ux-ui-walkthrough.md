---
topic: full-ui-ux-surface-audit
intent: 逐页实操全部界面与交互流，严格区分 UI BUG 与 UX BUG，补齐首轮静态/浅层爬行遗漏的高发体验缺陷与动态渲染硬伤
---

# 全界面逐页实操走查报告：UX BUG 与新增 UI BUG（2026-12-29 · Round 2）

> 配套基线：首轮静态与视觉全扫见 [2026-12-29-full-ui-ux-surface-audit.md](./2026-12-29-full-ui-ux-surface-audit.md)（`UI-01` ~ `UI-31`）。
> 本轮对活观察窗 `http://127.0.0.1:64902`（`company-workspace`，`dsh-v0.3.0-rc.4` = `22a53e17f6b4c38096bfa655da76c46f2f9887b3`）执行**全页面、全交互路径非破坏性实操**，共采集与审阅 **80 张截图**（Parts A–F，覆盖 Light / 真 Dark Mode / `1440×900` / `1024×800` / `390×844`），严格区分 **UI BUG** 与 **UX BUG**。

---

## 一、方法升级与首轮漏网复盘

首轮扫描虽覆盖 110+ 源码文件与 37 张截图，但因部分文本定位器静默失效产生重复帧，且缺乏真正“逐个按钮点一遍”的交互覆盖，漏掉了一大批只有在**连续操作与跨页跳转**中才会暴露的真实缺陷：

| 首轮盲点 | 本轮实操补齐 | 新暴露的典型问题 |
|---|---|---|
| 未真正打开 `MotionDossierTab` | 从 `档案室 → 成品` 点击 `org-atlas-2026` slug（活跃态）与 `台账 → agentic-coworker`（归档态） | 两排一模一样的 `.md` 草稿按钮（`UX-07`）、归档禁用按钮无原因提示 |
| 未展开 `OpsHub` 折叠区 | 点开 `tasks-dag` 展开 `BoardPanel`、`DelegationFlowPanel`、`DagPanel`、`Activity` | **SVG 绿线穿透分栏压住右侧「档案室」**（`UI-32`, `ovf=0/22`）、暗色节点字溢出低对比、任务板裸露 `task-1@3` |
| 未滚完 HQ「决策与成品」 | 实测 `scrollHeight=12,232px` 并滚至 `offsetTop=6,281px` | 58 条台账深埋 6,281px 之下（`UX-04`）、最旧 `2026-09-22` 置顶 |
| 未点击培养流跳转/弹窗 | 实操 `CultivationCompose`、`CultivationContextPicker`、拒绝表单、CFO 空页、`InlineCoachingOverlay → 去培养页深入`、`final.md → 发起复盘培养` | 两条核心培养流跳转后**静默丢弃已填草稿与来源上下文**（`UX-02`）；右侧 800px 空白区与“非人类视角”黑话（`UX-06`） |
| 未测试输入触发器与菜单 | 实操 Hero `@` / `/company`、`策略：自动`、`交付前检查 ▾`、`核对草稿`、`督战/审稿/清净分屏`、`推门直聊 ↗`、会话 `...` 菜单 | **`@` 菜单被 `[培养工坊]` 与裸 UUID 淹没**（`UX-01`）、**按钮名实不符回跳 67 项总列表**（`UX-03`）、`策略：自动` 整屏踢离对话（`UX-05`） |
| 未覆盖 `1024×800` / `390×844` 会话与工坊 | 实测窄屏活跃会话右栏、培养专页与收起态 | `390×844` 培养聊天区锁死 `704px`（`UI-36`）、`RoleProfileTab` 缺退出按钮（`UX-10`）、收起右栏残留 `ovf=0/39`（`UI-39`） |

**口径区分**：
- **UI BUG**：视觉、排版、对比度、溢出越界、对齐、图标缺失、遮挡与局部文案错漏（修好后“看起来规整”）。
- **UX BUG**：心智模型割裂、导航失向、流程断链丢草稿、按钮名实不符、信息过载/层级失衡与跨区状态失信（修好后“用起来顺手可信”）。

**非破坏性说明**：本轮全程未点击会落盘 `.dsh-company/` 或发 LLM 请求的提交按钮（如 `采纳`、`立刻生效`、`记下来`、`确认拒绝`、`设为默认`）；所有预填/草稿/搜索测试后均已取消或清空；深色模式在 `finally` 块中已切回浅色模式（实测 `bodyBg: rgb(255, 255, 255)`）。

---

## 二、12 项高危 UX BUG 台账（`UX-01` ~ `UX-12`）

| ID | 级别 | 现象与实操证据 | 根因定位与影响域 | 修复方向（零改 `vendor/dsh/`） |
|---|---|---|---|---|
| **UX-01** | **P0** | **`@` 提及弹窗被 `[培养工坊]` 会话与裸 UUID 淹没，且只浏览培养页就悄悄污染会话列表**：在 Hero 敲 `@`（`C03`），首屏弹出的 15 项全是 `[培养工坊] CFO (刚刚)`、`[培养工坊] CEO (刚刚 / 27分钟 / 2天)` 以及 10+ 条 `session-f9917e54-5e83-419c-a5e7-5bcf512ea97f` 裸 UUID；6 位高管角色被完全挤出首屏 | `ux/hq-workshop.tsx`（进入培养专页即持久化创建工坊会话）、`ux/company-triggers-shortcuts.ts`（角色 `@` 源与上游会话补全排序边界） | 培养工坊仅在真正发送首条消息时懒创建会话，或排除/降权工坊会话标题并给公司角色补全更高排序权重；核查上游 `@` 会话分组边界 |
| **UX-02** | **P0** | **两条核心培养流跳转后静默丢弃上下文/草稿**：① 在 `final.md` 点「发起复盘培养」（`E16`），Toast 提示 `已进入培养工坊（来源：2026-12-18-org-atlas-2026/final.md）`，但落地后 `CultivationCompose` 表单未展开、来源卡片消失；② 在「一句话立规矩」输入 `"测试草稿：所有报价必须注明毛利率"` 后点「去培养页深入」（`A19→A20`），落地后 `draftPreserved=false, composeFormVisible=false`，已填内容彻底蒸发 | `ux/inline-coaching-overlay.tsx`（跳转前未写入 `composeIntentStore` 草稿）、`cultivation/CultivationCompose.tsx`（从 `final.md` 进入时未及时消费/保留 intent 或组件挂载晚于发布） | 统一走 `composeIntentStore` 传递 `expectation/detail/filePath/roleId`，确保落地后自动展开表单并回填文字与来源卡片；若因切角色重载，保留待消费 intent 直到目标角色工坊确认消费 |
| **UX-03** | **P0** | **高频动作按钮名实不符（「核对草稿」与「交付前复核」实为回跳 67 项总列表）**：① `final.md` 顶栏「核对草稿」（`E15`）既不打开草稿对比，也不切到隔壁已打开的 `org-atlas-2026` 动议卷宗，而是踢回 `档案室 → 成品` 67 项总列表且无高亮；② 输入栏「交付前检查 ▾」→「交付前复核」与「打开阅卷档案」（`D03a/D03b`）打开**完全相同**的 `档案室 → 成品` 列表并弹**完全相同**的 Toast（`已打开档案与阅卷台，可一键执行交付前复核。`） | `ux/contextual-actions.tsx:180-198`、`ux/ambient-chrome.tsx:147-180`、`ux/register-s1-ux.ts:427-431` | 「核对草稿」直接打开对应 `company-motion://<slug>` 动议卷宗并切到草稿视图；「交付前检查 ▾」合并重复项，或让「交付前复核」直接触发当前会话最新动议的一键复核 |
| **UX-04** | **P1** | **HQ「决策与成品」把 58 条台账深埋在 6,281px 之下，且「打开 / 全文」与统计标签制造多重误解**：整页 `scrollHeight=12,232px`，台账卡片 `offsetTop=6,281px`（`A03/A07`），与右栏档案室 `成品 | 台账` 分段 Tab 割裂；行尾「打开」开 `final.md`，而「全文」只是行内展开摘要（点击变「收起」，`A06`），极易误点；悬停 slug 弹出的 `HoverCard`（`A04`）把下方 20px 已可见的摘要再复读一遍并遮挡底下 3 行；顶栏不可点统计标签（`已发布 7 / 未入台账 10 / 待核验 60`）紧挨可点筛选按钮（`全部 67 / 活跃 20 / 归档 47 / 未入台账 10`），「未入台账 10」重复出现两次 | `ux/company-hq.tsx:660-710`、`tabs/DeliverablesTab.tsx`、`tabs/LedgerTab.tsx` | HQ「决策与成品」与右栏对齐改为 `成品 | 台账` 分段 Tab；「全文」改名「展开摘要」/「收起摘要」，「打开」改为「打开终稿」；精简或移除复读型 `HoverCard`；将统计标签与筛选按钮合并为单一可点筛选栏 |
| **UX-05** | **P1** | **HQ 下钻与对话内「策略：自动」粗暴踢离当前工作上下文**：在 HQ 点「查看档案」（`B01`）或「打开」（`B02`）直接关掉 HQ 把主区扔到空白「新会话」；在活跃对话点输入栏「策略：自动」（`D04`）直接整屏切走跳去 HQ「底牌与规矩」 | `ux/register-s3-ux.ts`、`startup/StrategyButton.tsx:86` | 「策略：自动」在对话内改为就地弹轻量 Popover（仅高阶设置提供「前往总部底牌」链接）；从 HQ 点查看档案/打开文件尽量在抽屉/分栏展示或提供清晰「返回总部」面包屑 |
| **UX-06** | **P1** | **培养专页右侧 800px 无头空白区 + 左侧“非人类视角”黑话与焦虑黄标**：进入 CEO/CFO 培养专页（`A12/A17/F04`），右侧嵌入式聊天框是一片无标题/无角色说明/无示例引导的巨型空白矩形；左侧把 CFO 称「我的分身」、把董事长称「人」（`目标角色语境下的人决定`、`目标角色语境下的人已拒绝`、`人的赞/踩——人点 👍/👎`）；空 CFO 页给「工作笔记素材（不用你操作）」挂刺眼黄标 **`85 待审`** | `ux/hq-workshop.tsx`、`cultivation/CultivationBoardSections.tsx`、`locales.zh.ts` | 右侧补轻量引导头（当前陪练角色、3 个一键试跑提示与说明）；全量重写「人 / 分身 / 目标角色语境下的人」为自然董事长视角；「工作笔记素材」去掉焦虑的黄色 `待审` 角标或改为低调中性计数 |
| **UX-07** | **P1** | **「动议卷宗 MotionDossierTab」两排一模一样的 `.md` 草稿按钮零区分 + 禁用原因隐藏**：`E11/E12/F01` 中 `草稿文档 (8)` 紧挨渲染两排 17 个几乎相同文件名的按钮（上排 `终稿 / ceo.md / cfo.md...` 是页内预览切换，下排 `ceo.md / cfo.md...` 是新页签打开，无任何分组标题区分）；`关键数字与附卷溯源` 只有裸按钮 `ceo.md` 无溯源语境；归档动议（`E14`）顶部 `交付前复核` 置灰但无 tooltip/说明（原因藏在最底部折叠 `<details>` 内） | `ux/motion-dossier-tab.tsx` | 合并为单一列表/页签条（点击切换预览，右侧给小图标「在新页签打开」）；溯源按钮补全章节/摘录标签；置灰按钮外露 `title` 或单行原因说明（如「已归档动议只读，不支持重跑核验」） |
| **UX-08** | **P1** | **「高管班子」4 按钮职责重叠 + 「要务 / 底牌与规矩 / 高管班子」待批数互不贯通**：6 张高管卡每张 4 个按钮（24 按钮 / 12 个刺眼实心黑块），用户难分清「立规矩」与「培养」的区别；「要务」显示「当前没有需要你拍板的事项」，但 CEO 卡显示 `1 条待你批`，「底牌与规矩」只显示不可点灰字 `另有 1 条待确认建议，可在「高管班子」工坊处理`（`A01/A10/A11`） | `ux/hq-governance-sections.tsx`、`ux/hq-overview-sections.tsx`、`ux/company-hq.tsx` | 高管卡收敛视觉主次（每卡 1 个主动作 + 清晰分组，「立规矩」与「培养」职责互补写清或合并入口）；打通三页待批口径并让「另有 1 条待确认建议」变为直达按钮 |
| **UX-09** | **P1** | **跨区状态四方打架**：`组织结构图与职责介绍` 同屏同时出现 TurnTail「本轮推进：11/7 项协作已完成 · 已出成品」、HuddleRibbon「协同推进遇阻 · 2 位高管遇阻」、作战室看板「待办 0 / 进行中 0 / 完成 7」、委派流程把 `vp-sales`/`cmo` 标「未完成」、左栏悬停卡「任务 0/7」（`D01/E08a/E08b`）；`委派 CMO 起草 MRD 并评审` 在 HQ 与左栏标「正式推进中」，会话内 TurnTail 却已标「已出成品」（`D07`） | `ux/huddle-ribbon.tsx`、`ux/session-chrome.tsx`、`tabs/live-matter-desk.tsx`、`tabs/DelegationFlowPanel.tsx` | 建立唯一会话状态收敛 helper：已出成品且无活跃/待拍板任务时收敛历史已恢复的 `failedCount`；悬停卡改为「已完成 N/M」或「N 进行中 / 共 M 项」；同步 HQ/左栏阶段与 TurnTail 交付判定 |
| **UX-10** | **P1** | **右栏分屏与页签治理失控**：点「督战分屏」（`E02`）在左右双窗格各残留一个僵尸 `开始` 页签；再点「推门直聊 ↗」（`E09`）变 4 列极限挤压，子代理页签标题 `财务线内容 ×` 缺角色标识且被截断，内部嵌套渲染折行挤爆的第二套 `TurnTail` 与裁切的 `培养 CFO`；快捷键 `Alt+Shift+1` 与 `Alt+Shift+2` 打开同一页签 `作战室`（`E18`），连续操作堆出 7 个页签；`390×844` 窄屏（`F10`）下 `RoleProfileTab` / `MotionDossierTab` 缺退出按钮（`narrowCloseVisible=false`） | `ux/company-triggers-shortcuts.ts`、`ux/subagent-chat-title.tsx`、`ux/company-turn-tail.tsx`、`ux/role-profile-tab.tsx`、`ux/motion-dossier-tab.tsx` | 分屏后自动清理源 `开始` 页签；`subagentchat` 窄 pane 下隐藏嵌套 `TurnTail` 或压缩排版、页签标题补角色短名（如 `CFO · 财务线`）；区隔 `Alt+Shift+1`（席位/现场）与 `Alt+Shift+2`（待拍板/专注）；为 `RoleProfileTab`/`MotionDossierTab` 补全窄屏 `HubNarrowClose` |
| **UX-11** | **P1** | **老板聊天流与斜杠菜单暴露本机绝对路径、CLI 用法与排障命令**：`D07/D11` 中 `CompanyCommandView` 吐出 `<abs-home>/company-workspace/.dsh-company/deliverables/...` 与 `(/req)`/`(/prd)`/`(/delivery)` CLI 用法；`>_ company-settings` 重复打印 `wiki=auto wiki=auto`；`>_ cultivation` 裸露 `20261207-040949-bnlr`；空白 Hero 敲 `/company`（`C04`）暴露开发者排障命令 `company-diagnostics`（`写入一条浏览器错误环诊断`） | `ux/command-views.tsx`、`locales.zh.ts` | 隐藏本机绝对路径（改为相对工作区短路径或人类标题），去重 `wiki=auto`，隐藏内部记录 ID，`company-diagnostics` 移出董事长默认提示层或标注仅维护排障使用 |
| **UX-12** | **P2** | **冲突弹窗文案张冠李戴 + 伪交互死文字**：草稿非空时点 Day 0 横幅「告诉 CEO 真实业务」（`B03`），弹窗文案却写死「试用场景会覆盖这个草稿…覆盖并试用」；「已自动收起 4 条日常对话」（`A01`，`<span>` `cursor: auto`）与「另有 1 条待确认建议」（`A10`）均像可交互提示但点击无任何反应 | `ux/hq-overview-sections.tsx`、`ux/hq-governance-sections.tsx` | 冲突弹窗按来源动态文案（`day0` vs `starter`）；「已自动收起 N 条日常对话」改为可点击展开或弱化说明文案；「另有 1 条待确认建议」改为一键跳转高管班子待办 |

---

## 三、本轮新增 UI BUG 台账（`UI-32` ~ `UI-40`，续首轮 `UI-01` ~ `UI-31`）

| ID | 级别 | 现象与量化证据 | 源码定位 / 截图 | 修复要点 |
|---|---|---|---|---|
| **UI-32** | **P0/P1** | **作战室「依赖图 DAG」SVG 穿透分栏边框溢出视口（`ovf=0/22`）**：Light 分屏（`E08b`）与 Dark 单栏（`F02`）中绿色依赖连线直接穿过垂直边框压到右侧「档案室」正文；暗色 SVG 节点文字低对比且溢出节点矩形框；展开的任务板与协作动态裸露 `task-1@3`、`task-7`、`L0/L1`、`vp-sales` | `tabs/company-panels.tsx`、`tabs/DelegationFlowPanel.tsx`、`tabs/live-matter-desk.tsx`（`E08a/E08b/F02`） | 给 DAG 容器加 `overflow-x: auto` 或自适应 `viewBox`/缩放并裁剪 SVG 越界；暗色节点使用 theme token 与文字裁切；弱化或隐藏内部 `task-N@M` / `L0` 编号 |
| **UI-33** | **P1** | **打开右栏后主会话顶栏角色徽标提前塌缩成孤立 `[C]`**：主列右侧尚余 200–300px 空白，即把「CEO · 首席执行官」压扁成只剩 `[C]` 字母块 | `preset-picker/CuratedPresetHeaderLabel.module.css`（`D08/E02/F09`） | 放宽媒体/容器断点，优先截断冗余留白而非过早收起高管中文名 |
| **UI-34** | **P1** | **Hero 角色下拉菜单横向冲出主列覆盖 Hero 品牌与右侧 `final.md`**（叠加 `UI-01` 亮色描述 2.13:1 对比度，且 `C02` 实测 `coC=6/17`, `allC=16/192`） | `preset-picker/CuratedPresetSeat.tsx`, `CuratedPresetSeat.module.css`（`C02`） | 收紧下拉 `max-width` 与 `placement`/`align`，防止跨窗格覆盖 |
| **UI-35** | **P1** | **HQ「项目策略」下拉菜单撑满整卡 912px 全宽**：选中勾号 `✓` 远离文字 700px，视觉联系断裂 | `startup/StrategyPanel.module.css`（`A09b`） | 给下拉菜单设置合理 `max-width`（对齐触发器宽或 320–400px） |
| **UI-36** | **P1** | **窄屏 `390×844` 培养专页右侧聊天区高度实测锁死 `704px`**（`chatStyleH: "704px"`, `chatH: 730`, `splitCols: "366px"`） | `ux/company-hq.module.css:213-217`（`F11`） | `@media (max-width: 820px)` 修正为 `height: auto; max-height: 480px;`（原错写 `max-height: none` 未覆盖 `height`） |
| **UI-37** | **P1** | **左栏会话 `...` 菜单「在总部查看成品」缺左侧图标导致缩进错位** | `ux/session-chrome.tsx`（`D13b`） | 补齐与上游菜单项等宽的图标占位或标准 lucide 图标 |
| **UI-38** | **P1** | **全局 Toast 悬浮位置正盖住 HQ 标题与「当前公司盘」徽标**（从 `final.md` 跳转培养页时实测遮挡标题行） | `ux/company-toast.tsx`（`E16`） | 将 Toast 移至右上/右下安全区或避开 `header` 标题高度 |
| **UI-39** | **P1** | **运行态 Console Error 与收起右栏越界残留**：切会话偶发 `Sidebar Session opening failed: Error: Session reference "..." is released at ClientSessionReference.release`（`task-115`）；「清净专注」收起右栏时 `ovf=0/39`（`E04b`）；Clean Hero 存在 `ovf=0/63`（`C01b`） | 会话切换守卫（需排查本包 vs 上游边界）与隐藏侧栏 DOM 越界计算 | 排查 `sidebar-right-guard` / 侧栏切换是否存在已释放引用二次打开；确认 `ovf` 计数来源（是否收起后 `translateX` 未 `visibility:hidden`/`display:none`） |
| **UI-40** | **P2** | **全站角色排序/缩写/控件命名不统一**：高管班子顺序与设置页顺序不一致；`VPE/VP-Eng`、`VPS/VP-Sales` 混用；`CultivationCompose` 角色胶囊无色标且提交按钮叫「记下来」；「清除搜索」vs「清空搜索」混用；`CultivationContextPicker` 展开在长表单最底端被折出视口（`A15`） | `cultivation/CultivationCompose.tsx`、`cultivation/CultivationContextPicker.tsx`、`locales.zh.ts`、`hq-governance-sections.tsx` | 复用统一角色序与标准缩写表；统一提交/搜索动词；`CultivationContextPicker` 展开时自动滚入视口或改模态/抽屉 |

---

## 四、全站 14 页面逐页实操体检总表

| 页面 / 入口 | 本轮实操动作 | 已验证正常项 | UI BUG | UX BUG |
|---|---|---|---|---|
| **1. HQ 要务** | 4s 落稳检查、点击「已自动收起 4 条日常对话」、点「查看底牌与红线」、展开「示例场景 (3)」、带草稿触发冲突弹窗 | Day 0 横幅跳转正常、示例场景可展开、冲突弹窗可拦截并保留草稿 | `UI-02`（角标 1.96:1） | `UX-08`（待批口径断裂）、`UX-12`（冲突文案张冠李戴 + 死文字） |
| **2. HQ 决策与成品 + 隐藏台账** | 测页高与台账位置、点统计标签 vs 筛选按钮、悬停 HoverCard、空搜索清空、点「全文/收起」、滚至 6,281px 看台账、点「打开」跳 `final.md` | 搜索空态与恢复正常、`全文` 可展开/收起、HoverCard 能渲染 | `UI-17`（台账倒序 + 墙钟未记）、`UI-20`（裸 slug）、`UI-40`（清除/清空混用） | `UX-04`（台账深埋 6,281px + 重复计数 + 命名反直觉）、`UX-05`（跳出 HQ） |
| **3. HQ 底牌与规矩 + 项目策略** | 量卡片高度、点开「做什么」「怎么交付」下拉菜单、切换全部/CEO/VPE 规矩筛选、检查待确认建议文字 | 策略下拉选项完整（3/4 项）、ESC 可正常关闭、筛选项可切换 | `UI-08`（左卡拉空 596px）、`UI-18`（裸 `` `request_signoff` `` / dotfile）、`UI-35`（下拉撑满 912px） | `UX-08`（不可点待确认建议）、`UX-12`（伪交互提示） |
| **4. HQ 高管班子** | 清点 6 张高管卡与 24 个按钮、测待批徽标与「立规矩/培养/查看档案」 | 6 位高管齐全、状态与权限清晰 | `UI-09`（12 个实心主按钮）、`UI-22`（反馈串台红字）、`UI-40`（顺序与缩写不一） | `UX-05`（查看档案踢离 HQ）、`UX-08`（4 按钮重叠 + 口径不一） |
| **5. HQ 高管培养专页** | 进 CEO 专页查返回按钮、展开长正文、开 `CultivationCompose` 测空校验、开 `CultivationContextPicker` 搜 `"org"`、开拒绝表单后取消、进 CFO 空页 | 空表单客户端拦截、背景搜索 `15→1` 正常、拒绝表单 ESC/取消不落盘 | `UI-03`（Tag 1.96–3.75:1）、`UI-07`（返回居中）、`UI-18`（裸 `**`）、`UI-27`（IME/重复按钮）、`UI-36`（窄屏 704px）、`UI-40`（选择器折出视口） | `UX-01`（建会话污染 `@`）、`UX-06`（800px 空白区 + “人/分身”黑话 + 焦虑 `85 待审`） |
| **6. 一句话立规矩弹窗** | 展开「补充具体做法」、输入草稿、点「去培养页深入」、深色实测 | 弹窗 ESC 退出正常、校验提示可见 | `UI-10`（底栏折两行 + 占位符切字）、`UI-29`（ARIA/disabled） | `UX-02`（跳转后草稿蒸发） |
| **7. 新会话 Hero** | Clean Hero、`CEO · 首席执行官` 下拉菜单、敲 `@`、敲 `/company` | `CommandScopeHint` 准确提示斜杠命令需会话开始后回话 | `UI-01`（描述 2.13:1）、`UI-14`、`UI-34`（冲出主列）、`UI-39`（`ovf=0/63`） | `UX-01`（`@` 淹没为培养工坊 + 裸 UUID）、`UX-11`（暴露诊断命令） |
| **8. 活跃正式会话** | 开组织结构图/MRD/彭州、滚时间线看 118 个委派卡、测文本划选气泡、`培养 CEO`、点 `交付前检查 ▾`、点 `策略：自动` | 划选浮出 `引用文本` + `培养 CEO` 正常、返回对话正常 | `UI-12`（色条自覆）、`UI-33`（角色标塌缩 `[C]`）、`UI-39`（404/引用释放） | `UX-03`（菜单双项同目标）、`UX-05`（策略踢离对话）、`UX-09`（状态打架）、`UX-11`（裸绝对路径与 CLI） |
| **9. 左栏会话行** | 展开多工作区（`rehearsal-workspace`/`real-ws`）、悬停卡、点 `...` 菜单、从他盘回看 HQ | 多工作区可展开、菜单含 `在总部查看成品` | `UI-37`（缺图标缩进错位） | `UX-09`（悬停 `0/7` 误导 + 与 TurnTail 冲突）；他盘切 HQ 仍锁定 `company-workspace` |
| **10. 右栏今日案头与分屏** | 开 `+` 新页签、依次点 `督战分屏` / `审稿分屏` / `清净专注` / `浏览工作区原始文件` | 引导入口清晰、原始文件入口可达 | `UI-05`（图标对比度）、`UI-12`（图标全灰）、`UI-13`（摘要无钳制）、`UI-39`（收起 `ovf=0/39`） | `UX-10`（双窗格残留僵尸 `开始` 页签） |
| **11. 右栏作战室（OpsHub）** | 滚草稿、展开任务板/委派流/DAG/动态、测 `让 CEO 重派` 预填后清空 | `让 CEO 重派` 预填文案准确并可清空 | `UI-19`（重复通知 + 124 份草稿）、`UI-32`（SVG 穿透边框 + `ovf=0/22`） | `UX-09`（多处状态矛盾）、`UI-23`（`DagPanel` 下钻未接线） |
| **12. 右栏子代理侧栏** | 从作战室点 `推门直聊 ↗` 开子代理会话 | 成功并排打开 CFO 子会话 | 多列挤压、折行、裁切（`E09`） | `UX-10`（4 列挤压、缺角色标题、嵌套 TurnTail） |
| **13. 档案室与动议卷宗** | 开 `org-atlas-2026` 活跃卷宗、切 `ceo.md` 预览、展技术元信息、开 `agentic-coworker` 归档卷宗、在 `final.md` 点 `核对草稿` 与 `发起复盘培养` | 页内预览与技术元信息可切换/展开 | `UI-17`（台账倒序）、`UI-20`（裸 slug）、`UI-38`（Toast 盖标题） | `UX-02`（培养丢来源）、`UX-03`（核对草稿回 67 项列表）、`UX-07`（两排重复 `.md` 按钮 + 置灰无原因） |
| **14. 高管档案 / 设置 / 暗色 / 窄屏** | 档案下钻动议、设置切真深色模式逐页截图、切回浅色、`1024×800` 与 `390×844` 实测、测 `Alt+Shift+1/2/3` | 真深色切换与还原正常、设置页角色清晰、暗色整体对比度优于亮色（`coC=0`） | `UI-11`（标题重复 + 分页红字）、`UI-36`（窄屏 704px）、`UI-40`（排序不一） | `UX-10`（`Alt+Shift+1/2` 重复、堆 7 页签、390px 缺关闭按钮） |

*(注：本轮 `D10c` 纯日常对话 `调整 CEO 能力的途径` 在侧栏滚动区外未能通过 `clickSidebarSession` 展开点击，且 `Copy brief` 在无剪贴板权限的 headless Chromium 下提示「复制失败」，均已如实标明边界。)*

---

## 五、融合首轮与本轮的“体验优先”修复波次（零改 `vendor/dsh/`）

| 波次 | 主题 | 涵盖 ID | 核心体感收益 |
|---|---|---|---|
| **Wave 1** | **止血 & 肉眼硬伤清零** | `UI-01~12`, `UI-14~15`, `UI-32~38` | 解决所有不可读对比度、DAG 绿线穿透边框、下拉菜单冲出主列/撑满 912px、390px 704px 锁死、Toast 盖标题、图标缺位与 CSS 级联自覆 |
| **Wave 2** | **断流修复 & 按钮名实相符** | `UX-01~03`, `UX-05`, `UX-12`, `UI-23~28` | 修好两条培养流丢草稿/丢来源、`@` 被培养工坊污染、「核对草稿 / 交付前复核」名实相符、策略按钮就地 Popover 与冲突弹窗文案 |
| **Wave 3** | **信息架构减噪、人话净化 & 状态诚实** | `UX-04`, `UX-06~09`, `UX-11`, `UI-13`, `UI-16~22`, `UI-39~40` | HQ 决策与成品改分段 Tab 不再埋 6,281px 台账；去重复按钮/黑话/绝对路径/裸 UUID；收敛四方打架的会话状态；统一角色序/缩写/搜索动词 |
| **Wave 4** | **分屏/窄屏打磨 & 自动化门禁补盲** | `UX-10`, `UI-29~31`, 首轮 §1 门禁 5 大盲区 | 清理僵尸 `开始` 页签、区分 `Alt+Shift+1/2`、补窄屏 `HubNarrowClose`；升级 `browser-audit.ts` 接住 `opacity`、视觉徽标、SVG 溢出与跨区语义一致性 |

**明确的上游 `vendor/dsh/` 边界（不改 vendor，按降级或反哺处理）**：
1. 历史会话 `/api/changes.summary` 返回 4 条 `HTTP 404`（核查 `cordis.patch.yml` host `changes` 与 `ui-deliverables` 组合）。
2. 上游 `@` 会话补全源列出裸 UUID 会话与排序权重（本包侧先行治理培养工坊会话创建时机与标题）。
3. 切会话偶发 `ClientSessionReference.release` console.error 需定位是上游侧栏打开竞态还是本包 `sidebar-right-guard` 触发时序。
4. 上游输入框编程风 placeholder、底部 token 指标与右栏窄页签截断。

---

## 六、证据与复现口径

- 活实例：`http://127.0.0.1:64902`（`runtime/harness-home`, `company-workspace`, `dsh-v0.3.0-rc.4`）
- 证据目录：会话 scratch 区 `full-walkthrough/`，共 **80 张 PNG 截图**（Parts A–F：`A01~A20`, `B01~B03`, `C01~C04`, `D01~D13b`, `E01~E18`, `F01~F11`）及遥测报告 `report-ac.json` / `report-f.json` / `walkthrough-report.json`（未污染仓库工作树）。
- 收尾校验：脚本 `finally` 已自动切回浅色模式（`bodyBg: rgb(255, 255, 255)`）；`company-workspace/.dsh-company/` 与 `packages/`、`vendor/dsh/` 零改动。
