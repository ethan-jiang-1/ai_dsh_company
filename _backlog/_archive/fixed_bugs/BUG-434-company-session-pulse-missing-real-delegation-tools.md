---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-434：`companySessionPulse` 委派工具白名单漏掉 7 个真实委派工具并混入 3 个幽灵名

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：Note notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md

## 症状

当 CEO 使用 `subagent_research` 派发调研，或 VP-Eng / CMO / CFO / COO / VP-Sales 在直聊或团队中使用 `subagent`、`subagent_fork`、`subagent_retry`、`workflow`、`quality_loop_produce`、`quality_loop_verify` 委派执行时，`companySessionPulse.delegationCount` 恒为 `0`。客户端 `deriveCompanySessionStage()` 持续返回 `'normal'`，导致这些真实委派会话：
- 侧栏不亮「正式推进中」信号；
- 总部 HQ「正在推进与近期成品」将其误作日常对话收起；
- 输入框不显「交付前检查」与自动模式策略入口；
- 普通 CEO 调研会话的悬停卡与 `...` 菜单保持静默。

## 运行面

`host`（`packages/company-pack/src/host/delegation/company-session-pulse.ts`）。

## 复现

```sh
node --input-type=module -e "
import { companySessionPulseDefinition } from './packages/company-pack/src/host/delegation/company-session-pulse.ts'
for (const name of ['subagent_research', 'subagent', 'subagent_fork', 'subagent_retry', 'workflow', 'quality_loop_produce', 'quality_loop_verify']) {
  const s = companySessionPulseDefinition.apply(companySessionPulseDefinition.init(), { type: 'tool/call', data: { callId: 'c1', name } })
  console.log(name, '=> delegationCount:', companySessionPulseDefinition.wire.view(s).delegationCount)
}
"
```

实际 7 个工具全部输出 `delegationCount: 0`。

## 根因与证据

1. `packages/company-pack/src/host/delegation/company-session-pulse.ts:34-44` 的 `DELEGATION_SPAWN_TOOLS` 仅列举 `spawn_teammate`、`invoke_subagent`、`Agent`、`agent` 与 `DELEGATION_TOOL_KEYS`（`vp_eng`/`vp_sales`/`vp_cmo`/`coo`/`cfo`）。
2. 逐份核对 `packages/company-pack/presets/*/agent.cordis.yml` 与 `src/host/delegation/subagent-retry.ts:127`：真实挂载的 7 个委派工具均缺失，而 `'invoke_subagent'`、`'Agent'`、`'agent'` 在本仓与 `vendor/dsh/` 均不存在。
3. `vendor/dsh/packages/core/session/src/known-event-types.ts`（第 62/66/73-74 行）已提供与工具名解耦的原生事件 `subagent/catalog`、`team/member`、`tool-workflow/run-start`。

## 失败类与同类排查

- 失败类：**手抄工具名白名单漂移**（违反「不留影子契约」原则）。
- 同类排查：`packages/company-pack/src/client/ux/company-turn-tail.tsx` 亦应核对所消费的委派工具集合是否与真实 preset 挂载面一致。

## 修复方案与范围

- 优先改为订阅 DSH 原生结构化事件（`subagent/catalog`、`team/member`、`tool-workflow/run-start`）或从统一事实源派生全部真实委派工具名，删去 3 个幽灵工具名；
- 在 `tests/host/delegation/company-session-pulse.spec.ts` 用真实 preset 声明自动对账，杜绝新增委派工具再次漏记。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述 7 个真实委派工具/事件全部使 `delegationCount >= 1` 且无幽灵名残留；
- `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/session-events.ts`
- 红：若 `COMPANY_DELEGATION_SPAWN_TOOLS` 回退旧版漏掉 `vp_eng`/`coo` 等 7 个真实工具并保留 3 个幽灵名，运行 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 中 `BUG-434` 用例红
- 绿：对齐 11 类真实委派工具与 `company-turn-tail` 同源集合后，同一命令 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 全绿
- 提交：commit 690ef1c1
