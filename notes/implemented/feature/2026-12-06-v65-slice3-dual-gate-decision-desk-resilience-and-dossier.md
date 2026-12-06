# Agent Note: 董事会双闸决策桌、缺料与异常恢复及阅卷溯源改稿闭环

Status: implemented

> Owns: `packages/company-pack/src/client/ux/board-decision-card.tsx#BoardDecisionCard`
> Pin: `tests/client/ux/board-decision-card.spec.ts`
> Supersedes: 无

> （2026-12-06）；承接 V6.5 Slice 3；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md) · [`docs/contracts/host-and-lib.md`](../../../docs/contracts/host-and-lib.md)。

## 问题

梦之队虚拟公司的核心价值是「保留高管分歧不抹平」与「红线把关」，但原实现存在四处关键短板：① `SignoffComposerCard` 仅有三行纯文本与二元「同意/拒绝」，无法呈现并列的高管立场分歧、无法附条件拍板、也不能最小化折叠以回看上方对话上下文；② 缺少专门承接分歧选型与附条件批示的原生决策桌（且严禁在 `vendor/dsh/` 零改动约束下自造假 RPC 侧通道）；③ 外网受限触发 `pending-sources` 缺材料或子代理异常中断时，界面缺乏平静、可操作的业务恢复出路；④ 右栏 `MotionDossierTab` 并排裸露 `/req`/`/prd`/`/delivery` 三颗工程按钮，`MotionCommandDock` 甚至往输入框注入半截 `/req check ` 命令，且阅卷缺少「数字溯源到高管草稿 / 一键复制纯业务摘要 / 要求修订本节」的老板闭环，回合尾还存在 `ui-deliverables` 与 `CompanyTurnTailCard` 双卡垂直打架。

## 决定

在**零改 `vendor/dsh/`**、**零自造假 RPC**、**零劫持普通提问/审批**的前提下，分层落齐 Slice 3：

1. **闸门 A · 分歧拍板与附条件决策桌（`lib/accounting/board-decision.ts` · `client/ux/board-decision-card.tsx` · `register-s1-ux.ts`）**：
   - 100% 复用 DSH 原生 `ctx.userQuestions`（`PendingQuestion`）协议与持久化通道；通过 `registerCompanySlot` 在 `conversation.composer` chain 注册 `priority: -1` 的 `BoardDecisionCard`；
   - `matchBoardDecisionPending` 与 `parseBoardDecisionMeta` 实施严格鸭子类型与显式结构标记门控（优先读 `detail`，缺席时回退读 `question` 以适配真 DSH `tool-ask-user` 与 `user-questions` projection 的字段契约并剥离标记为 `cleanQuestion`；普通 `ask_user_question`、`plan-review` 与 `approval` 一律返回 `null` 100% 透传上游）；
   - 原位替换输入框，内置右上角最小化/展开（保留未提交选型与附条件文本草稿）与显式关闭/退场按钮（对齐上游 `PendingQuestion.dismiss` 与 `channel === 'rpc'` 续行退场，防止只读回看卡锁死输入框）、`tabular-nums` 红线指标对照条、2–3 列高管并列立场卡、可执行选项 + 原生 `custom` 附条件批示 + 原生 `takeTime`（「再想想」），结果经 `PendingQuestion.answer(QuestionAnswer)` 原生留痕。
2. **闸门 B · 不可逆红线双签落印升级（`lib/accounting/signoff.ts` · `host/commands/signoff-tool.ts` · `client/ux/signoff-card.tsx`）**：
   - 严守 `ctx.approval.request()` 二元硬审计对（`approval/asked` + `approval/decided`）与 fail-closed 不变式；
   - 向下兼容扩展 `request_signoff` 可选 `metric`（红线对照）与 `stances`（高管立场，最多 6 席）入参，纯旧版 3 字段（`line`/`summary`/`detail`）100% 字节级兼容；
   - 升级 `SignoffComposerCard` 与 `SignoffToolView`：增补右上角最小化折叠（折叠态屏蔽 Enter/Esc 防误触）、红线标尺与高管立场卡片；点击「退回并说明条件」严格**先完成 `await matched.answer('rejected')` 审计闭环**，成功后才经注入的 `prefillAfterReject` 恢复并聚焦主输入框预填退回缘由（审批 RPC 失败时绝不误填）。
3. **缺材料（`pending-sources`）与子代理异常态一等公民恢复（`lib/presence/pending-sources.ts` · `lib/presence/session-events.ts` · `client/tabs/live-matter-desk.tsx` · `client/ux/company-resources.tsx`）**：
   - 复用仓内真实 `ASSIGN｜T#｜...｜status: pending-sources` 契约与看板/动议状态，零影子协议识别缺料项；在「本案现场」与「动议卷宗」呈现平静、无底层权限恐吓的恢复卡，一键提供「附本地文件恢复测算」与「按保守假设先出暂定版」两条主输入框引导路径；
   - 扩展 `subagentSettledIsFailure` 覆盖 `aborted`/`refusal`/`max-tokens` 异常终态，并在「本案现场」为 `failed` 高管席位提供一键「让 CEO 重派」（经 `prefillPromptToMain` 切回主会话并追加不抹草稿）。
