---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-498：`readSessionContext` 泄漏 `query.observeSession` 观察租约（未 dispose），将冷会话事件全量永久钉在宿主内存中

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 08ca1ed5

## 症状

每次在带 `--context=<cold-session>`（或点中历史消息进入培养）触发宿主读取会话背景时，[cultivation-context-read.ts](../../../packages/company-pack/src/host/cultivation/cultivation-context-read.ts#L69-L124) 调用 `await query.observeSession(ref.ref, { projectionMode: 'none', ... })` 获取 `observation` 后，从不调用 `observation[Symbol.dispose]?.()`（包括第 75、78、84 行提前返回分支）。根据 `vendor/dsh` `SessionObservationReader` 契约，每个未释放的 lease 会使该冷会话缓存条目的引用计数 `entry.refs > 0` 永久不归零，LRU 缓存永远无法淘汰（bypass `preparedSessionCacheSize: 5`），整段会话及其 `events` 数组长期钉死在宿主内存中。

## 运行面

`host`（`packages/company-pack/src/host/cultivation/cultivation-context-read.ts`，对接 `vendor/dsh/packages/session-query/session-query/src/observation.ts`）。

## 复现

```sh
sed -n '68,90p' packages/company-pack/src/host/cultivation/cultivation-context-read.ts
```

1. 核对 [cultivation-context-read.ts:69-124](../../../packages/company-pack/src/host/cultivation/cultivation-context-read.ts#L69-L124)：`observation` 从第 69 行取得直到第 124 行返回前，全程无 `using` 也无 `try { ... } finally`。
2. 核对 `vendor/dsh/packages/session-query/session-query/src/observation.ts:65-67, 236, 264-269`：`observeSession` 通过 `preparedLease` 增加 `entry.refs += 1`，且 `evictPastCapacity()` 跳过所有 `candidate.refs > 0` 条目（注释明确 `/** Active observation leases; a pinned entry (refs > 0) is never evicted. */`）。

## 根因与证据

仅读取 `observation.header` 与 `observation.events` 做一次快照抽取，却按普通异步对象使用 `observeSession` 句柄而未用 `try/finally`（或显式 `[Symbol.dispose]()`）释放租约。

## 失败类与同类排查

- 失败类：**`Disposable` / 租约句柄未进 `finally` 释放导致的内存泄漏与 LRU 失效**。
- 同类排查：全局 `grep` `observeSession` 在 `packages/company-pack/src/` 内的其余调用点，确认是否均已正确 dispose。

## 修复方案与范围

- 在 `readSessionContext` 用 `try { ... } finally { (observation as { [Symbol.dispose]?: () => void })[Symbol.dispose]?.() }` 包住全部读路径与早退分支。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-context-read.ts`
- 红：`readSessionContext` 异常或提前返回时泄漏 `observeSession` 租约，冷会话长期钉死内存；运行 `npx vitest run tests/host/cultivation/cultivation-context.spec.ts` 中 `BUG-498` 相关断言红
- 绿：用 `try/finally` 确保 `release` 必在成功、超时或抛错时稳定释放；同一命令 `npx vitest run tests/host/cultivation/cultivation-context.spec.ts` 全绿
- 提交：commit 08ca1ed5
