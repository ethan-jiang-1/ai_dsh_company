---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-534：`HqCultivationWorkshop` 失效缓存恢复分支清空 `localStorage` 后未置 `setStartedSession`，重渲染抹除报错并中止新建

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（失效 key 恢复分支补 setStartedSession，回归锁于 tests/client/ux/company-hq.spec.ts）

## 症状

当 `localStorage` 存有已失效/被删除的旧工坊会话 ID 时，若 `open(stored, false)` 抛出异常进入 `catch` 清空 `storageKey` 后直接调 `sessions.create(...)`：
1. 若 `sessions.create` 报错，或创建期间发生任意 `byId`/`archived`/`locale` 重渲染，界面立即丢失报错或中止在途创建，把已新建的工坊会话当孤儿丢弃并退回 `waiting` 画面。

## 运行面

- `client`：`packages/company-pack/src/client/ux/company-hq.tsx`（第 381-385、458-475、510-520 行）

## 复现

```sh
npx vitest run tests/client/ux/company-hq.spec.ts -t BUG-534
```

DOM 复现结果（`vitest` 挂载 `HqCultivationWorkshop` 触发过期 `localStorage` key + `sessions.create` 拒绝/重渲染）：`createCalls: 1 errorEl: null backInWaiting: true`。

## 根因与证据

`shouldConnect`（第 384 行）在未点击启动按钮时完全依赖 `hasStoredKey`；第 458 行在归档/预设不匹配分支显式调用了 `setStartedSession(storageKey)` 再 `safeStorageRemove(storageKey)`，但第 463-473 行的 `open(stored, false)` `catch` 分支仅调用 `safeStorageRemove(storageKey)` 却漏调用 `setStartedSession(storageKey)`。下一次重渲染 `hasStoredKey` 与 `started` 均变为 `false`，`shouldConnect` 立即翻 `false` 并清理 effect（`cancelled = true`）复归 `waiting`。

## 失败类与同类排查

- 失败类：**状态恢复分支清理持久化键后未同步延续运行期启动状态旗标**。
- 同类排查：对照第 458 行同类分支补齐。

## 修复方案与范围

- 在 `catch` 分支 `safeStorageRemove(storageKey)` 前同步调用 `setStartedSession(storageKey)`，使重连/新建在渲染周期中保持 `shouldConnect === true`。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述 DOM 复现中，`sessions.create` 失败稳定展示错误态（`errorEl !== null`），并发重渲染不再把在途创建退回 `waiting`。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：旧版失效 key `catch` 分支先清 `localStorage` 未调用 `setStartedSession(storageKey)`，重渲染回退并清空错误；运行 `npx vitest run tests/client/ux/company-hq.spec.ts -t BUG-534` 红
- 绿：在两处失效 key 恢复 `catch` 分支均先置 `setStartedSession(storageKey)` 再清理过期键；同一命令 `npx vitest run tests/client/ux/company-hq.spec.ts -t BUG-534` 全绿
- 提交：commit 46bc57a1
