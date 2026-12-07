---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-601：`createLeadLookup` 仅向上跳 1 层破坏 2 级子会话（CEO → VP → Worker）归属，且 HQ 传原始 `archivedSet` 给工坊漏滤已归档父会话下的子会话

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

1. 当 CEO 委派 VP（depth 1）、VP 再委派 Worker（depth 2，`presets/ceo/agent.cordis.yml:168-171` 明确允许 2 级委派）后，用户在侧栏打开 depth-2 Worker 会话：`leadOf(workerId)` 返回的是 VP 的会话 ID 而不是根 CEO Lead 会话 ID，导致协作网络 `agentTeam` 投影读取、`follow` 事件订阅、`workspaceFiles` 根定位与 `relayMentionToMain` / `prefillPromptToMain` 回跳全部错指 VP 会话而非根 Lead；
2. Dream Team HQ 渲染 `HqCultivationWorkshop` 时传入了未沿父链展开的原始 `archivedSet`（而非已计算好的 `expandedArchivedSet`），导致已归档父会话下的子会话/工坊子链在班子工坊里未被视作已归档。

## 运行面

`packages/company-pack/src/client/wiring/company-session-adapters.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/wiring/company-session-adapters.spec.ts tests/client/ux/company-hq.spec.ts
```

1. 调用 `createLeadLookup` 传入 `workerId -> parentSessionId: vpId -> parentSessionId: ceoId` → 返回 `vpId` 而非 `ceoId`（若存在环则亦缺防环保护）；
2. 在 `company-hq.tsx:1853` 检查传入 `HqCultivationWorkshop` 的 `archivedSet`：父会话在 `archivedSet` 中但其子会话不在 `archivedSet` 时，子会话未被判为已归档。

## 根因与证据

1. `packages/company-pack/src/client/wiring/company-session-adapters.ts:29-34`：
   ```ts
   export function createLeadLookup(sessions: SubagentAddressLookup): (sessionId: string) => string {
     return (sessionId) => sessions.subagentAddress(sessionId)?.parentSessionId ?? sessionId
   }
   ```
   仅做单跳查找，未像 `attention-source.ts:88-114` 那样沿父链一路回溯至根会话；
2. `packages/company-pack/src/client/ux/company-hq.tsx:1853` 将 `archivedSet={archivedSet}` 传给 `HqCultivationWorkshop`，遗漏了同文件已按 `BUG-563` 计算好的 `expandedArchivedSet`。

## 失败类与同类排查

- 失败类：#1 纯逻辑/读模型 + #9 client UI（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局核对 `company-hq.tsx` 内所有使用 `archivedSet` 的位置，确认 `HqCultivationWorkshop` 是唯一漏传 `expandedArchivedSet` 的消费方；核对 `subagentAddress` 调用点确认 `createLeadLookup` 是所有 `leadOf` 注入的唯一提供者。

## 修复方案与范围

- `company-session-adapters.ts`：`createLeadLookup` 使用 `visited` 集合防环，沿 `sessions.subagentAddress(cur)?.parentSessionId` 循环回溯直至根会话（支持任意深度 depth >= 2，遇到环或无父立即收敛返回当前根）；
- `company-hq.tsx:1853`：将 `archivedSet={archivedSet}` 改为 `archivedSet={expandedArchivedSet}`；
- 补充 `BUG-601` 回归用例（depth-2、depth-3、环保护，以及 HQ 工坊收到展开后的已归档子会话集；先红后绿）。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-601` 用例验证：① `createLeadLookup` 对 `worker -> vp -> ceo` 返回 `ceo` 且对环状引用安全终止；② `CompanyHqPage` 传给 `HqCultivationWorkshop` 的归档集合包含已归档父会话下的子会话；先红后绿；
- `npx vitest run tests/client/wiring/company-session-adapters.spec.ts tests/client/ux/company-hq.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/company-session-adapters.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/wiring/company-session-adapters.spec.ts`、`tests/client/ux/company-hq.spec.ts`
- 红：`createLeadLookup` 单跳使 depth-2 Worker 返回 VP 会话且 HQ 向工坊传原始 `archivedSet` 漏滤归档子会话（2 failed），实跑 `npx vitest run tests/client/wiring/company-session-adapters.spec.ts tests/client/ux/company-hq.spec.ts` 失败
- 绿：`createLeadLookup` 全链防环回溯至根 Lead 且工坊接入 `expandedArchivedSet`（35/35 PASS），实跑 `npx vitest run tests/client/wiring/company-session-adapters.spec.ts tests/client/ux/company-hq.spec.ts` 全绿
- 提交：commit 01319ad8
