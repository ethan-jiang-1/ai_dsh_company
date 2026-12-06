---
status: 已结
opened: 2026-12-06
closed: 2026-12-06
---

# 推敲：V6.5 Slice 3 — 董事会双闸决策桌、缺料与异常恢复、阅卷溯源改稿闭环

> 立卡：2026-12-06 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — 三轮独立只读盲审（Round 1 `1a7e8071` 修毕 5 阻断 → Round 2 `623a8475` 修毕 2 项 Gate A 细项 → Round 3 `e266fb96` APPROVE 0 Blocker）
>
> **结论/去向**：note — [董事会双闸决策桌、缺料与异常恢复及阅卷溯源改稿闭环](../../../notes/implemented/feature/2026-12-06-v65-slice3-dual-gate-decision-desk-resilience-and-dossier.md)

**问题与期望结果：** 梦之队的灵魂是「保留高管分歧不抹平」与「红线把关」，但现行实现有三处核心短板：① `SignoffComposerCard` 仅有三行纯文本与二元「同意/拒绝」，无法呈现并列的高管分歧立场、无法附条件拍板、也不能最小化折叠以回看上方上下文；② 当外网受限触发 `pending-sources` 缺材料或子代理超时失败时，界面缺乏平静、可操作的业务恢复路径；③ 右栏阅卷台 `MotionDossierTab` 把 `/req` `/prd` `/delivery` 三个工程按钮并排裸露，输入栏 `MotionCommandDock` 甚至往输入框塞半截 `/req check `，且阅卷后缺少「数字溯源到高管草稿 / 一键复制纯业务摘要 / 要求修订本节」的真实老板闭环，回合尾还存在 `ui-deliverables` 与 `CompanyTurnTailCard` 双卡打架。期望在**零改 `vendor/dsh/`、零造假 RPC**前提下，以「双闸分治」架构彻底穿透决策、异常处理与阅卷改稿全闭环。

**当前情况：** 已于 2026-12-06 完成全部实施、双语与真浏览器实测、三轮独立只读盲审（APPROVE 0 Blocker）并结项归档；前置研究见 [chairman-native-company-ux](../../research/chairman-native-company-ux/README.md)（[V6.5 架构研究](../../research/chairman-native-company-ux/2026-12-06-v65-chairman-native-company-ux-architecture.md) · [7 场景交互原型](../../research/chairman-native-company-ux/prototype-chairman-ui.html)）。

**未决问题：** 无（已结项）。

**下一步：** 无（进入 Slice 4）。

---

## 范围与排除项

### 纳入本卡（Slice 3 · 双闸决策桌、异常恢复与阅卷改稿闭环）

1. **闸门 A · 分歧拍板与附条件指示（100% 复用 DSH 原生 `ctx.userQuestions`，零假 RPC）**：
   - 在 `conversation.composer` chain 注册 `priority: -1` 的 `BoardDecisionCard`，通过严格鸭子类型仅接管带公司董事会分歧结构元数据的 `PendingQuestion`（普通 `ask_user_question` 返回 `null` 100% 透传原生 `QuestionComposer`）；
   - 原位替换输入框（绝不与输入框叠罗汉），内置：① **右上角最小化折叠钮**（一键缩成单行条自由回看上方完整对话）；② **核心指标/红线对照条**（`tabular-nums`）；③ **2–3 列高管并列分歧立场**（保留反对意见不抹平）；④ **可执行备选方案 + 原生 `custom` 附条件批示输入框** + 原生「再想想（`takeTime`）」；全部结果经原生 `user-question-reply` 持久留痕，刷新/断连不丢。
2. **闸门 B · 不可逆红线双签落印（[`signoff-tool.ts`](../../../packages/company-pack/src/host/commands/signoff-tool.ts) · [`signoff.ts`](../../../packages/company-pack/src/lib/accounting/signoff.ts) · [`signoff-card.tsx`](../../../packages/company-pack/src/client/ux/signoff-card.tsx)）**：
   - 严守 `ctx.approval.request()` 二元硬审计对（`approval/asked` + `approval/decided`）与 fail-closed 不变式；
   - 向下兼容扩展 `request_signoff` 可选结构化入参（红线对照值 + 参与高管立场摘要，纯旧版 `line/summary/detail` 100% 照常工作）；
   - 升级 `SignoffComposerCard`：增补右上角最小化折叠钮、红线标尺对照与高管立场卡片；点击「退回并说明条件」时先完成 `answer('rejected')` 审计闭环，再自动恢复并聚焦主输入框预填退回缘由供一键送出。
