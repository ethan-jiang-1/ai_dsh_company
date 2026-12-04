---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-524：`companySessionPulse` 读取 `spawn_teammate` `tool/result` 中不存在的 `member.id`，导致活跃 teammate 在 `activeDelegations` 中归零失踪

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（pulse 成员状态对齐既有协议，回归锁于 tests/host/delegation/company-session-pulse.spec.ts）

## 症状

调用 `spawn_teammate` 期间因 `call:<callId>` 在途，`hasPendingCall()` 跳过 `team/member` 与 `subagent/catalog`；当 `spawn_teammate` 的 `tool/result` 返回后，`call:<callId>` 被清除，而 `teammateActivationMemberId` 未识别到成员 ID，导致 `activeDelegations` 立即掉回 `0`，活跃运行中的 teammate 从态势脉冲里失踪。

## 运行面

- `host` / `lib`：
  - `packages/company-pack/src/lib/presence/session-events.ts`（第 133-139 行）
  - `packages/company-pack/src/host/delegation/company-session-pulse.ts`（第 172-176、196、206-236 行）
- 上游权威：`vendor/dsh/packages/experimental/tool-agent-team/src/index.ts`（第 52-71、91-97、217 行）、`vendor/dsh/packages/experimental/agent-team/src/roster.ts`（第 260、305 行）。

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

const s = ctx.sessions.create(SessionId('lead-team'))
s.append('turn/start', { turn: 1 })
s.append('step/start', { turn: 1, step: 1 })
s.append('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'spawn_teammate', arguments: '{\"name\":\"cmo\"}' })
s.append('team/member', { version: 2, teamId: 'lead-team', member: { id: 'tm-1', name: 'cmo', description: 'CMO', provider: 'spawn', context: 'fresh', phase: 'provisioning' } })
s.append('subagent/catalog', { version: 0, childId: 'tm-1', childCreatedAt: 1000, mode: 'continuable', label: 'CMO' })
s.append('team/member', { version: 2, teamId: 'lead-team', member: { id: 'tm-1', name: 'cmo', description: 'CMO', provider: 'spawn', context: 'fresh', phase: 'active' } })
s.append('tool/result', {
  turn: 1, step: 1,
  message: { id: 'm1', role: 'tool', toolCallId: 'c1', toolName: 'spawn_teammate', isError: false, source: { kind: 'tool', callId: 'c1' }, content: [{ type: 'text', text: JSON.stringify({ member: { target: 'cmo', role: 'teammate', status: 'running', description: 'CMO', provider: 'spawn', context: 'fresh', diagnostics: [] } }) }] },
}, { surfaceOp: 'append' })
console.log(ctx.sessionProjections.snapshot(s).values[COMPANY_SESSION_PULSE_KEY])
await ctx.fiber.dispose()
"
```

实测输出：`activeDelegations: 0, delegationCount: 1`。

## 根因与证据

上游 `tool-agent-team` 的 `modelMember()` 明确剥离了 `id` 字段（`const { id: _id, name, ...details } = member; return { target: name, ...details }`），真实 `tool/result` JSON 只含 `member.target` 而无 `member.id`；`teammateActivationMemberId` 只读 `payload.member.id` 返回 `''`，且 `company-session-pulse` 此前已用 `hasPendingCall()` 丢弃了 `team/member` 与 `subagent/catalog`。

## 失败类与同类排查

- 失败类：**自定义事件解析读取上游已剥离的内部字段名**。
- 同类排查：核对 `session-events.ts` 与 `team/member`、`subagent/catalog`、`tool/result` 在脉冲投影中的协作时序。

## 修复方案与范围

- 兼容 `member.target` 或在 `spawn_teammate` 期间通过 `team/member`（`phase: 'provisioning' | 'active'`）维护活跃 teammate 集合，与 `tool/result` 稳定关联。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现回放真实 `spawn_teammate`（含 `member.target`）事件流后 `activeDelegations` 保持 `1`，直至 teammate 终态后归 `0`。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/company-session-pulse.ts`
- 红：旧版 `teammateActivationMemberId` 仅读 `member.id` 并丢失待决调用期 `team/member`；运行 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts -t BUG-524` 红
- 绿：补齐 `member.target` 映射并在激活态先登记 `member:<id>`；同一命令 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts -t BUG-524` 全绿
- 提交：commit 46bc57a1
