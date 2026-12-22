---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-938：`createMergedAttentionObservable`：cwd 从 undefined 变已知但候选集不变时 `syncFromSessions` 提前 return → 跨工作区 live attention 留在角标快照里（最长 15s；refreshMs:0 时永久）

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 9455f4f3

## 症状
`byId.cur` 的 `cwd` 一开始 undefined（会话刚建/清单未加载）、`byId.other` 的 cwd='/ws-other'，attentionRegistry 有一条 other 的 approval。cwd 未知时 `computeMerged` 的 `typeof baseCwd !== 'string'` 分支放行 → 角标含 other。随后 cur.cwd 到达（sessionsList notify → syncFromSessions），但 `scanPlanFromSnapshot` 的 key 只由 `id@revision` + excludedSig 组成，候选集不变 → `plan.key === lastScanKey` 早退 → 不 recompute → 快照仍含 other；只有显式 `refresh()` 才清。`refreshMs:0` 时永久。

## 运行面
`client`（`packages/company-pack/src/client/contract/attention-source.ts:328-341`、`:160-178`、`:271-284`）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w6-merged-cwd-stale-probe.ts
```
实跑输出：
```text
initial ids (cwd unknown, allowed to pass): [ 'approval:other:apr-other' ]
after cwd arrives, ids: [ 'approval:other:apr-other' ]
STALE cross-workspace retained? true
after explicit refresh(), ids: []
```

## 根因与证据
- `attention-source.ts:328-341` 的 `syncFromSessions(force)`：`const plan = scanPlanFromSnapshot(...); if (!force && plan.key === lastScanKey) return` —— 早退、不 `recompute()`。
- `scanPlanFromSnapshot`（`:160-178`）的 key 只编 `targets`（id@revision）与 `excludedSig`；`cwd` 不在 key 里（cwd undefined→已知、候选 ids 不变时 key 相同）。
- 过滤在 `computeMerged`（`:271-284`）：`typeof baseCwd !== 'string'` 时全部放行；cwd 已知后应 `itemCwd === baseCwd`。
- 对照 `AttentionTab.tsx:142-148` 的 hostCwd 是直接依赖 `byId`，面板自身正确；坏的是共享 `attentionObservable`（顶栏/侧栏角标、HQ）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client UI）与 `#1`（纯逻辑）。
- 同类排查：key 还漏了 `cwd` / `byId` 结构（只编 id@revision）；`boundaryState` 也没有「cwd 未知」维度。上轮 round3 presence 候选 2，本轮首次真 observable 实跑确认。

## 修复方案与范围
- 根因方向（未修）：把 baseCwd 纳入 scan key；或 sessionsList notify 时若 cwd 变了强制 recompute。补「cwd 迟到 → 跨工作区项被清」负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- cwd 从 undefined 变 `/ws-cur` 后，`approval:other:apr-other` 立即从 merged ids 中消失（无需显式 refresh）。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/attention-source.ts`、`tests/client/wiring/attention-source.spec.ts`
- 红：临时从 scan key 移除 baseCwd后 `pnpm exec vitest run tests/client/tabs/attention-tab.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/contract/workspace-text.spec.ts` → 4 failed / 70 passed（BUG-938 断言红）
- 绿：接回后 `pnpm exec vitest run tests/client/tabs/attention-tab.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/contract/workspace-text.spec.ts` → 74 passed
- 提交：commit 9455f4f341739dded38cd269ad06d9864246250b
