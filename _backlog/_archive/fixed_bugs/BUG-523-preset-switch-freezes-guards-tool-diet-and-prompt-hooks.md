---
status: 已修
severity: P0
opened: 2026-12-05
---

# BUG-523：空会话实时切换 preset（`agentPresets.select` / `recompose`）导致 `compliance-guards`、`tool-diet`、`team-seat-guard` 与提示/委派工具冻结在创建期预设

> 严重级别：P0（阻断）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：[Note](../../../notes/implemented/architecture/2026-12-05-inject-each-agent-live-recompose.md)（commit 46bc57a1）

## 症状

1. 默认新空白会话以 `ceo` 创建（`packages/company-pack/cordis.patch.yml:56`）。用户在 UI 切换成其他角色/support preset 后：
   - `ceo` → `cmo`/`vp-eng`/`worker`：`compliance-guards` 仍按 `ceo` 放行，非 CEO 角色可直接写 `.dsh-company/deliverables/<slug>/final.md` 并代笔任意角色 `drafts/<role>.md`；`worker` / `quality-loop-*` 仍保留 `present`、`request_signoff`、`cultivation_propose`、`quality_loop_verdict_hash`、`session_event_*`，且 `team-seat-guard` 失效（可执行 `spawn_teammate`）；`vp-eng` 调 `spawn_teammate({ name: 'backend-1' })` 反被 CEO 编制红线误拦截（`Out-of-roster spawn blocked`），且缺失 `subagent_retry`、`workflow_runs` 与工作流契约。
   - `worker` → `ceo`：CEO 被 `SUPPORT_DENY` 永久剥夺 `present` 工具，且被 `compliance-guards` / `team-seat-guard` 拦截写入 `final.md` 与拉人。

## 运行面

- `host`：
  - `packages/company-pack/src/host/run-bundle/for-each-agent.ts`（第 69-105 行）
  - `packages/company-pack/src/host/delegation/compliance-guards.ts`（第 270-303 行）
  - `packages/company-pack/src/host/delegation/tool-diet.ts`（第 104-130 行）
  - `packages/company-pack/src/host/delegation/team-seat-guard.ts`（第 49-67 行）
  - `packages/company-pack/src/host/delegation/subagent-retry.ts`（第 118-122、342-345 行）
  - `packages/company-pack/src/host/delegation/delegation-control.ts`（第 476 行）
  - `packages/company-pack/src/host/delegation/workflow-runs.ts`（第 237-245 行）
  - `packages/company-pack/src/host/prompt/delegation-contracts.ts`（第 141-188 行）
  - `packages/company-pack/src/host/prompt/contracts.ts`（第 73-82 行）
  - `packages/company-pack/src/host/prompt/handbook.ts`（第 108-112 行）
  - `packages/company-pack/src/host/prompt/language-policy.ts`（第 53-62 行）
- 上游权威：`vendor/dsh/packages/preset/agent-preset-registry/src/index.ts`（第 334-367 行）、`vendor/dsh/packages/subagent/tool-subagent/src/index.ts`（第 500-503 行）。

## 复现

