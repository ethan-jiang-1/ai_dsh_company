---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-619：`HqCultivationWorkshop` 未适配 DSH 0.2.2 `ClientSessionReference` 生命周期（挂载中释放抛错、静默吞掉 `openState === 'error'`、中途取消泄漏未命名工坊会话）

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `604409a4`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

在 DSH 0.2.2 下，「高管培养工坊（`HqCultivationWorkshop`）」存在三项关联的会话引用生命周期缺陷：
1. **切换会话/工作区/关闭连接时抛出未捕获异常**：因 `CompanyHqPage` 设 `keepAliveVisited: true`（`company-hq.tsx:1852`），切会话或归档工坊会话后 React 先按旧 `workshop.reference` 渲染 `<SessionProvider>`，随后 `useEffect` cleanup 调用 `reference.release()`。0.2.2 中 `release()` 立即清空 `this.record` 并同步通知 `ui-session` 监听触发 `SyncLane` 重绘，在 `<SessionProvider>` 卸载前读取 `reference.binding` 抛出 `Error: Session reference "<id>" is released`，触发 `SlotErrorBoundary` 崩溃或未捕获 `ErrorEvent`；
2. **旧工坊会话损坏/缺失时永久卡死无自愈**：DSH 0.2.2 `Session.doOpen()` 将远端打开失败收拢为 `openState = 'error'` 而让 `await reference.ready` 正常 resolve，导致 `company-hq.tsx:489` 的 `try/catch` 自愈清理分支永远进不去，面板卡在破损的 `'ready'` 态；
3. **打开途中使用户切走/取消时泄漏未命名根会话**：`localStorage` 在 `open()` 前就写入新建会话 ID，且 0.2.2 `ISessions` 无 `.rename()`（在 `ready` 后才改名）；`release()` 中断 `ready` 后直接跳过改名并留下一条无标题根会话在侧栏与 `localStorage` 里暴露。

## 运行面

`packages/company-pack/src/client/ux/company-hq.tsx`（`HqCultivationWorkshop`）。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ux/company-hq.spec.ts
```

1. 核对 `vendor/dsh/packages/api/session-controller/src/client/sessions/service.ts:212-215,234-242` 与 `session.ts:719-731`：
   - `release()` 清除 `this.record` 并同步 `retireScope()` 通知监听，`binding` getter 立即 throw；
   - `doOpen()` 捕获 `isRemoteFailure` 设 `openState = 'error'` 且 `ready` 不 reject；
2. 核对 `packages/company-pack/src/client/ux/company-hq.tsx:461-580,677-691`：`<SessionProvider>` 未校验作用域键同步门控，`ready` 后未检查 `openState === 'error'`，且在 `open()` 前先写 `localStorage`。

## 根因与证据

`HqCultivationWorkshop` 仍按旧版单测透传假设管理 `ClientSessionReference`，未按 DSH 0.2.2 `ClientSessionReference`「同步 `release()` 清理 + 异步 `openState: 'error'` 状态」契约实现原子门控与延迟释放。

## 失败类与同类排查

- 失败类：#2 服务/会话引用生命周期（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局搜索 `packages/company-pack/src/client/` 内的 `SessionProvider` 与 `.release()` / `.open(` 调用，全仓仅 `company-hq.tsx` 存在内嵌 `SessionReference` 管理。

## 修复方案与范围

- `packages/company-pack/src/client/ux/company-hq.tsx`：
  1. 为 ready 态附加 `scopeKey`（`${mainSessionId}:${cwd}:${workshopRoleId}:${retryNonce}`），渲染 `<SessionProvider>` 时同步校验 `workshop.scopeKey === currentScopeKey && !workshop.released`；cleanup 中先使状态/标记失效并把 `reference.release()` 推迟到 `<SessionProvider>` 卸载后（如 `queueMicrotask` + 双重释放守卫），杜绝在 `ScopeAreaProvider` 挂载期间抛出 `is released`；
  2. `await reference.ready` 后立即核查 `reference.binding?.session?.getSnapshot?.().openState === 'error'`，命中时视同损坏会话触发自愈清键与重建（若重建仍失败则落入可读错误 + 重试态，绝不假装 `'ready'`）；
  3. 仅在 `open()` 成功且未取消后才写入 `localStorage`；若新建后在 `ready` 期间被取消，仍尽最大努力按现有渠道命名该会话为工坊名（防未命名会话泄漏到侧栏）且不写入失效键值；
- `tests/client/ux/company-hq.spec.ts`：用严格对齐 DSH 0.2.2 `ClientSessionReference` 契约的桩实现（`release()` 同步触发监听且读 `.binding` 抛错）编写 `BUG-619` 三场景测试（先红后绿）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/ux/company-hq.spec.ts` 全绿（切换会话/角色零 `is released` 异常、`openState: 'error'` 自动清键重建、途中取消不写脏缓存且不漏未命名会话）。

## 修复证据

- 改动面：`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/wiring/session-archive-fallback.ts`、`packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/wiring/session-archive-fallback.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`
- 红：新增 0.2.2 `ClientSessionReference` 卸载释放、`openState=error` 自愈与防脏缓存，以及 CSS 隐藏工坊行阻塞键盘导航与归档回落带入主视图负例后，实跑 `company-hq`/`sidebar-tree-keyboard`/`session-archive-fallback` 失败（`npx vitest run tests/client/ux/company-hq.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/wiring/session-archive-fallback.spec.ts`）
- 绿：改用 `WorkshopRefReleaser` 兄妹卸载释放、`scopeKey` 守卫、取消必重命名及 `isVisibleTreeRow`/`isHiddenSession` 过滤后，4 档 59 用例与 `pnpm typecheck && pnpm lint && pnpm dup` 全绿（`npx vitest run tests/client/ux/company-hq.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/wiring/session-archive-fallback.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 604409a4
