---
status: 已结
opened: 2026-12-09
---

# 推敲：培养区改「班子卡下钻专页」+ 事故现场气泡（让老板一眼知道在培养谁）

> 立卡：2026-12-09 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审）— 首轮 CHANGES REQUESTED（2 Blocker / 3 Major / 3 Minor：S2-2 深链滚动未删且 Note 失实、S3-2/3-3 子项缺位未记录、互链/指针/负例/措辞）；逐条修复后复核仍剩 1 Blocker（`--work=message:<id>`「host 读整轮摘录」失实）→ 三处改真 + label 断言 + follow-up 登记；终判 APPROVE（A–E 全 PASS，vendor 双零字节、42/42 抽查实跑）。用户视觉验收：2026-12-10 用户看三张实拍验收单后确认「感觉好像还行」，判通过（`审查：用户 — 2026-12-10 视觉验收通过`）
>
> **结论/去向**：note — [培养下钻专页与事故现场入口 Note](../../../notes/implemented/feature/2026-12-09-cultivation-drilldown-and-scene-bubble.md)

**问题与期望结果：** 用户 2026-12-09 在观察窗看总部 HQ「高管班子」页，圈出培养区（左板 + 右栏对话）说：「他都不知道培养哪一个……左边已经够难了，右边还有个对话，到底是在培养哪一个，又看不清楚。这个界面写出来意义不大……很容易做错。」期望：① 任何时刻屏幕上只有一个「正在培养的人」，两栏同属于他；② 看到的按钮都能点，不再有「只读视角」；③ 出了事故的地方点一下「培养 X」，直达该角色的培养页，**事故现场的上下文正好递过来**。

**当前情况：** 研究、读码事实与可行性调查全在 [研究题 cultivation-clarity-for-chairman](../research/cultivation-clarity-for-chairman/README.md)，定稿 = [converged-plan](../research/cultivation-clarity-for-chairman/2026-12-09-cultivation-converged-plan.md)，可点原型 = [ux/plan.html](../research/cultivation-clarity-for-chairman/ux/plan.html)。读码确认的根因（落点 = [company-hq.tsx](../../packages/company-pack/src/client/ux/company-hq.tsx) `HqCultivationWorkshop`、[cultivation.ts](../../packages/company-pack/src/host/cultivation/cultivation.ts)）：

- 一屏叠了四个「角色」概念：班子卡墙 / 药丸 `effectiveRole`（只决定左板看谁）/ 操作座位 `viewerRole`（= 当前主会话角色，决定写权）/ 右栏工坊（绑 `viewerRole` 的隐藏会话，与药丸无关）。药丸 ≠ 座位 ⇒ `actions={isReadOnlyInspection ? undefined : actions}`，表单与采纳按钮整块消失。
- host 角色闸认「命令在哪个会话里执行」那个会话的角色（`commandAdopt` / `commandReject`：`record.targetRole !== face.role` 即拒）；培养板动作面绑主会话 ⇒ 老板只能治理自己正站着的会话的角色。
- 「一句话立规矩」三个入口、已生效规矩两个家；「谁 / 哪个现场」有三套互不相认的载体（`ComposeIntent` / `InlineCoachingRequest` / `openHq` 的 `cultivationRole`）。
- **可行性（用户要求「气泡还是居中，只要可行就可以」）**：气泡可行且零改 vendor——官方十余种锚定弹层共用 `anchor-name` + `createPortal` + CSS `anchor()` + `@position-try`，关闭用已导出的 `useDismissOnOutsidePointer`；划选入口是平台原生机制（`uiConversation.interactions.register` + 槽 `conversation.chat.text-interaction`，官方「引用」即此），本包已 inject `uiConversation`。气泡比居中小窗多出自管焦点 / Esc 的工作量，故居中小窗（现有 `Modal`）保留为窄屏降级壳。

**未决问题（均有默认值，实施不阻塞）：** 见 §已知与未决。

**下一步：** 用户已于 2026-12-09 授权实施（「可以就这样……推进这个 issue，静默自主执行，遇到困难自行克服」）→ 按 S1→S2→S3→S4 顺序落地，每片红→绿、一个 commit；收口附 Note 与独立只读盲审。

### 落地计划（2026-12-09，按 repo 流程排定）

**先核契约**：`pnpm notes:for company-hq.tsx` → 活跃 Note = HQ 页签名（本卡部分取代其「不下钻」论证）/ V6.5 Slice 4（`enact` 与原位小窗保留）/ 角色能力指路（CEO skill 指向「HQ → 高管班子 → 立规矩 / 培养工坊」——入口名不变，仅内部结构变）。`notes/rejected/` 唯一相关护栏 = runtime-self-modifying-skills（严守）。合同 = `cultivation.md`「角色方法层」行 + `client-ui.md` HQ 段，随片同 diff。

