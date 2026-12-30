---
topic: 首次上手体验
intent: 结合实盘会话轨迹、本仓代码与历史决策、DSH 原生扩展槽位及外部 HCI/AI UX 一手研究，诊断梦之队 Day 0 断点并提出四层渐进式上手方案
---

# 梦之队首次使用用户上手体验（Day 0 / Onboarding UX）研究报告

> 说明：本报告为一手预研材料（不是实施授权，也不是已落地代码）。结论聚焦「为什么难」「现场发生了什么」「外部研究怎么说」「零改 `vendor/dsh/` 能做什么」「四层渐进式设计建议」与「待拍板权衡」。
>
> 引用纪律：仓内代码/Note 引用真实相对路径与行号；会话日志与运行盘仅用占位符 `<DSH_HOME>/sessions/...`、`<workspace>/.dsh-company/...`，不含本机绝对路径；外部文献标注论文/机构/DOI 或公开来源与获取口径。

---

## 1. 问题本质：为什么梦之队的首次上手不是简单加几个提示词

梦之队（DSH 梦之队）把通用编码代理框架改造成「六高管虚拟公司」。首次使用用户面对的不是单一聊天框，而是**四重非直觉的心智模型断层**：

1. **同一位 CEO 的双档位隐性切换**：既可以像普通助手一样「随口问、润色、查资料」，也可以触发「正式动议」（澄清目标与约束 → 拆解分派多高管 → 保留分歧 → 红线拍板 → 终稿落盘）。用户在发第一句话之前，完全不知道要不要走流程、该怎么开口。
2. **6 席位双入口与 `@role` 语义混淆**：左侧/Hero 角色菜单同时存在「统筹调度 · CEO」与「专项直聊 · 5 位高管」（见 `packages/company-pack/src/client/locales.zh.ts:664-671`）；而对话流里又能输入 `@cmo` 等引用芯片（见 `packages/company-pack/src/client/ux/company-user-text.tsx`）。新用户很难分辨「在 CFO 会话里写 `@cmo`」与「新开一个 CMO 会话」以及「让 CEO 委派 CMO」三者的差别。
3. **三区空间与默认折叠盲区**：左栏承担「梦之队总部 HQ」与静默常态会话列表，中栏承担对话流与双闸拍板（`board-decision-card` / `signoff-card`），右栏承担「今日案头 / 本案现场 / 档案室」（见 `docs/contracts/client-ui.md`）。右栏默认收起，侧栏普通 CEO 对话刻意留白不贴 `[C]` 徽标，新用户无从感知系统状态与产出归处。
4. **出厂样例底牌 + 原位立规矩机制**：首次打开时 `<workspace>/.dsh-company/kb/company.md` 带 `样例: true`（默认 50 人编制、出厂红线），且系统支持对话后划选/点击「立规矩」或进入培养工坊沉淀方法层（见 `notes/implemented/feature/2026-12-06-v65-slice4-chairman-hq-charter-and-inline-coaching.md`）。这些高价值能力在 Day 0 几乎隐形。

### 仓内核心历史张力：Day 0 引导 vs Day 7+ 白纸

`notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md` 已明确记录过一次关键减法：早期界面在启动页和输入框挂出「动议模板 ▾」「策略：自动」「斜杠命令提示」等工程/流程词，反而把「判断对话类型」的负担甩给管理者，因此该轮**主动卸载了 `conversation.hero.options` 归还 DSH 原生白纸**，并将普通 CEO 会话的侧栏徽标与悬停卡静默留白。

这意味着：
- **Day 0（首次使用）** 需要「识别优于回忆（Recognition over Recall）」的明确脚手架；
- **Day 7+（高频熟手）** 需要「零黑话、零干扰」的干净白纸。

两者天然互斥，**不能用静态的加按钮或删按钮解决，必须依靠「按客观阶段自动退场（auto-graduation）」机制**：新手期提供轻脚手架，一旦发生真实使用即无感收起。

---

## 2. 一手实证：本机实盘会话轨迹与现行触点诊断（F1–F5）

### F1 · 总部首屏（HQ「要务」）：冷启空框占比过高、缺乏轻体验阶梯