3. **缺材料与异常态一等公民恢复**：
   - 针对外部事实缺失（`pending-sources`）与子代理异常中断，在对话流与右栏「本案现场」提供平静、结构化的业务恢复交互：明示缺失材料与受影响结论（零底层权限恐吓）、提供「附本地文件恢复测算」与「按默认保守假设先出暂定版」两条出路，以及子代理失败席位的一键「让 CEO 重派」；
   - 非公司目录/零工作区保持诚实可读降级，不静默白屏。
4. **右栏阅卷、数字溯源、改稿闭环与回合尾去重**：
   - 升级 [`company-resources.tsx`](../../../packages/company-pack/src/client/ux/company-resources.tsx) 中的 `MotionDossierTab`：① 置顶「一分钟老板摘要」；② 关键数字/附卷引用支持一键切换到对应高管草稿并高亮核对；③ 多高管草稿与终稿同屏切换；④ 老板实用动作条：**「复制业务摘要」**（去除内部编号便于外发团队）、**「要求修订」**（带当前分卷定位预填并聚焦主输入框）、**「交付前复核」**（1 颗按钮背后顺序调用既有 `makeMotionCheckRunner` 覆盖 `/req` `/prd` `/delivery` 检核并输出人话结论）、**「外部应用打开」**；⑤ 底部 `<details>` 默认折叠 `slug`/`wallClock`/`未入台账` 等技术元信息；
   - 改造 [`ambient-chrome.tsx`](../../../packages/company-pack/src/client/ux/ambient-chrome.tsx) 中的 `MotionCommandDock`：撤除往输入框塞半截 `/req check ` 的交互，改为直接触发复核或打开阅卷台；
   - 升级 [`company-turn-tail.tsx`](../../../packages/company-pack/src/client/ux/company-turn-tail.tsx)：在已有 `ui-deliverables` 卡片的回合收敛为紧贴单行里程碑胶囊（消除两张 40px 大卡垂直打架）。

### 明确排除项

- **严禁改动 `vendor/dsh/` 任何字节**；
- **严禁造自定义 Typert RPC 或用内存 Map 旁路 `approval.request()` 审计链**；
- **严禁劫持非公司 `ask_user_question` 或非 `request_signoff` 审批**（如 `bash` 审批、普通 `plan-review` 100% 透传上游）；
- 本卡不改 HQ 总部、`StrategyPanel` 与 `cultivation` Host 命令（归 Slice 4）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同：[client-ui.md](../../../docs/contracts/client-ui.md)、[host-and-lib.md](../../../docs/contracts/host-and-lib.md)；
  - `pnpm notes:for packages/company-pack/src/client/ux/signoff-card.tsx`：已核对 [`2026-11-26-dsh-native-ux-upgrade.md`](../../../notes/implemented/architecture/2026-11-26-dsh-native-ux-upgrade.md) 与 [`2026-11-28-flagship-ux-ui-dsh-showcase.md`](../../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)；
  - `notes/rejected/` 全目录（5 篇）：无冲突禁区；
  - 上游源码实证：`vendor/dsh/packages/client/ui-user-questions/src/client/index.ts` 注册 `conversation.composer` 默认 `priority: 0`、`ui-approval` 注册 `priority: 1`，`PendingQuestion` 协议原生携带 `options` + `detail` + `custom` + `takeTime`。

---

## 方案与取舍

- **双闸分治 vs 往 `request_signoff` 硬塞假 RPC 侧通道**：经第三轮源码审计证伪，DSH 无外部自定义 Typert RPC 且内存侧通道会破坏断连持久化与 `approval/decided` 审计完整性。采用「分歧选型与附条件批示走 `ctx.userQuestions`、不可逆红线落印留 `ctx.approval`」的双闸分治，100% 零造假、断电可审计、且天然复用 DSH 最小化与草稿持久基础设施。
- **合并「交付前复核」单一入口 vs 暴露 `/req` `/prd` `/delivery` 三颗工程按钮**：董事长只关心「这份交付能不能发」，不需要背诵三个内部命令分工；背后仍按序调用既有校验器，保留完整机械把关能力与逐条人话反馈。