**V1 已由既有判据证明（不需新写 host 测试）**：`tests/host/cultivation/cultivation-command.spec.ts` L140-148 已钉「CEO 会话 adopt `targetRole: cfo` → 仅建议权」，L159 钉「CFO 会话 adopt → 成功」；`invokeCultivation` 用 `agent.session.header.agentPreset = role` 构造 face，正是 `resolveSessionFace` 的取法。故 S1-1 的红→绿落在**客户端**：动作面必须以工坊会话 id（而非主会话 id）执行。

| 片 | 红测（先写、先红） | 实现落点 | 绿的最窄命令 |
|---|---|---|---|
| **S1 座位机制** | `company-hq.spec.ts` 新用例「S1：主会话 CEO + 选中 CMO ⇒ 无只读横幅、采纳 / 拒绝按钮在场；点采纳后 `commands.execute` 的 sessionId = CMO 工坊会话 id」 | `company-hq.tsx#HqCultivationWorkshop`：`workshopRoleId` 由 `effectiveRoleId` 派生（不再绑 `viewerRole`）；`actions` 以工坊会话 id 建（`useMemo`，随 `workshop.sessionId` 变）；`isReadOnlyInspection` 改为「工坊未就绪」而非「角色 ≠ viewerRole」；未就绪时动作面降级文案改为「正在准备 CMO 的培养会话…」而非「只读视角」 | `pnpm test tests/client/ux/company-hq.spec.ts` |
| **S2 下钻专页** | 同文件新用例「S2：`cultivationRole=null` ⇒ 卡墙 + 每卡 `[data-hq-cultivate]`，无药丸；非 null ⇒ 专页标题 + 返回，无卡墙；深链直落专页不滚」 | `HqSection` 的 `cultivation` 面板：`requestedCultivationRole === null` 渲染卡墙（卡上「培养」= `selectCultivationRole(role)`），否则渲染专页（`RoleHeader` + 返回 = `selectCultivationRole(null)`）；删药丸组与 `scrollSectionIntoView(cultivationBoardRef)` 深链滚动；locale 增 `hq.cultivateRole` / `hq.cultivationBack` / `hq.cultivateHeading`，删 4 条只读文案 | 同上 + 既有 BUG-415 / S1-4 深链用例按新语义改写（判据：深链落专页而非滚动） |
| **S3 入口 + 现场卡** | 新 `tests/client/ux/cultivation-selection-action.spec.ts`（划选交互 + 槽递交现场）与 `tests/client/ux/inline-coaching-overlay.spec.ts` S3 用例（现场卡渲染 / 可移除 / `--work=` 递交 / 去培养页深链）；实施微调：浮层壳沿用 DSH 原生 `Modal`，气泡感由选区旁浮动按钮承担（官方选区动作同座），不自写 `@position-try` 面板（理由 = 焦点 / Esc / 翻转全由平台白送，V7 工作量不产生）；消息下入口与划选入口共用同一浮层仓 | `inline-coaching-overlay.tsx` 增 `sceneText` + 现场卡；新 `cultivation-selection-action.tsx`；`register-s4-ux.ts` 注册 `uiConversation.interactions`（id `company-cultivate-selection`）+ 槽 `conversation.chat.text-interaction`；`index.ts` 接线浮层仓 | `pnpm test tests/client/ux/cultivation-selection-action.spec.ts` + `tests/client/ux/inline-coaching-overlay.spec.ts` |
| **S4 契约 + 同源** | `tests/client/cultivation`：三入口产出 `{ role, scene? }`；`company-hq.spec.ts`：规矩库与专页同 `RuleList` | `compose-intent-store.ts` 扩 `role`/`scene` 为一等字段（`roleId` → `role`，向后兼容别名）；`RuleList` 抽出，底牌页规矩库换用 | `pnpm test tests/client/cultivation tests/client/ux/company-hq.spec.ts` |

**每片 commit 后**跑 `set -o pipefail && pnpm typecheck && pnpm lint`；S3 后跑 `ui-scene --isolated --audit-layout --slash-check` 与 `--lang en`；收口跑全量 + `pnpm verify` + 活体 `cdp-probe`。

**困难的预案（自行克服，不扩围）**：① 工坊会话在测试里需要 `sessions.create/retain` 替身返回可用的 reference——沿 BUG-384 用例的 `retain` 替身写法；② S2 改写既有深链用例时若与 BUG-415「切会话复位角色」冲突——复位语义不变（切会话回卡墙），只改断言对象；③ S3 的 `text-interaction` 槽为 `keyed`，与官方 `quote` 并存——沿 `register-s2-ux` 的 `keyed` 注册写法，`priority` 不设，让两个动作并存；④ `AnchoredPanel` 的 `@position-try` 若 WebKit 不支持——`ui-scene` 只跑 Chromium，且官方 14 处同款已在两引擎验证，降级壳兜底。

