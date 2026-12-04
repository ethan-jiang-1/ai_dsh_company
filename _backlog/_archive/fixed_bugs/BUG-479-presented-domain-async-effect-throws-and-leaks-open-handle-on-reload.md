---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-479：`presented-domain` 在异步 `facility.open()` 后调用 `ctx.effect()`，重载期间会抛 `INACTIVE_EFFECT` 并泄漏未关闭的 Domain 句柄

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 9cc47fc0

## 症状

`company-pack` 启动过程中调用 `openPresentedDomainHandle(ctx)` 打开全局单例域 `company_run_bundle_ledger`。若插件或会话在 `facility.open(presentedDomain)` 异步落盘期间卸载或热重载（HMR）：
1. `.then(handle)` 内调用 `ctx.effect(...)` 在已进入卸载态的 Fiber 上立即抛出 `CordisError('INACTIVE_EFFECT')`；
2. `.catch(...)` 吞掉错误返回 `undefined` 却**从未调用 `handle.close()`**，导致 `DomainFacility` 内部持久化注册表永久持有未关闭的 `company_run_bundle_ledger`；
3. 此后插件每次热重载再调 `facility.open(presentedDomain)` 均因 `already-open` 失败并永久降级回 `fileStore` 回退模式。

## 运行面

`host`（`packages/company-pack/src/host/ledger/presented-domain.ts`）。

## 复现

```sh
git grep -n -C 8 "openPresentedDomainHandle" packages/company-pack/src/host/ledger/presented-domain.ts
```

1. 核对 `packages/company-pack/src/host/ledger/presented-domain.ts:199-208`：`facility.open(presentedDomain).then((handle) => { ... effect.call(ctx, () => () => { void handle.close()... }) ... })`。
2. 核对 `node_modules/@deepseek-ai/cordis/src/fiber.ts:418-422`（非 active/unloading fiber 调 `effect()` 必抛 `INACTIVE_EFFECT`）与 `vendor/dsh/packages/storage/storage-domain/src/index.ts:155-163`（同一 name 未 `close()` 前重复 `open()` 必抛 `already-open`）。

## 根因与证据

在异步 Promise 回调中才懒注册生命周期清理函数 `ctx.effect()`，违背同步建立卸载跟踪的 Cordis 约束，且在注册失败分支未释放已经打开的资源句柄 `handle`。

## 失败类与同类排查

- 失败类：**异步资源开启后才挂 `ctx.effect` 清理引起的 Fiber 竞态句柄泄漏**。
- 同类排查：`src/index.ts:169` 与 `delegation-control.ts` 均同步调用 `ctx.effect`；唯 `presented-domain.ts:201` 在 `.then()` 内部调 `ctx.effect`。

## 修复方案与范围

- 先在同步路径用 `ctx.effect`（或 `ctx.scope.active` 守卫）登记一个可取消句柄变量；`facility.open()` resolve 后若已卸载/非活跃或 `effect` 失败则立刻 `await handle.close()` 释放资源。
- 零改 `vendor/dsh/`。

## 已修判定

- `facility.open()` 尚未 resolve 时触发 `ctx` 卸载，随后 resolve 时自动关闭 `handle`，重新 apply 插件可正常再次 `open(presentedDomain)` 且无 `already-open` 错误。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-domain.ts`
- 红：异步 `open()` 后才注册 `ctx.effect()`，重载期间抛 `INACTIVE_EFFECT` 并泄漏已打开句柄；运行 `npx vitest run tests/host/ledger/presented-domain.spec.ts` 中 `BUG-479` 相关断言红
- 绿：同步挂载 `ctx.effect` 清理句柄并于异步返回后按 `disposed` 状态关闭句柄；同一命令 `npx vitest run tests/host/ledger/presented-domain.spec.ts` 全绿
- 提交：commit 9cc47fc0
