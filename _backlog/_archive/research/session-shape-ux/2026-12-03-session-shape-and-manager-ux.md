---
topic: session-shape-ux
intent: 确立面向非 AI 专家管理者的极简智能体 UX/UI 终版设计（启动页零选择、智力全内收给 CEO 轻重自适应、侧栏静默常态仅亮 3 信号、总部 HQ 重排为老板工作台）与零改 vendor/dsh 的两步落地路线。
---

# 对话自然长出形状与管理者友好 UX/UI 研究（Owner 收敛版）

> **定位**：本文与重构后的高保真交互原型 [session-shape-ux-prototype.html](session-shape-ux-prototype.html) 配套，记录从初版调研到最终 Owner 拍板的取舍依据、DSH 真实槽位核查与两步落地计划。本阶段仅在 `_backlog/research/` 推敲定型，不改生产代码，不触碰 `vendor/dsh/`。

## 1. 一句话产品北极星

> **开口前像一张白纸，干起来像一家真公司。**
> 让非 AI 专家的管理者像给靠谱总助发微信一样无压力开口；平时界面极度安静、零黑话；只有当事情真的长成「要拍板、有团队在干活、或出了成品」时，秩序和专业工具才恰到好处地浮现。

---

## 2. 问题诊断与初版推敲复盘（为什么必须继续做减法）

### 2.1 现行界面的真实痛点（实码核查）

1. **侧栏满屏 `[C]`，大事与日常碎聊零区分**：[RoleBadge.tsx](../../../packages/company-pack/src/client/ui/RoleBadge.tsx) 在 `sidebar.session.row.leading`（16px 格）统一画 `[C]`，而管理者 90% 以上从 CEO 起手，导致待拍板大事、已出终稿与两句问答长相一致。
2. **启动页与普通对话布满工程/治理黑话**：空白页即露出 `动议模板 ▾`（[ambient-chrome.tsx](../../../packages/company-pack/src/client/ux/ambient-chrome.tsx)）、`策略：自动`（[StrategyButton.tsx](../../../packages/company-pack/src/client/startup/StrategyButton.tsx)）、`斜杠命令要等会话开始后才回话`（[CommandScopeHint.tsx](../../../packages/company-pack/src/client/startup/CommandScopeHint.tsx)）；普通对话悬停卡统一显示 `CEO · 就绪`，`...` 菜单挂着 `培养此角色`（[session-chrome.tsx](../../../packages/company-pack/src/client/ux/session-chrome.tsx)），输入框挂着 `检核 ▾`。
3. **总部 HQ 首屏信息层级倒置**：现行 [company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx) 总览页先铺满「6 张高管介绍墙 + 3 个示范动议」，真正每天关心的「待处理审批」和「重要会话」被压在最底，且会话列表混入全部闲聊并裸露技术 `shortSessionId`。
4. **皮与里脱节风险**：现行 [presets/ceo/agent.cordis.yml](../../../packages/company-pack/presets/ceo/agent.cordis.yml) 要求 CEO 起手即读 `CHARTER.md` + 最近 3 篇 `journal/` 并对每件事澄清目标/约束/验收标准；如果 UI 承诺轻松开聊而 CEO 依然端着重流程架子，管理者会立刻感到货不对板。

### 2.2 初版研究（v1）暴露并果断砍掉的 4 处过度设计

在审视初版原型后，以下 4 项表面精致但违背「智能体直觉」的设计已全部砍掉：

| 初版设计（v1） | 为什么对管理者不舒服 / 不合理 | Owner 终版裁决 |
|---|---|---|
| **启动页放 3 张分类卡片**（随便问一句 / 帮我摸摸底 / 交办一件事）或 `动议模板 ▾` / `试试这样说 ▾` | **我们是智能体，不是传统表单软件。** 启动页给选项就是在把“判断意图”的负担甩回给老板，反而造成选择犹豫；且 DSH `EmptyHero.tsx` 本身无下方三卡槽位。 | **彻底归零**：启动页不放任何公司自定义卡片或模板按钮，只留干净品牌与输入框；判断与分流 100% 交给 CEO 智能体。 |
| **侧栏 5 种图标 + 底部图例**（含空心灰圆 `casual` 与青色指南针 `explore`） | 需要靠图例才看得懂的侧栏已经过载；12px 小格画复杂图形看不清；日常联网查个信息（`web_search`）太频繁，单独划成「探索调研」会产生大量误判。 | **静默是常态，信号才显形**：取消图例、取消空心灰圆、取消独立探索态；只保留「等你拍板/忙（上游原生）」「推进中」「已出成品」3 种直觉信号 + 非 CEO 单聊角色标。 |
| **普通纯对话标题变灰 + 底部虚线框催归档**（`casual-nudge`） | 很多高价值战略推演、谈话复盘全程纯文字不调工具，系统把它们标灰并贴上「未形成正式事项 · 随时可清理」会显得评判、冒犯且打扰。 | **彻底移除**：纯对话保持正常字色、零归档催促、零贬义标签；靠正向信号突出正式事项，靠 HQ 过滤碎聊。 |
| **原型里把演化演示条嵌在 App 顶部** | 演示控制条与真实产品界面混在一起，干扰对真实启动页干净度的直觉评估。 | 演示控制全部收进独立顶部 Studio 栏，App 帧内 100% 还原真实产品画面。 |