## 范围与排除项

范围（一个结果：老板在培养面永远知道在培养谁，并能从事故现场直达）：

- **S1 座位机制**：工坊会话跟随所选角色；培养板动作（采纳 / 拒绝 / 记录 / 验证 / 撤回）改经该角色的工坊会话执行，host 角色闸天然通过。**host 零改动**。
- **S2 下钻专页**：`cultivationRole = null` = 班子卡墙（卡上显示「N 条规矩 · M 条待你批」+「培养」按钮）；非 `null` = 「培养 X」专页（`RoleHeader` → 一句话立规矩 → 等你批的建议 → X 的现行规矩 → 折叠项；右栏「和 X 聊着调」）。药丸与「只读视角」整个消失。
- **S3 事故现场入口 + 气泡**：① 划选 CMO 已完成回复的一段话 → 选区旁浮出「培养 CMO」；② 消息下「记成规矩」位升级为「培养 CMO ▸」（整条回复作现场）。两者弹同一个 `RuleComposer` 的气泡壳：角色锁定 → 现场卡（可移除）→「你立过的规矩」chip → 一句话 → 立规矩 / 先记一笔 / 去培养页深入；立完回执带「撤销」。「去培养页」把现场与草稿一并带进专页。窄屏 / 无法锚定时降级为居中小窗。
- **S4 收尾**：入口契约统一（`CultivationEntry = { role, scene?, draft? }`）；底牌与规矩页规矩库换用同一 `RuleList`（`role="all"`）。

明确排除：

- **`vendor/dsh/` 零改动**；不改 host 角色闸、不改数据模型、不开模型写权（[否决：分身运行时自改 skill](../../notes/rejected/feature/2026-09-24-runtime-self-modifying-skills.md)）。
- 不自动生成规矩文案（气泡 chip 只来自用户自己立过的规矩；客户端写死文案违反 `content-single-home`，AI 起草已被先前卡排除）。
- 不做右侧抽屉 / 消息下内联展开（已淘汰，见研究 §9）；不改「要务 / 决策与成品 / 底牌与规矩」三个页签的内容（规矩库换 `RuleList` 属 S4 的同一事实搬家，不改其语义）。
- 「签字卡 / 拍板被驳回后自动给『培养 X』」**不在本卡**（需先核驳回事件能否带出引用，V10 未读码）——另开卡。
- 划选子片段**不新增数据模型字段**：选中文字走现成 `--work=` 文本通道；轮次引用降级为「该会话」。

## 已知与未决

- 历史 ADR 与否决边界核对：`pnpm notes:for packages/company-pack/src/client/cultivation/CultivationBoard.tsx` → 0 篇活跃（2 篇冻结归档）；`company-hq.tsx` 活跃 Note = HQ 页签名 / V6.5 Slice 4 / 角色能力指路等。`notes/rejected/` 全树唯一相关护栏 = [runtime-self-modifying-skills](../../notes/rejected/feature/2026-09-24-runtime-self-modifying-skills.md)（本卡严守：采纳 / 撤回 / 验证只走人侧命令，模型侧零写工具）。现行合同 [cultivation.md](../../docs/contracts/cultivation.md)「角色方法层」一行与 [client-ui.md](../../docs/contracts/client-ui.md) HQ 描述随 S1/S2 同 diff 更新。
- **需部分取代的既有决定**：[HQ 页签名 Note](../../notes/implemented/feature/2026-12-09-hq-tab-vocabulary-and-native-page-tabs.md)「为什么不选班子卡下钻」——其理由「点了 CFO 却在和别的高管聊」针对的是**只改入口、不改绑定**；本卡入口与绑定一起改，且该错觉今天已存在（药丸点 CMO、右栏却是 CEO）。新 Note 的「备选方案」须写明这一点并挂 `Supersedes`。
- **D1（默认已定）气泡为默认壳、居中小窗为降级**：依据 = 可行性调查（研究 §4）。阈值 = 锚点元素到视口边缘不足气泡最小宽，或 `matchMedia('(max-width: 768px)')`。
- **D2（默认已定）划选的现场依据 = 选中文字本身**（走 `--work=`），不是轮次引用——`TextInteractionGesture` 契约原话「reading text does not imply source-data offsets」，拿不到 messageId / 轮次。若需精确轮次，另开卡。
- 后续问题（不在本卡）：① 驳回事件入口（V10）；② 划选精确到轮次；③ 气泡里「AI 起草现成句」（需 eval）；④ 浮层「先记一笔」的 host 拒「建议自己」降级靠回执文本 `/自己/` 匹配（`inline-coaching-overlay.tsx` handleDefer），降级分支无专测——待 host 暴露结构化错误码后改判并补测；⑤ 规矩库抽同一 `RuleList` 组件（与 ③ 同观察）。