- **冷启落地行为**：`packages/company-pack/src/client/ux/register-s3-ux.ts:336-350` 在冷启动通过双 `requestAnimationFrame` 自动打开 `COMPANY_HQ_PANEL_ID` 的 `overview`（「要务」）视图。
- **空盘视觉与交互现状**：见 `packages/company-pack/src/client/ux/company-hq.tsx:600-677` 与 `packages/company-pack/src/client/ux/hq-overview-sections.tsx:660-715`、`packages/company-pack/src/client/locales.zh.ts`（第 450–455、556–567 行）：
  - 空工作区时顶部并列渲染「需要你拍板（空）」与「重点工作（空）」两个空状态框，占据首屏视觉重心；
  - `HqDay0Banner` 文案聚焦「把真实公司业务、客群与红线告诉 CEO」（先要求用户做配置/建账），却没有先让用户看到**一份完整成品长什么样**；
  - 下方 3 张示范场景卡片（`MRD → PRD` / `周五硬期限三角色拍板` / `8.8 折红线拍板测验`）全部是**重型多高管协作流**，没有 10–30 秒可获即时正反馈的轻体验；
  - 折叠条件 `collapseStarters = formalSessionEntries.entries.length > 0 || pendingBadgeCount > 0`（`company-hq.tsx:602`）——只要盘上存在 1 条历史正式会话，整组示范场景就会折叠进底部 `<details>`，哪怕来体验的是一个全新的用户；
  - 只要用户习惯性点击左侧「新会话」，就会直接绕过 HQ 落到空白对话页。

### F2 · 新会话空白页与输入框：暴露上游编码代理占位文案

- 见 `packages/company-pack/src/client/ui/Brand.tsx` 与 `packages/company-pack/src/client/ux/register-s1-ux.ts:8`：`conversation.hero.brand.mark` 接管了品牌徽标与标题，`conversation.hero.options` 按 2026-12-04 决策刻意留白。
- **关键盲区**：在 `packages/company-pack/src/client/` 全树检索确认，`conversation.input.placeholder` **完全未被注册**（而 `vendor/dsh/packages/client/ui-conversation/src/client/skeleton/InputBar.tsx:431-500` 与 `vendor/dsh/packages/client/ui-conversation/src/client/input/editor/DraftEditor.tsx:62-65` 已原生提供该槽位）。
- 因此用户在空白页直面的是 `vendor/dsh/packages/client/ui-conversation/src/client/locales.ts:21` 的通用编码代理占位语：**「发消息或创建任务, / 调用指令, @ 文件或对话」**——既未说明当前对象是 CEO 还是专项高管，也未暗示可以自然语言提业务目标。

### F3 · 现场实盘回放：「你好，我不知道如何用你，可以带我吗？」

回放本机隔离观察窗实盘日志 `<DSH_HOME>/sessions/<workspace-slug>/session-66fba3e0-bce6-4821-b544-8b46101d58ca/session.v4.jsonl.zstd`（2026-12-30 13:57，`agentPreset: "ceo"`，模型 `deepseek-flash`，`reasoningEffort: "high"`）：

| 相对时间 | 事件 / 步骤 | 实际发生的事情 | 体验影响 |
|---|---|---|---|
| `+0.0s` | `turn/start` (`seq 4–5`) | 用户发送「你好, 我不知道如何用你, 可以带我吗?」 | 期待立刻得到简明引导 |
| `+9.9s` | Step 1 (`seq 20–22`) | 思考后调用 `read(company.md)` + `read(org.md)` | **对应现场截图「准备读取文件 + 深度求索中，用时 9 秒」**，零可见文字 |
| `+16.5s` | 工具返回 (`seq 23–24`) | 读入出厂样例 `company.md` 与 `org.md` | 引入不必要 I/O 与上下文注入 |
| `+21.8s` | Step 2 (`seq 28–29`) | 自动附加 `.dsh-company/kb/AGENTS.md` | 进一步拉长思考链路 |
| `+30.1s` | Step 2 (`seq 31–33`) | 思考后又发两次 `glob`（`deliverables/*/meta.md`、`kb/*`） | 持续静音等待 |
| **`+58.3s`** | Step 3 (`seq 39–40`) | **才输出第一行可见文本**（532 字），紧接着调 `ask_user_question`（timed 120s） | **首字延迟（TTFT）达 Jakob Nielsen 10 秒注意力流失上限的 5.8 倍** |
| `+193.3s` | 工具超时 (`seq 41`) | `ask_user_question` 超时返回 `pending: true` | 阻塞等待 120 秒 |
| `+195.8s` | Step 4 (`seq 45–47`) | 补一句收尾并给出本地 `org.md` 路径链接，回合结束 | 仍泄漏内部路径 |

