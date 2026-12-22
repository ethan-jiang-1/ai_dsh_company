---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-936：`subagent_retry` 的 depth-exceeded（attempts:0，未起任何 child）被 companySessionPulse 记为一次成功委派，并造出以 callId 为 id 的假席位

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit dd87503fc87f9b00a6a0f57581591757165221a8

## 症状
`subagent_retry` 在深度预算底部会返回正常对象（不是 tool error）：`{attempts:0, childIds:[], stopReason:'depth-exceeded', exhausted:true, ...}`。`companySessionPulse` 的 `tool/result` 只要 `!toolResultIsError` 就 ``delegationCount += 1``，并在没有 activation 引用且非 workflow 时补一条 `id=callId, status:'done'` 的席位。实测一次被拒的 retry 调用 → `delegationCount: 1`、`seats:[{id:'c-retry',status:'done',mode:'unknown',label:'y'}]`。`client/contract/workspace-text.ts:119` 用 `delegationCount > 0` 判 `initiative` → 把「什么都没派的被拒调用」算成曾发起委派。

## 运行面
`host`（`packages/company-pack/src/host/delegation/company-session-pulse.ts:454-455`、`:503-511`；`host/delegation/subagent-retry.ts:306-313`；`lib/presence/session-events.ts:140-150`；`:547-554`）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w5-pulse-targeted.ts
```
实跑输出：
```text
=== S1 subagent_retry depth-exceeded is counted as a delegation and makes a phantom seat ===
{"revision":2,"pendingSignoffs":0,"activeDelegations":0,"delegationCount":1,"signoffCount":0,"presentedCount":0,"seats":[{"id":"c-retry","status":"done","mode":"unknown","label":"y"}]}
```

## 根因与证据
- `company-session-pulse.ts:454-455`：`if (hadPendingDelegation && !toolResultIsError(event.data)) { nextDelegationCount += 1` —— 只看「非 error」。
- 同文件 `:503-511`：对所有「非 workflow 的无 child 结果」造 `id=callId, status:'done'` 的席位。
- `subagent-retry.ts:306-313` 的 depth-exceeded 是正常 JSON 对象；`session-events.ts:140-150` 的 `subagentActivationChildId` 不认 retry 的 JSON 结果 → childId 为 `''`。
- 与文件头契约（第 11 行「拦截/失败不计入 delegationCount」）相悖；`retry-policy.ts` 亦写 depthDenial 不是 subagent 终态。
- 上轮 round3 候选 #2 本轮实跑升格；archive 无同题。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑）与 `#13`（Agent 行为决策）。
- 同类排查：同一「零尝试」返回的 `aborted` / `unavailable` 一样被计；`attempts>0` 的 retry 也会生成 callId 假席位而非真实 child 席。`DELEGATION_SPAWN_TOOLS` 其余成员都有 activation 回执或已有特判（`:456-511`）。

## 修复方案与范围
- 根因方向（未修）：`tool/result` 的 delegation 计数要识别 `subagent_retry` 的结构化返回（`attempts`/`stopReason`），零尝试不计数也不造席；有 child 的 retry 走 child activation 席位。补 depth-exceeded 负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- depth-exceeded（attempts:0）的 tool/result 后 `delegationCount` 不增、无 callId 假席位；正常 subagent spawn 仍计数并建席。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/session-events.ts`、`packages/company-pack/src/host/delegation/company-session-pulse.ts`、`tests/host/delegation/company-session-pulse.spec.ts`
- 红：临时回退本批源码后 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts tests/host/delegation/company-session-pulse.spec.ts` → 3 failed / 53 passed（BUG-936 断言红）
- 绿：接回后 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts tests/host/delegation/company-session-pulse.spec.ts` → 56 passed
- 提交：commit dd87503fc87f9b00a6a0f57581591757165221a8
