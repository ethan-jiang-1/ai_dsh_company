---
topic: cultivation-clarity-for-chairman
intent: 收拢后的定稿方案——HQ 培养区改为「班子卡下钻专页」，事故现场用划选 / 按钮弹气泡并把现场带进专页；含气泡与划选的可行性调查、落地前验证点与已淘汰方案一行理由。
---

# 培养区定稿方案：下钻专页 + 事故现场气泡

> 证据口径：**事实** = 读到的源码 / 截图；**推论** = 据事实推出、未实跑；**判断** = UX 取舍，未做用户测试。
> 可点原型：`ux/index.html`（现状复刻 → 定稿方案 → 控件清单；假数据）。
> 本文是推敲材料，**不是授权**；用户正式裁定前不改任何代码。

## 1. 一句话结论

培养区不再是「卡墙 + 药丸 + 只读视角 + 右栏」，而是：**班子卡上点「培养」进入「培养 X」专页（页内只有一个人）；在对话里出了事故，划选一段话或点消息下的按钮，弹出锚定气泡（窄屏退回居中小窗），一句话立规矩，现场自动附上；需要深入时「去培养页」，现场与已写的话一并带过去。**

## 2. 为什么今天会糊涂（根因，精简）

截图复现：活动会话是 CEO，点了 CMO 药丸。一屏里叠了四个「角色」概念：

