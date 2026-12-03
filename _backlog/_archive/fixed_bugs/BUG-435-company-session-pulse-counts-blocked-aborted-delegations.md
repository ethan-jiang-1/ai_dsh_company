---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-435：被合规守卫拦截或取消的委派 `tool/call` 仍永久递增 `delegationCount`

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：Note notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md

## 症状

当 CEO 或高管发出委派工具调用（如越编 `spawn_teammate` 被 `compliance-guards.ts` 拒绝，或用户在工具派发前中断本轮产生 `TOOL_ABORTED_BEFORE_DISPATCH`），该委派从未实际执行，但 `companySessionPulse.delegationCount` 已被永久置为 `1`。会话随后被永久锁死在 `initiative` 态，侧栏悬停虚报「已协作 1 次」，总部 HQ 也将其误列为「正式推进中」。

## 运行面

`host`（`packages/company-pack/src/host/delegation/company-session-pulse.ts`）。

## 复现

```sh
node --input-type=module -e "
import { companySessionPulseDefinition } from './packages/company-pack/src/host/delegation/company-session-pulse.ts'
let s = companySessionPulseDefinition.init()
s = companySessionPulseDefinition.apply(s, { type: 'tool/call', data: { callId: 'd1', name: 'spawn_teammate' } })
s = companySessionPulseDefinition.apply(s, { type: 'tool/result', data: { message: { toolCallId: 'd1', isError: true } } })
console.log(companySessionPulseDefinition.wire.view(s))
"
```

预期失败/被拦调用不计入成功委派（`delegationCount === 0`）；实际输出 `delegationCount: 1`。

## 根因与证据

1. `packages/company-pack/src/host/delegation/company-session-pulse.ts:147-155` 在收到 `tool/call` 时立即递增 `delegationCount`；`158-172` 处理 `tool/result` 时忽略了 `event.data?.message?.isError`（尽管类型声明第 81 行已含 `isError`）。
2. 核对 `vendor/dsh/packages/core/agent-loop/src/tool-calls.ts:168-170, 250-260`：DSH 在进入 `prepare()`（执行 `compliance-guards.ts:215-233` 与 `team-seat-guard.ts:55-66` 拦截）之前即先写 `tool/call`，被拦或取消时随后追加 `tool/result(isError: true)`。

## 失败类与同类排查

- 失败类：**在工具 pre-execute 前过早记账单调计数**。
- 同类排查：对照 `company-turn-tail.tsx` 已在 BUG-417 跳过 `isError === true`；`company-session-pulse.ts` 未同步该守卫。

## 修复方案与范围

- 仅在委派调用真正生效时递增 `delegationCount`（收到非错误 `tool/result` 或实际派发事件 `subagent/catalog` / `team/member` / `tool-workflow/run-start`），或对 `tool/result(isError: true)` 回滚对应 `callId` 的预计数；
- 补充被拦截/取消委派 `delegationCount === 0` 的单测。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现命令输出 `delegationCount: 0`；成功委派（`isError: false`）仍正常单调累计且结束后不归零。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/company-session-pulse.ts`
- 红：若在 `tool/call` 阶段直接递增 `delegationCount`（不校验 `tool/result` `isError`），运行 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 中 `BUG-435` 用例红
- 绿：改为延迟至 `isError !== true` 的 `tool/result` 或原生派发事件后再递增，同一命令 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 全绿
- 提交：commit 690ef1c1