---

## 3. Owner 终版体验设计（4 个核心面）

### 3.1 启动页与输入框：零选择白纸 + 按需现身

- **空白新会话（Hero）**：`conversation.hero.options` **留空**（彻底移除 `动议模板 ▾`），不塞任何引导卡片。面前只有品牌与干净输入框，想聊什么直接说。
- **`CommandScopeHint` 静音化**：常态隐藏「斜杠命令要等会话开始后才回话」；仅当用户在空白页**真的输入 `/` 开头**时才轻声浮现提醒（日常零黑话，且完整守住 `BUG-290`）。
- **`StrategyButton` 静音化**：默认全自动且未进入正式推进时**不显示**；仅当用户主动改过非自动策略或进入正式推进后才温和露出（常规配置常驻 HQ「项目策略」）。
- **`MotionCommandDock` 按需显形**：改名 **`交付前检查`**，仅在进入「正式推进 / 已出成品」后出现；空白态与普通对话彻底隐身。

### 3.2 侧栏：静默常态 + 3 个零学习成本信号

| 会话真实状态 | 客观判定信号（零 LLM 猜测） | 侧栏行首（16px 格） | 悬停卡（`sidebar.session.row.hover`） | `...` 菜单 |
|---|---|---|---|---|
| **空白新会话** | `row.blank === true` | 上游留空 | 简洁提示或留空 | 上游原生基础项 |
| **普通纯对话（CEO）** | 无委派、无交付物、无待拍板 | **留白**（不再刷 `[C]`，标题不灰化） | 极简人话（去 `CEO · 就绪`） | 仅原生基础项（重命名/置顶/归档；**移除 `培养此角色`**） |
| **职能高管单聊**（非 CEO 且未多角色推进） | `agentPreset ∈ {cfo, coo, cmo, vp-eng, vp-sales}` | 保留对应高管 12px 色标（`F`/`O`/`M`/`E`/`S`） | 显示高管身份与当前状态 | 基础项 + 在总部查看 |
| **等你拍板 / 正在干活** | 上游 `pendingInteraction` / `running` / `runningSubagentCount > 0` | **上游原生状态点**（琥珀 / 动态）优先接管 | 「推进中 · 等你拍板」+ 参与人数 | 基础项 + 在总部查看进展 |
| **正式推进中（idle）** | `delegationCount > 0` 且 `presentedCount === 0` | 12px 清晰推进微标 | 「正式推进中 · N 位高管参与」 | 基础项 + 在总部查看进展 |
| **已出成品** | `presentedCount > 0` | 12px 沉稳绿色完成勾标 | 「已出成品 · 终稿已归档」 | 基础项 + 查看成品 |

### 3.3 对话内与总部 HQ：动静分离的老板工作台

- **对话内（严守 DSH 原生优先，不重复造轮子）**：
  - 普通对话：纯净聊天气泡，零额外卡片、零流程控件。
  - 正式推进中：实码核查 `conversation.input.dock` 已有 DSH 原生 `TodoDock`、`QueueDock`、`GoalBar`，**不再叠床架屋自造团队进展横条**；推进态直接依托 DSH 原生 `TodoDock` + 既有 `DelegationCard` / `TeamToolCard` / 顶栏待办角标；红线签批保留人话拍板卡（`ux/signoff-card.tsx`）；有实质委派/双签/交付的回合尾部由精修版 [CompanyTurnTailCard](../../../packages/company-pack/src/client/ux/company-turn-tail.tsx)（`conversation.chat.turnTail`）做人话收口。
- **梦之队总部 HQ（[company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx) 总览页重构）**：
  - 侧栏忠实保留全部自然对话时间线；总部总览专注「老板指挥台」，按真实优先级重排：
    1. **首屏置顶 · 需要你拍板**（有待办时高亮卡片直达拍板现场；无待办时一句安心收起）；
    2. **核心主区 · 正在推进与近期成品**（自动聚合 `delegationCount > 0 || presentedCount > 0 || pendingSignoffs > 0` 的会话，**天然过滤日常零碎纯对话**，移除裸露的 `shortSessionId` 技术码）；
    3. **下方辅助 · 点名找高管**（紧凑 6 高管直聊入口，不再用大段职责说明书霸占首屏；3 个 Day-0 示例仅在公司盘尚无正式事项时展开，一旦进入真实业务自动折叠）。