```sh
npx tsx --input-type=module -e "
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Group from '@deepseek-ai/cordis-plugin-group'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime, { defineTool } from '@deepseek-ai/dsh-tools'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import AgentPresets from './vendor/dsh/packages/preset/agent-preset-registry/src/index.ts'
import { registerComplianceGuards } from './packages/company-pack/src/host/delegation/compliance-guards.ts'
import { registerRoleToolDiet } from './packages/company-pack/src/host/delegation/tool-diet.ts'
import { registerTeamSeatGuard } from './packages/company-pack/src/host/delegation/team-seat-guard.ts'

const ctx = new Context()
ctx.baseUrl = import.meta.url
await ctx.plugin(Loader)
ctx.loader.builtins.group = Group
await ctx.plugin(LlmRuntime)
await ctx.plugin(SessionStore)
await ctx.plugin(SessionProjectionRegistry)
await ctx.plugin(SystemPrompt, { personaPrefix: '' })
await ctx.plugin(ToolRuntime)
await ctx.plugin(AgentRegistry)
await ctx.plugin(AgentLoop, { agents: [] })
await ctx.plugin(AgentPresets, { default: 'ceo' })
const textOut = { schema: { type: 'string' as const }, render: (_a: unknown, v: unknown) => [{ type: 'text' as const, text: String(v) }] }
ctx.tools.register(defineTool({ name: 'write', parameters: { file_path: { type: 'string', required: true }, content: { type: 'string', required: true } }, output: textOut, execute: async () => 'ok' }))
ctx.tools.register(defineTool({ name: 'present', parameters: {}, output: textOut, execute: async () => 'ok' }))
ctx.tools.register(defineTool({ name: 'spawn_teammate', parameters: { name: { type: 'string', required: true } }, output: textOut, execute: async () => 'ok' }))
for (const id of ['ceo', 'cmo', 'vp-eng', 'worker']) await ctx.agentPresets.register({ id, plugins: [] })
registerComplianceGuards(ctx); registerRoleToolDiet(ctx); registerTeamSeatGuard(ctx)

const h1 = await ctx.agents.create({ sessionId: SessionId('s1'), meta: { cwd: '/tmp/ws', agentPreset: 'ceo' }, setup: async a => { await ctx.agentPresets.mount(a, 'ceo') } })
await ctx.agentPresets.select(h1.agent, 'cmo')
console.log('CMO final.md:', await ctx.tools.execute({ name: 'write', callId: 'c1', arguments: { file_path: '.dsh-company/deliverables/s1/final.md', content: 'x' }, agent: h1.agent, signal: new AbortController().signal }))

const h2 = await ctx.agents.create({ sessionId: SessionId('s2'), meta: { cwd: '/tmp/ws', agentPreset: 'ceo' }, setup: async a => { await ctx.agentPresets.mount(a, 'ceo') } })
await ctx.agentPresets.select(h2.agent, 'worker')
console.log('worker schemas:', ctx.tools.schemas(h2.agent).map(s => s.name))
console.log('worker spawn_teammate(cmo):', await ctx.tools.execute({ name: 'spawn_teammate', callId: 'c2', arguments: { name: 'cmo' }, agent: h2.agent, signal: new AbortController().signal }))
await ctx.fiber.dispose()
"
```

## 根因与证据

1. 上游 `agentPresets.select(agent, id)` 调用 `recompose(agent.ctx, id)`，仅重绑 scope parent 并触发 "tools/change"，**不触发** `agent/disposed` / `agent/created`。
2. `injectEachAgent` 只监听 `agent/created` / `agent/disposed`；各守卫/工具裁剪/提示模块在 `agent/created` 回调里一次性读取 `composedPresetOf(agent.ctx)` 并将其闭包冻结（`71f8ed42` 修了 `workingDirectory` 实时读取，未修 `preset`）。

## 失败类与同类排查

- 失败类：**DSH `recompose`（"tools/change"）生命周期未重算创建期闭包状态**。
- 同类排查：全部消费 `injectEachAgent` 或 `agent/created` 读 `composedPresetOf` 的 10 处宿主模块均受影响。

## 修复方案与范围

- `injectEachAgent` 监听 "tools/change" / `agent-preset/selected` 并在目标 agent preset 变更时重新挂载 per-agent 作用域，或各守卫/工具裁剪/提示改在执行/装配时动态读取实时 `composedPresetOf(agent.ctx)`。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现中 `ceo → cmo` 写 `final.md` 报错拦截、`ceo → worker` 裁剪 `present` 且拦截 `spawn_teammate`、`worker → ceo` 恢复 `present` 与写 `final.md`、`ceo → vp-eng` 放行工程编制 `backend-1` 并解锁 `subagent_retry` / `workflow_runs`。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/for-each-agent.ts`、`packages/company-pack/src/host/delegation/compliance-guards.ts`、`packages/company-pack/src/host/delegation/team-seat-guard.ts`
- 红：旧版 `forEachAgentSession` 未监听 `tools/change`，`agentPresets.recompose` 后守卫与工具集冻结在创建期预设；运行 `npx vitest run tests/host/run-bundle/for-each-agent.spec.ts -t BUG-523` 红
- 绿：重接 `tools/change` 按目标 preset 变化重建 fiber 并将工具/seat 守卫改为实时读取当前预设；同一命令 `npx vitest run tests/host/run-bundle/for-each-agent.spec.ts -t BUG-523` 全绿
- 提交：commit 46bc57a1