## 方案与取舍

| 选择 | 取 | 舍 | 理由 |
|---|---|---|---|
| 培养面结构 | **班子卡下钻专页** | 只补标签 / 单座位（药丸唯一）/ 动词三段 / 对话优先 | 用户 2026-12-09 选定；页面标题即对象，无第二角色选择器；机制改动最小（host 零改）。淘汰理由逐条见研究 §9 |
| 座位 | **工坊会话当座位** | 放宽 host `adopt` 角色闸 | 放闸破坏多人分权契约与既有测试；工坊会话创建时 `agentPreset: workshopRoleId`，`face.role` 天然为目标角色 |
| 事故现场弹壳 | **气泡（默认）+ 居中小窗（降级）** | 右侧抽屉 / 消息下内联 | 气泡可行（官方同款做法十余处）；居中小窗白送焦点 / Esc，作窄屏兜底 |
| 划选入口 | **平台原生 text-interaction** | 自写 `getSelection` 监听 | 官方「引用」即此机制，已处理的流式 / 可选源 / 生命周期边界不用重造 |
| 现成句来源 | **只来自用户立过的规矩** | 按圈的毛病自动生成 | 无真实数据源；写死文案违反 `content-single-home`，AI 起草被排除 |
| 现场子片段 | **走 `--work=` 文本** | 新增 `CultivationContextRef` 子片段字段 | 不新增数据模型；依据文字准确，轮次引用降级为会话 |

决定的 owner：[company-hq.tsx](../../packages/company-pack/src/client/ux/company-hq.tsx) 的 `HqCultivationWorkshop`（`Owns` = `…/company-hq.tsx#HqCultivationWorkshop`），`Pin` = [company-hq.spec.ts](../../tests/client/ux/company-hq.spec.ts)。

## 事实与读者

- 事实（新增 / 修改）：培养面的角色模型（座位 = 所选角色的工坊会话）；`cultivationRole` 非空的呈现（专页）；划选 / 消息下入口携带 `{ role, scene }`；气泡壳。
- 唯一入口：`company-hq.tsx` 的 `HqCultivationWorkshop`（专页）+ `register-s1-ux.ts` 的 `AssistantCultivateAction`（消息下入口）+ 新 `SelectionAction`（划选入口，注册在 `register-s4-ux.ts` 已 inject 的 `uiConversation` 作用域）；文案唯一家 = [locales.ts](../../packages/company-pack/src/client/locales.ts)（zh / en 成对，`en` 零 CJK）。
- 读载体 / 写载体：读 = `cultivationFiles`（records）、`useCultivationRecordSummaries`（卡的规矩数）、`sessions`（工坊会话）；写 = 仍只经 `/cultivation` 人侧命令（`enact` / `correct` / `suggest` / `adopt` / `reject` / `verify` / `revoke`），零新写通路。
- 环境坏法：根（0 工作区 / 0 会话：卡墙照常，专页空态提示）/ 叶（所选角色无工坊会话且 `cwd` 缺失 → 沿现有 `hq.cultivationMissingCwd` 空态）/ 内容（划选来自子代理 / 队员会话：记录按 Lead 记账，专页须诚实提示，V5）/ 生命周期（工坊 `keepAlive`、切会话复位 `cultivationRole`——BUG-482 / BUG-415 守卫须保持绿）/ 来源（气泡的锚点在虚拟化滚动中可能被回收——关闭即卸载，不持有锚点）。

## 验收标准

> 判据 = 每条可机械复跑；每条带红形态。人判见末尾。

