---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-585：`LiveMatterDesk` 与 `DelegationFlowPanel` 为 `mode: 'external'` 子代理暴露可点击推门入口（打开报错空窗）

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（`LiveMatterDesk` 与 `DelegationFlowPanel` 拦截 `mode: "external"` 推门并补双语模式文案）

## 症状

当会话 `subagentCatalog` 或 `companySessionPulse.seats` 含 `mode: 'external'`（无本地 DSH 子会话的外部代理）条目时：
1. `LiveMatterDesk`（「本案现场」）仍为该席位渲染可点击的 `查看只读现场 ↗` 按钮，点击后导航至不存在的 `dsh-resource://subagentchat/session/<id>?mode=unknown`，在右栏打开报错面板；
2. `DelegationFlowPanel`（「委派流程」）同样将该节点设为 `role="button"` 可点击推门。

## 运行面

`packages/company-pack/src/client/tabs/live-matter-desk.tsx`（`mergeExecutiveSeats`）、`packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx`（`canInspect`）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/ux/company-hub-tabs.spec.ts tests/client/tabs/delegation-flow-panel.spec.ts
```

实测：喂入 `mode: 'external'` 的 `pulseSeats` 或 `treeNodes` 时，`mergeExecutiveSeats` 仍产出非空 `childSessionId`，`DelegationFlowPanel` 仍赋予 `data-clickable="true"`。

## 根因与证据

`live-matter-desk.tsx:245` 仅在第一段 `rows` 循环中判断 `isExternal = node?.mode === 'external'` 并将 `childSessionId` 置 `null`，但第二段 `pulseSeats`（第 260-285 行）直接回写 `seat.childSessionId` 未检查 `external`，第三段 `treeNodes`（第 287-306 行）无条件设 `childSessionId: node.id`。同时 `DelegationFlowPanel.tsx:81` 计算 `canInspect` 未排除 `node.mode === 'external'`。

## 失败类与同类排查

- 失败类：#9 client UI / DSH 0.2.2 `subagentCatalog` `external` 过滤与推门边界（`tests/failure-classes.md`）。
- 同类排查：核查 `presence.ts`（已过滤 `external`）与 `attention-history.ts`（已过滤 `external`），补齐 `live-matter-desk.tsx` 与 `DelegationFlowPanel.tsx` 最后两处漏网点。

## 修复方案与范围

- `mergeExecutiveSeats`：在三段合并中统一判定 `isExternal`（`node?.mode === 'external' || seat.mode === 'external'`），`external` 条目一律 `childSessionId: null` 且 `mode: 'unknown'`；
- `DelegationFlowPanel.tsx:81`：`canInspect` 增加 `&& node.mode !== 'external'`；
- 补充 `BUG-585` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-585` 回归用例验证 `mode: 'external'` 经 `pulseSeats` / `treeNodes` 进入 `mergeExecutiveSeats` 后 `childSessionId === null` 且 `DelegationFlowPanel` 不可点击推门；先红后绿；
- `pnpm exec vitest run tests/client/ux/company-hub-tabs.spec.ts tests/client/tabs/delegation-flow-panel.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx`、`packages/company-pack/src/client/locales.ts`、`tests/client/ux/company-hub-tabs.spec.ts`、`tests/client/tabs/dag-panel.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ux/huddle-ribbon.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/lib/delegation/delegation-tree.spec.ts tests/client/tabs/dag-panel.spec.ts` → 5 failed（`BUG-585`：`mode: "external"` 子代理仍暴露可点击推门按钮并误标为单次模式）
- 绿：三段合并与 `DelegationFlowPanel` 守卫 `mode !== "external"` 并新增 `delegation.mode.external`，复跑 `npx vitest run tests/client/ux/huddle-ribbon.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/lib/delegation/delegation-tree.spec.ts tests/client/tabs/dag-panel.spec.ts` → 38/38 PASS
- 提交：commit b0114c90