从该回复正文还可直接观察到三类内容缺陷：
1. **泄漏内部文件名与路径**：正文出现 `final.md`、`.dsh-company/deliverables/`、`kb/` 与本地绝对路径 `org.md` 链接；
2. **对自身界面完全盲视**：只说了「我是 CEO 入口」，完全没有提到「梦之队总部」「顶栏/新会话切 5 位高管」「右侧本案现场与档案室」「划选/点立规矩」以及「当前是出厂样例公司，可随时换成你的真实业务」；
3. **无必要阻塞式交互**：用户开放式问「可以带我吗」，模型调用 timed 120s 的 `ask_user_question`，在用户犹豫或切标签时挂起两分钟。

**根因定位**：`packages/company-pack/presets/ceo/agent.cordis.yml:34-48` 的 `persona` 虽已写明轻重分流（"for quick Q&A ... answer directly without reading CHARTER/journals"），但**缺少「用户问怎么用/带我入门 → 零读盘秒答 + 全界面地图」的显式指引**；对比 `packages/company-pack/presets/_shared/cultivation/skills/tuning-a-role/SKILL.md`（见 `notes/implemented/feature/2026-12-13-shared-executive-role-tuning-skill.md`，BUG-671 已解决「去哪调能力」并显著减少瞎翻盘），本仓目前缺一份覆盖「首次上手/怎么用这套产品」的共享 skill。

### F4 · 右栏默认折叠导致的盲区

- `packages/company-pack/src/client/ux/company-guide.tsx` 实现的右栏空态「今日案头」已经包含待拍板入口、近期终稿、Day 0 示范底牌软提示与原始文件沉底。
- 但右栏默认收起时，新手根本不知道右侧隐藏着「本案现场」与「档案室」；而 `HuddleRibbon`（`packages/company-pack/src/client/ux/register-s1-ux.ts`）仅在进入正式推进态且右栏折叠时出现，纯对话与首启阶段用户毫无察觉。

### F5 · 首轮之后的发现性缺口（邻近真实会话实证）

同工作区邻近真实会话还留下了三句极具代表性的新用户原话：
- `session-5cabecd4-3479-4fb4-bbd5-2d8f36e86cd6`（CEO 会话）：
  - 「**我想调CEO的能力应该到哪去调**」（促成 BUG-671 的直接痛点）
  - 「**这个事情结束了吗? 为什么图标上和其他事情不一样啊**」（对侧栏静默留白 vs 组织信号图标缺少自解释）
- `session-2be72b6c-0cf5-485b-957a-6a0d924166d6`（CFO 会话，发出 `@cmo 请用一句话给出下周市场重点，然后结束。` 后）：
  - 「**上下文是什么? 这里看不到啊**」（对单聊直聊、引用芯片 `@role` 与委派子会话之间的上下文边界感到困惑）

---

## 3. 外部一手 UX / HCI 研究与标杆产品对标

### 3.1 权威人机交互框架

