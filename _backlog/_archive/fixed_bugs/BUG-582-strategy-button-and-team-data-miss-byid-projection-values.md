---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-582：DSH 0.2.2 下 `StrategyButton`、`useCompanyData` 与 `TasksPanel` 遗漏 `byId[id].projectionValues` 回退

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（客户端策略按钮、公司数据与任务板统一合并 `byId[id].projectionValues`）

## 症状

在 DSH 0.2.2 中，当实时 `projectionsBySession` 尚未水合（或打开子代理会话时其父 Lead 会话未挂载实时投影仓）：
1. `StrategyButton`（`策略：自动`）读不到 `agentPreset` 与阶段投影，静默返回 `null` 且跳过加载 `.dsh-company/startup.json`；
2. `useCompanyData`（第 124 行）虽已为 `subagentCatalog`（第 126 行）补上 `byId[lead].projectionValues` 回退，但 `agentTeam` 仅读 `projectionsBySession[lead]`，导致在子代理会话侧看作战室任务板/DAG 丢失 Lead 的团队任务投影；
3. `TasksPanel`（`TasksAction` 第 145 行）同样仅读 `projectionsBySession[leadOf(sessionId)]?.values.agentTeam`。

## 运行面

`packages/company-pack/src/client/startup/StrategyButton.tsx`、`packages/company-pack/src/client/data/use-company-data.ts`、`packages/company-pack/src/client/tabs/TasksPanel.tsx`。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/startup/strategy-button.spec.ts tests/client/company-data-lifecycle.spec.ts tests/client/tabs/tasks-panel.spec.ts
```

实测：向三处传入仅含 `byId[id].projectionValues`（`projectionsBySession` 为空）的 DSH 0.2.2 快照时，`StrategyButton` 不渲染、`useCompanyData` 与 `TasksPanel` 任务数归零。

## 根因与证据

DSH 0.2.2 `session/list` 将冷会话与非当前主视图 Lead 的投影摘要下发至 `byId[id].projectionValues`，而上述三处仍只读 `projectionsBySession[id]?.values`。

## 失败类与同类排查

- 失败类：#9 client UI / DSH 0.2.2 会话投影读面契约（`tests/failure-classes.md`）。
- 同类排查：与 `BUG-581` 共享同一根因；同时检查 `company-hq.tsx:1056` 与 `attention-source.ts:165` 的合并语义，确保全 client 消费面一致按 `{ ...summaryValues, ...liveValues }` 读取。

## 修复方案与范围

- `StrategyButton.tsx`：合并 `byId?.[sessionId]?.projectionValues` 与 `projectionsBySession[sessionId]?.values`；
- `use-company-data.ts:124` 与 `TasksPanel.tsx:145`：读取 `agentTeam` 时回退 `state.byId?.[lead]?.projectionValues?.agentTeam`；
- 补充 `BUG-582` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-582` 回归用例覆盖 `StrategyButton`、`useCompanyData` 与 `TasksPanel` 在仅 `byId[id].projectionValues` 存在时的渲染与数据派生，先红后绿；
- `pnpm exec vitest run tests/client/startup/strategy-button.spec.ts tests/client/company-data-lifecycle.spec.ts tests/client/tabs/tasks-panel.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/startup/StrategyButton.tsx`、`packages/company-pack/src/client/data/use-company-data.ts`、`packages/company-pack/src/client/tabs/TasksPanel.tsx`、`tests/client/startup/strategy-panel.spec.ts`、`tests/client/data/company-data-lifecycle.spec.ts`、`tests/client/tabs/company-tabs-body.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ui/role-badge.spec.ts tests/client/ux/session-chrome.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/data/company-data-lifecycle.spec.ts tests/client/tabs/company-tabs-body.spec.ts` → 5 failed（`BUG-582`：`StrategyButton` / `useCompanyData` / `TasksPanel` 在 `projectionsBySession` 未水合时读不到 `byId` 投影返回空）
- 绿：接入 `readSessionProjectionValues` / `mergeSessionProjectionValues` 后复跑 `npx vitest run tests/client/ui/role-badge.spec.ts tests/client/ux/session-chrome.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/data/company-data-lifecycle.spec.ts tests/client/tabs/company-tabs-body.spec.ts` → 55/55 PASS
- 提交：commit b0114c90