4. **阅卷溯源改稿闭环、去半截命令与回合尾去重（`client/ux/company-resources.tsx` · `client/ux/ambient-chrome.tsx` · `client/ux/company-turn-tail.tsx`）**：
   - `MotionDossierTab` 置顶「一分钟老板摘要」，提供终稿/多高管草稿同屏切换与可点引用溯源（`extractDraftCitations` + `findCitedExcerpt` 切稿高亮核对），以及老板动作条：**「复制业务摘要」**（`formatBusinessBrief` 剥离日期前缀、内部路径与 `REQ-###` 编号）、**「要求修订」**（带当前阅读分卷预填并聚焦主输入框）、**「交付前复核」**（1 颗按钮背后按序调用既有 `makeMotionCheckRunner` 跑完 `req`/`prd`/`delivery` 并出人话结论）、**「外部应用打开」**；底部 `<details data-motion-tech-meta>` 默认折叠技术元信息与分项检核按钮；
   - `MotionCommandDock` 彻底撤除往输入框注入半截 `/req check ` 命令的行为，改为直接触发交付前复核或打开本案现场/阅卷档案；
   - `CompanyTurnTailCard` 在 `summary.hasDeliverable === true`（回合已含 `ui-deliverables` R16 交付卡）时收敛为单行紧凑胶囊（`data-turn-tail-compact="true"`，撤除重复 40px 图标瓦片），消除双卡垂直打架。

## 备选方案

- **在 `request_signoff` 上硬加自定义 RPC 或内存 Map 侧通道传附条件批示**：会破坏断连持久化与 `approval/asked` + `approval/decided` 审计完整性且 DSH 无外部自定义 Typert RPC；改为「闸门 A 走原生 `ctx.userQuestions` 承接分歧选型与附条件批示、闸门 B 守原生 `ctx.approval` 二元硬审计」，零造假、断电可审计。
- **在阅卷台与输入栏继续暴露 `/req` `/prd` `/delivery` 三颗工程按钮**：要求董事长记忆三个内部校验器分工；合一为单一「交付前复核」按钮并将分项细节折叠至底部 `<details>`，同时保留底层全部机械把关能力。

## 后果

- **买到**：高管分歧可在不遮死对话的前提下并列展示、附条件拍板并原生留痕；不可逆红线双签可最小化回看且「退回并说明条件」严格先落审计再还焦；缺料与高管失败有平静业务出路；阅卷可溯源到高管草稿并一键复制外发或要求修订；输入栏零半截斜杠命令残留；回合尾零双卡垂直打架；零 `vendor/dsh/` 改动。
- **付出**：`request_signoff` 工具 schema 新增两个可选参数，需同步刷新 5 份无 key replay sidecar（本批已同步刷新并验证零 diff）。

## 验证

- [`tests/lib/accounting/board-decision.spec.ts`](../../../tests/lib/accounting/board-decision.spec.ts) 与 [`tests/client/ux/board-decision-card.spec.ts`](../../../tests/client/ux/board-decision-card.spec.ts)：在真 DSH `SlotTestRuntime` 下验证 `priority: -1` 注册、严格鸭子类型（普通 `ask_user_question`/`plan-review`/`approval` 返回 `null` 100% 透传）、选型 + `custom` 附条件批示 + `takeTime` + 最小化保草稿 + 失败重试 + 英文零残中 + HMR 清理（红形态：普通提问被误劫持或最小化丢草稿即失败）。
- [`tests/lib/accounting/signoff.spec.ts`](../../../tests/lib/accounting/signoff.spec.ts)、[`tests/host/index/signoff-tool.spec.ts`](../../../tests/host/index/signoff-tool.spec.ts) 与 [`tests/client/ux/signoff-card.spec.ts`](../../../tests/client/ux/signoff-card.spec.ts)：验证旧版 3 字段 100% 兼容、新版 `metric`/`stances` 真 `defineTool` 校验与双语往返、最小化屏蔽 Enter/Esc，以及「退回并说明条件」严格先 `answer('rejected')` 后 `prefillAfterReject`（失败不预填）（红形态：旧版入参报错或未落审计先预填即失败）。
- [`tests/lib/presence/pending-sources.spec.ts`](../../../tests/lib/presence/pending-sources.spec.ts) 与 [`tests/client/ux/company-hub-tabs.spec.ts`](../../../tests/client/ux/company-hub-tabs.spec.ts)：验证真实 `ASSIGN｜...｜status: pending-sources` 与看板缺料识别、失败高管席位一键「让 CEO 重派」与 `prefillPromptToMain` 不覆盖未发草稿（红形态：正常任务误报缺料或重派抹草稿即失败）。
- [`tests/client/ux/company-resources.spec.ts`](../../../tests/client/ux/company-resources.spec.ts)、[`tests/client/ux/ambient-chrome.spec.ts`](../../../tests/client/ux/ambient-chrome.spec.ts)、[`tests/client/ux/company-turn-tail.spec.ts`](../../../tests/client/ux/company-turn-tail.spec.ts)、[`tests/client/company-panel-contract-generator.spec.ts`](../../../tests/client/company-panel-contract-generator.spec.ts) 与 [`tests/client/company-client-lifecycle-and-surface.spec.ts`](../../../tests/client/company-client-lifecycle-and-surface.spec.ts)：验证阅卷摘要/溯源切稿高亮/复制去编号/修订预填/合一复核/折叠元信息、`MotionCommandDock` 零 `/req check ` 注入、`CompanyTurnTailCard` 含交付收敛单行胶囊及全 client HMR 对齐（红形态：残留半截斜杠命令、旧检查结果跨动议串台或双卡重叠即失败）。
- [`checks/lanes/replay.e2e.mjs`](../../../checks/lanes/replay.e2e.mjs) 与 [`checks/lanes/ui-scene.entry.mjs`](../../../checks/lanes/ui-scene.entry.mjs)（`--isolated --audit-layout` 与 `--lang en`）：无 key 重放矩阵与真 Chromium 双主题多视口巡检（红形态：`request_signoff` schema 漂移、横向溢出、对比度不足、英文残中或 `pageerror` 即失败）。
