---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-980：companySessionPulse 将 attempts>=1 的失败 subagent_retry 记为 status: done

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（13ace731）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 盲审子代理随后并行复核；143/143 + typecheck 绿
>
> **留痕**：commit 13ace731

## 症状
当 `subagent_retry` 实际尝试 `attempts >= 1` 并以 `stopReason: "error"` / `exhausted: true` 返回 JSON 时，pulse 仍把席位记录为 `status: "done"`。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch7.ts
# 输出：E3 failed subagent_retry status: [ { id: 'c1', status: 'done', mode: 'unknown' } ]
```

## 根因与证据
BUG-936 仅过滤了 `attempts === 0`；常规 `isError: false` 的失败 `subagent_retry` 结果落在第 507 行被标记为 `done`。

## 失败类与同类排查
状态投影失真（相邻 BUG-936 回咬）。

## 修复方案与范围
解析 `subagent_retry` JSON 的 `stopReason` / `exhausted`，非 `completed` 终态记为 `error`/`failed`。

## 已修判定
`attempts: 2, stopReason: "error", exhausted: true` 在 pulse 中不记为 `done`。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/company-session-pulse.ts`、`packages/company-pack/src/lib/presence/session-events.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/company-session-pulse.spec.ts` BUG-980 attempts>=1 失败 retry 记 done
- 绿：新增 subagentRetryFailed 检查 exhausted/stopReason 后 `pnpm exec vitest run tests/host/delegation/company-session-pulse.spec.ts` 绿
- 提交：commit 13ace731
