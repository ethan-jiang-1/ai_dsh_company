---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-599：`CompanyTurnTailCard` 未感知 DSH 0.2.2 `turn.data.get('deliverables')`，原生交付卡同回合渲染时未切换紧凑去重态

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

在真浏览器打开包含 3 张 DSH 原生交付物卡片（「打开交付物」，由 `ui-deliverables` 渲染）的动议回合时，其下方的 `CompanyTurnTailCard`（`[data-company-turn-tail]`）仍渲染为 `data-turn-tail-compact="false"` 完整 40px 里程碑大卡，与上方 3 张交付物大卡纵向堆叠、信息重复，违背 V6.5 Slice 3「同回合原生交付卡已渲染时自动收敛为单行紧凑去重条」的视觉减噪契约。

## 运行面

`packages/company-pack/src/client/ux/company-turn-tail.tsx`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ux/company-turn-tail.spec.ts
```

在 `turn` 同时带有 `company-turn-summary`（例如 `hasDelegation: true` 但根回合无直接 `tool/call: present`）且 `turn.data.get('deliverables')` 包含 `presented: [{ ... }]`（或 `changes` 非空）时渲染 `CompanyTurnTailCard` → 错误渲染 `data-turn-tail-compact="false"` 完整大卡而非 `data-turn-tail-compact="true"` 紧凑条。

## 根因与证据

1. `packages/company-pack/src/client/ux/company-turn-tail.tsx`（L58/L117/L209）仅在根会话出现 `tool/call` 名称严格为 `'present'` 且成功 `tool/result` 时才置 `summary.hasDeliverable = true`，并仅据 `summary.hasDeliverable` 决定 `compact` 模式；
2. 在 DSH 0.2.2（`vendor/dsh/packages/client/ui-deliverables/src/client/Deliverables.tsx:45-49`）中，`ui-deliverables` 依据 `turn.data.get('deliverables')`（汇总 `deliverables/presented` 事件与 `changes`，涵盖 PTC / 子代理 / 系统触发的交付呈现）决定是否渲染原生交付物卡片；`CompanyTurnTailCard` 已通过 props 拿到完整的 `turn` 对象，却未读取 `turn.data.get('deliverables')`。

## 失败类与同类排查

- 失败类：#9 client UI（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：检查 `company-turn-tail.tsx` 所有里程碑分支与 `turn.data` 读取点，确认 `hasDeliverable` 仅此一处判断紧凑态。

## 修复方案与范围

- 在 `company-turn-tail.tsx` 新增纯判别函数 `hasNativeTurnDeliverables(turn)`：读取 `turn.data.get('deliverables')`，当 `presented` 非空数组或 `changes !== undefined` 时返回 `true`；
- `CompanyTurnTailCard` 将 `hasDeliverable = summary.hasDeliverable || hasNativeTurnDeliverables(turn)` 用于紧凑去重态判断与里程碑摘要口径；
- 新增 `BUG-599` 单测覆盖 `presented` 非空、`changes` 非空以及两者均空时的行为（先红后绿）。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-599` 用例验证：根回合无直接 `present` 工具调用但 `turn.data.get('deliverables')` 存在 `presented` 或 `changes` 时，`CompanyTurnTailCard` 自动切至 `data-turn-tail-compact="true"`，无交付物时仍保持完整里程碑卡；先红后绿；
- `npx vitest run tests/client/ux/company-turn-tail.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-turn-tail.tsx`、`tests/client/ux/company-turn-tail.spec.ts`
- 红：`CompanyTurnTailCard` 未读取 `turn.data.get('deliverables')` 时原生交付回合保持 `data-turn-tail-compact="false"`（1 failed），实跑 `npx vitest run tests/client/ux/company-turn-tail.spec.ts` 失败
- 绿：新增 `hasNativeTurnDeliverables` 严格识别 `presented` 或 `ChangesTurnData`（`seq: number`）并切换紧凑去重态（5/5 PASS），实跑 `npx vitest run tests/client/ux/company-turn-tail.spec.ts` 全绿
- 提交：commit 01319ad8
