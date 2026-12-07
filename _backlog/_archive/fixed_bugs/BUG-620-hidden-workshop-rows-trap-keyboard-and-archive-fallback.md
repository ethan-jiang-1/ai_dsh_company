---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-620：被 CSS 隐藏的工坊会话行阻塞侧栏方向键/Tab 导航，且在归档可见会话时被 `session-archive-fallback` 自动带入主视图

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `604409a4`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

1. **侧栏键盘导航遇到工坊隐藏行卡死**：`workshop-sessions.ts` 仅用 CSS `display: none` 隐藏 `[培养工坊]`/`[Workshop]` 会话行，未设 `hidden` 或 `aria-hidden`；`sidebar-tree-keyboard.ts:71-75` 的 `rowsOf(tree)` 把它们算作可选行，导致 `ArrowDown`/`ArrowUp` 调用 `display: none` 元素的 `.focus()` 失效卡在死墙上，在 HQ 打开且 0.2.2「平铺列表（In one list）」下若隐藏行排第一位还会导致 `tabIndex = 0` 落在不可见行上、整个会话树无法被 `Tab` 键进入；
2. **归档最后一个可见会话时自动打开隐藏工坊会话**：`session-archive-fallback.ts` 未排除工坊会话，归档同工作区当前可见会话后 `archiveFallbackTarget` 会选中隐藏的 `[培养工坊]` 会话并将其打开到主对话区。

## 运行面

`packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts`、`packages/company-pack/src/client/wiring/session-archive-fallback.ts`、`packages/company-pack/src/client/index.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/wiring/session-archive-fallback.spec.ts
```

1. 检查 `sidebar-tree-keyboard.ts:71-75`：`rowsOf(tree)` 仅判 `aria-hidden` 与 `hidden` 属性，不过滤 `getComputedStyle(row).display === 'none'`；
2. 检查 `session-archive-fallback.ts:39-53`：`readFacts` 与 `archiveFallbackTarget` 不检查工坊标题或已存工坊 ID。

## 根因与证据

`packages/company-pack/src/client/ux/workshop-sessions.ts:52-54` 通过注入 `<style>` 的 `display: none` 视觉隐藏工坊行，而键盘漫游适配器（`sidebar-tree-keyboard.ts:71-75`）与归档回落选路（`session-archive-fallback.ts:39-53,134-151`）均未感知 CSS 隐藏/工坊会话集合。

## 失败类与同类排查

- 失败类：#9 client 键盘无障碍与会话隔离（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：检查 `company-hq.tsx`、`attention-source.ts`、`workspace-text.ts` 对工坊会话的过滤，均已按 `isWorkshopSessionTitle` 过滤；仅 `sidebar-tree-keyboard.ts` 与 `session-archive-fallback.ts` 遗漏。

## 修复方案与范围

- `sidebar-tree-keyboard.ts`：`rowsOf(tree)` 过滤 `getComputedStyle(row).display !== 'none' && getComputedStyle(row).visibility !== 'hidden'`；
- `session-archive-fallback.ts` + `client/index.ts`：为 `createArchiveFallback` 增加可选 `isHiddenSession?: (session) => boolean`，在 `index.ts` 接入 `isWorkshopSessionTitle` 与 `readStoredWorkshopSessionIds()` 排除工坊会话；
- `tests/client/wiring/sidebar-tree-keyboard.spec.ts` & `session-archive-fallback.spec.ts`：新增 `BUG-620` 守卫（先红后绿）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/wiring/session-archive-fallback.spec.ts` 全绿（跳过 `display: none` 隐藏行、`Tab` 落到可见行、归档不切入工坊会话）。

## 修复证据

- 改动面：`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/wiring/session-archive-fallback.ts`、`packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/wiring/session-archive-fallback.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`
- 红：新增 0.2.2 `ClientSessionReference` 卸载释放、`openState=error` 自愈与防脏缓存，以及 CSS 隐藏工坊行阻塞键盘导航与归档回落带入主视图负例后，实跑 `company-hq`/`sidebar-tree-keyboard`/`session-archive-fallback` 失败（`npx vitest run tests/client/ux/company-hq.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/wiring/session-archive-fallback.spec.ts`）
- 绿：改用 `WorkshopRefReleaser` 兄妹卸载释放、`scopeKey` 守卫、取消必重命名及 `isVisibleTreeRow`/`isHiddenSession` 过滤后，4 档 59 用例与 `pnpm typecheck && pnpm lint && pnpm dup` 全绿（`npx vitest run tests/client/ux/company-hq.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/wiring/session-archive-fallback.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 604409a4
