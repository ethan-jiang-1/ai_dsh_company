---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-856：`BUG-823` 幻影字段——`duty-agent.ts` 读取不存在的 `message.toolName` 致 `ask_user_question` 过滤成死代码

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
在真实 DSH v4 事件契约中，`ToolResultMessage` 不包含 `toolName` 字段（工具名只在对应的 `tool/call` 事件 `event.data.name` 上）。`duty-agent.ts` 的 `mapDutySessionEvent` 却读取 `event.data.message?.toolName`，恒为 `undefined`，导致 `DutyConsultTracker` 中 `BUG-823` 新增的 `toolName === 'ask_user_question'` 守卫恒为真（死代码）。当任意非提问工具（如 `read`/`grep`/`write`）发生 `TOOL_OUTCOME_UNKNOWN` 或返回含 `"pending": true` 的 JSON 文本时，会被误判为挂起中的 owner 提问，产生虚假 `needsOwner: true` 并永久泄漏 `watchOwnerAnswer` 会话监听器。

## 运行面
`host` / `lib`（`packages/company-pack/src/host/company-node/duty-agent.ts`、`packages/company-pack/src/lib/company/duty-consult.ts`）。

## 复现
将真实 DSH v4 的 `read` 工具 `TOOL_OUTCOME_UNKNOWN` 结果事件传入 `mapDutySessionEvent` 与 `DutyConsultTracker`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mapDutySessionEvent } from './packages/company-pack/src/host/company-node/duty-agent.ts'
import { DutyConsultTracker } from './packages/company-pack/src/lib/company/duty-consult.ts'
const mappedToolRes = mapDutySessionEvent({
  type: 'tool/result',
  data: { turn: 1, step: 1, error: { name: 'ToolOutcomeUnknownError', code: 'TOOL_OUTCOME_UNKNOWN' }, message: { id: 'm1', role: 'tool', toolCallId: 'read-call-1', source: { kind: 'tool', callId: 'read-call-1' }, content: [{ type: 'text', text: 'interrupted' }] } },
})
const tracker = new DutyConsultTracker()
tracker.observe({ type: 'turn/start', turn: 1 })
if (mappedToolRes) tracker.observe(mappedToolRes)
console.log({ mappedToolRes, pending: [...tracker.pendingOwnerQuestions] })
EOF
```
实跑结果：`mappedToolRes: { type: 'tool/result', callId: 'read-call-1', pending: true, turn: 1 }`（无 `toolName`），`pending: ['read-call-1']`。

## 根因与证据
- `packages/company-pack/src/host/company-node/duty-agent.ts:232-246`：读 `dataRec.message?.toolName`，且忽略了 `tool/call` 事件里的真实 `event.data.name`。
- `packages/company-pack/src/lib/company/duty-consult.ts:69-79`：`(event.toolName !== undefined ? event.toolName === 'ask_user_question' : true)` 在 `toolName === undefined` 时放行所有工具。
- `vendor/dsh/packages/llm/llm/src/message.ts:198-205` 与 `vendor/dsh/packages/core/session/src/types.ts:361-385`：真实 `ToolResultMessage` 仅含 `{ id, role: 'tool', content, source: { kind: 'tool', callId }, toolCallId, isError? }`，无 `toolName` 字段。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（DSH 事件契约 Producer-Consumer 漂移）与 `#2`（监听器泄漏）。
- 同类排查：直接源自 `BUG-823`（`9bd4117a`）手写假事件单测未对齐 `vendor/dsh` 真实 `ToolResultMessage` 类型。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：在 `mapDutySessionEvent` / `DutyConsultTracker` 中记录 `tool/call` 的 `callId -> name` 映射，在 `tool/result` 时按 `callId` 查真实工具名，且仅当工具名**明确等于** `'ask_user_question'`（不再 `undefined => true`）才入 `pendingOwnerQuestions`；用真实 `vendor/dsh` `ToolResultMessage` 形状写单测。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（误报虚假待办并泄漏监听器）。

## 已修判定
- `read`/`grep`/`write` 等非 `ask_user_question` 工具触发 `TOOL_OUTCOME_UNKNOWN` 或含 `"pending": true` 文本时，`tracker.pendingOwnerQuestions` 为空；
- 真正的 `ask_user_question` 挂起结果仍准确进入 `pendingOwnerQuestions`。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/duty-agent.ts`、`packages/company-pack/src/lib/company/duty-consult.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/company-node/duty-agent.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/company-node/duty-agent.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