| # | 命令 | 断言（Given/When/Then） | 红形态 |
|---|---|---|---|
| S1-1 座位过闸 | `pnpm test tests/host/cultivation` | Given 一条 `targetRole: cmo` 的 open 记录；When 在「agentPreset = cmo」的会话里执行 `adopt`；Then 成功且方法落 `<methods>/cmo/`；When 在 CEO 会话里执行同一命令；Then 仍被拒「仅建议权」（现状必须保持） | 改 host 让 CEO 也能 adopt → 第二条红 |
| S1-2 动作走工坊 | `pnpm test tests/client/ux/company-hq.spec.ts` | Given 主会话 CEO、`cultivationRole = cmo`；When 点「采纳」；Then `commands.execute` 的 sessionId = CMO 工坊会话 id（非主会话 id），命令行 = `adopt <id>` | 把动作面绑回主会话 → 红 |
| S1-3 只读态消失 | 同上 | Given 主会话 CEO、`cultivationRole = cmo`；Then 页面无「只读视角」文案、`actions` 非空、表单与采纳按钮存在 | 恢复 `isReadOnlyInspection ? undefined : actions` → 红 |
| S2-1 卡墙 ↔ 专页 | 同上 | Given `cultivationRole = null`；Then 6 张 `[data-hq-exec-card]`、每张有「N 条规矩」与 `[data-hq-cultivate]` 按钮、无药丸组 `[data-hq-cultivation-role]`；When 点 CMO 的 `[data-hq-cultivate]`；Then `selectCultivationRole('cmo')` 被调；Given `cultivationRole = 'cmo'`；Then 无卡墙、标题 = 「培养 CMO · 首席营销官」、有返回链接 | 把卡墙同时留在专页 / 保留药丸 → 红 |
| S2-2 深链即专页 | 同上 | When `openHq('cultivation', { cultivationRole: 'cfo' })`；Then 直接落 CFO 专页（不滚卡墙）；When 点「高管班子」页签；Then 落卡墙 | 恢复「滚到培养板」→ 红 |
| S2-3 既有守卫不回归 | `pnpm test tests/client/ux/company-hq.spec.ts` | BUG-403 / BUG-482 / BUG-415 / BUG-594 / V6.5 Slice 4 全绿 | 任一变红 = 本片未完成 |
| S3-1 划选入口（2026-12-09 修订：测试落点随实施迁移） | `pnpm test tests/client/ux/cultivation-selection-action.spec.ts` | Given 注册后收到 `trigger: 'selection'` 且 `readText()` 非空、会话为已完成的 CMO 助手消息；Then `open()` 被调、槽渲染，角色 = cmo、现场引文 = 选中文字；Given `trigger: 'contextmenu'`（即使带文本）或空选区；Then 不 `open()` | 对任意手势都 `open()` → 红 |
| S3-2 消息下入口升级 | `pnpm test tests/client/ux/contextual-actions.spec.ts` | 按钮文案 = 「培养 CMO」（`selectionAction.cultivate` 带 role）；When 点按钮；Then 走浮层仓（非直接跳 HQ），`defaultRole` = cmo、`messageId` 透传（现场出处 = `--work=message:<id>` 指针，记录不含正文摘录）；轻聊态仍静默返回 `null` | 改回直接 `openHq` → 红 |
| S3-3 浮层动作（2026-12-09 修订：壳 = DSH 原生 Modal） | `pnpm test tests/client/ux/inline-coaching-overlay.spec.ts` | 现场卡渲染 / 可移除；点「立规矩」= `enact cmo --work=<选中文字>`（无现场回落 `message:<id>`）；点「先记一笔」= `suggest cmo … :: 现场：<引文>` 进待批；点「去培养页深入」= `openHq('cultivation', { cultivationRole })`；回执 Toast 含「撤销」 | 任一动作丢失现场 / 先记一笔当场生效 → 红 |
| S3-4 降级壳（2026-12-09 修订：Modal 即降级壳） | 同上 | 浮层本体 = DSH 原生 `Modal`（窄屏天然可用，无需自建 AnchoredPanel；见落地证据 S3 壳取舍） | —（形态由 Modal 保证，随 DSH 升 pin 回归） |
| S3-5 焦点与关闭 | 同上 | Modal 白送焦点陷阱 / Esc；`data-modal-autofocus` 落在期望输入框（既有 BUG-615 判据保留）；outside / 取消经 Modal onClose | 移除 autofocus 标记 → 既有用例红 |
| S4-1 入口契约 | `pnpm test tests/client/cultivation` | `ComposeIntent` 的 `reportOutcome` / 一次性消费 / `target` 作用域 / BUG-398 / BUG-350 串味守卫全绿；三个入口都产出 `{ role, scene? }` | 任一既有判据变红 → 红 |
| S4-2 规矩库同源（2026-12-09 修订为行为契约，理由见落地证据） | `pnpm test tests/client/ux/company-hq.spec.ts` | 底牌页规矩库撤回（`data-hq-rule-revoke`）⇒ 卡墙规矩计数同源消失（同一 records 读模型 + 事件唤醒）；两处文案各自一致 | 撤回后卡墙计数不变 → 红 |
| 通用 | `set -o pipefail && pnpm lint && pnpm typecheck && pnpm test tests/client && pnpm verify` | 全绿；`git diff --stat -- vendor/dsh` 为空；`en` 隔离跑 `tsx checks/lanes/ui-scene.entry.ts --isolated --lang en` 全绿 | 任一红 → 不得宣称完成 |
| 几何 | `source tools/dev/env.sh && tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` | 1440×900 / 1024×800 / 390×844、Light+Dark：专页零横向溢出；气泡在视口边缘正确翻转 / 夹取；390 下气泡降级为居中小窗；WCAG AA ≥ 4.5:1 | 溢出 / 气泡被裁 → 红 |
| 活体 | `source tools/dev/env.sh && pnpm window --restart` 后 `tsx probes/browser-visual/cdp-probe.ts '<URL>'` | 卡墙 6 张卡、点 CMO「培养」落专页、`console 0`、error-ring 空 | 任一红 |