| 来源（一手） | 核心准则 | 对梦之队 Day 0 的直接含义 |
|---|---|---|
| **Amershi et al., Microsoft Research, CHI 2019** — *Guidelines for Human-AI Interaction*（DOI: `10.1145/3290605.3300233`） | **G1**（说清系统能做什么）、**G2**（说清做得多好与边界）、**G11**（解释为何如此行动）、**G15**（鼓励细粒度反馈与纠偏） | 首次进入即应清晰区分「随口问 / 正式动议 / 签字红线」（G1）；明示「出厂样例、需要核实事实、涉钱找你签字」（G2）；进度和图标状态可一眼解释（G11）；划选/立规矩给出可撤销反馈环（G15） |
| **Nielsen Norman Group (NN/g)** — Articulation Barrier 与空状态三职责 | 空输入框强迫用户「回忆而非识别」，形成**表达壁垒（Articulation Barrier）**；空状态需完成三件事：**报状态 / 教用法 / 给直达路径**；反对敷衍的两字胶囊，应提供**含上下文的完整示例脚手架** | 不能只留一句通用占位符或「总结」「分析」式短词；starter prompt 必须展示「好指令包含目标 + 约束 + 期望产出」，点选预填而非强行发送 |
| **Jakob Nielsen（*Usability Engineering*, 1993；NN/g 响应时限研究）** | **0.1s** 即时操纵感 · **1.0s** 思维流不断裂 · **10s** 注意力流失上限 | 实盘 CEO `+58.3s` 才吐首字已远超 10s 上限；「你好，怎么用你」属于高频导航意图，必须零工具调用、快响应或由零延迟 UI 卡片（`<100ms`）承接 |
| **Google People + AI Guidebook (PAIR)** — *Mental Models + Expectations* / *Explainability + Trust* | 尽早塑造准确心智模型；**分阶段渐进揭示**（Day 1 核心价值 → 边界 → 随反馈协同成长）；建立「可校准信任」而非过度拟人化或盲目信任 | 先给 1 个可感知的小胜利，再在用户真实触碰到红线、分歧或偏差时，渐进揭示公司底牌修改与培养立规矩能力 |
| **CHI / CSCW / UIST（2024–2026）多智能体心智模型研究**（注：综述多篇公开预印本与会议论文，含 Microsoft/学界对多智能体「团队隐喻」的研究） | 用户自然用**「组织团队（delegation & supervision）」**而非单一工具理解多智能体；核心设计原则是 **Parent Surface Primacy**（主界面稳态 + 子代理折叠可下钻）与**清晰的角色边界/协同契约** | 梦之队的「虚拟公司 / 老板工作台」隐喻天然贴合 HCI 趋势；但必须消除「谁在干活、结束了没、上下文通不通」的可见性断层 |

### 3.2 标杆产品 Day 0 模式对照

- **Linear（Sample Project 范式）**：新工作区不给空列表，而是预置结构完整、贴近真实的样例项目，让用户在 **5 秒内看懂终态结构**与快捷键心智，激活后可随时清理。
- **Notion AI（原地激活 + 结构化 Starter）**：跳过冗长向导弹窗，直接在使用点提供分类 starter prompt 与 `/` 渐进暴露高级功能。
- **Airtable / Miro（交互式沙盒桥梁）**：用样例数据/板面充当「第 1–5 分钟的临时桥梁」，让用户先看再改，而不是先填表配置再看空白页。
- **Cursor（低摩擦原地引入）**：沿用既有熟悉界面与习惯，避免强制多步 Tour，在真实动作发生瞬间露出轻量提示。

> 共识：**不要用弹窗 Tour 教用户学软件；先让用户在 5 秒内看见「成品长什么样」，再给 1 条零门槛的「预填可改」起手动作，并把复杂概念延迟到首次触碰时解释。**

---

## 4. 零改 `vendor/dsh/` 可用原生扩展面盘点（基于 `dsh-v0.3.0-rc.4` 源码）

