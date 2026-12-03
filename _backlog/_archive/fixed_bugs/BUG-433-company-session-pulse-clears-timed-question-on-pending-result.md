---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-433：`companySessionPulse` 在 120s 定时 `ask_user_question` 超时 `tool/result(pending: true)` 时提前清零 `pendingSignoffs`

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：Note notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md

## 症状

全部 6 个公司角色 preset 均以 `mode: timed`（`timeout: 120`）挂载 `tool-ask-user`。当用户 120 秒内未作答、DSH 发射超时中间结果 `tool/result({ pending: true, callId })` 时，`companySessionPulse` 立刻移除 `q:${callId}` 使 `pendingSignoffs` 归零；随后用户真正回答触发 `user/message(user-question-reply)` 时，因 ID 已被提前删除，`companySessionPulse` 不再递增 `revision`，导致依赖 `revision` 驱动刷新的跨会话待办与 HQ 漏刷。

## 运行面

`host`（`packages/company-pack/src/host/delegation/company-session-pulse.ts`）。

## 复现

```sh
node --input-type=module -e "
import { companySessionPulseDefinition } from './packages/company-pack/src/host/delegation/company-session-pulse.ts'
let s = companySessionPulseDefinition.init()
s = companySessionPulseDefinition.apply(s, { type: 'tool/call', data: { callId: 'q1', name: 'ask_user_question' } })
s = companySessionPulseDefinition.apply(s, { type: 'tool/result', data: { message: { toolCallId: 'q1', content: [{ type: 'text', text: JSON.stringify({ pending: true, callId: 'q1' }) }] } } })
console.log('after timed pending tool/result:', companySessionPulseDefinition.wire.view(s))
const revBeforeReply = companySessionPulseDefinition.wire.view(s).revision
s = companySessionPulseDefinition.apply(s, { type: 'user/message', data: { source: { kind: 'user-question-reply', callId: 'q1', outcome: 'answered' } } })
console.log('revision bumped on late reply:', companySessionPulseDefinition.wire.view(s).revision > revBeforeReply)
"
```

预期超时后 `pendingSignoffs === 1` 且晚答后 `revision` 递增、`pendingSignoffs === 0`；实际超时后即变为 `0`，晚答时 `revision` 不递增。

## 根因与证据

1. `packages/company-pack/src/host/delegation/company-session-pulse.ts:158-172` 在 `case 'tool/result'` 无条件删除 `q:${callId}`，未检查 `content` 中的 `{ pending: true }` 或 `error?.code === 'TOOL_OUTCOME_UNKNOWN'`。
2. `packages/company-pack/src/host/delegation/company-session-pulse.ts:192-202` 在 `user-question-reply` 到达时若 `q:${replyCallId}` 已不存在即原样返回 `state`，跳过 `revision` 递增。
3. 核对 `vendor/dsh/packages/interaction/tool-ask-user/src/timed.ts:197-198` 与 `vendor/dsh/packages/interaction/user-questions/src/projection.ts:260-271`：上游明确通过 `isPendingResult(content) || error?.code === TOOL_OUTCOME_UNKNOWN` 保持定时问询处于 `continued` 活跃态，直到 `user-question-reply` 才结案。
4. 全部 6 个角色 preset（`presets/ceo/agent.cordis.yml:136-137` 等）均启用了 `mode: timed`。

## 失败类与同类排查

- 失败类：**上游工具 timed 模式语义遗漏**。
- 同类排查：`packages/company-pack/src/lib/presence/attention.ts` 同类问题已记于 `BUG-432`。

## 修复方案与范围

- 扩展 `PulseEventLike` 读取 `message.content` 与 `error?.code`，在 `tool/result` 命中 `{ pending: true }` 或 `TOOL_OUTCOME_UNKNOWN` 时保留 `q:${callId}` 不提前移除；
- 在 `tests/host/delegation/company-session-pulse.spec.ts` 补齐 `tool/call → tool/result(pending: true) → user/message(user-question-reply)` 三步真路径断言。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现命令在 `pending: true` 后保持 `pendingSignoffs === 1`，收到 `user-question-reply` 后 `pendingSignoffs === 0` 且 `revision` 递增；
- `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/company-session-pulse.ts`
- 红：若 `tool/result` 无视 `isPendingQuestionResult` 清掉 `q:*` 且 `turn/end` 不递增 `revision`，运行 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 中 `BUG-433` 用例红
- 绿：识别 `pending: true` / `TOOL_OUTCOME_UNKNOWN` 保留 `q:*` 并对状态变更递增 `revision` 后，同一命令 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 全绿
- 提交：commit 690ef1c1
