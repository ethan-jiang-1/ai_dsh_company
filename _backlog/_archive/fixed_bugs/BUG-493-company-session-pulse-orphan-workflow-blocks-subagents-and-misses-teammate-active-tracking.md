---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-493：`company-session-pulse` 孤儿后台 `wf:*` 永久锁死子代理跟踪且 `spawn_teammate` 结束后即丢失活跃计数

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit d24c23fb

## 症状

[company-session-pulse.ts](../../../packages/company-pack/src/host/delegation/company-session-pulse.ts#L164-L289) 的会话脉搏归约存在两处活动委派计数与阻塞失真：
1. 若后台工作流触发 `tool-workflow/run-start`（写入 `wf:<runId>`）后因进程崩溃或重启未能收到对应的 `tool-workflow/run-end`，`turn/end` 仅清 `call:*` 而保留 `wf:*`，导致 `activeDelegations` 永久 `>= 1`；更严重的是 `hasActiveWorkflow`（第 114-116、190 行）会因此永久为 `true`，屏蔽后续所有独立 `subagent/catalog` 的运行态同步。
2. `spawn_teammate` 的 `tool/result` 返回 JSON（`{member:{id,...}}`）而非 `started subagent <id>`（第 168 行 `subagentActivationChildId` 不匹配），且 `team/member` 分支（第 200-207 行）只累加 `delegationCount` 而不把 `member.id` 纳入 `activeDelegationIds`，导致团队成员仍在 `working` 时工具结果一旦返回（或 `callId` 匹配清除后）脉搏的 `activeDelegations` 丢失精确成员追踪。

## 运行面

`host`（`packages/company-pack/src/host/delegation/company-session-pulse.ts`）。

## 复现

```sh
pnpm exec tsx -e "
import { companySessionPulseDefinition } from './packages/company-pack/src/host/delegation/company-session-pulse.ts';
let s2 = companySessionPulseDefinition.init();
s2 = companySessionPulseDefinition.apply(s2, { type: 'tool-workflow/run-start', data: { runId: 'run-1', background: true } });
s2 = companySessionPulseDefinition.apply(s2, { type: 'turn/end', data: { reason: { kind: 'complete' } } });
s2 = companySessionPulseDefinition.apply(s2, { type: 'subagent/catalog', data: { items: [{ sessionId: 'sub-1', status: 'running' }] } });
console.log(JSON.stringify(companySessionPulseDefinition.wire.view(s2)), s2.activeDelegationIds);
"
# 实测输出：{"revision":2,"pendingSignoffs":0,"activeDelegations":1,"delegationCount":1,"signoffCount":0,"presentedCount":0,"lastTurnEnd":"complete"} [ 'wf:run-1' ]
# sub-1 未被计入 activeDelegationIds，且 wf:run-1 永驻
```

## 根因与证据

1. [company-session-pulse.ts:187-194, 280-282](../../../packages/company-pack/src/host/delegation/company-session-pulse.ts#L187-L194) 以 `hasActiveWorkflow` 一刀切跳过整个 `subagent/catalog` 同步，而 `turn/end` 对崩溃/失联遗留的 `wf:*` 无核销或重建路径。
2. [company-session-pulse.ts:200-207](../../../packages/company-pack/src/host/delegation/company-session-pulse.ts#L200-L207) 对 `team/member` 事件未按成员状态维护 `member:<id>` 活跃集合（运行态加入、`idle/completed/stopped` 移出）。

## 失败类与同类排查

- 失败类：**事件驱动投影缺少崩溃后对账（stale entry + 工具结果文本假设脆弱）**。
- 同类排查：`client/presence/delegation-tree.ts` 已按成员对象投影 `team/member`，host 侧脉搏投影却漏了成员生命周期对齐。

## 修复方案与范围

- `subagent/catalog` 同步不再因存在历史 `wf:*` 而跳过；对 `tool-workflow/run-start`/`team/member` 与孤儿 `wf:*` 增加生命周期对账（如按团队成员状态维护活跃 ID 并在可证实无运行工作流时清理）。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/company-session-pulse.ts`、`packages/company-pack/src/lib/presence/session-events.ts`
- 红：孤儿后台 `wf:*` 永久阻塞 `subagent/catalog` 且 `spawn_teammate` 立即结清不追踪成员真实生命周期；运行 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 中 `BUG-493` 相关断言红
- 绿：移除 `hasActiveWorkflow` 阻塞并按 `team/member` 事件追踪活跃成员生命周期；同一命令 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 全绿
- 提交：commit d24c23fb