| 原生扩展面 / 机制 | 源码依据 | 当前占用状态 | 适合承担的 Day 0 职责 | 约束 / 红线 |
|---|---|---|---|---|
| `conversation.input.placeholder` | `vendor/dsh/packages/client/ui-conversation/src/client/contract/slots.ts:345-350`、`vendor/dsh/packages/client/ui-conversation/src/client/input/editor/DraftEditor.tsx:62-65`、`vendor/dsh/packages/client/ui-conversation/src/client/skeleton/InputBar.tsx:431-500` | **完全未注册（空白）** | 按当前角色（CEO / 5 高管）输出 1 句人话占位引导；Hero 与对话态均生效 | `kind: 'chain', scope: 'session', inline: true`；steerQueue 时上游优先 |
| `conversation.composer.dock` | `vendor/dsh/packages/client/ui-conversation/src/client/contract/slots.ts:316-320`、`packages/company-pack/src/client/ux/register-s1-ux.ts:8` | **当前空置**（原重复胶囊已在 V6.5 Slice 1 撤除） | 仅在 Day 0 空白会话挂载 3 枚轻量化起手胶囊 + 「隐藏引导」；发消息或已有正式会话即返回 `null` | 固定浮层须 portal；须守 `zh`/`en` 与多视口不溢出 |
| `conversation.hero.frame` | `vendor/dsh/packages/client/ui-conversation/src/client/contract/slots.ts:298`、`vendor/dsh/packages/client/ui-conversation/src/client/skeleton/ConversationContent.tsx:224-230` | 未用于引导（仅品牌相关） | HOC 包装滚动体，可选用于轻视觉区分 | 慎用，避免破坏 Hero 居中几何 |
| `conversation.hero.options` | `vendor/dsh/packages/client/ui-conversation/src/client/contract/slots.ts:304` | **刻意留白** | **不建议复用** | 受 `notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md` 与 `probes/browser-visual/cdp-probe.ts`（第 127、1186、1532、1544 行）的 `heroOptionsLeaked` 守卫约束 |
| `main`（梦之队总部 HQ） | `packages/company-pack/src/client/ux/register-s3-ux.ts`、`packages/company-pack/src/client/ux/company-hq.tsx` | 已挂载，冷启自动落 `overview` | 空盘（`formal === 0 && pending === 0`）呈现「三步心智条 + 成品样例速览 + 轻中重三档起手」 | 需保持与 Day 7+ 有活跃事项时的看板布局平滑过渡 |
| `shell.overlay` | `packages/company-pack/src/client/ux/register-s1-ux.ts` | 已用于 Toast 与原位立规矩 | 按需打开速查卡 `Modal` 或首遇轻提示，绝不做冷启强制拦路弹窗 | `z-index < 1000`，支持 Esc / 焦点归还 |
| 共享角色 Skill + CEO persona 快路径 | 参照 `packages/company-pack/presets/_shared/cultivation/skills/tuning-a-role/SKILL.md` 与 `packages/company-pack/presets/ceo/agent.cordis.yml` | 缺「首次上手/全界面导览」共享 skill | 解决「你好，怎么用你」的秒答、全界面地图与零路径泄漏 | 受 `checks/gates/handbook-budget.ts`（第 77、175 行）约束（当前实测：CEO persona `3448/3456B` 仅余 `8B`、`vp-eng` skill catalog `2259/2304B` 仅余 `45B`、合成总常驻 `21628/22528B`）；Skill 正文须英文单语；须同步登记 `checks/lanes/preset.entry.ts` 的 `sharedRoots` 与 `tools/release/export-dist.ts` tarball 必备清单（新增共享 skill / persona 句前须先腾挪字节或评估预算） |
| Host 命令 + `conversation.chat.commandview` | `packages/company-pack/src/host/commands/localized-command.ts`、`packages/company-pack/src/client/ux/command-views.tsx` | 已有 `/prd` `/req` `/delivery` `/cultivation` 等 | 新增 `/guide`：**`<100ms`、零 token** 在对话流里渲染交互式速查卡片（角色图谱 / 界面入口 / 试用按钮） | 斜杠命令须双语且进 `slash-check` |
| 退场状态存储 | 客户端派生信号 + `localStorage` | 现仅 `formalSessionEntries.length > 0` 用于折叠示范卡 | 用**客观行为信号**（`blank` / `formalCount === 0` / `isSample`）驱动自动退场，外加浏览器 `localStorage` 按 workspace 记忆用户主动点击「隐藏引导」 | **零污染** `<workspace>/.dsh-company/` |

---

## 5. 推荐架构：四层渐进式上手体系（Day 0 → Day 1 → Day 7+ 自动退场）

整体原则：**先止血实盘最痛的 58 秒等待（P0），再消除空白页冻屏与空盘空框（P0/P1），最后补齐首轮之后的自解释救生舱（P2）**；所有 Day 0 脚手架均遵循「自动退场、可一键隐藏、不写公司盘」。

### Layer 1 · 零等待对话自引导（P0，直接解决 F3 截图现场）

- 新增 6 高管共享 `getting-started/SKILL.md`（与现有 `tuning-a-role` 并列置于 `<pack>/presets/_shared/` 共享根）+ 在 CEO `persona` 中追加 1 行快路径守卫：
  - **零读盘、零工具**：当用户问「怎么用你 / 带我入门 / 你能做什么」时，禁止先 `read` / `glob` 盘上文件，直接基于内置地图与角色常识回复；
  - **严守内部名隔离**：禁止输出 `final.md`、`.dsh-company/deliverables/`、`kb/`、本地绝对路径或 `org.md` 文件链接；
  - **给出真实 UI 地图**：用用户界面语言点明「梦之队总部（要务/决策与成品/底牌与规矩/高管班子）」「顶栏或新会话切 5 位高管直聊」「右侧本案现场/档案室」「回复下立规矩/培养」；
  - **明示出厂样例与双档位**：说明当前默认使用样例公司背景，先用一句话讲清「随口问 vs 正式动议 vs 涉钱找你签字」，再给 3 个由浅入深的完整例句；
  - **禁止 120s 阻塞追问**：用自然语言邀请「你直接说一件想试的事，或选上面第 1/2/3 个示例」，不默认弹 `ask_user_question`。
