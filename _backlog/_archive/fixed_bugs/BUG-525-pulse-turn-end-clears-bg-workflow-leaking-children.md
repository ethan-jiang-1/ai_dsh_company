---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-525：`companySessionPulse` 在 `turn/end` 清空 `wf:*`，导致后台 `workflow` 的 worker 永久泄漏 `child:*` 并虚增 `delegationCount`

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（后台 workflow 生命周期对齐既有 pulse 状态机，回归锁于 tests/host/delegation/company-session-pulse.spec.ts）

## 症状

`vp-eng` 启动 `workflow({ run_in_background: true })` 后，父会话 `turn/end` 一到来，`activeDelegations` 提前掉 `0`；随后后台 workflow 的每个 worker 触发 `subagent/catalog` 都会被记入 `child:<id>` 且递增 `delegationCount`。即使所有 worker 结束且 `tool-workflow/run-end` 触发，`activeDelegations` 仍永久大于 `0` 并虚增 `delegationCount`。

## 运行面

- `host`：`packages/company-pack/src/host/delegation/company-session-pulse.ts`（第 193-204、307-318 行，`d24c23fb` 回归）
- 上游权威：`vendor/dsh/packages/workflow/tool-workflow/src/index.ts`（第 263-315 行）、`vendor/dsh/packages/workflow/workflow-ptc/src/host.ts`（第 203-206 行）、`vendor/dsh/packages/subagent/subagent/src/manager.ts`（第 1188 行）。

## 复现

```sh
npx tsx --input-type=module -e "
import { Context } from '@deepseek-ai/cordis'
import SessionService, { SessionId } from './vendor/dsh/packages/core/session/src/index.ts'
import { SessionProjectionRegistry } from './vendor/dsh/packages/session/session-projection/src/index.ts'
import { registerCompanySessionPulse, COMPANY_SESSION_PULSE_KEY } from './packages/company-pack/src/host/delegation/company-session-pulse.ts'

const ctx = new Context()
await ctx.plugin(SessionService)
await ctx.plugin(SessionProjectionRegistry)
await ctx.plugin({ name: 'p', apply(c) { registerCompanySessionPulse(c) } })

const s = ctx.sessions.create(SessionId('vpeng-wf'))
s.append('turn/start', { turn: 1 })
s.append('step/start', { turn: 1, step: 1 })
s.append('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'workflow', arguments: '{\"run_in_background\":true}' })
s.append('tool-workflow/run-start', { runId: 'wf-1', name: 'audit' })
s.append('tool/result', { turn: 1, step: 1, message: { id: 'm1', role: 'tool', toolCallId: 'c1', toolName: 'workflow', isError: false, source: { kind: 'tool', callId: 'c1' }, content: [{ type: 'text', text: 'workflow \"audit\" started in the background as job job-1.' }] } }, { surfaceOp: 'append' })
s.append('step/end', { turn: 1, step: 1 })
s.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
s.append('tool-workflow/agent-start', { runId: 'wf-1', seq: 1, label: 'w1', childId: 'wf-c1' })
s.append('subagent/catalog', { version: 0, childId: 'wf-c1', childCreatedAt: 2000, mode: 'continuable', label: 'w1' })
s.append('tool-workflow/agent-start', { runId: 'wf-1', seq: 2, label: 'w2', childId: 'wf-c2' })
s.append('subagent/catalog', { version: 0, childId: 'wf-c2', childCreatedAt: 2001, mode: 'continuable', label: 'w2' })
s.append('tool-workflow/agent-end', { runId: 'wf-1', seq: 1, outcome: 'completed' })
s.append('tool-workflow/agent-end', { runId: 'wf-1', seq: 2, outcome: 'completed' })
s.append('tool-workflow/run-end', { runId: 'wf-1', stopReason: 'completed' })
console.log('after run-end:', ctx.sessionProjections.snapshot(s).values[COMPANY_SESSION_PULSE_KEY])
await ctx.fiber.dispose()
"
```

实测输出：`after run-end: { ..., activeDelegations: 2, delegationCount: 3 }`。

## 根因与证据

1. 提交 `d24c23fb` 在 `case 'turn/end'` 中清除了全部 `wf:*` 条目；但后台 `workflow` 的 `run-start` → `run-end` 跨父回合运行，之后 `hasActiveWorkflow()` 已为 `false`，导致 workflow worker 产生的 `subagent/catalog` 全部落入 `child:*`。
2. `workflow-ptc` 以 `delivery: 'caller'` 启动 worker，上游 `notifySettlement` 不会向父会话发送 `subagent-settled` 消息，导致这些 `child:*` 永不被清除。

## 失败类与同类排查

- 失败类：**后台异步作业跨 `turn/end` 存活而状态投影按单回合清零**。
- 同类排查：区分孤儿 `wf:*`（未成 `run-end` 且中断）与后台运行态 `wf:*`，或结合 `tool-workflow/agent-start` 中的 `childId` 过滤 workflow worker 的 `subagent/catalog`。

## 修复方案与范围

- 记录 `tool-workflow/agent-start` 的 `childId`（由 `tool-workflow/agent-end` / `run-end` 清理）并正确区分后台 `wf:*` 与崩溃孤儿 `wf:*`，不再因 `turn/end` 放行后台 worker `child:*`。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现中，`turn/end` 后 `activeDelegations` 保持 `1`，`run-end` 后 `activeDelegations === 0` 且 `delegationCount === 1`。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/company-session-pulse.ts`
- 红：旧版 `turn/end` 清空全部 `wf:*` 导致后台 workflow 的子代理漏入 `child:*` 且虚增 `delegationCount`；运行 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts -t BUG-525` 红
- 绿：区分 `bgwf:*` 键控并记 `workflowChildren` 在 `run-end` 统一收口；同一命令 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts -t BUG-525` 全绿
- 提交：commit 46bc57a1