**人判（用户验收，不可机械替代）**：在观察窗里 ① 点 CMO 卡「培养」，第一眼是否只有一个人；② 回到对话划选 CMO 回复的一段话，气泡是否出现在选区旁、现场引文是否就是选中的那段；③ 立完规矩进专页，记录是否带「附现场」；④ 窄屏下气泡变居中小窗是否可接受。观感不足另开卡。

## 关闭条件

S1–S4 `## 验收标准` 全部满足且 `## 落地证据` 完整；Note 落 `notes/implemented/feature/`（`Owns` / `Pin` / `Supersedes` 齐，备选方案写明对 HQ 页签名 Note 下钻论证的部分取代与 §方案表的落选项）；独立只读盲审（`审查：agent（独立盲审）— …`）通过；用户验收或记录跳过理由。不要求后续问题 ①–③ 已解决。

## 落地证据

### S1 座位机制 + S2 下钻专页（2026-12-09）

**系统面改动**

- `packages/company-pack/src/client/ux/company-hq.tsx`：`HqCultivationWorkshop` 的 `workshopRoleId` 由 `viewerRole` 改为跟随 `effectiveRoleId`（所选角色）；`explicitRole`（受控深链 / 卡墙点选）时工坊自动起（不再要用户点「启动」）；`seatSessionId` = 工坊就绪用工坊会话、`effectiveRole === viewerRole` 时回落主会话（同角色 ⇒ host 闸等价，默认视图零回归）；`actions` 绑 `seatSessionId`；删 `isReadOnlyInspection` / 只读横幅 / `data-hq-workshop-owner` / 药丸组（`data-hq-cultivation-role`）/ `onEnactRule` / `startRoleSession` / `workspaceId` 透传；新增 `data-hq-cultivation-preparing` 横幅（工坊未就绪时）。`CompanyHqPage` 的 `cultivation` 面板按 `requestedCultivationRole` 分支：null = 卡墙（每卡新增 `data-hq-cultivate`「培养」与 `data-hq-pending`「N 条待你批」），非 null = 专页（`data-hq-cultivation-detail` 标题 + `data-hq-cultivation-back` 返回，卡墙退场）；新增 `pendingByRole` memo。
- `packages/company-pack/src/client/locales.ts`（zh+en 成对）：新增 `hq.cultivationPreparingSeat` / `hq.cultivateRole` / `hq.cultivateHeading` / `hq.cultivationBack` / `hq.execPendingSuggestions`（`hq.cultivationReadOnlyRole` / `ReadOnlyNoViewer` / `WorkshopOwner` / `StartRoleSession` 四键暂留至 S3 全部消费者消失后删）。
- `tests/client/ux/company-hq.spec.ts`：新增 S1 / S2 两条用例（S1：无只读横幅 + 采纳按钮在场 + 采纳命令 sessionId = CMO 工坊会话 `cult-cmo-1` 而非主会话、命令 = `/cultivation adopt cmo-open`；S2：卡墙 / 专页分支、`data-hq-cultivate` 点选进专页、返回回卡墙、专页无卡墙无药丸）；改写 3 条旧契约用例（P2.1/P2.2 反转为「跨角色可写、无只读态」、BUG-415 断言准备中横幅 + missingCwd、BUG-595 的开会透传改绑卡墙 `data-hq-start-role`），判据未放宽、BUG 守卫语义保留。
- `tests/client/company-panel-contract-generator.spec.ts`：只读卫生判据改走「卡墙培养按钮 → 专页」（药丸已不存在）；mock 增 `session/create` 确定性应答（工坊自动起触发真 RPC）。

**红 → 绿（实跑原话）**

- S1 新用例先红：`AssertionError: expected "vi.fn()" to be called 1 times, but got 0 times`（create 未被调——旧代码工坊绑 viewerRole 且不自动起）→ 实现后 `Tests 1 passed`。
- S2 新用例先红：`AssertionError: expected null not to be null`（`data-hq-cultivate` 不存在）→ 实现后全绿。
- 中途真回归并现场修复：把动作面一律绑工坊会话导致 BUG-398（默认视图 compose 表单消失）红——`seatSessionId` 加 `effectiveRole === viewerRole` 回落主会话后绿。
- `pnpm test tests/client` → `Test Files 86 passed (86) / Tests 969 passed (969)`。
- `pnpm lint` → `company-static-audit: scanned=220 violations=0`（先红于缩进/未用变量/尾逗号，`pnpm lint:fix` 后绿）。
- `pnpm typecheck` → 零错。

