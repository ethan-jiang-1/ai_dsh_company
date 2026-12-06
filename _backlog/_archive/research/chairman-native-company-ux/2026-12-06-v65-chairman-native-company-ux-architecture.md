---
topic: V6.5 虚拟公司「董事长案头简报桌」原生交互范式：三轮反思重铸、四条体验公理、全生命周期架构与零造假 DSH 工程映射
intent: 从「1 董事长 ↔ 6 高管组织 + 多工作区 + 保留分歧」第一性原理出发，结合前两轮深度反思纠偏（消除假 RPC、角色闸冲突、三重信息复读、叠罗汉遮蔽上下文、缺失 Day 0/异常态与视觉失真），建立贴合 DSH 原生设计语言与零改 vendor/dsh 的终极 V6.5 交互范式、Owner 拍板清单与四切片路线
---

# V6.5 虚拟公司「董事长案头简报桌」深度研究（终极打磨版）

> **目标边界**：本轮仅做第一性原理架构沉淀与高保真交互原型定型（见同目录 [prototype-chairman-ui.html](prototype-chairman-ui.html)），**严格零改动 `packages/company-pack/`、`vendor/dsh/`、`docs/`、`notes/` 与 `tests/`**。进入工程实施前须先经人类 Owner 对 §六 拍板并在 `_backlog/issues/` 正式立卡。

---

## 零、三轮打磨自我审计：我们怎么从 20 分走到极致？

做极致 UX 最忌「第一稿沾沾自喜」。本课题历经三轮推翻与源码对账，把每一轮踩过的坑坦诚记账：