---

## 事实与读者

- **事实（新增/修改）**：`BoardDecisionCard`（`conversation.composer` `priority: -1`）、`request_signoff` 可选红线/立场字段（向下兼容）、`SignoffComposerCard` 最小化与退回聚焦、`pending-sources` / 子代理失败恢复 UI、`MotionDossierTab` 摘要/溯源/复制/修订/合一复核、`MotionCommandDock` 直调与 `CompanyTurnTailCard` 去重收敛。
- **唯一入口**：`packages/company-pack/src/host/commands/signoff-tool.ts`、`packages/company-pack/src/lib/accounting/signoff.ts`、`packages/company-pack/src/client/ux/signoff-card.tsx`、`packages/company-pack/src/client/ux/company-resources.tsx`、`packages/company-pack/src/client/ux/company-turn-tail.tsx`。
- **读载体 / 写载体**：分歧拍板走原生 `PendingQuestion.answer(QuestionAnswer)`；红线落印走原生 `PendingApproval.answer('allowed-once' | 'rejected')`；文档与复核沿用既有 `useResource('company-motion')` 与 `makeMotionCheckRunner`。
- **环境坏法**：① 普通 `ask_user_question` 绝不能被 `BoardDecisionCard` 误匹配劫持；② 旧版仅含 `line/summary/detail` 的 `request_signoff` 调用必须无降级崩溃；③ 决策卡最小化/展开不得丢失未提交条件草稿；④ 连续审批切换 `matched.key` 必须清空旧态防串台（守住既有 `SignoffComposerCardBody` 隔离）。

---

## 抽象度

- **换公司要改吗？** → 不会（红线数值、分歧角色与方案选项全部来自运行期工具入参与 `.dsh-company/` 事实，组件零硬编码公司名/数字）。
- **换产品类型要改吗？** → 不会（合一复核按动议 `meta.md` 自动触发适用校验器）。
- **换做法要改吗？** → 不会（仅消费结构化立场与交付目录契约）。
- **只有机制本身变才改吗？** → 是。
- **第二消费者**：`BoardDecisionCard` 同样适用于 CEO、VP-Eng 或任何带多方立场冲突的决策问询场景。
- **搬家成本**：低（集中于 `src/client/ux/` 与 `src/lib/accounting/signoff.ts`）。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `git diff --name-only vendor/dsh && git -C vendor/dsh status --porcelain` | 均为空，`vendor/dsh/` 零字节改动 | 任一输出非空 |
| `pnpm vitest run tests/lib/accounting/signoff.spec.ts tests/host/commands/ tests/client/ux/` | ① `BoardDecisionCard` 仅接管公司结构化 `PendingQuestion`、支持选择+`custom` 批示+最小化收起，普通 `PendingQuestion` 与 `plan-review` 返回 `null` 100% 透传；② `request_signoff` 兼容旧版 3 字段与新版红线/立场字段，保持 `approval/asked`+`approval/decided` 与 fail-closed，「退回并说明条件」先 `rejected` 再聚焦预填；③ `MotionDossierTab` 支持摘要、附卷切换、数字溯源高亮、复制摘要、要求修订预填、合一复核与元信息折叠；④ `MotionCommandDock` 不再往输入框填半截 `/req check `；⑤ `CompanyTurnTailCard` 在含 `present` 回合不与交付卡垂直打架 | 普通提问被误劫持、旧版 `signoff` 报错、最小化丢草稿、审计链缺失或半截命令残留 |
| `node tools/dev/build-client.mjs && pnpm typecheck && pnpm lint && pnpm dup` | 构建、类型、oxlint、static-audit、jscpd 全部 exit 0 | 任一项失败 |
| `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout && node checks/lanes/ui-scene.entry.mjs --isolated --lang en` | 真 Chromium 双主题多视口下决策桌（含最小化态）、阅卷台与回合收口条零溢出、WCAG AA 达标、`en` 零中文残留、`pageerror=0` | 决策桌遮死屏幕/溢框、对比度失败或 `pageerror > 0` |
| `source tools/dev/env.sh && pnpm verify && pnpm test` | 72/72 门禁与全量 keyless 单测全绿 | 任一门禁或既有单测回归 |