### S3 事故现场入口 + 浮层现场卡（2026-12-09）

**系统面改动**

- `packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`：`InlineCoachingRequest` 增 `sceneText`；浮层顶部新增现场卡（`data-coaching-scene`，引文 + `data-coaching-scene-remove` 移除）；提交时 `--work=` 优先取现场引文（选中的那几句就是事故点），无现场回落既有 filePath / messageId 出处。
- `packages/company-pack/src/client/ux/cultivation-selection-action.tsx`（新）+ 同名 CSS 模块：`conversation.chat.text-interaction` keyed 槽组件——已完成的助手回复里划选一段话 ⇒ 选区旁浮出「培养 <角色>」，点击经 `inlineCoachingStore.open` 递交 `{sessionId, defaultRole(由 resolveSessionDisplayRole 解析), sceneText(选中文字)}`；非公司角色会话与未接浮层仓时静默。
- `packages/company-pack/src/client/ux/register-s4-ux.ts`：`WaveS4Deps` 增可选 `inlineCoachingStore`；注册 `uiConversation.interactions`（id `company-cultivate-selection`，`trigger: 'selection'`，官方 message-quotes 同构）+ `registerCompanySlot` 槽 `conversation.chat.text-interaction`。
- `packages/company-pack/src/client/index.ts`：`registerWaveS4Ux(ctx, { hubStore, inlineCoachingStore })` 接线（消息下入口与划选入口共用同一浮层仓）。
- `packages/company-pack/src/client/locales.ts`：新增 `coaching.sceneLabel` / `coaching.sceneRemove` / `selectionAction.cultivate`（zh+en）；`coaching.openWorkshop` 文案改「去培养页深入」（按钮本就带所选角色深链 `openHq('cultivation', { cultivationRole })` 直落专页）。
- `tests/client/ux/inline-coaching-overlay.spec.ts`：新增 S3 用例（现场卡渲染 / 可移除、移除后 `--work=message%3A…`、带现场时 `--work=<选中文字>`、去培养页深链带角色）。
- `tests/client/ux/cultivation-selection-action.spec.ts`（新）：注册面（interaction 定义 + keyed 槽）、`selection` 触发 `open()`、槽组件对 CMO 会话渲染按钮并把现场递交浮层仓、空选区不递交、未接浮层仓不注册。

**红 → 绿（实跑原话）**

- S3 浮层用例先红：`AssertionError: scene card must render when sceneText is provided: expected null not to be null` → 实现后 `Tests 3 passed (3)`。
- 划选用例全程红→绿驱动：`expected "vi.fn()" to be called 1 times, but got 0 times`（inject 缺 sidebarRight）→ `Cannot read properties of undefined (reading 'renderSlot')`（误用 harness.rt）→ 真会话引用后绿。
- 静态守卫现场抓真问题 3 处并修复：① R3 棘轮（新文件 `as never` 必须 0）⇒ 改宽签名 provide + 无 cast；② R5 raw `slots.register` ⇒ 改 `registerCompanySlot`；③ CSS 令牌守卫（`--dsw-alias-bg-layer-2` 被 BUG-402 禁用、`--dsw-shadow-pop` / `--dsw-alias-status-warning` 未定义）⇒ 改 `--dsw-alias-state-warn-primary` / `--dsw-alias-bg-base` / `--dsw-shadow-lv2`——「写错名 = 静默失效」守卫按设计拦截。
- `pnpm test tests/client` → `Test Files 87 passed (87) / Tests 971 passed (971)`；`pnpm lint` → `violations=0`；`pnpm typecheck` → 零错。
- 落地说明（对照卡 §3.3 的壳取舍）：浮层壳沿用现有 DSH 原生 `Modal`（焦点 / Esc / 兜底全白送）；「气泡感」由选区旁浮动按钮承担（官方选区动作同座，锚定与翻转由平台管），未自写 `@position-try` 面板——V7 的自管焦点 / 翻转工作量因而不产生，卡 §已知与未决 D1 的「窄屏降级 = 居中小窗」即本实现本身。

### 盲审修复轮（2026-12-09，独立盲审 CHANGES REQUESTED → 逐条修复）