- **目标**：把「你好，怎么用你」的首字延迟从 **`+58.3s` 压到 `<5s`**（配合后续核查该意图下是否需要进一步约束模型推理深度，避免 `reasoningEffort: "high"` 空转）。

### Layer 2 · 空白起手防冻屏（P0/P1，解决 F2 且守住 Day 7+ 洁净）

1. **常驻但零噪音的动态占位语（`conversation.input.placeholder`）**：
   - CEO 空白会话示例（zh）：`直接说你想办的事（例：“帮我评估某个新产品值不值得做，下周五要”）；随口问也行`；
   - 5 位专项高管各有 1 句职责向示例占位语（zh/en 对称）；
   - 彻底替换上游编码代理占位语「发消息或创建任务, / 调用指令, @ 文件或对话」。
2. **仅 Day 0 空白会话出现的轻胶囊（`conversation.composer.dock`）**：
   - 显示条件：`blank === true && formalCount === 0 && !dismissedInWorkspace`；
   - 3 枚分层起手胶囊（**点击预填草稿到输入框，不自动发送**——让用户看清完整好指令的结构并可修改后回车）：
     1. **15 秒热身**：让 CEO 用三句话讲清六位高管的分工与什么时候该找谁；
     2. **1 分钟换自家底牌**：请 CEO 通过两个简单问题帮我把样例公司换成真实业务；
     3. **3 分钟完整演练**：带我走一次带分歧保留与红线拍板的评估动议；
   - 附低调的「隐藏引导」动作；一旦发出首条消息或盘上出现 ≥1 条正式动议即**自动永久退场**，完整守住 2026-12-04 决策。

### Layer 3 · 总部 HQ「5 秒看懂终态」重构（P1，解决 F1，借鉴 Linear / Airtable）

- 当 `formalSessionEntries.length === 0 && pendingBadgeCount === 0` 时，总部 `要务` 首屏**不再用两个空框占据 60% 面积**，改用紧凑的：
  1. **三步心智条**：`① 一句话交代目标 → ② 高管并行起稿与互审 → ③ 红线拍板并沉淀终稿`（一秒看懂 Delegation & Supervision）；
  2. **「5 秒预览一份完整成品样例」**：点击直接以只读模式打开一份内置示范卷宗（零 LLM 等待、不污染 `.dsh-company/`），让新用户先亲眼看到「带一分钟摘要、分歧保留、红线签字」的成品长什么样；
  3. **轻 / 建账 / 重三档起手卡**：把当前全部重型多高管演练改组为「15 秒看懂班子 / 1 分钟换自家底牌 / 3 分钟红线演练」，并保留「浏览全部示范」折叠项。
- **自动退场**：一旦产生真实待拍板或正式动议，总部即平滑切回现有的「需要你拍板 + 重点工作」老板工作台正序布局。

### Layer 4 · 渐进揭示与随手可得的救生舱（P2，解决 F4 / F5）

1. **`/guide` 零延迟交互式速查卡**：基于 Host 命令 + `conversation.chat.commandview`，`<100ms`、零 token 弹出结构化卡片（角色分工、三大核心界面入口、一键预填试用），即使老用户忘了某个入口也能随时召回。
2. **侧栏状态图标自解释**：强化悬停卡文案，直接回答「已交付 / 推进中 / 需拍板」以及「为何图标与其他纯对话不同」。
3. **`@role` 补全消歧**：在非 CEO 会话中输入 `@` 触发角色补全时，追加简短副文案提示「此处仅引用角色名；若需 1 对 1 直聊，请从顶栏切换或新开会话」，消除 `session-2be72b6c` 里的上下文困惑。
4. **首遇右栏微引导**：在首次进入正式委派且右栏处于折叠态时，`HuddleRibbon` 显示一次性的轻提示（「高管已开始并行推进 · 点此展开右侧本案现场」），点开或关闭后不再重复打扰。