---

## 落地证据

- **实施落地与验证（2026-12-06）**：
  - **改动面**：新增 [`board-decision.ts`](../../../packages/company-pack/src/lib/accounting/board-decision.ts)、[`board-decision-card.tsx`](../../../packages/company-pack/src/client/ux/board-decision-card.tsx)、[`pending-sources.ts`](../../../packages/company-pack/src/lib/presence/pending-sources.ts)；升级 [`signoff.ts`](../../../packages/company-pack/src/lib/accounting/signoff.ts)、[`signoff-tool.ts`](../../../packages/company-pack/src/host/commands/signoff-tool.ts)、[`signoff-card.tsx`](../../../packages/company-pack/src/client/ux/signoff-card.tsx)、[`register-s1-ux.ts`](../../../packages/company-pack/src/client/ux/register-s1-ux.ts)、[`session-events.ts`](../../../packages/company-pack/src/lib/presence/session-events.ts)、[`live-matter-desk.tsx`](../../../packages/company-pack/src/client/tabs/live-matter-desk.tsx)、[`company-hub-tabs.tsx`](../../../packages/company-pack/src/client/tabs/company-hub-tabs.tsx)、[`company-tab-registration.ts`](../../../packages/company-pack/src/client/tabs/company-tab-registration.ts)、[`client/index.ts`](../../../packages/company-pack/src/client/index.ts)、[`company-resources.tsx`](../../../packages/company-pack/src/client/ux/company-resources.tsx)、[`ambient-chrome.tsx`](../../../packages/company-pack/src/client/ux/ambient-chrome.tsx)、[`company-turn-tail.tsx`](../../../packages/company-pack/src/client/ux/company-turn-tail.tsx)、[`huddle-ribbon.tsx`](../../../packages/company-pack/src/client/ux/huddle-ribbon.tsx)、[`company-slot-register.ts`](../../../packages/company-pack/src/client/wiring/company-slot-register.ts)、[`locales.ts`](../../../packages/company-pack/src/client/locales.ts)、[`styles.ts`](../../../packages/company-pack/src/client/ui/styles.ts)，同步刷新 5 份无 key replay sidecar、合同文档与实施 Note。
  - **真绿验证**：`git diff --name-only vendor/dsh` & `git -C vendor/dsh status --porcelain` 均为空；`! rg -n "/req check " packages/company-pack/src/client/ux/ambient-chrome.tsx` 通过；`node tools/dev/build-client.mjs`、`pnpm typecheck`、`pnpm lint`（`company-static-audit` 0 违规、`failOpenUndefined=50 <= 52`）、`pnpm dup`（0 clones）、`pnpm verify`（72/72 ALL PASS）、`pnpm notes:audit --strict`、`pnpm test`（327/327 文件、3,399 项单测含真 `PendingQuestion` + 真 `SlotRenderer` `renderSlotChain`）、`node checks/lanes/replay.e2e.mjs`（5/5 零 diff）、`node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout` 与 `--isolated --lang en`（双主题零溢出、WCAG AA 达标、en 零中文残留、`pageerror=0`）全部通过。
  - **独立盲审**：Round 1 (`1a7e8071`) → 5 Blocker 全修 → Round 2 (`623a8475`) → 2 Gate A 细项全修 → Round 3 (`e266fb96`) **VERDICT: APPROVE (0 Blockers)**。

---

## 关闭条件

- `## 验收标准` 全绿，经 Policy §P5 无历史上下文独立只读子代理盲审 0 Blocker；
- 同步更新 `docs/contracts/client-ui.md`、`docs/contracts/host-and-lib.md`、`packages/company-pack/src/README.md`，落盘实施 Note（含 `Owns`/`Pin`）；
- 回填 `## 落地证据`、填实卡顶 `结论/去向` 链接与 `审查：` 记录，翻 `status: 已结` 并 `git mv` 归档。
