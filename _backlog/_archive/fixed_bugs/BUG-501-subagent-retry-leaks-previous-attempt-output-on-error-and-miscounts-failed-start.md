---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-501：`subagent-retry` 第 2 次重试抛非取消异常时泄漏第 1 次尝试的 `stopReason`/`output`，且把失败的 `startActivation` 计作已尝试次数

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit d24c23fb

## 症状

[subagent-retry.ts](../../../packages/company-pack/src/host/delegation/subagent-retry.ts#L242-L332) 的幂等重试循环存在两处返回值失真：
1. 变量 `last` 在 `while (attempt < maxAttempts)` 循环开始处未清空。若第 1 次尝试返回可重试结果（例如 `{ stopReason: 'interrupted', output: [{ type: 'text', text: 'stale partial' }] }`）且工具以 `idempotent: true` 触发第 2 次重试，但第 2 次在 `startActivation`（第 249 行）或 `activation.result`（第 285 行）抛出非 cancel 异常后 `break` 出循环，第 316-330 行仍会沿用第 1 次失败的 `last.stopReason`（如 `'interrupted'`）和第 1 次的残缺 `output`，掩盖真正发生的 `'error'` 异常。
2. 当 `startActivation` 抛出非取消异常（尚未创建 `childId`）时，`attempt` 已提前 `+1`，导致第 319、326 行汇报的 `attempts` 大于 `childIds.length`（第 1 次即失败时 `attempts: 1, childIds: []`），违背第 265、272 行取消分支显式维护的 `attempts: childIds.length` 口径。

## 运行面

`host`（`packages/company-pack/src/host/delegation/subagent-retry.ts`）。

## 复现

```sh
sed -n '242,332p' packages/company-pack/src/host/delegation/subagent-retry.ts
```

1. 第 243 行 `let last: SubagentResultLike | undefined` 声明在 `while` 外，循环体第 246 行后从不重置 `last = undefined`。
2. Attempt 1 返回 `stopReason: 'interrupted', output: 'first'`；`idempotent: true` 进入 Attempt 2，`attempt` 变为 `2`；Attempt 2 在 `startActivation` 抛 `new Error('provider unavailable')` 触发 `break`（`last` 仍是 Attempt 1 的对象！）。
3. 最终返回 `{ attempts: 2, childIds: ['child-1'], stopReason: 'interrupted', output: 'first', diagnostic: 'provider unavailable' }`——第 2 次真正失败的 `error` 状态被第 1 次旧结果覆盖，`attempts` 也与 `childIds.length`（`1`）不一致。

## 根因与证据

`last` 在重试迭代入口未清空，使后一次异常退出分支继承了前一次尝试的状态；同时 `attempt += 1` 置于 `startActivation` 成功建立子会话与记录 `childIds.push(...)` 之前，在非 abort 异常路径上没有对齐 `childIds.length`。

## 失败类与同类排查

- 失败类：**重试循环跨轮状态未清零 + 异常分支计量口径分裂**。
- 同类排查：`aborted`（第 265、272 行）已手工用 `childIds.length`，仅第 280、310 行的非 cancel 异常 `break` 分支未清理 `last` 且混用 `attempt`。

## 修复方案与范围

- 每轮进入重试分支准备执行前重置 `last = undefined`（或仅在明确异常 break 时将其置空使 `finalStopReason` 落为 `'error'`、`output` 为 `''`），并确保未生成子会话的 `startActivation` 失败不虚增 `attempts`（仅在实际派发子代理成功后计次或区分启动失败）。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/subagent-retry.ts`
- 红：重试异常路径保留上一轮 `last` 输出且 `startActivation` 失败前就自增 `attempts`；运行 `npx vitest run tests/host/delegation/subagent-retry.spec.ts` 中 `BUG-501` 相关断言红
- 绿：每次重试开始先清空旧 `last` 并仅在 `startActivation` 成功建立新尝试后计次；同一命令 `npx vitest run tests/host/delegation/subagent-retry.spec.ts` 全绿
- 提交：commit d24c23fb