---

## 6. 刻意不做的反模式（Anti-Patterns）

- **不做冷启强制多步遮罩 Tour / 表单问卷**：Linear、Notion AI 实证此类拦截会拉高首分钟跳出率；用户应能直接进入工作或跳过。
- **不在 `conversation.hero.options` 恢复旧式「动议模板 ▾」模式选择器**：违背 `notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md` 的核心减法结论，且会被 `probes/browser-visual/cdp-probe.ts` 的 `heroOptionsLeaked` 守卫直接判红。
- **不把新手教程塞进长篇 `packages/company-pack/content/AGENTS.md`**：常驻手册每轮计费且受 `handbook-budget` 门禁约束，会稀释非上手轮次的系统提示词信噪比；应走按需加载的共享 skill + 极短 persona 快路径。
- **不为首次上手修改 `vendor/dsh/` 一字节**：严格遵守 `vendor/dsh/` 绝对只读铁律，所有能力均基于上表已验证的原生扩展面实现。

---

## 7. 分期验证指标与待用户拍板的 4 个产品权衡

### 7.1 建议验收口径（升格为 issue 后执行）

- **P0 · Layer 1（对话自引导）**：
  - 隔离真模型实测「你好，我不知道如何用你，可以带我吗？」：**零 `read`/`glob` 工具调用**、TTFT 显著低于 10s（目标 `<5s`）、**零内部文件名/本机路径泄漏**、包含真实 UI 入口地图与双档位说明、不默认弹 120s 阻塞 `ask_user_question`；
  - `tests/presets/` 校验 `sharedRoots`、字节预算（不超 `PERSONA_MAX_BYTES` 与 `ROLE_RESIDENT_MAX_BYTES`）、英文正文与 tarball 清单。
- **P0/P1 · Layer 2（空白页防冻屏）**：
  - `tests/client/` 覆测 `conversation.input.placeholder`（6 角色 + `zh`/`en` + 零上游编码文案泄漏）与 `conversation.composer.dock`（Day 0 显形、预填不自动发、隐藏持久化、有正式会话后自动退场）；
  - 真浏览器 `ui-scene.entry.ts`（`--isolated --audit-layout` 与 `--lang en`）守卫 `heroOptionsLeaked=false`、WCAG AA `>= 4.5:1`、以及 `1440×900` / `1024×800` / `390×844` 零横向溢出。
- **P1/P2 · Layer 3 & 4（HQ 空盘终态预览与救生舱）**：
  - 分别对 **Day 0 空盘** 与 **Day 7+ 满载盘** 跑真浏览器对照验证：空盘零双空框、成品样例只读打开零写盘、有正式动议后自动退场为老板工作台；`/guide` 进 `--slash-check` 验证 `<100ms` 零 token 呈现与双语洁净。

### 7.2 待用户拍板的 4 个关键设计权衡

1. **P0 对话自引导的推理耗时取舍**：除加共享 skill + 零读盘规则外，当前观察窗默认模型档位是 `reasoningEffort: "high"`；即使零工具调用，high 推理仍可能拖慢简单问答的首字时间。是否接受把「首次引导问题」仅靠提示词约束在快路径，还是同时评估默认引导体验里的 `/guide` 零延迟 UI 卡片承担主引导？
2. **空白会话 `conversation.composer.dock` 退场阈值**：建议「只要有 ≥1 条正式动议即永久自动退场（并随时可手动隐藏）」。还是希望按「用户累计发出 N 次消息」或「每新开一个空白 workspace 各自展示」来退场？（后者对多项目测试者或演示者更友好。）
3. **「5 秒成品样例」的内容载体**：是在 pack 内随包内置 1 份只读静态示范卷宗（零污染用户盘、打开即看），还是引导用户去触发 1 次轻量真跑演示？前者零等待零成本，后者更有真实感但需等待数分钟且耗 token。
4. **首屏落地与示范卡重排顺序**：冷启后仍保持默认落地「梦之队总部 HQ」，在空盘时用「三步心智条 + 5 秒看成品样例 + 轻/建账/重三档卡」替代双空框，是否符合你对产品第一印象的定位？
