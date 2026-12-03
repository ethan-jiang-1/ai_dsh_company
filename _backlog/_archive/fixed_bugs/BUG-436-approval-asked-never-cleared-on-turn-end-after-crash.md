---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-436：`companySessionPulse` 与 `pendingApprovals` 未在 `turn/end` 清算 `approval/asked`，中断后永久卡死

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：Note notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md

## 症状

当会话在等待审批（`approval/asked`，例如 `request_signoff`）期间发生宿主崩溃、强杀或中断，DSH 恢复机制会补齐 `tool/result(TOOL_OUTCOME_UNKNOWN)` 与 `turn/end(interrupted)`，永远不会再产生 `approval/decided`。此时 `companySessionPulse.pendingSignoffs` 与 `pendingApprovals()` 永久保留该幽灵审批 `> 0`，导致会话被永久锁死在待拍板/推进态，无法消除。

## 运行面

`host`（`packages/company-pack/src/host/delegation/company-session-pulse.ts`）与 `client/lib`（`packages/company-pack/src/lib/presence/attention.ts`）。

## 复现

```sh
node --input-type=module -e "
import { companySessionPulseDefinition } from './packages/company-pack/src/host/delegation/company-session-pulse.ts'
import { pendingApprovals } from './packages/company-pack/src/lib/presence/attention.ts'
const evs = [
  { type: 'approval/asked', data: { id: 'apr-1', toolName: 'request_signoff', reason: 'budget' } },
  { type: 'turn/end', data: { reason: { kind: 'interrupted' } } },
]
let s = companySessionPulseDefinition.init()
for (const e of evs) s = companySessionPulseDefinition.apply(s, e)
console.log('pulse.pendingSignoffs:', companySessionPulseDefinition.wire.view(s).pendingSignoffs)
console.log('pendingApprovals:', pendingApprovals(evs, 's1').length)
"
```

预期 `turn/end` 后两者均为 `0`；实际两者均输出 `1`。

## 根因与证据

1. `packages/company-pack/src/host/delegation/company-session-pulse.ts:173-191, 209-216` 在 `turn/end` 仅记录 `lastTurnEnd`，未清理 `apr:*` 条目。
2. `packages/company-pack/src/lib/presence/attention.ts:231-256` `pendingApprovals` 仅按 `approval/decided` 消账，未在 `turn/end` 结算回合内审批。
3. 核对 `vendor/dsh/packages/interaction/user-approval/src/index.ts:78-83, 215-234` 与 `vendor/dsh/packages/core/session/src/repair.ts:53-98, 157-197`：DSH 审批严格限定在单轮 turn 内（`turn/end` 后绝不会再触发 `approval/decided`），且崩溃恢复 `interruptedTurnClosers` 只补 `tool/result(TOOL_OUTCOME_UNKNOWN)` + `step/end` + `turn/end(interrupted)`。

## 失败类与同类排查

- 失败类：**回合级交互事件缺少崩溃/中止终态收口**。
- 同类排查：与 `ask_user_question`（timed 模式可跨 `turn/end` 存活为 `continued`，见 `BUG-433`）区分，仅清理 `apr:*` 审批项，不得误清 `q:*` 定时问询。

## 修复方案与范围

- `companySessionPulse` 在 `case 'turn/end'` 清除 `pendingSignoffIds` 中所有 `apr:` 前缀项并递增 `revision`（若有变动）；
- `pendingApprovals` 在遇到 `turn/end` 时清空当轮未决审批集合；
- 补充中断恢复回归单测。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现命令输出 `pulse.pendingSignoffs: 0` 与 `pendingApprovals: 0`；
- 定时 `ask_user_question` 跨 `turn/end` 不受误清。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/attention.ts`
- 红：若 `pendingApprovals`（及 `companySessionPulse`）在 `turn/end` 不清算未决 `apr:*` 审批，运行 `npx vitest run tests/client/wiring/attention.spec.ts` 中 `BUG-436` 用例红
- 绿：`turn/end` 清算当轮未决审批并保留跨回合 `q:*` 后，同一命令 `npx vitest run tests/client/wiring/attention.spec.ts` 全绿
- 提交：commit 690ef1c1