| 轮次 | 当时以为做对了什么 | 深度反思与实码对账揭穿的硬伤 | 本轮（第三轮）彻底重铸 |
|---|---|---|---|
| **第 1 轮** | 借鉴兄弟仓（私人幕僚台），盘出 18 项 DSH 工程暴露面 + `priority: -1` 零 CSS 遮蔽 | **错把地板当巅峰**：私人助理是「1 对 1 隐身书桌」，只做插件减法后梦之队依然只是「挂着 6 个人名的普通聊天壳」，没解决多高管协同、保留分歧、附条件拍板与阅卷本质 | 降格为 **Layer 0 静默卫生底座**（必备但不冒充核心范式） |
| **第 2 轮** | 提出三大空间（会审室 / 案头卷宗 / 董事长早报）与五大概念突破 | **源码对账 + 极致交互审计揪出 7 处致命/结构硬伤**：<br>① **捏造不存在的 RPC** `company.signoff.annotate`（DSH `ctx.remote` 是 Typert 静态代码生成协议，且内存侧通道在重启/审计链上不可靠）；<br>② **撞碎 Host 角色闸**：声称在 CEO 会话「一句话立规矩立即对 CFO 生效」，直接违反 [`cultivation.ts#L609-L611`](../../../packages/company-pack/src/host/cultivation/cultivation.ts#L609-L611) `record.targetRole === face.role` 硬闸；<br>③ **编造配置项 & 漏掉真实底牌**：原型编了不存在的 `rigor` 开关，却遗漏了真实的 [`company.md`](../../../packages/company-pack/content/state/company.md)（自带 `sample: true`！）与 [`policy-lines.md`](../../../packages/company-pack/content/company/policy-lines.md)；<br>④ **同屏三重复读 + 屏幕叠罗汉**：Scene 2 同屏 3 处重复画同一批 4 高管状态；Scene 3 决策桌 `420px` + 输入框 `100px` 吃掉 72% 屏高且无最小化钮（实际 DSH `conversation.composer` 是原位替换而非叠加）；<br>⑤ **违背原生 `subagentchat`**：手画半截漂浮假抽屉盖住聊天区，且没区分 `continuable` 队友与 `one-shot` 只读子代理；<br>⑥ **全篇只演 Happy Path**：遗漏 Day 0 空白期、5 分钟并行黑盒、外部网页受限 `pending-sources` 缺材料、子代理异常重试、阅卷后改稿闭环、跨工作区防漏；<br>⑦ **视觉美学失真**：赛博蓝紫渐变、发光厚卡片、到处 Emoji，背离 DSH 原生 [`design-platform.css`](../../../vendor/dsh/packages/client/ui-theme/src/styles/design-platform.css) 的 `0.5px` 极细边框与中性墨色克制美学 | **全面推倒重铸**：建立四条铁血体验公理；100% 绑定真实 DSH 协议（`ctx.userQuestions` + `ctx.approval` 双闸分治、原生右栏 `subagentchat`、真实 `sample: true` 与 `policy-lines.md` + `startup.json`）；补齐 Day 0 与异常恢复一等公民场景；视觉 100% 回归 DSH 原生高定设计语言 |

---

## 一、第一性原理：终极意象与四条铁血公理

### 1.1 真实演化序列（V1 → V6.5）

经核查本仓提交历史、[`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md) 与 [`notes/implemented/`](../../../notes/implemented/AGENTS.md)，演化序列如下：

| 顺位 | 日期 | 包版 / 代号 | 标志性跃迁 |
|---|---|---|---|
| **V1–V3** | `2026-09-22 ~ 11-21` | `0.1.0 → 0.11.6` | 从零长出多页签驾驶舱 → 培养 GUI → 首禁 `ui-trajectory`/`ui-sidebar-terminal`、双语与启动策略 |
| **V4** | `2026-11-26 ~ 11-27` | `0.11.10` · `S1–S4` | 接入 DSH 原生契约：右栏 `10 → 3`、总部 HQ、内嵌培养对话、双签条、`@` 角色补全与回合尾卡 |
| **V5** | `2026-11-28 ~ 11-29` | `0.11.11` · `W0–W5` | 旗舰 4 幕渐进体验、右栏 `3 → 2` 回归原生 `GuideBody`、自定义资源协议与 `companySessionPulse` 投影 |
| **V6** | `2026-12-03 ~ 12-05` | `0.11.13+` | 管理者减重与白纸起手：定制 Hero、卸载模板卡、普通 CEO 对话留白、4 项上游补丁与 6 轴防回归 |
| **V6.1** | `2026-12-06` | `preset-surface` | `priority: -1` 遮蔽精选 6 高管选择器，隔离出厂编码预设与 worker / 质量环 support 档 |
| **V6.5** | `2026-12-06`（本课题） | **董事长案头简报桌** | **Layer 0 静默底座 + 空间正交重构 + 双闸决策桌 + 异常恢复一等公民 + 公司底牌闭环** |

### 1.2 终极产品意象：不是监控大屏，也不是隐身助理

- **个人私人助理**的终极意象是 **「一张极安静的个人书桌」**：1 对 1，所有复杂度藏在幕僚身后。
- **梦之队虚拟公司**的终极意象是 **「一位顶级幕僚长递到董事长案头的活纸简报」**：
  - **平时像一张白纸**：开口前与走廊轻聊时，零仪式、零卡片、零进度条，干净如高定笔记工具；
  - **有大事时，有章法且极度克制**：当任务升级为跨高管协同、出现真实意见冲突或触及公司红线时，界面像一页排版考究的董事会议程单一样稳稳摊开——**事实对齐、分歧并列、数字可溯源、签完即收、干干净净**。

### 1.3 四条不可违背的体验公理

1. **公理一 · 空间正交与「唯一主家」原则**：
   - **中栏对话流 = 叙事时间轴（Narrative）**：只讲「交代 → 关键进展与分歧结论 → 拍板记录 → 交付收口」；**严禁在对话流里塞仪表盘或状态矩阵**（委派只留 1 行紧凑事件胶囊，工具细节默认走 `ui-chat: compact`）。
   - **中栏底部停靠 = 当下唯一行动焦点（Single Action Focus）**：同一时刻只允许 **1 个**行动重心。轻聊时只有极净输入框；协同并行且右栏未展开时，仅浮现 1 条 **32px 轻丝带**（右栏一旦展开，丝带自动收短/退让，**杜绝同屏信息复读**）；拍板或问询时，`conversation.composer` **原位接管替换输入框**，绝不叠罗汉。
   - **右侧栏 = 当前这一件事的「活卷宗」（The Active Matter Desk）**：永远只服务当前打开的这一场会审或交付，**彻底取消 4 格横滚工程子页签**，零重复展示全公司总账。
   - **左侧栏 + 总部 HQ = 跨事项全局早报与公司底牌（Portfolio & Charter）**：左栏会话行是常驻微缩雷达（极克制单点信号），HQ 管全盘早报、班子、决策档案与公司底牌/规矩。
2. **公理二 · 上下文神圣不可遮蔽**：
   - 任何接管底部 `conversation.composer` 的决策卡 / 红线落印卡，**必须自带「最小化折叠」按钮**，一键收成 40px 单行条，让董事长随时自由回滚阅读上方高管汇报原文，绝不被一张 500px 巨卡堵死视野。
3. **公理三 · 零造假协议与诚实机制**：
   - 严禁画任何依赖不存在 RPC、绕过审计日志、破坏 Host 角色闸或伪改上游只读文案的假设计。每一处交互都必须逐行对账 `vendor/dsh/` 与 `packages/company-pack/` 真实机制，并在必要处给出诚实的架构取舍拍板。
4. **公理四 · 异常态与 Day 0 是体验试金石**：
   - **Day 0 出厂示例底牌**、**5 分钟多高管等待期**、**外网受限缺材料（`pending-sources`）**、**子代理失败/超时**、**多工作区防漏救火**与**阅卷后要求改稿**，全部按一等公民设计，绝不只打磨童话般的 Happy Path。

---

## 二、全生命周期交互范式（6 大真实态 × 极简克制设计）

### 态 0 · Day 0 开张立牌子（零打扰识别 `company.md` `sample: true`）

- **真实痛点**：新装梦之队时，[`.dsh-company/kb/company.md`](../../../packages/company-pack/content/state/company.md)（L1–L7）带有明确机读标记 **`sample: true`**（`company: Dream Team (sample)`），[`policy-lines.md`](../../../packages/company-pack/content/company/policy-lines.md)（L6–L12）是出厂示例红线（毛利 30%、折扣 10% off、固定支出 $500/月、并行 8 项目）。如果界面只字不提，老板一上来问定价，高管拿“示例工厂的 9 家客户和 16 人研发”来算账，瞬间出戏。
- **V6.5 克制解法**：
  - **Hero 空白页绝不弹向导遮罩**（保护白纸起手与首句轻聊）；
  - 当检测到当前工作区 `company.md` 含 `sample: true` 时，仅在 **HQ「今日早报」顶部** 与 **右栏「今日案头」** 出现一条素雅单行提示：**「当前高管仍按出厂示例公司与默认红线工作 · 花 1 分钟告诉 CEO 你的真实业务 →」**；
  - 点击后以预填提示开启一段 CEO 引导建账对话（或直达 HQ「公司底牌与规矩」打开 `company.md` / `policy-lines.md` 编辑），完成后 `sample` 去除，提示条永久功成身退。

### 态 1 · 白纸起手与走廊轻聊（尊重真实 DSH Hero + 讲透 6 高管心智）

- **100% 尊重真实 DSH Hero 结构**：保留 [`EmptyHero.tsx`](../../../vendor/dsh/packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx#L38-L62) 的 `WorkspaceChip`（多项目工作区切换）+ V6.1 [`CuratedPresetSeat.tsx`](../../../packages/company-pack/src/client/preset-picker/CuratedPresetSeat.tsx#L102-L136) 精选 6 高管下拉，**绝不强塞 6 颗平铺药丸破坏白纸感**。
- **在下拉选单内一刀切讲透组织心智**：利用 `CuratedPresetSeat` 既有的 `separator` 分组能力，把 6 高管清晰分为两组：
  - **统筹调度（默认）**：`CEO` — 发一件跨部门大事，自动召集班子、保留分歧、收口终稿；日常也可随时轻聊；
  - **专项直聊（1 对 1 问诊）**：`CMO · 市场与产品定义` / `VP-Eng · 研发与架构` / `VP-Sales · 客户与定价` / `COO · 运营与交付` / `CFO · 财务与风控` — 只找单职能快问快答，不兴师动众拉会。
- **轻聊零噪音**：普通单聊阶段，零会审丝带、零右栏强弹、[`ui-chat`](../../../vendor/dsh/packages/client/ui-chat/src/chat-settings.ts#L43-L54) 默认 `compact`、[`AssistantCultivateAction`](../../../packages/company-pack/src/client/ux/contextual-actions.tsx#L63-L134) 不常驻刷屏、撤掉底部三重重复的 `ComposerStatusPill`。

### 态 2 · 活态并行会审、边跑边读与原生右栏推门

- **打破 2–8 分钟等待黑盒，同时杜绝同屏三重复读**：
  1. **中栏对话流**：每个命名委托 / 团队派发退回 **1 行克制胶囊**（`已派 CFO 测算毛利与账期 · 进行中 01:18 · 查看现场 ↗`），不再塞满屏幕的大块卡片。
  2. **底部 `conversation.input.dock` 互斥轻丝带**：仅在进入多高管协同 **且右栏未打开本案现场** 时，贴着输入框上方显示 1 行 **32px 素净丝带**：`高管并行 2/4 · 已用 02:14 · CFO 提示账期红线 · [展开本案现场 →]`；**一旦右栏展开，丝带自动收起或退为 1 行极简脉搏，绝不与右栏重复列高管名！**
  3. **右栏单一纵轴「本案现场」**（取代原 `在场 / 待办 / 看板 / 依赖` 4 个横滚子页签）：
     - **① 当前关键动态 / 唯一卡点**：一眼看清谁卡住了、是否在等外部事实；
     - **② 参与高管实时席位（2×2 或紧凑行）**：只列参与本案的高管 + 实时耗时与短态；
     - **③ 边跑边读（已交过程草稿）**：CMO 一旦先交稿，不用干等全部跑完，直接在右栏点开先看；
     - **④ 底部默认折叠「任务拆解与依赖」**：真想追查 DAG / 任务板才一键展开，平时安静收纳。
- **推门进高管办公室 = 100% 走原生右栏 `subagentchat` 页签（零假抽屉！）**：
  - 点击任一高管席位，直接调用既有 [`openSubagentAside`](../../../packages/company-pack/src/client/ux/company-triggers-shortcuts.ts#L48-L67) 在右栏打开原生 **`dsh-resource://subagentchat/session/<child>?parent=<parent>&mode=<mode>`** 页签（完整复用 DSH 原生 DockKit 页签与嵌入式 Chat，不盖住中栏主对话）；
  - **诚实区分两种底层通道边界**（对齐 [`delegation.md`](../../../docs/contracts/delegation.md) §3–§4）：
    - **`mode=continuable`（Agent Teams 队友 / 可续驶子代理）**：原生内嵌输入框可直接发送叮嘱，高管在就近步边界收信调整；
    - **`mode=one-shot`（一次性命名委托如 `vp_cmo` / `worker-researcher`）**：诚实标注「一次性出稿现场 · 只读旁观」，底部给 1 颗低调按钮「把意见带回给 CEO 转达」（自动将 `@cfo ...` 填入主会话输入框），彻底消灭用户对着只读子会话发不出消息的困惑。

### 态 3 · 董事会双闸决策桌（彻底拆清两套真实 DSH 协议，零假 RPC！）

这是本轮反思最硬核的架构纠偏：真实董事会里有**两种截然不同的拍板动作**，DSH 早已为它们准备了**两套各自完美匹配的原生协议**，绝不该硬揉成一个造假 RPC：

| 维度 | 闸门 A · 分歧拍板与附条件指示（Board Decision） | 闸门 B · 不可逆红线双签落印（Policy Sign-off） |
|---|---|---|
| **真实业务场景** | 多高管对方案有真实分歧（如销售主张 8.8 折、CFO 要求 60% 预付、COO 要求分期交付），需要董事长**选方案并下达附条件批示** | 最终方案仍实质触及 [`policy-lines.md`](../../../packages/company-pack/content/company/policy-lines.md) 硬签字线（毛利 < 30% 或等效折扣 > 10% off），需要**法律/财务级不可逆双签放行** |
| **真实 DSH 底层协议** | **`ctx.userQuestions`**（[`user-questions/src/types.ts`](../../../vendor/dsh/packages/interaction/user-questions/src/types.ts#L38-L69)，即 `ask_user_question` 协议 + `PendingQuestion` 载体） | **`ctx.approval.request()`**（[`signoff-tool.ts`](../../../packages/company-pack/src/host/commands/signoff-tool.ts#L54-L65)，即 `request_signoff` 工具 + `PendingApproval` 载体） |
| **原生超能力** | • 原生支持 **`selected[]` + `custom` 自由批示文本**；<br>• 原生 `userQuestions` 投影：**断连/刷新 100% 不丢草稿与待答状态**；<br>• 原生「**再想想**（暂停倒计时）」与 **`user-question-reply` 持久化审计** | • 原生 **`approval/asked` + `approval/decided` 审计对**；<br>• 严格 **轮内有效 + 无应答 fail-closed** 硬安全不变式，任何重构都不削弱 |
| **V6.5 界面形态** | 在 `conversation.composer` chain 注册 `priority: -1` 的 `BoardDecisionCard`（仅匹配带公司分歧元数据的 `PendingQuestion`，普通提问 100% 透传原生 `QuestionComposer`）：<br>① **红线/核心指标对照条**（`tabular-nums`）；<br>② **保留分歧的 2–3 列高管并列立场**（克制发丝框，仅红线方亮暗红标）；<br>③ **可执行方案选项 + 一行附条件批示输入框**；<br>④ **右上角「最小化」钮**（原位替换输入框，随时折叠成 40px 条回看对话） | 升级 `request_signoff` 可选结构化字段（红线标尺 + 各方立场，向下兼容 `line/summary/detail`）与 [`SignoffComposerCard`](../../../packages/company-pack/src/client/ux/signoff-card.tsx#L162-L294)：<br>① 极清晰展示 **「公司政策底线 vs 本单实测值」** 与 **高管会签/保留意见**；<br>② 右上角同样配 **「最小化」钮**；<br>③ 两颗纯粹动作：**「批准本次双签」**（`allowed-once`）与 **「退回重拟」**（`rejected`，点击「退回并写修改条件」时先完成 `rejected` 审计闭环，再自动聚焦主输入框预填退回缘由供老板一键发送） |
| **改 `vendor/dsh/` 字节数** | **0 字节** | **0 字节** |

> **关键设计检验**：两种闸门都走 `conversation.composer` chain **原位替换输入框**（零叠罗汉），都具备**最小化折叠看上下文**能力，且**零自定义 Typert RPC、零内存态丢失隐患、审计链 100% 完备**。

### 态 4 · 缺材料与异常恢复（真实世界的一等公民）

现实中的 AI 虚拟公司必然遇到外部信息不可达、子代理报错或工作区不匹配。V6.5 把异常态纳入主设计体系：

1. **外部事实缺失 / 网页受限（`pending-sources`）**：
   - 遵循 [`human-interface.md`](../../../packages/company-pack/content/generic/human-interface.md) 与 [`chairing-staff-meeting/SKILL.md`](../../../packages/company-pack/presets/ceo/skills/chairing-staff-meeting/SKILL.md)（Fact close-out rule）：高管绝不弹窗索要底层技术权限（`danger-full-access`），也不编造数字，而是通过结构化「**待补充材料**」卡片清晰告诉老板：
     - **缺什么**：如「某竞品最新年报 PDF / 客户历史回款表」；
     - **影响哪些结论**：明确标出哪 2 项财务测算暂标为 `待补算`；
     - **两条零恐慌出路**：① **「添加参考文件继续算」**（直呼原生附件选择或拖放进输入框，落盘即恢复）；② **「先按默认假设出暂定版」**（高管继续收口并在终稿显著标注假设与复算项）。
2. **高管子代理超时 / 执行失败**：
   - 在右栏「本案现场」对应席位以克制暗红点标明真实状态与原因（如 `CFO · 测算中断：上下文超限`），提供一键 **「让 CEO 重派」**（往主会话填入明确重派指令）或 **「查看现场日志」**（打开只读 `subagentchat`）。
3. **非公司工作区 / 零工作区诚实降级**：
   - 当用户打开普通文件夹（无 `.dsh-company/`）时，绝不静默显示空白数据或报错堆栈，而是安静展示非侵入提示「当前目录不是梦之队公司盘，仅提供标准对话；可切回公司工作区」。

### 态 5 · 阅卷、一键改稿与诚实的一句话立规矩

- **右栏阅卷台（升级 [`MotionDossierTab`](../../../packages/company-pack/src/client/ux/company-resources.tsx#L212-L350)）**：
  1. **一分钟老板摘要 + 数字溯源**：置顶 3 条人话结论（对照 [`chairing-staff-meeting/SKILL.md`](../../../packages/company-pack/presets/ceo/skills/chairing-staff-meeting/SKILL.md) 首屏人话契约）；关键数字（如 `毛利 58.2%`、`60% 预付`）支持轻点定位到对应高管附卷核对口径；
  2. **多高管附卷同屏切换**：`提案终稿` / `CFO 测算` / `COO 排期` 一键切换，保留分歧不隐藏；
  3. **真实老板闭环动作条**：
     - **复制业务摘要**（一键复制去除了内部编号的纯业务三要点，直接贴去微信/钉钉/飞书发真实团队）；
     - **要求修订本节**（不用切回聊天框手敲路径，点击即在主输入框预填「请修改《华东大客户提案》中关于……的部分：」并聚焦）；
     - **独立质量复核**（将原 `/req check`、`/prd check`、`/delivery check` 三颗工程按钮收束为 1 颗「**交付前复核**」，背后顺序调用既有 `makeMotionCheckRunner` 返回人话通过/问题清单；同步消灭 [`ambient-chrome.tsx#L126-L130`](../../../packages/company-pack/src/client/ux/ambient-chrome.tsx#L126-L130) 往输入框塞半截 `/req check ` 的坏交互）；
     - **在外部应用打开**（完整保留右栏交付物 `ui-open-in-app` 本地打开能力，仅遮蔽会话顶栏冗余入口）；
  4. **底部默认折叠「卷宗元信息」**：将 `slug`、`wallClock`、`未入台账` 收纳进 `<details>`，不污染主视线。
- **回合尾收口卡合并**：将 [`CompanyTurnTailCard`](../../../packages/company-pack/src/client/ux/company-turn-tail.tsx#L180-L237) 在已有 `ui-deliverables` 卡片的回合收敛为 1 行极轻辅助条（或去重退让），消除两张 40px 大卡垂直打架。
- **一句话立规矩（直面 Host 角色闸的诚实设计！）**：
  - 入口：正式推进或终稿态的回复底部 / 阅卷台提供极轻动作「**记成规矩**」，点开在 `shell.overlay` 原位浮出轻卡片（不跳离当前会话）。
  - **严格直面 [`cultivation.ts#L609-L611`](../../../packages/company-pack/src/host/cultivation/cultivation.ts#L609-L611) 角色闸**：在现行 Host 代码中，CEO 会话对 `cfo` 只有 `suggest` 建议权，`adopt` 强校验 `record.targetRole === face.role`。因此本轮明确给出 **Q4 两条 100% 诚实的工程路径由 Owner 拍板**：
    - **路径 A（推荐，面向单人董事长模式）**：Host 新增显式人侧命令 `/cultivation enact <role> <期望> :: <正文>`（同样走人侧命令通道、同样落 `cultivation/records/*.md` 留痕、同样做 `SKILL.md` frontmatter 自检并落 `<DSH_HOME>/company/methods/<role>/<slug>/SKILL.md`、同样支持 Toast 一键 `revoke` 撤回；依据 [`cultivation.md`](../../../docs/contracts/cultivation.md) 生效边界表实证，写入后连**运行中会话下一步都会随技能目录刷新看到它**）；
    - **路径 B（严守多人分权角色闸）**：不改 Host 角色闸，跨角色一律走既有 `suggest`，前端诚实展示「已向 CFO 发出规矩建议，待在 CFO 会话确认采纳」+ 一键跳转按钮，**绝不假装已生效**。

### 态 6 · 董事长早报总部 HQ（4 个正交经营空间 + 跨盘防漏）

重塑 [`company-hq.tsx`](../../../packages/company-pack/src/client/ux/company-hq.tsx) 960px 居中主视图，彻底告别冷冰冰的数据库明细表：

1. **今日早报（Morning Briefing）**：
   - 顶栏标明当前公司盘（如 `工作区：华东大客户攻坚`）；若其他工作区有未决红线，仅在右上显一条克制提示（`另 1 个工作区有 1 项待拍板 →`），**严格守住 BUG-563 多盘隔离不串账，又绝不漏火**；
   - Day 0 `sample: true` 时置顶一条素雅建账条；
   - **① 待您处理（红线拍板 & 缺材料补料）**：支持原位展开三方高管立场速览，一键直达该会审室决策桌；清零时展示极净一行「今日无阻塞事项」；
   - **② 进行中重大事项**：采用干练的简报列表行（阶段标 + 参与高管 12px 微标组 + 唯一当前卡点 + 耗时，**拒绝粗笨彩色进度条**），点击即入该会审室。
2. **高管班子（Executive Bench）**：
   - 6 位高管实态卡：实时忙闲状态点、当前经手事项、生效规矩条数、职责边界一句话；每张卡提供「直聊」「查看档案」「立规矩」，底部低调入口保留原有「进入深入培养工坊（内嵌对话）」。
3. **决策档案（Decisions & Outcomes）**：
   - 按「业务事项 + 最终拍板决议 + 核心数字」沉淀归档，点击直接打开对应阅卷台或终稿文件；技术台账与壁钟耗时退居展开项。
4. **公司底牌与规矩（Charter & Playbook）**：首次把真实存在的 3 块公司配置收归同一清爽视图：
   - **① 公司底牌与签字红线**：直读当前盘 `.dsh-company/kb/company.md`（公司名、产品形态、时区、是否示例）与 `.dsh-company/kb/policy-lines.md`（毛利底线 **30%**、折扣底线 **10% off**、固定支出双签 **$500/月**、并行上限 **8 项目**），提供「打开原文件编辑」与「让 CEO 协助更新」；
   - **② 项目默认口径（真实 [`startup.json`](../../../packages/company-pack/src/client/startup/StrategyPanel.tsx#L41-L45) 三字段全中文映射）**：
     - `productType`：`自动识别` / `商业软件与项目交付`（`business-software`）/ `软硬一体产品`（`hardware-software`）；
     - `deliveryMode`：`自动识别` / `项目制实施交付`（`project-services`）/ `持续托管与运维`（`managed-service`）；
     - `wiki`：公司知识库目录与可用性状态（移除 `content/wiki-template` 裸路径）；
   - **③ 高管经营规矩库（`cultivation` 方法层）**：按高管筛选展示全部生效规矩与待确认建议，支持一键「有用/没起作用」验证回填与安全「撤回」。

---

## 三、零造假 DSH 工程映射矩阵（100% 源码对账）

| V6.5 核心能力 | 精确代码落点（本仓 / 上游真实存在） | 零改 `vendor/dsh/` 数据与状态闭环 |
|---|---|---|
| **Day 0 底牌识别** | [`content/state/company.md`](../../../packages/company-pack/content/state/company.md)（`sample: true`） · `company-hq.tsx` · `company-guide.tsx` | 复用既有 `remote.workspaceFiles` 读 `.dsh-company/kb/company.md` frontmatter `sample: true` 与 `policy-lines.md` 摘要；零新增轮询 |
| **6 高管心智分组** | [`CuratedPresetSeat.tsx#L71-L97`](../../../packages/company-pack/src/client/preset-picker/CuratedPresetSeat.tsx#L71-L97) · [`register-curated-preset-picker.ts#L42-L50`](../../../packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts#L42-L50) | 禁用 `ui-agent-preset` 后切 `settingsMode: 'shadow-default-only'`；在 `CuratedPresetSeat` 用 `separator` 将 `ceo` 与 5 位职能高管分为「统筹调度 / 专项直聊」两组 |
| **互斥 32px 会审丝带 & 本案现场** | [`company-session-pulse.ts#L65-L87`](../../../packages/company-pack/src/host/delegation/company-session-pulse.ts#L65-L87) · [`ui-conversation/src/client/apply.ts#L350`](../../../vendor/dsh/packages/client/ui-conversation/src/client/apply.ts#L350) · [`company-hub-tabs.tsx#L133-L202`](../../../packages/company-pack/src/client/tabs/company-hub-tabs.tsx#L133-L202) | `companySessionPulse` 升至 `v5`（仍只消费 `KNOWN_SESSION_EVENT_TYPES`），新增精简只读 `seats[]` 与 `startedAt`；`conversation.input.dock` 监听右栏显隐态，右栏展开时自动静音退让；`OpsHubTab` 收口为单一纵轴「本案现场 + 折叠依赖」 |
| **原生右栏推门（区分可续话/只读）** | [`company-triggers-shortcuts.ts#L35-L67`](../../../packages/company-pack/src/client/ux/company-triggers-shortcuts.ts#L35-L67) · [`ui-subagent/README.zh.md`](../../../vendor/dsh/packages/client/ui-subagent/README.zh.md) | 严格走 `sidebarRight.openResource('dsh-resource://subagentchat/session/<id>?parent=...&mode=...')`；根据真实 `mode` 诚实区分 `continuable` 可直聊与 `one-shot` 只读现场 |
| **双闸决策桌（零假 RPC！）** | 闸门 A：[`user-questions/src/types.ts#L38-L69`](../../../vendor/dsh/packages/interaction/user-questions/src/types.ts#L38-L69) + [`ui-user-questions/src/client/index.ts#L382-L393`](../../../vendor/dsh/packages/client/ui-user-questions/src/client/index.ts#L382-L393)<br>闸门 B：[`signoff-tool.ts#L15-L66`](../../../packages/company-pack/src/host/commands/signoff-tool.ts#L15-L66) + [`signoff-card.tsx#L162-L294`](../../../packages/company-pack/src/client/ux/signoff-card.tsx#L162-L294) | 闸门 A 用 `conversation.composer` `priority: -1` 鸭子类型接管公司结构化 `PendingQuestion`（原生带 `selected + custom`、断连持久与最小化）；闸门 B 保留 `ctx.approval.request()` 二元审计与 fail-closed，增强红线标尺、高管立场、最小化及「退回并预填修改缘由」 |
| **缺材料与阅卷闭环** | [`company-resources.tsx#L212-L350`](../../../packages/company-pack/src/client/ux/company-resources.tsx#L212-L350) · [`ambient-chrome.tsx#L126-L215`](../../../packages/company-pack/src/client/ux/ambient-chrome.tsx#L126-L215) | `MotionDossierTab` 置顶一分钟摘要与数字溯源锚点、提供「复制业务摘要 / 要求修订（预填并聚焦主输入框）/ 一键合并复核」；`MotionCommandDock` 撤掉半截 `/req check ` 改为直调复核 |
| **一句话立规矩** | [`contextual-actions.tsx#L63-L134`](../../../packages/company-pack/src/client/ux/contextual-actions.tsx#L63-L134) · [`cultivation.ts#L599-L653`](../../../packages/company-pack/src/host/cultivation/cultivation.ts#L599-L653) · [`cultivation-actions.ts#L238-L287`](../../../packages/company-pack/src/client/cultivation/cultivation-actions.ts#L238-L287) | 轻聊期隐藏；触发后在 `shell.overlay` 原位浮出轻卡，走既有 `remote.commands.execute` 唯一写通道（路径 A 走新增 `/cultivation enact <role>` 直立并可一键 `revoke`；路径 B 走既有 `suggest` 并诚实提示待采纳） |
| **HQ 底牌 + 真实 `startup.json`** | [`company-hq.tsx`](../../../packages/company-pack/src/client/ux/company-hq.tsx) · [`StrategyPanel.tsx#L41-L122`](../../../packages/company-pack/src/client/startup/StrategyPanel.tsx#L41-L122) | `StrategyPanel` 枚举表接入中英文显示映射表（覆盖 `business-software` / `hardware-software` / `project-services` / `managed-service`），合并入 HQ「公司底牌与规矩」 |

---

## 四、Layer 0 静默净化底座与 4 处诚实上游边界

### 4.1 声明式关闭 15 项纯工程/冲突插件行 + 保留 4 项核心能力

全部通过 [`packages/company-pack/cordis.patch.yml`](../../../packages/company-pack/cordis.patch.yml) 以 `disabled: true` 关闭：
- **主路径与权限/技能噪声（4 项）**：`ui-permission`（无 Shell 下彻底消除「完全权限 / 自动审查 [EXP]」恐吓）、`ui-agent-preset`（释放 `settings.section` 键以解锁 V6.1 6 高管设置页）、`ui-skill`（清 `/` 中英文 skill slug，宿主 `<available_skills>` 无损）、`ui-goal`；
- **无 Shell 残余与内部指令（4 项）**：`ui-jobs`、`ui-cordis`、`session-log-download`（`/export`）、`command-feedback`（`/feedback`；**保留 `ui-message-feedback`**）；
- **设置弹窗开发者页（7 项）**：`ui-settings-plugins`、`ui-settings-plugin-inventory`、`ui-settings-shell`、`ui-settings-agent-loop`、`ui-settings-subagent`、`ui-settings-web-search`、`ui-settings-session-log`；
- **Preset 工具瘦身**：全 preset 移除 `command-compact`，`ceo` 移除 `command-goal`/`tool-goal`/`tool-cordis`，6 高管移除 `tool-jobs`；`ui-chat` 默认覆写 `transcriptView: 'compact'` + `performanceUsage: 'compact'`；
- **明确保留（禁盲删）**：`WorkspaceChip`（多工作区）、`ui-plan`（公司化中文推敲位）、`ui-message-feedback`（赞/踩反馈）、`ui-shortcuts`（[`package.json#L210`](../../../packages/company-pack/package.json#L210) `dsh.client.inject` 显式依赖）。

### 4.2 用 `ui-slots` `priority: -1` 零 CSS 精确遮蔽 4 项工程入口

实证 [`ui-slots/src/index.ts#L1356-L1372`](../../../vendor/dsh/packages/client/ui-slots/src/index.ts#L1356-L1372) `entriesOfSlot` 支持 `list` 槽同 `id` 最低优先级胜出：
1. `settings.action`（`id: 'open-document'`）→ 隐去设置右上「打开配置文件」；
2. `settings.general.item`（`id: 'developer-tools'`）→ 隐去设置页「显示代码工作视图」；
3. `conversation.session.header.utilities`（`id: 'open-in-app'`）→ 隐去会话顶栏冗余按钮（保留右栏文档打开）；
4. `sidebar.workspaces.session.menu.item`（`id: 'session-id'`）→ 隐去会话菜单「复制会话 ID」。

### 4.3 诚实声明 4 处上游边界（严守 `vendor/dsh/` 零字节改动）

| 上游限制 | 实证来源 | V6.5 诚实口径（原型同口径还原） |
|---|---|---|
| **① 空白页占位词 `placeholder.hero`** | [`ui-conversation/src/client/locales.ts#L23`](../../../vendor/dsh/packages/client/ui-conversation/src/client/locales.ts#L23) 写死，禁覆写他人 locale | **诚实保留原占位词**，登记上游扩展点需求；严禁 CSS 伪元素伪改 |
| **② `ModelSelect` 二级弹窗** | [`ModelSelect.tsx#L485-L523`](../../../vendor/dsh/packages/client/ui-model-selection/src/client/ModelSelect.tsx#L485-L523) 固定「模型 >」+「思考力度 >」 | 仅在外按钮做窄规则隐去英文 `· Low/Medium/High` 尾标，展开如实保留原生二级选择 |
| **③ `CommandDescriptor` 缺 `hidden` 字段** | [`commands/src/types.ts#L57-L66`](../../../vendor/dsh/packages/interaction/commands/src/types.ts#L57-L66) 无 `hidden` 属性 | `company-diagnostics` 切 dev-only；`/company-settings` / `/cultivation` 维持人话描述，待上游补 `hidden` 后再退后台 |
| **④ `ContextMeter` 与 `triggerEffort` 隐藏** | 内部子组件无插槽/配置开关 | 纳入 [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md) §3 红区台账加窄规则隐藏，并写明退役条件 |

---

## 五、DSH 原生视觉与克制美学规范（对齐 `design-platform.css`）

严格遵循 [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md) §3 与 [`design-platform.css`](../../../vendor/dsh/packages/client/ui-theme/src/styles/design-platform.css)：

1. **中性墨色主基调**：浅色以 `#ffffff / #f9fafb / #0f1115` 为底墨，深色以 `#151517 / #1b1b1c / #232324 / #f9fafb` 为底墨；**严禁大面积蓝紫渐变、发光霓虹框与厚重阴影**。
2. **极简线条与字重纪律**：边框统一 `0.5px`（或高分屏发丝线 `1px` 低透明），字重上限 **`<= 500`**，所有财务/毛利/时长数字统一 **`font-variant-numeric: tabular-nums`**。
3. **零廉价 Emoji**：全界面禁止用 Emoji（🏛 ⚙ ⚡ ★）充当导航或状态图标，全部使用与 DSH 一致的 14–16px 极简线性 SVG 图标。
4. **语义色克制出场**：日常状态保持素雅黑白灰；6 位高管角色仅用本仓已通过 WCAG AA（`>= 4.5:1`）实测的 **12px 徽标色**（CEO adaptive 墨色 / CFO `blue-600` / COO `green-500` / VP-Eng `amber-500` / VP-Sales `red-600` / CMO `deepseek-600`）；红/琥珀/绿只在真正触线、缺料、报错、核验通过时克制点睛。

---

## 六、Owner 核心拍板清单（7 条架构与体验决策）

| 序号 | 决策议题 | 推荐方案（已在终极原型中完整演绎） | 备选方案 |
|---|---|---|---|
| **Q1** | 董事会拍板是否采用「双闸分治」架构 | **方案 A（推荐）**：分歧选型与附条件批示走 DSH 原生 `ctx.userQuestions`（`BoardDecisionCard` 接管）；毛利/折扣硬红线双签留 `request_signoff`（`ctx.approval` 二元硬审计 + 退回预填）——**零假 RPC、100% 持久审计** | 方案 B：只改 `SignoffComposerCard` 保留纯二元「同意/拒绝」，不提供分歧立场对比与附条件批示 |
| **Q2** | 底部「会审推进丝带」与右栏的互斥规则 | **互斥零复读（推荐）**：右栏收起时 `input.dock` 显 32px 轻丝带；右栏展开时丝带自动退让，且中栏只留 1 行紧凑委派胶囊 | 两处常驻同时展开（同屏重复 2–3 遍高管状态，不推荐） |
| **Q3** | 推门看高管办公室的载体与通道区分 | **100% 走右栏原生 `subagentchat` 页签（推荐）**：不自建漂浮假抽屉；清晰区分 `continuable`（可直聊叮嘱）与 `one-shot`（只读旁观 + 一键转告 CEO） | 统一跳转切走主会话（打断董事长主会审视角） |
| **Q4** | 「一句话立规矩」如何处理 Host 角色闸 | **路径 A（推荐，单人董事长极速模式）**：Host 新增人侧直立命令 `/cultivation enact <role>`，仍落 `records/*.md` + `SKILL.md` 校验 + 1 键 `revoke` 撤销，2 秒生效 | **路径 B（严守多人分权）**：跨角色只写 `suggest` 提案，Toast 诚实提示「已发给目标高管待采纳」 |
| **Q5** | Day 0 出厂示例底牌（`company.md` `sample: true`）提示策略 | **非阻塞软引导（推荐）**：Hero 保持绝对白纸不弹遮罩；仅在 HQ 早报与右栏今日案头给 1 行素雅建账提示，改完自动消失 | 首次启动全屏强制向导（破坏白纸零摩擦体验） |
| **Q6** | HQ「公司底牌与规矩」是否纳入真实红线只读总览 | **纳入（推荐）**：一屏收齐 `company.md` 底牌 + `policy-lines.md` 核心红线 + `startup.json` 真实 3 项中文映射 + 生效中规矩库 | 仍分散在文件树 Markdown 与独立策略/培养页中 |
| **Q7** | Layer 0 静默净化包（15 项插件禁用 + `ui-chat: compact` + 4 项 `priority: -1` + V6.1 `shadow-default-only`）是否首片落齐 | **是（推荐）**：在 Slice 1 一次落齐并同步所有单测与 `ui-scene` | 分散在多轮零敲碎打（设置页与 `/` 持续泄漏） |

---

## 七、四切片垂直实施路线（对齐 6 轴 UI DoD）

严格遵守 [`.agents/skills/company-ui-change-definition/SKILL.md`](../../../.agents/skills/company-ui-change-definition/SKILL.md) 与单切片受控文件预算，推荐按 **4 个垂直切片** 推进：

| 切片 | 核心交付范围 | 关键验证与回归守卫 |
|---|---|---|
| **Slice 1 · Layer 0 净化与高管心智分组** | `cordis.patch.yml` 15 项禁用 + `ui-chat: compact` + 4 项 `priority: -1` 零 CSS 遮蔽 + `settingsMode: 'shadow-default-only'` + `CuratedPresetSeat` 统筹/专项分组 + preset 工具瘦身 + `company-diagnostics` dev-only | `tests/ui/ui-surface.spec.ts`、preset 工具一致性、`client-css.spec.ts`、`ui-scene --slash-check` |
| **Slice 2 · 空间正交与活态本案现场** | `companySessionPulse` v5（严格对账 `KNOWN_SESSION_EVENT_TYPES`）+ 互斥 32px `input.dock` 丝带 + `company-guide.tsx` 今日案头 + `OpsHubTab` 单一纵轴本案现场（含边跑边读已交稿 + 折叠任务/依赖）+ `subagentchat` 可续话/只读诚实标注 | Host 投影事件对账单测、右栏 320px 窄屏几何与零溢出校验、轻聊/并行/异常态单测 |
| **Slice 3 · 双闸决策桌、异常恢复与阅卷改稿闭环** | 闸门 A `BoardDecisionCard`（`priority: -1` 接管结构化 `PendingQuestion`，含最小化折叠与普通提问 100% 透传）；闸门 B `SignoffComposerCard` 红线标尺 + 高管立场 + 最小化 + 退回聚焦；`pending-sources` 补料引导；`MotionDossierTab` 一分钟摘要 + 数字溯源 + 复制摘要 + 要求修订 + 合一复核；回合尾卡去重 | 纯旧版 `request_signoff` 向下兼容、普通 `ask_user_question` 零劫持、`approval/asked+decided` fail-closed 不变式、最小化折叠焦点恢复 |
| **Slice 4 · 董事长早报 HQ、公司底牌与一句话立规矩** | `company-hq.tsx` 四正交空间 + Day 0 `sample: true` 软引导 + 跨盘待拍板低调提醒（守 BUG-563）+ `policy-lines.md` 红线摘要 + `StrategyPanel` 真实 3 项中文映射 + `shell.overlay` 原位「一句话立规矩」（按 Q4 拍板落路径 A 或 B） | 双语（zh/en）对称、多工作区隔离回归、`cultivation` 角色闸/撤销回滚单测、全量 `pnpm verify` + `cdp-probe --audit-layout` |

---

### 同目录交互式高保真原型走查指南
直接用浏览器打开 **[prototype-chairman-ui.html](prototype-chairman-ui.html)**，以 **DSH 原生 `design-platform.css` 深浅双主题** 走查全部 **7 大全生命周期场景**（含 `Day 0 底牌切换`、`右栏展开/收起时底部丝带自动互斥`、`右栏原生 subagentchat 可续话 vs 只读推门`、`决策桌最小化折叠 + 闸门 A/B 切换`、`外网受限 pending-sources 缺材料补料恢复`、`阅卷数字溯源 + 要求改稿 + 诚实角色闸立规矩`、`X-Ray 工程透视镜`）。
