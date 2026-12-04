---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-456：`companySessionPulse` 对后台 `workflow` 子代理永久泄漏 `child:<id>` 并双倍累计 `delegationCount`

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit 8e2a094c

## 症状

当高管会话通过 `workflow`（`run_in_background: true`）启动后台工作流并派生子代理执行任务时：
1. `companySessionPulse.delegationCount` 会同时在后台启动 `tool/result` 和后续 `subagent/catalog` 两次递增（双倍计数）；
2. 由于 `workflow-ptc` 启动子代理使用 `delivery: 'caller'`，子代理结束时不会向父会话投递 `source.kind === 'subagent-settled'` 的 `user/message`，且 `turn/end` 保留 `child:*`，导致 `child:<childId>` 永久残留在 `activeDelegationIds` 中，会话「活跃委派计数（`activeDelegations`）」永远卡在 `>= 1` 且永不归零。

## 运行面

`host`（`packages/company-pack/src/host/delegation/company-session-pulse.ts`）。

## 复现

```sh
git grep -n -C 8 "hasPendingCall\|subagent/catalog" packages/company-pack/src/host/delegation/company-session-pulse.ts
```

1. 核对 `vendor/dsh/packages/workflow/tool-workflow/src/index.ts:263-316, 417-431`：`startBackgroundRun` 在后台入队时立即返回 `{ kind: 'background', jobId, runId }` 作为 `tool/result`。
2. 核对 `packages/company-pack/src/host/delegation/company-session-pulse.ts:150-168, 183-194, 250-264, 273-286`：`tool/result` 删除 `call:<callId>` 并将 `delegationCount` 加 1；随后 `workflow-ptc/src/host.ts:203-206` 以 `delivery: 'caller'` 启动子代理触发 `subagent/catalog`，此时 `hasPendingCall` 为假，`case 'subagent/catalog'` 再次写入 `child:<childId>` 并再次加 1。
3. 核对 `vendor/dsh/packages/subagent/subagent/src/manager.ts:1187-1188`：`activation.delivery === 'caller'` 时 `notifySettlement` 直接返回，不写 `subagent-settled`；而 `companySessionPulse` 未消费 `tool-workflow/run-end`，致使 `child:<childId>` 永不清除。

## 根因与证据

`companySessionPulse` 仅适配 `delivery: 'parent'` 的普通 `vp_*` 子代理结算信号（`subagent-settled`）与同步 `call:*` 窗口，未覆盖 `workflow` 后台运行与 `delivery: 'caller'` 子代理的启动和结束（`tool-workflow/run-end` 等）事件模型。

## 失败类与同类排查

- 失败类：**上游异步委派生命周期契约错配**（延续自 `BUG-435`/`BUG-446` 同族）。
- 同类排查：`company-turn-tail.tsx` 按 `tool/call` → `tool/result` 汇总，不受 `subagent/catalog` 与 `activeDelegationIds` 残留影响。

## 修复方案与范围

- 在 `company-session-pulse.ts` 中区分或追踪后台 workflow 运行及其 `delivery: 'caller'` 子代理的终结事件（例如消费 workflow 结束事件或在后台 workflow 启动结果中记录对应运行标识），避免 `call` 与 `subagent/catalog` 重复计数，并确保 workflow/子代理结束后清理 `activeDelegationIds`。
- 零改 `vendor/dsh/`。

## 已修判定

- 后台 `run_in_background: true` 启动含子代理的 `workflow` 并运行结束后，`delegationCount` 计数准确、`activeDelegations === 0` 且 `activeDelegationIds` 无残留；单测红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/company-session-pulse.ts`
- 红：后台 `workflow` 运行中收到子代理 `subagent/catalog` 时重复累计 `delegationCount` 且遗留永不清除的 `child:<id>`，运行 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 中 `BUG-456` 用例红
- 绿：`subagent/catalog` 校验 `!hasPendingCall && !hasActiveWorkflow` 避免后台 `workflow` 子会话双倍计次与泄漏，同一命令 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 全绿
- 提交：commit 8e2a094c
