---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-461：`openOnSessionSurface` 与 `openContext` 在等待右栏重挂载分支静默吞掉异步报错和超时并返回 `{ ok: true }`

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit d9edecdc

## 症状

当 HQ 等全局主区面板正在打开（此时 `sidebarRight.mounted.getSnapshot()` 为 `undefined`），若用户点击触发 `openOnSessionSurface` 或 HQ 培养看板里的 `openContext`：
`openContext` 会第一时间同步返回 `{ ok: true }` 给调用方，而当后续右栏挂载后执行 `action()` 抛错，或者右栏超过 `1500ms` 仍未完成挂载超时放弃时，异常与超时失败既不会 reject 给 `openContext`，也不会转给错误处理展示。

## 运行面

`client`（`packages/company-pack/src/client/wiring/sidebar-right-guard.ts`、`packages/company-pack/src/client/wiring/context-wiring.ts`）。

## 复现

```sh
git grep -n -C 10 "mounted.subscribe\|openError" packages/company-pack/src/client/wiring/sidebar-right-guard.ts packages/company-pack/src/client/wiring/context-wiring.ts
```

1. 核对 `packages/company-pack/src/client/wiring/sidebar-right-guard.ts:47-66`：当 `mounted.getSnapshot() === undefined` 时，`openOnSessionSurface` 先调 `returnToMain()` 并注册 `mounted.subscribe` 与 `setTimeout(cleanup, 1500)` 后**同步返回**；订阅回调内部第 59 行的 `catch` 在未来微任务/帧触发。
2. 核对 `packages/company-pack/src/client/wiring/context-wiring.ts:85-93`：`openContext` 同步检查 `if (openError !== null) throw openError` 后即刻返回 `{ ok: true }`；因此订阅回调未来捕获到错误时只写了一个永远不会再被读取的局部变量，且第 66 行超时定时器只调 `cleanup()`，从未调用 `onError`。

## 根因与证据

`openOnSessionSurface` 被声明为同步 `void` 回调并立即交还控制权给 `async openContext`，导致 `returnToMain()` → 异步等待右栏挂载 → 执行目标动作这条链路上的未来失败与超时失去调用方收敛通道。

## 失败类与同类排查

- 失败类：**异步跨面板切换结果脱离 Promise 控制流（伪同步返回 `{ ok: true }`）**。
- 同类排查：`register-s1-ux.ts` 中 `safeOpenTab` 与 `client/index.ts` 中 `openFinal` 共用 `openOnSessionSurface`，若未来扩展需要异步反馈亦受同样签名限制；`openContext` 直接对外返回 `{ ok: true } | { ok: false, problem }` 受影响最直接。

## 修复方案与范围

- 让 `openOnSessionSurface` 支持返回等待结果（或通过 `Promise` / 明确超时回调通知 `onError`），并让 `openContext` 等待表面就绪后再返回真实结果 `{ ok: true }` 或 `{ ok: false, problem }`。
- 零改 `vendor/dsh/`。

## 已修判定

- 当 `sidebarRight.mounted` 初始为 `undefined` 且后续动作抛错或超过 `1500ms` 未挂载时，`openContext` 准确返回 `{ ok: false, problem }`（不再假报 `{ ok: true }`），且错误提示正常到达用户。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/sidebar-right-guard.ts`、`packages/company-pack/src/client/wiring/context-wiring.ts`
- 红：`openOnSessionSurface` 同步返回 `void` 且超时不回调 `onError` 导致 `openContext` 在异步错/超时场景假返 `{ ok: true }`，运行 `npx vitest run tests/client/wiring/company-context-wiring.spec.ts` 中 `BUG-461` 用例红
- 绿：`openOnSessionSurface` 返回 `Promise<SessionSurfaceOutcome>` 并向 `onError`/Promise 传递超时与动作异常、`openContext` 真实 await 结果，同一命令 `npx vitest run tests/client/wiring/company-context-wiring.spec.ts` 全绿
- 提交：commit d9edecdc