### 3.4 灵魂另一半：CEO 轻重自适应分流

在 [presets/ceo/agent.cordis.yml](../../../packages/company-pack/presets/ceo/agent.cordis.yml) 补齐克制的轻重起手分流（不引入复杂状态机）：
- **轻沟通 / 单点问答 / 润色文案 / 探讨思路 / 快速查信息**：直接给出简洁、高水准的中文判断与答案——不强读全套档案、不反问验收口径、不建交付目录、不拉高管。
- **正式交办 / 自然收敛到要落地**：当管理者明确要求出方案、多方评估、落盘交付，或在轻聊后说“行，按这个让团队推起来”时，平滑切入完整公司闭环（读必要公司上下文 → 最小必要原则装配高管 → 红线取舍提请拍板 → `present` 交付与入台账）。

---

## 4. 真实 DSH 技术边界与数据源核查（零改 `vendor/dsh/`）

逐项核对 [ui-conversation/slots.ts](../../../vendor/dsh/packages/client/ui-conversation/src/client/contract/slots.ts)、[EmptyHero.tsx](../../../vendor/dsh/packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx)、[Rows.tsx](../../../vendor/dsh/packages/client/ui-workspace/src/client/rows/Rows.tsx) 与 [company-session-pulse.ts](../../../packages/company-pack/src/host/delegation/company-session-pulse.ts)，**本终版所有设计均 100% 落在零改 `vendor/dsh/` 契约内**：

| 界面部位 | 真实 DSH 槽位 / 数据源 | 落地说明 |
|---|---|---|
| 侧栏行首信号 | `sidebar.session.row.leading` | 16px 格内渲染 12px 信号；上游自动在 `blank`/`archived` 留空，并在 `pendingInteraction`/`running` 时优先显示原生 `SessionStatusDots`。无需任何脆弱 CSS `:has()` 灰化行标题。 |
| 侧栏悬停与菜单 | `sidebar.session.row.hover` + `sidebar.workspaces.session.menu.item` | 现行 [session-chrome.tsx](../../../packages/company-pack/src/client/ux/session-chrome.tsx) 直接升级；撤下常驻的 `培养此角色`，按三态过滤文案与菜单项。 |
| 空白页去选择 | `conversation.hero.options` + `conversation.input.left` | 卸载/静默 `HeroMotionOptions`；`CommandScopeHint` 订阅 `useInput(s => s.draft)` 仅 `/` 开头才渲染；`StrategyButton` 与 `MotionCommandDock` 按推进态/覆盖态条件渲染。 |
| 推进进展与回合收口 | DSH 原生 `TodoDock` + `conversation.chat.turnTail` | `conversation.input.dock` 已有 DSH 原生 `TodoDock` / `QueueDock` / `GoalBar`，不另造团队横条；回合收口复用并精修 `CompanyTurnTailCard`。 |
| 总部老板工作台 | `main`（`dsh-company-pack/hq`） | 完全由本包掌控，直接重排 `overview` 信息层级并按投影自动滤掉纯问答。 |
| Host 单调进度投影 | `companySessionPulse`（`stateVersion: 1 → 2`） | 基于既有 `KNOWN_SESSION_EVENT_TYPES` 仅增补 **`delegationCount`**（累计委派/团队工具调用数，子任务结束后不归零），与已有 `pendingSignoffs`、`activeDelegations`、`presentedCount` 共同驱动三态。 |

---

## 5. 两步落地路线（待原型确认后立卡实施）

1. **Step 1 · 投影与客户端体验闭环**
   - `src/host/delegation/company-session-pulse.ts` 补 `delegationCount`（含 `stateVersion` 与单测）；
   - `RoleBadge` / `session-chrome` / `ambient-chrome` / `CommandScopeHint` / `StrategyButton` / `CompanyTurnTailCard` 按第 3 节全面减重与人话化；
   - `company-hq.tsx` 总览重排为老板工作台（待拍板 → 重要事项自动滤碎聊 → 高管直聊 / 按需折叠示例）；
   - 对齐 `locales.ts` 双语词典（`company-ui-change-definition`）、补齐 `SlotTestRuntime` 单测与 `cdp-probe --audit-layout` 几何验证。
2. **Step 2 · CEO 轻重自适应行为闭环**
   - 精修 `presets/ceo/agent.cordis.yml` 轻聊与正式推进起手分流；
   - 按 `preset-change-definition` 跑 keyless preset specs + real-mount preset smoke + 轻问答 vs 正式交办行为对照验证。