| # | 概念 | 来源 |
|---|---|---|
| ① | 班子卡墙（6 张） | 页顶；卡墙约 350px，把培养区挤出首屏 |
| ② | 角色药丸 `effectiveRole` | 只决定左板「看谁」（[company-hq.tsx L496-L501](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/client/ux/company-hq.tsx#L496-L501)） |
| ③ | 操作座位 `viewerRole` = 当前主会话的角色 | 药丸 ≠ 座位 ⇒ `actions={isReadOnlyInspection ? undefined : actions}`（[L757](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/client/ux/company-hq.tsx#L757)），表单与采纳按钮整块消失 |
| ④ | 右栏工坊 = 绑 `viewerRole` 的隐藏普通会话（无专属提示词） | 与药丸无关（[L500](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/client/ux/company-hq.tsx#L500)） |

**根因链（事实）**：host 角色闸看的是「命令在哪个会话里执行」的那个会话的角色（`commandAdopt` / `commandReject`：`record.targetRole !== face.role` 即拒，[cultivation.ts L987](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/host/cultivation/cultivation.ts#L987)、[L1024](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/host/cultivation/cultivation.ts#L1024)；`face` 来自执行会话的 preset，[L159-L166](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/host/cultivation/cultivation.ts#L159-L166)）；培养板动作面绑**主会话**（[L475](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/client/ux/company-hq.tsx#L475)）。所以老板只能治理「自己正站着的会话的角色」，UI 只好用「只读视角」把规则说出来。

另：「一句话立规矩」有三个入口、已生效规矩有两个家（底牌与规矩页的规矩库 `data-hq-rules-library` 与培养板「已采纳的方法」）；「笔记素材 65 待审」标题自己写着「不用你操作」却占同级版面。

## 3. 定稿方案

### 3.1 培养专页（`cultivationRole` 非空 = 专页，`null` = 班子卡墙）

- 班子卡新增「培养」按钮，并显示「N 条规矩 · M 条待你批」。
- 专页：`RoleHeader`（培养 X）→ 一句话立规矩 → 等你批的建议 → X 的现行规矩 → 折叠项（记录一项具体工作 / 笔记素材）；右栏「和 X 聊着调」。药丸与「只读视角」整个消失。
- 机制（**必须先验证 V1**）：工坊会话跟随所选角色，培养动作通过该角色的工坊会话执行，host 角色闸天然通过，**host 零改动**。
- 现有支点（事实）：`null` 本就表示默认；聊天里的培养深链 `openHq('cultivation', { cultivationRole })` 已存在（[register-s3-ux.ts L153-L158](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/client/ux/register-s3-ux.ts#L153-L158)），因此**不新增状态**。

### 3.2 事故现场入口（两个，同一个控件）

1. **划选**：在 CMO 已完成的回复里划选一段话，选区旁浮出「培养 CMO」，选中文字作现场依据。
2. **消息下按钮**：现有「记成规矩」位升级为「培养 CMO ▸」，整条回复作现场。
3. （待确认，见 §7）签字卡 / 拍板被驳回之后给「培养 X」。

### 3.3 气泡内容（`RuleComposer` 的气泡壳）

角色锁定 → 现场卡（可移除）→「你立过的规矩，可直接用在 X 身上」chip → 一句话框 → 「先记一笔，回头再定」/「去培养页深入 ›」/「立规矩」。立完回执带「撤销」。窄屏 / 无法锚定时同一件换成居中小窗（现有 `Modal`），功能不变。

- **两种力度**：「立规矩」= `/cultivation enact`，立即生效；「先记一笔」= 存为待批记录（现有 `correct` / `suggest`），进专页「等你批的建议」。
- **现成句的来源（修正）**：早先原型里「圈出毛病 → 自动给现成句」**没有真实数据源**——客户端写死规矩文案违反 `content-single-home`（V6.5 Slice 4 Note 已立此界），AI 起草又被先前卡明确排除。**v1 只提供「你自己立过的规矩」**（取自培养记录，可跨角色复用），不自动生成句子。

### 3.4 控件（见 `ux/components.html`）

`CultivateButton`、`SelectionAction`（划选入口）、`SceneCard`、`RuleComposer`（气泡 / 居中小窗 / 专页内联三个壳）、`ProposalList`、`RuleList`、`RoleHeader`。规矩库总览（底牌与规矩页）改用同一个 `RuleList`（`role="all"`），去掉第二个家。

### 3.5 载体统一

今天「谁 / 哪个现场」有三套互不相认的载体：`ComposeIntent`（[compose-intent-store.ts](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/client/contract/compose-intent-store.ts)）、`InlineCoachingRequest`（[inline-coaching-overlay.tsx](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/client/ux/inline-coaching-overlay.tsx)）、`openHq` 的 `cultivationRole`。消息下入口只发布 `ComposeIntent`、`openHq('cultivation')` 不带 `cultivationRole`（[register-s1-ux.ts L335-L351](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/client/ux/register-s1-ux.ts#L335-L351)）；`openCultivation` 则只发布 `filePath` 并带 `cultivationRole`（[index.ts L487-L502](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/client/index.ts#L487-L502)）。专页模型下必须收敛成一个入口契约 `CultivationEntry = { role, scene?, draft? }`。

现场的数据形状已现成（事实）：命令只带最小引用 `CultivationContextRef`（`kind: 'session' | 'deliverable'`、`ref`、`turn?`…），host 读后写入记录；`correct|suggest|enact` 都收 `--context=` 与 `--work=`（[cultivation-context.ts](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/lib/cultivation/cultivation-context.ts)；[cultivation.md](../../../docs/contracts/cultivation.md)）。**不需要新数据模型。**

## 4. 可行性调查：气泡与划选（用户 2026-12-09 要求「只要可行就可以」）

| 问题 | 调查结果 |
|---|---|
| 气泡（锚定弹层）可行吗？ | **可行，零改 vendor**。事实：DSH 公开导出的 `ui-primitives` 没有通用 `Popover`，但**官方自己的 14 种锚定弹层**（`Menu`、`ContextMeter`、`ApprovalPanel` 警示、`PickerPopover`…）共用同一套做法：触发器 `anchor-name` + `createPortal` 到 `document.body` 的面板 `position-anchor` + CSS `anchor()` 定位 + `@position-try` 兜底，关闭用**已导出**的 `useDismissOnOutsidePointer`（见 [PickerPopover.tsx](../../../vendor/dsh/packages/client/ui-schedule/src/client/PickerPopover.tsx)、[Menu.module.css](../../../vendor/dsh/packages/client/ui-primitives/src/Menu.module.css)、[useDismissOnOutsidePointer.ts](../../../vendor/dsh/packages/client/ui-primitives/src/useDismissOnOutsidePointer.ts)）。本包自写一个同款 `AnchoredPanel`（自带 CSS 模块）即可；官方 `anchored-panels.e2e.ts` 同时在 Chromium 与 WebKit 下验证该定位法，说明平台已承担其浏览器支持面。 |
| 气泡里有输入框，焦点与 Esc 怎么办？ | 推论：`Modal` 经 `useModalLayer` 白送焦点陷阱与 Esc；气泡需自己补（`role="dialog"`、聚焦输入框、Esc 关闭、outside 关闭）。**这是气泡比居中小窗多出来的工作量**，所以保留居中小窗作降级壳。 |
| 划选入口可行吗？ | **可行，且是平台原生机制**。事实：官方「引用」就是 `ctx.uiConversation.interactions.register({ id, onInteraction })`（`request.trigger === 'selection'`、`request.readText()`、`request.open()`）+ 槽 `conversation.chat.text-interaction` 渲染选区旁的按钮（[message-quotes/index.ts](../../../vendor/dsh/packages/session/message-quotes/src/client/index.ts)、[text-interaction.ts](../../../vendor/dsh/packages/client/ui-conversation/src/client/contract/text-interaction.ts)）；已完成的助手消息才是可划选源（`AssistantNodeView.tsx` 的 `textInteractionSource`，仅 `settled` 且有 `messageId`）。本包已 `inject` `uiConversation`（[register-s4-ux.ts L25](file:///Users/bowhead/ai_dsh_company/packages/company-pack/src/client/ux/register-s4-ux.ts)），可同法注册第二个选区动作。 |
| 划选能拿到什么？ | 事实：只有 `sessionId` 与选中**文本**；契约原话「reading text does not imply source-data offsets」——**没有 messageId / 轮次 / 角色**。见 V6。 |
| 居中小窗还能用吗？ | 事实：现有 `InlineCoachingOverlay` 已是 `shell.overlay` + 原生 `Modal`，可原样当降级壳。 |

**判断**：气泡为默认、居中小窗为降级。「气泡 vs 居中」在用户口径下取决于可行性——调查结果是气泡可行，故选气泡。

## 5. 落地顺序（仍是推敲，不是授权）

1. 座位机制：工坊跟随所选角色、动作绑工坊会话（过 V1、V2、V3）。
2. 下钻专页呈现（班子卡 ↔ 专页，药丸退场）。
3. 入口契约统一 + 抽 `RuleComposer` / `SceneCard` / `CultivateButton`（过 V4、V5）。
4. `AnchoredPanel` 气泡壳 + `SelectionAction`（过 V6、V7）；居中小窗降级壳沿用现有 `Modal`。
5. 底牌与规矩页规矩库换用 `RuleList`。

## 6. 落地前必须验证（未验证，禁止当已知）

- **V1 · 工坊会话当座位能否过角色闸**：`face.role` 取自执行会话 preset（事实），工坊会话创建时 `agentPreset: workshopRoleId`（事实，company-hq.tsx L626-L629）。推论：CMO 工坊会话执行 `/cultivation adopt` 能过闸。判据：`tests/host/cultivation/` 里加一条——CMO 会话 adopt `targetRole: cmo` 成功；CEO 会话同命令仍被拒（现状必须保持红）。
- **V2 · 背景来源与动作座位分离**：「记录一项具体工作」读主会话对话做背景，动作改走工坊会话后，host 的 `--context` 解析是否只看引用（推论独立于执行会话，待读 `cultivation-context` 实现）。
- **V3 · 隐藏工坊会话的成本**：每角色一个 `[培养工坊] <角色>` 会话，是否影响 `roleStatusMap`（卡上「在线 / 待命」）与未决计数；需实跑 `pnpm orient`。
- **V4 · 载体统一不回退**：`ComposeIntent` 的 `reportOutcome`、一次性消费、`target: 'hq' | 'sidebar'`、BUG-398 / BUG-350 串味守卫既有判据（`tests/client/cultivation/*`、`tests/client/ux/contextual-actions.spec.ts`）必须全绿。
- **V5 · 现场来自子代理 / 队员会话**：记录按 Lead（CEO）身份记账、改不到成员本人（`cultivation.md`）；专页「培养谁」在这种现场下要诚实提示。
- **V6 · 划选 → 会话轮次**：契约不给 messageId / 轮次；引用 `turn` 省略时 host 取最近一轮——划选更早的消息会指错轮。缓解：选中文字本身走 `--work=` 作依据，依据文字准确，轮次引用降级为「该会话」。若需精确轮次，要在 DOM 上自行向上找消息节点取 id（推论，未核 DOM 是否带 id）。另需从 `sessionId` 解析角色，复用 `AssistantCultivateAction` 的 `resolveSessionDisplayRole` 口径。
- **V7 · 气泡真浏览器判据**：自写 `@position-try` 的上 / 下翻转、窗口边缘夹取、窄屏降级阈值、Esc / 焦点 / outside 关闭、深浅主题与 en 零残中；走 `checks/lanes/ui-scene.entry.ts` 真 Chromium 巡检，且守 `tests/client/ui/client-css.spec.ts` 的 CSS 债线（无裸 hex、圆角走令牌、字重 ≤500）。
- **V8 · 「先记一笔」落点**：依赖 V1；V1 不成立时降级为「记下并提示去 CMO 会话采纳」。
- **V9 · 撤销回执**：复用现有 Toast「撤销」先例（`revoke --role`），不新造。
- **V10 · 驳回事件入口**：「签字卡 / 拍板被驳回后给『培养 X』」需确认驳回事件能否带出被驳的会话 / 成品引用——**未读码，未知**。

## 7. 待用户确认

1. 「驳回之后自动给『培养 X』」要不要作为第三个入口？（需 V10。）
2. 气泡里的现成句 v1 只来自「你立过的规矩」，不自动生成——可以吗？
3. 是否立卡并授权进入落地（顺序见 §5，从座位机制 V1 的红绿测试起步）？

## 8. 需同步的现行面（若落地；提示，不是计划）

- 合同：[cultivation.md](../../../docs/contracts/cultivation.md)「角色方法层」一行、[client-ui.md](../../../docs/contracts/client-ui.md) HQ 描述。
- Note：部分取代 [HQ 页签名 Note](../../../notes/implemented/feature/2026-12-09-hq-tab-vocabulary-and-native-page-tabs.md) 的「为什么不选班子卡下钻」（该论证针对「只改入口不改绑定」；本方案入口与绑定一起改）；并记录落选方案（见 §9）。
- 文案：删 `hq.cultivationReadOnlyRole` / `hq.cultivationReadOnlyNoViewer` / `hq.cultivationWorkshopOwner` / `hq.cultivationStartRoleSession`（zh / en 成对）。
- 测试：`tests/client/ux/company-hq.spec.ts`、`tests/client/cultivation/*`、`probes/browser-visual/cdp-probe.ts` 的卡墙顺序与 composer 可达判据、`checks/lanes/ui-scene.entry.ts`；UI 变更走 [company-ui-change-definition](../../../.agents/skills/company-ui-change-definition/SKILL.md) 六轴。

## 9. 已淘汰方案（一行理由；原型与线框已删）

| 方案 | 淘汰理由 |
|---|---|
| 只补标签 | 四个角色概念仍在，需要解释本身就是问题 |
| 单座位（药丸唯一） | 机制被定稿方案吸收；单独做仍留「卡墙 + 药丸」两套角色入口 |
| 老板动词三段（去掉右栏对话） | 用户倾向保留下钻专页；批其它角色建议仍受角色闸，失去「聊着调」 |
| 对话优先（CEO 当培养秘书） | 需 AI 起草通路，先前卡明确排除；改动面最大；准确率要真模型 eval |
| 右侧抽屉 / 消息下内联展开 | 气泡 + 居中小窗已覆盖；抽屉需新壳，内联撑开对话流 |
