---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-598：`HuddleRibbon` 在 `stage === 'delivered'` 吞掉后续遇阻/待批丝带，且委派读模型忽略实时 `projectionsBySession`

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

1. 在真浏览器实测多轮动议会话（第 1 轮已交付过成品进入 `stage === 'delivered'`，第 2 轮某位高管如 VP-Eng 委派遇阻或存在待批签核）时，收起右侧边栏后输入区上方的 `HuddleRibbon`（`[data-company-huddle-ribbon]`）**完全消失（`null`）**，用户在收起右栏的情况下收不到任何遇阻/待批提醒；
2. 当会话已水合为活会话、投影已实时更新到 `projectionsBySession[id].values` 时，`buildDelegationTree`、`reconcilePulseDelegations`、`LiveMatterDesk` 与 `DagTab` 仍只读可能滞后的 `byId[id].projectionValues`，导致子代理卡片在「遇阻 / 已交稿」与新派发席位状态之间停在过期快照。

## 运行面

`packages/company-pack/src/client/ux/huddle-ribbon.tsx`、`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/tabs/company-tabs.tsx`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ux/huddle-ribbon.spec.ts tests/lib/delegation/delegation-tree.spec.ts
```

1. 构造一个 `stage === 'delivered'`（`presentedCount > 0`）且 `failedCount > 0`（或 `pendingSignoffs > 0`）的公司会话，右栏收起 → `HuddleRibbon` 返回 `null`；
2. 在 `byId[childId].projectionValues` 为旧终态而 `projectionsBySession[childId].values` 已更新为 `companyDelegationTerminal.lastTurnEnd = 'interrupted'` 时调用 `reconcilePulseDelegations` / `buildDelegationTree` → 仍误判为 `'done'`。

## 根因与证据

1. `packages/company-pack/src/client/ux/huddle-ribbon.tsx:267` 将遇阻/待批丝带的显示条件写死为 `stage === 'initiative' && (pendingCount > 0 || failedCount > 0)`，漏掉了 `stage === 'delivered'`（一旦某会话之前交付过成品，`deriveCompanySessionStage` 返回 `'delivered'`，后续轮次的遇阻与待批均被永久吞掉）；
2. `reconcilePulseDelegations`（`huddle-ribbon.tsx:163-171,196`）、`buildDelegationTree`（`delegation-tree.ts:140-157`）、`LiveMatterDesk`（`live-matter-desk.tsx:395,402`）与 `DagTab`（`company-tabs.tsx:151-154`）均未按 `mergeSessionProjectionValues` 合并实时 `projectionsBySession[id]?.values` 与冷摘要 `byId[id]?.projectionValues`。

## 失败类与同类排查

- 失败类：#1 纯逻辑/读模型 + #9 client UI（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：对照 Round 1 `BUG-581/582` 统一合并逻辑，本次补齐反方向（`byId`-only 漏合并 `projectionsBySession`）的全部委派读点：`huddle-ribbon.tsx`、`delegation-tree.ts`、`live-matter-desk.tsx`、`company-tabs.tsx`。

## 修复方案与范围

- `huddle-ribbon.tsx`：将 `stage === 'initiative'` 放宽为 `stage !== 'normal'`（覆盖 `'initiative'` 与 `'delivered'`）；将 `projectionsBySession` 传入 `reconcilePulseDelegations`，通过 `mergeSessionProjectionValues` 合并子会话实时投影与 `byId` 冷投影；
- `delegation-tree.ts`：`buildDelegationTree` 接收可选 `projectionsBySession` 并在读取每个节点的 `subagentCatalog`、`agentTeam`、`agentPreset`、`subagentTiming`、`companyDelegationTerminal` 时优先合并 `projectionsBySession[id]?.values`；
- `live-matter-desk.tsx` 与 `company-tabs.tsx`（`DagTab`）：订阅并传入 `projectionsBySession`，保证实时水合投影立即反映到作战室席位与协作网络。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-598` 回归用例验证：① `stage === 'delivered'` 下 `failedCount > 0` 或 `pendingSignoffs > 0` 且右栏收起时 `HuddleRibbon` 正常渲染遇阻/待批丝带；② `reconcilePulseDelegations` 与 `buildDelegationTree` 优先消费实时 `projectionsBySession[id].values` 覆盖陈旧 `byId[id].projectionValues`；先红后绿；
- `npx vitest run tests/client/ux/huddle-ribbon.spec.ts tests/lib/delegation/delegation-tree.spec.ts tests/client/tabs/live-matter-desk.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/huddle-ribbon.tsx`、`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/tabs/company-tabs.tsx`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`、`tests/client/ux/huddle-ribbon.spec.ts`、`tests/lib/delegation/delegation-tree.spec.ts`
- 红：限制 `stage === 'initiative'` 且委派读面忽略 `projectionsBySession` 时 delivered 后遇阻丝带消失且读面读旧终态（2 failed），实跑 `npx vitest run tests/client/ux/huddle-ribbon.spec.ts tests/lib/delegation/delegation-tree.spec.ts` 失败
- 绿：放宽至 `stage !== 'normal'` 且全量委派读面合并实时 `projectionsBySession` 并保留旧 `agentTeam.members` 键值（25/25 PASS），实跑 `npx vitest run tests/client/ux/huddle-ribbon.spec.ts tests/lib/delegation/delegation-tree.spec.ts` 全绿
- 提交：commit 01319ad8
