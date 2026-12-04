---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-517：`DeliverablesTab` 切换会话/工作区时不重置 `filter`，且 `activeFilter` 遗漏 `active`/`archive` 自动恢复

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit a6ce9253

## 症状

在右栏「交付物」面板 [DeliverablesTab.tsx:125-174](../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx#L125-L174) 中，切换 `sessionId`（或切换到另一个公司工作区会话）时，第 137-143 行的 `useEffect` 只清空了 `searchQuery` 与 `highlightedTarget`，却**未重置 `filter`**；同时第 168-171 行的 `activeFilter` 自动归 `'all'` 兜底只检查了 `'unledgered'` 与 `'unpresented'`，完全遗漏 `'active'` 与 `'archive'`。
若用户在工作区 A 选中了 `archive`（已归档）过滤标签，切到只有进行中成品、零归档成品（`counts.archive === 0` 且 `counts.total > 0`）的工作区 B 后，面板仍锁死在 `'archive'` 过滤下展示空的筛选提示页（且若 B 暂时 `counts.total === 0`，过滤条整栏隐藏、用户连手动切回「全部」的按钮都点不到）。

## 运行面

`client`（`packages/company-pack/src/client/tabs/DeliverablesTab.tsx`）。

## 复现

```sh
sed -n '137,174p' packages/company-pack/src/client/tabs/DeliverablesTab.tsx
```

1. 核对第 137-143 行：`prevSessionRef.current !== sessionId` 分支仅执行 `setSearchQuery('')` 与 `setHighlightedTarget(null)`，未调 `setFilter('all')`。
2. 核对第 168-171 行：`activeFilter` 仅兜底 `filter === 'unledgered'` 与 `filter === 'unpresented'`，未处理 `(filter === 'active' && counts.active === 0)` 与 `(filter === 'archive' && counts.archive === 0)`。

## 根因与证据

会话切换重置 effect 与空计数自动回全（`activeFilter`）漏掉了 `'active'` / `'archive'` 状态，使旧过滤态跨工作区泄漏。

## 失败类与同类排查

- 失败类：**`keepMounted` / 同组件跨会话复用时过滤条件未随 `sessionId` 重置**。
- 同类排查：同轮探索中 `MotionDossierTab`（`BUG-489`）也因跨 `address` 保留旧 `checkState` 上榜。

## 修复方案与范围

- 切换 `sessionId` 时同步执行 `setFilter('all')`（focusStore 指定重定除外），并将 `activeFilter` 的零计数回全逻辑覆盖到 `'active'` 与 `'archive'`。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/DeliverablesTab.tsx`
- 红：切换 `sessionId` 不重置 `filter` 且 `activeFilter` 漏掉 `active`/`archive` 归零自动回全；运行 `npx vitest run tests/client/tabs/deliverables-tab-states.spec.ts` 中 `BUG-517` 相关断言红
- 绿：`sessionId` 切换重置 `setFilter("all")`，计数归零时自动从 `active`/`archive` 退回 `all`；同一命令 `npx vitest run tests/client/tabs/deliverables-tab-states.spec.ts` 全绿
- 提交：commit a6ce9253
