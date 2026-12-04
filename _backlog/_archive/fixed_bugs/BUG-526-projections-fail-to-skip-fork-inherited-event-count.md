---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-526：`companySessionPulse` 与 `delegationTerminal` 未跳过 fork 会话 `inheritedEventCount` 前缀，导致新分叉子会话永久卡死 `pendingSignoffs` / `activeDelegations`

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（抽取共享 parseInheritedEventCount 至 lib/presence/session-events.ts）

## 症状

当父会话存在在途 `ask_user_question` 或运行中 `subagent` 时通过 `subagent_fork` / `spawn_teammate({ context: 'fork' })` 分叉出子会话，子会话投影立即继承父会话的 `delegationCount`、`presentedCount`、`lastTurnEnd`，且 `pendingSignoffs` 与 `activeDelegations` 永久卡死 `> 0`（因收口事件只会发往父会话）。

## 运行面

- `host`：
  - `packages/company-pack/src/host/delegation/company-session-pulse.ts`（第 122-130 行）
  - `packages/company-pack/src/host/delegation/delegation-terminal.ts`（第 25-30 行）
- 上游权威：`vendor/dsh/packages/session/session-projection/src/index.ts`（第 214、523-532 行）、`vendor/dsh/packages/subagent/subagent/src/catalog.ts`（第 126 行）。

## 复现

```sh
npx tsx --input-type=module -e "
import { Context } from '@deepseek-ai/cordis'
import SessionService, { SessionId, SessionSeq } from './vendor/dsh/packages/core/session/src/index.ts'
import { SessionProjectionRegistry } from './vendor/dsh/packages/session/session-projection/src/index.ts'
import { registerCompanySessionPulse, COMPANY_SESSION_PULSE_KEY } from './packages/company-pack/src/host/delegation/company-session-pulse.ts'
import { registerDelegationTerminal, DELEGATION_TERMINAL_KEY } from './packages/company-pack/src/host/delegation/delegation-terminal.ts'

const ctx = new Context()
await ctx.plugin(SessionService)
await ctx.plugin(SessionProjectionRegistry)
await ctx.plugin({ name: 'p', apply(c) { registerCompanySessionPulse(c); registerDelegationTerminal(c) } })

const tr = (turn: number, step: number, id: string, callId: string, toolName: string, text: string) => ({
  turn, step, message: { id, role: 'tool', toolCallId: callId, toolName, isError: false, source: { kind: 'tool', callId }, content: [{ type: 'text', text }] },
})
const sParent = ctx.sessions.create(SessionId('parent-fork-src'))
sParent.append('turn/start', { turn: 1 })
sParent.append('step/start', { turn: 1, step: 1 })
sParent.append('tool/call', { turn: 1, step: 1, callId: 'q-1', name: 'ask_user_question', arguments: '{}' })
sParent.append('tool/result', tr(1, 1, 'mq1', 'q-1', 'ask_user_question', JSON.stringify({ pending: true })), { surfaceOp: 'append' })
sParent.append('tool/call', { turn: 1, step: 1, callId: 'sub-1', name: 'subagent', arguments: '{}' })
sParent.append('subagent/catalog', { version: 0, childId: 'c-running', childCreatedAt: 3000, mode: 'continuable', label: 'worker' })
sParent.append('tool/result', tr(1, 1, 'ms1', 'sub-1', 'subagent', 'started subagent c-running'), { surfaceOp: 'append' })
sParent.append('deliverables/presented', { slug: 'demo', files: [{ path: '.dsh-company/deliverables/demo/final.md' }] })
sParent.append('step/end', { turn: 1, step: 1 })
sParent.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

const sForked = ctx.sessions.fork(sParent, SessionSeq(sParent.seq - 1), SessionId('forked-child'))
console.log('pulse:', ctx.sessionProjections.snapshot(sForked).values[COMPANY_SESSION_PULSE_KEY])
console.log('terminal:', ctx.sessionProjections.snapshot(sForked).values[DELEGATION_TERMINAL_KEY])
await ctx.fiber.dispose()
"
```

实测输出：`pulse: { pendingSignoffs: 1, activeDelegations: 1, delegationCount: 1, presentedCount: 1, lastTurnEnd: 'completed' }`；`terminal: { lastTurnEnd: 'completed' }`。

## 根因与证据

`SessionProjectionRegistry` 在 `init(header, inheritedEventCount)` 中传入 fork 继承前缀长度，并从 `seq: 0` 起向 `apply(state, event)` 回放全部事件。上游原生投影均显式忽略 `event.seq < state.inheritedEventCount`，而公司两项投影均未保存/跳过 `inheritedEventCount`。

## 失败类与同类排查

- 失败类：**Session 投影未按 `inheritedEventCount` 隔离 fork 继承前缀**。
- 同类排查：`company-session-pulse.ts` 与 `delegation-terminal.ts` 是全部公司侧 `sessionProjections` 注册点。

## 修复方案与范围

- 在 `init(_header, inheritedEventCount)` 记录 `inheritedEventCount`，在 `apply()` 开头跳过 `event.seq < state.inheritedEventCount` 的继承前缀事件。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现中 `sForked` 的 `pulse` 计数全 `0`、`lastTurnEnd` 为 `undefined`，`delegationTerminal.lastTurnEnd` 为 `undefined`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/session-events.ts`、`packages/company-pack/src/host/delegation/company-session-pulse.ts`、`packages/company-pack/src/host/delegation/delegation-terminal.ts`
- 红：fork 子会话未跳过 `seq < inheritedEventCount` 前缀导致继承父会话历史状态卡死；运行 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts tests/host/delegation/delegation-terminal.spec.ts -t BUG-526` 红
- 绿：抽取 `parseInheritedEventCount` 并在两处投影统一跳过 `seq < inheritedEventCount` 事件；同一命令 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts tests/host/delegation/delegation-terminal.spec.ts -t BUG-526` 全绿
- 提交：commit 46bc57a1