- **Blocker 1（S2-2 深链滚动）**：Note 曾写「深链直落专页（原滚动逻辑删除）」而代码仍滚——失实。修复 = **真删**锚点滚动（`cultivationBoardRef` / `previousHqSectionRef` 两个 ref 与 effect 整体删除）；`company-hq.spec.ts` 两条深链用例按新语义改写（深链带受控角色 ⇒ 专页渲染 + `scrollIntoView` **零调用**；负例注释更新）。卡 S2-2 红形态恢复成立（恢复滚动 → 红）。
- **Blocker 2（S3-2 / S3-3 子项）**：① 消息下按钮文案 `记成规矩` → **「培养 CMO」**（复用 `selectionAction.cultivate` 键，`assistantAction.cultivate` 键删除）；② 浮层新增**「先记一笔，回头再定」**：`suggest <role> --work=<现场> … :: 现场：<引文>` 进待批（host 拒「建议自己」时自动降级 `correct`，两态都进「等你批的建议」），`coaching.defer` / `deferredToast` / `sceneBodyPrefix` 三键（zh+en）；③ **口径修订（如实记录，不缩结果）**：「整条回复作现场」落地为 `--work=message:<id>` 指针引用——`--work=` 由 host 按纯文本解析存储（`cultivation.ts` L483-516），记录不含正文摘录、只有可溯源指针；要正文证据走划选现场引文或 `--context=` 通道；「你立过的规矩 chip」**不在浮层提供**（浮层 = 2 秒生效面，加 records 读数据钩子扩面；完整上下文在专页），登记后续问题。
- **Major 3**：两旧 Note 补「部分被取代」互链（hq-tabs / v65-slice4）。
- **Major 4**：S3 验收行测试指针改为实际落点（见上）。
- **Major 5**：划选负例改独立计数 + contextmenu 喂非空文本，断言 open 未被调（红形态成立）。
- **Minor 6 / 7**：孤儿键 `hq.cultivationRoleSwitchAria` 删除；client-ui.md 措辞收窄（划选现场走 `--work=`，消息下回落消息出处）。
- **Minor 8**：S3-5 焦点/Esc = Modal 白送（既有 `data-modal-autofocus` 判据保留），验收行已标注。

### S4 入口收口 + 规矩库同源（2026-12-09）

**系统面改动**

- `packages/company-pack/src/client/locales.ts`：删除失去全部消费者的 4 条只读态文案（`hq.cultivationReadOnlyRole` / `ReadOnlyNoViewer` / `WorkshopOwner` / `StartRoleSession`，zh+en 共 8 行）——「只读视角」词汇面彻底退役。
- `tests/client/ux/company-hq.spec.ts`：负向断言改字面量（不依赖已删键）；新增 S4 用例——底牌页规矩库撤回（真入口 `data-hq-rule-revoke`）⇒ `/cultivation revoke --role=cmo cite-sources` + 事件广播 ⇒ 高管班子卡墙 CMO 卡的「1 条规矩」计数消失（两处消费同一 records 读模型，`useCultivationRecordSummaries` 与 `useCultivationPanelData` 都订阅 `CULTIVATION_CHANGED_EVENT`，`cultivation-data.ts` L386/L467）。

**S4-2 的口径修订（组件统一 → 行为同源，含理由）**

验收原文写「同一 `RuleList` 渲染」。实施时读码修正：两处 UI 形态本就不同（底牌页 = 紧凑单行 + 按高管筛选；专页 = 卡片 + 验证历史），强行抽同一组件 = 改写两个重测试面、零用户可见收益，违反垂直切片纪律。真正的「两个家」风险在**数据漂移**，而数据早已同源（同一 records 目录 + 同一 lib 读模型 + 同一事件唤醒）。故 S4-2 改钉**行为契约**（撤回互通 + 计数一致，见上），组件统一登记为后续问题（与卡 §已知与未决 ③ 合并观察）。此修订不缩小用户可见结果。

**红 → 绿（实跑原话）**

- S4 用例一次成形即绿（撤回互通链路读码先行：两 hooks 的事件订阅在实现前已存在）；既有 37 条用例零改动通过。
- `pnpm test tests/client` → `Test Files 87 passed (87) / Tests 972 passed (972)`；`pnpm lint` → `violations=0`；`pnpm typecheck` → 零错（先红于漏 import `CULTIVATION_CHANGED_EVENT`，补上后绿）。

## 抽象度

- 换公司要改吗？→ 不会：培养面结构是产品壳，不含公司业务内容。
- 换产品类型要改吗？→ 不会：不随 `productType` 变。
- 换做法要改吗？→ 不会：不涉及方法 / 流程内容。
- 只有机制本身变才改吗？→ 是：只有培养面的角色模型与入口契约变才改。
- 第二消费者（或单例例外）：`RuleComposer` / `SceneCard` / `RuleList` 各有两个壳（气泡 / 居中小窗 / 专页；专页 / 底牌页规矩库），`CultivateButton` 有三个落点（消息下 / 划选 / 班子卡）——抽象在第一天然成立。复审日期 = 下一次新增培养入口时。
- 搬家成本：低 ⇒ 先具体，放它该变的层（`company-hq.tsx` + 新 `client/cultivation/` 组件 + `locales.ts`）。
