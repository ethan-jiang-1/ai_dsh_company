# Agent Note: 培养区改「班子卡下钻专页」+ 事故现场入口（座位机制）

Status: implemented

> Owns: `packages/company-pack/src/client/ux/company-hq.tsx#HqCultivationWorkshop`
> Pin: `tests/client/ux/company-hq.spec.ts`
> Supersedes: 部分 notes/implemented/feature/2026-12-09-hq-tab-vocabulary-and-native-page-tabs.md（其「为什么不选班子卡下钻」论证——该论证针对「只改入口、不改绑定」；本卡入口与绑定一起改）· 部分 notes/implemented/feature/2026-12-06-v65-slice4-chairman-hq-charter-and-inline-coaching.md（四条只读态文案随「只读视角」状态退役；`/cultivation enact`、Toast 撤销与浮层决定不受影响）

> （2026-12-09）；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md) · [`docs/contracts/cultivation.md`](../../../docs/contracts/cultivation.md)。问题卡 = `settled_issue: 2026-12-09-cultivation-drilldown-and-scene-bubble`（研究题 `cultivation-clarity-for-chairman`，含可行性调查与已淘汰方案）。

## 问题

用户在观察窗指出培养区「不知道培养哪一个……很容易做错」：一屏叠了四个「角色」概念（班子卡墙 / 药丸 `effectiveRole` / 操作座位 `viewerRole` = 当前主会话角色 / 右栏工坊绑 `viewerRole`）；药丸 ≠ 座位时整块进入「只读视角」（表单与采纳按钮消失，只剩黄条）；右栏对话与药丸无关。根因 = 培养板动作面绑主会话，host 角色闸认「命令在哪个会话里执行」的会话 preset，老板只能治理自己正站着的会话角色。另：出事故的地方（一条没做竞品对比的 MRD）没有任何「就地培养」入口能带上现场。

## 决定

1. **座位机制（host 零改动）**：`HqCultivationWorkshop` 的工坊会话跟随**所选角色**（`workshopRoleId = effectiveRoleId`，不再绑 `viewerRole`）；培养动作（adopt / reject / verify / revoke）经该角色的工坊会话执行，host 角色闸（认执行会话 `agentPreset`）天然通过——多人分权闸与既有 host 测试零改动。显式选角色（卡墙「培养」/ 深链）⇒ 工坊自动起；`effectiveRole === viewerRole` 时回落主会话座位（同角色 ⇒ 闸等价，默认视图零回归，BUG-398 保绿）。「只读视角」状态整个消失，替换为「工坊未就绪」的诚实准备中横幅。
2. **下钻专页**：`cultivationRole = null` = 班子卡墙（每卡新增「培养」与「N 条待你批」计数）；非 `null` = 「培养 X」专页（标题 + 返回，卡墙与药丸退场）；深链 `openHq('cultivation', { cultivationRole })` 直落专页（原「滚到培养板」逻辑删除）。
3. **事故现场入口（划选 + 消息下共用一仓）**：`uiConversation.interactions` 注册 selection 交互（id `company-cultivate-selection`，官方 message-quotes 同构）+ 槽 `conversation.chat.text-interaction`——已完成的助手回复里划选一段话 ⇒ 选区旁浮出「培养 <角色>」，选中文字作现场；消息下入口按钮同步改「培养 <角色>」走浮层仓（现场出处 = `--work=message:<id>`，存可溯源的指针引用、记录不含正文摘录；要正文证据走划选现场引文或 `--context=` 通道）。`InlineCoachingRequest` 增 `sceneText`：浮层顶部现场卡（可移除），提交时 `--work=` 优先取现场引文（无现场回落 filePath / messageId 出处）；**「先记一笔，回头再定」**= 会话角色即目标角色时直派 `correct`，否则 `suggest <role>`（host 拒「建议自己」时按双语报错降级 `correct`，两态都进「等你批的建议」；无现场且未展开「可选」正文时正文回落期望句）；「去培养页深入」沿用 openWorkshop 深链带所选角色直落专页。浮层壳沿用 DSH 原生 `Modal`（焦点 / Esc 白送），不自写锚定面板——「气泡感」由选区旁浮动按钮承担（锚定与翻转由平台管）。**实现前提已被 [text-interaction 共存 Note](./2026-12-13-text-interaction-quote-cultivate-coexistence.md) 部分取代**：自带 `entryKey` 的选区交互在真实组合下被官方 `quote` 独占，现行做法是同 key `priority: -1` 遮蔽 + 条目内并列两动作（`BUG-669`）。
4. **现场子片段零新数据模型**：选中文字走现成 `--work=` 文本通道；轮次引用降级为「该会话」（`TextInteractionGesture` 契约不给 messageId / 轮次）。

