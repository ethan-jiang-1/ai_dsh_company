---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-623：`synthesizeTeamViewFromCatalog` 让 DSH 0.2.2 继承的 `agentPreset: 'ceo'` 盖过 `subagentCatalog` 角色名/标签且忽略活体投影

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `2a48e001`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

在 DSH 0.2.2 下，CEO 派出的续驶型子代理如果继承了父会话 `agentPreset: 'ceo'`，且其兄弟同名为编号后缀（如 `name: 'vp-eng-q3'`）或模型未传名（`name: 'agent-1'`, `label: 'VP-Eng: 架构复核'`）：
1. `synthesizeTeamViewFromCatalog` 优先取继承来的 `'ceo'`，忽略 `normalizeSeatRoleId(rawName)` 与 `rawLabel`；
2. 随后 `memberDisplayKey` 把 `vp-eng-q3` / `agent-1` 归并成 `'ceo'`，`LiveMatterDesk`、`TasksPanel`、`BoardPanel`、`DagPanel` 与动态日志全部把该高管错误标成 **`CEO · 首席执行官`**（导致 `@` 转回主会话按钮也指错对象）；
3. `presence.ts` 只读冷态 `byId[entry.id].projectionValues`，遗漏活体挂载子代理的 `projectionsBySession`。

## 运行面

`packages/company-pack/src/lib/presence/presence.ts`、`packages/company-pack/src/client/data/use-company-data.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/lib/presence/presence.spec.ts tests/client/ux/company-hub-tabs.spec.ts
```

构造 `subagentCatalog` 条目 `{ id: 'c1', mode: 'continuable', name: 'agent-1', label: 'VP-Eng: review' }`（或 `name: 'vp-eng-q3'`），且 `byId['c1'].projectionValues.agentPreset === 'ceo'`，调用 `synthesizeTeamViewFromCatalog` → `member.preset` 错为 `'ceo'`，`LiveMatterDesk` 标成 `CEO · 首席执行官`。

## 根因与证据

`delegation-tree.ts:324-342`（`BUG-600`）已修过 `subagentCatalog` `name` / `label` 优先于继承 `'ceo'` 的解析，但同宗生产者 `packages/company-pack/src/lib/presence/presence.ts:194-205` 仍写 `childPreset ?? (rawName ...)`（`'ceo'` 抢先命中）且完全未检查 `rawLabel` 与 `projectionsBySession`。

## 失败类与同类排查

- 失败类：#6 会话投影读模型 + #9 角色身份展示（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：对照 `delegation-tree.ts` 与 `presence.ts`：前者已由 `resolveSessionDisplayRole` 修复，后者是唯一残余读面。

## 修复方案与范围

- `packages/company-pack/src/lib/presence/presence.ts` & `use-company-data.ts`：
  1. 向 `synthesizeTeamViewFromCatalog` 传入并合并 `projectionsBySession` 与 `byId` 投影；
  2. 当子会话 `agentPreset` 为空或继承自 `'ceo'` 时，优先按 `subagentCatalog` 的有效 `name`（排除 `agent-N`）与 `label` 解析真实高管角色，最后才回落 `'ceo'`；
- `tests/lib/presence/presence.spec.ts` & `tests/client/ux/company-hub-tabs.spec.ts`：新增 `BUG-623` 测试（先红后绿）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/lib/presence/presence.spec.ts tests/client/ux/company-hub-tabs.spec.ts` 全绿（`agent-1`+`label: 'VP-Eng: ...'` 与 `vp-eng-q3` 均正确标为 `vp-eng`，并合并活体投影）。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/use-company-data.ts`、`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/presence/attention-history.ts`、`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`packages/company-pack/src/client/tabs/DeliverablesTab.tsx`、`packages/company-pack/src/client/tabs/LedgerTab.tsx`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`、`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/register-s3-ux.ts`、`packages/company-pack/src/client/wiring/attention-source.ts`、`packages/company-pack/src/client/wiring/member-navigation.ts`、`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`packages/company-pack/src/lib/presence/presence.ts`、`tests/client/data/company-data-lifecycle.spec.ts`、`tests/client/presence/attention-history.spec.ts`、`tests/client/tabs/attention-tab.spec.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/company-hub-tabs.spec.ts`、`tests/client/wiring/attention-source.spec.ts`、`tests/client/wiring/member-navigation.spec.ts`、`tests/lib/delegation/delegation-tree.spec.ts`、`tests/lib/presence/presence-board.spec.ts`
- 红：新增普通 fork 归类/unknown mode、子代理 `mainView` 锚定、继承 `ceo` 覆写与 depth-2 BFS/切盘清 `boundaries`+`loadSeq` 共 10 个负例后，实跑 9 档 vitest 10 failed（`npx vitest run tests/lib/delegation/delegation-tree.spec.ts tests/client/presence/attention-history.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/wiring/member-navigation.spec.ts tests/lib/presence/presence-board.spec.ts tests/client/data/company-data-lifecycle.spec.ts tests/client/tabs/attention-tab.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/client/ux/company-hq.spec.ts`）
- 绿：补齐 `isSubagentEntry`/`resolveRootSessionId`/`useLeadCompanySessionPulse`、`synthesizeTeamViewFromCatalog` 名册优先及 `subagentHistoryTargets` BFS 与 `loadSeqRef` 重置后，15 档 228 用例与 `pnpm typecheck && pnpm lint && pnpm dup`（`failOpenUndefined` 降至 51）全绿（`npx vitest run tests/lib/delegation/delegation-tree.spec.ts tests/client/presence/attention-history.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/wiring/member-navigation.spec.ts tests/lib/presence/presence-board.spec.ts tests/client/data/company-data-lifecycle.spec.ts tests/client/tabs/attention-tab.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/client/ux/company-hq.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 2a48e001
