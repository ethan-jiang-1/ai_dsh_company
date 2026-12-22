---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1043：subagentRetryDecision 遇 NaN/-1 fail-open；dutyNeedsOwnerText 全局否定吞待签条款

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（e56d8e91）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit e56d8e91
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
`subagentRetryDecision('error', NaN, true)` 与 `-1` 返回 `{ retry: true }`；`dutyNeedsOwnerText('A 项无需本人签核。B 项需要本人批准。')` 返回 `false`（同簇 `budget.ts:49-89` 缺非有限/负数守卫）。

## 运行面
lib（委派/协作）

## 复现
```sh
node --import tsx/esm -e "import { subagentRetryDecision } from './packages/company-pack/src/lib/delegation/retry-policy.ts'; import { dutyNeedsOwnerText } from './packages/company-pack/src/lib/company/duty-owner-answer.ts'; console.log(subagentRetryDecision('error', NaN, true), subagentRetryDecision('error', -1, true), dutyNeedsOwnerText('A 项无需本人签核。B 项需要本人批准。'))"
# 输出：{ retry: true, ... } { retry: true, ... } false
```

## 根因与证据
`retry-policy.ts:61` 未守卫 `!Number.isSafeInteger(attempt) || attempt < 0`；`duty-owner-answer.ts:58` 在全文跑否定正则而漏了 BUG-823 的 `hasPendingCue` 护栏。

## 失败类与同类排查
代数边界 / fail-open（RE-31 Ch.03）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`subagentRetryDecision` 对非法 `attempt` fail-closed；`dutyNeedsOwnerText` 改为分句判断或补 `hasPendingCue` 守卫。

## 已修判定
`NaN`/`-1` 返回 `retry: false`；上述双句文本返回 `true`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/delegation/retry-policy.ts`、`packages/company-pack/src/lib/company/duty-owner-answer.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/company/duty-owner-answer.spec.ts` BUG-1043 NaN/-1 放行且前句否定吞后句
- 绿：对非安全整数/负 `attempt` fail-closed 并改为分句判断后 `pnpm exec vitest run tests/lib/company/duty-owner-answer.spec.ts` 绿
- 提交：commit e56d8e91