## 备选方案

- **班子卡下钻（旧否决的重新评估）**：HQ 页签名 Note 曾以「点了 CFO 却在和别的高管聊」否决下钻——那针对只改入口；本卡入口与绑定一起改，且该错觉改造前已存在（药丸点 CMO、右栏却是 CEO）。
- **气泡自建 `AnchoredPanel`（`@position-try`）**：可行性成立（官方十余处同款），但比 Modal 多出自管焦点 / Esc / 翻转；选区按钮已提供「锚定气泡」的形态，Modal 作浮层本体覆盖窄屏降级（V7 工作量不产生）。
- **放宽 host `adopt` 角色闸**：破坏多人分权契约与既有测试——改用「工坊会话当座位」。
- **按圈的毛病自动生成现成句**：无真实数据源；客户端写死违反 `content-single-home`，AI 起草被 培养入口收口卡（`settled_issue: 2026-10-30-cultivation-entry-followup`） 排除。
- **规矩库抽同一 `RuleList` 组件（S4-2 原口径）**：两处 UI 形态本就不同（紧凑单行 vs 卡片），强抽 = 改写两个重测试面、零用户收益；改钉行为同源（撤回互通 + 计数一致），组件统一登记后续观察。
- **淘汰方案全表**（只补标签 / 单座位药丸 / 动词三段 / 对话优先 / 抽屉与内联展开）：见研究题定稿材料 §9。

## 后果

- **买到**：培养面任何时刻只有一个「正在培养的人」，所见按钮皆可点；老板从出事的消息两步到「立规矩」（划选 → 浮层 → 立即生效），现场随记录存档；卡上计数让「哪位有事」不用点进去。
- **付出**：每角色懒创建一个隐藏工坊会话（`workshopStorageKey` 本就按角色分键）；probe 判据从「药丸存在」改为「工坊分栏存在」（DOM 契约变更，非放宽）；`Composer` 现场引文无子片段字段（轮次引用降级为会话级，精确到轮 = 后续问题）。
- **未覆盖**：签字卡 / 拍板被驳回后的「培养 X」入口（需先核驳回事件能否带出引用）；划选精确到轮次；浮层内「你立过的规矩 chip」（需 records 读钩子，完整上下文在专页；独立盲审口径修订）；现场来自队员会话时专页的诚实提示文案（记录按 Lead 记账的既有机制不变）。

## 验证

- [`tests/client/ux/company-hq.spec.ts`](../../../tests/client/ux/company-hq.spec.ts)：S1（无只读横幅 + 采纳按钮 + 采纳命令 sessionId = CMO 工坊会话）、S2（卡墙 / 专页分支 + 深链直落 + 药丸退场）、S4（底牌页规矩库撤回 → 卡墙计数同源更新）三条新用例；P2.1 / BUG-415 / BUG-595 三条旧只读契约用例改写（判据未放宽，BUG 守卫语义保留）。红形态：恢复 `isReadOnlyInspection ? undefined : actions` / 卡墙留在专页 / 撤回后计数不变即红。
- [`tests/client/ux/cultivation-selection-action.spec.ts`](../../../tests/client/ux/cultivation-selection-action.spec.ts)：注册面 + selection 触发 + 槽递交现场 + 空选区不递交 + 未接仓不注册。红形态：对任意选区 `open()` 即红。
- [`tests/client/ux/inline-coaching-overlay.spec.ts`](../../../tests/client/ux/inline-coaching-overlay.spec.ts)：S3 用例（现场卡 / 移除后 `--work=message%3A…` / 带现场 `--work=<引文>` / **先记一笔 = `suggest … :: 现场：<引文>` 进待批 + Toast** / 去培养页深链带角色）。
- [`tests/client/ux/company-hq.spec.ts`](../../../tests/client/ux/company-hq.spec.ts) 深链两条（盲审 Blocker 1 修复）：带受控角色 ⇒ 专页渲染 + `scrollIntoView` **零调用**（锚点滚动真删）；红形态 = 恢复滚动即红。
- [`probes/browser-visual/cdp-probe.ts`](../../../probes/browser-visual/cdp-probe.ts)：培养面识别 `[data-hq-cultivation-role]` → `[class*="wk-hq-cultivation-split"]`（DOM 契约变更）；`ui-scene.entry.ts --isolated --audit-layout --slash-check` 与 `--isolated --lang en` 断言培养 composer 可达（红形态：composer 缺失/溢出视口、en 残中即红）。
- 全量红形态：任一新增 spec 断言回退（座位回主会话 / 卡墙留在专页 / 现场丢失 / 撤回后计数不变）即红；`git diff -- vendor/dsh` 非空即红（pre-commit + vendor-pin 强守）。
