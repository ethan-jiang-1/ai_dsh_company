---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-605：普通 `standard` 会话右侧原生指南页仍泄漏公司页签入口（`作战室` / `档案室`），且自定义指南入口卡揭示已开页签后遗留僵尸指南标签

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

Round 1 `BUG-593` 让 `CompanyGuideHub` 在非公司 `standard` 会话退让给 DSH 0.2.2 原生 `GuideBody`，但遗留了两处同类半边缺陷：
1. 在 `standard` 会话右侧边栏点 `+` 打开原生「开始 / Guide」页，DSH 原生 `GuideBody` 仍会枚举公司包注册的 `guide` 条目并渲染 `GuideEntryWithTabInfo`，导致**非公司 `standard` 会话界面直接泄漏 `作战室`（War Room）与 `档案室`（Archives）卡片**；
2. 当窗格内已经打开「作战室」或「档案室」时，从原生 `GuideBody`（或任意使用 `sidebar.right.tab.guide.entry` 的指南视图）点击 `GuideEntryWithTabInfo` 卡片，它只调 `paneOpenTab(kind, { replaceTab: true })` 而漏调 `info.tab.actions.close?.()`，在 DSH 0.2.2 下切回已开页签后**旧「开始」页签变成僵尸标签滞留在页签条里**。

## 运行面

`packages/company-pack/src/client/ui/tab-icons.tsx`、`packages/company-pack/src/client/ui/styles.ts`（`company-tab-registration.ts` 已通过 `scope: 'session'` 透传 `sessionId`/`useSessions` 无需改动）。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ui/tab-icons.spec.ts tests/client/ux/company-guide.spec.ts
```

1. 渲染 `GuideEntryWithTabInfo` 传入带 `openTab` 与 `close` spy 的 `useTabInfo`，点击卡片 → 仅调用 `openTab(kind, { replaceTab: true })`，未调用 `close()`；
2. 在 `standard` 会话上下文渲染 `GuideEntry` → 仍展示 `作战室`/`档案室` 卡片而非对非公司会话隐藏。

## 根因与证据

1. `packages/company-pack/src/client/ui/tab-icons.tsx:238-246`：`GuideEntryWithTabInfo` 的 `onSelect` 仅调用 `paneOpenTab(kind, { replaceTab: true })`，未按 `vendor/dsh/packages/client/ui-sidebar-right/src/client/tabs/guide/GuideBody.tsx:138-141` 与 `README.md:121` 要求紧跟 `info?.tab?.actions?.close?.()`；
2. `packages/company-pack/src/client/tabs/company-tab-registration.ts:157-158` 注册 `sidebar.right.tab.guide.entry` 时未注入当前会话是否为非公司 `standard` 会话的门控，导致 `GuideEntry` 在原生 `GuideBody` 中无条件输出公司页签入口卡片（并留下空 `.entryCell` 占位）。

## 失败类与同类排查

- 失败类：#9 client UI / DSH 0.2.2 `sidebar.right.tab.guide.entry` 契约与 `standard` 隔离（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：核查 `company-guide.tsx`（已由 `BUG-593` 修复）、`tab-icons.tsx` 与 `company-tab-registration.ts`，确认全仓 `sidebar.right.tab.guide.entry` 均汇聚在 `GuideEntryWithTabInfo`。

## 修复方案与范围

- `tab-icons.tsx`：`GuideEntryWithTabInfo` 点击执行 `paneOpenTab(kind, { replaceTab: true })` 后立即调用 `info?.tab?.actions?.close?.()`（与上游 `GuideBody.tsx:139-140` 严格对齐）；同时支持 `isNonCompanySession` 门控（当当前会话为非公司预设如 `standard` 时返回带 `hidden` 标记的空隐藏节点并配合 CSS `:has(> [data-company-guide-entry-hidden]) { display: none }` 折叠外层 `.entryCell` 避免留白）；
- `company-tab-registration.ts`：向 `sidebar.right.tab.guide.entry` 注入基于当前会话预设（合并 `projectionsBySession` 与 `byId`）的 `useSessions` / 非公司判定，使 `standard` 会话原生指南页彻底不露 `作战室` / `档案室`；
- 补充 `BUG-605` 回归用例覆盖 `close()` 调用与 `standard` 会话隐藏（先红后绿）。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-605` 用例验证：① 点击 `GuideEntryWithTabInfo` 依次调用 `openTab(kind, { replaceTab: true })` 与 `close()`；② `standard` 会话下 `GuideEntry` 不渲染 `作战室`/`档案室` 按钮且输出隐藏占位标记，公司会话下正常渲染；先红后绿；
- `npx vitest run tests/client/ui/tab-icons.spec.ts tests/client/ux/company-guide.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/tab-icons.tsx`、`packages/company-pack/src/client/ui/styles.ts`、`tests/client/tabs/company-tab-registration.spec.ts`
- 红：`GuideEntryWithTabInfo` 漏调 `close()` 留僵尸页签且 `standard` 会话指南页泄漏公司卡片（1 failed），实跑 `npx vitest run tests/client/tabs/company-tab-registration.spec.ts` 失败
- 绿：补 `info?.tab?.actions?.close?.()`、对非公司会话返回隐藏节点并配 `[data-sidebar-right-guide] > :has([data-company-guide-entry-hidden])` 折叠占位（9/9 PASS），实跑 `npx vitest run tests/client/tabs/company-tab-registration.spec.ts` 全绿
- 提交：commit 01319ad8
