---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-622：主视图停留在子代理会话时 `LiveMatterDesk`、`DeliverablesTab`、`LedgerTab`、`CompanyGuideHub`、`CompanyHqPage` 与 `RoleProfileTab` 丢失 `leadOf` / 工作区锚定

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `2a48e001`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

当用户在主视图打开一个高管子代理会话（`origin === 'subagent'`，`cwd` 常为 `undefined` 且不在 `workspace.sessionIds` 中）时，多个界面组件未沿父链归回根 Lead 会话：
1. `LiveMatterDesk`、`DeliverablesTab`、`LedgerTab`、`CompanyGuideHub` 从子代理自身 `props.sessionId` 读 `companySessionPulse`（子会话脉冲不含父级席位、在途调用、起始计时 `activeSince` 与 `revision` 刷新），导致在途席位/计时归零且不再随 Lead 交付物更新自动刷新；
2. `CompanyHqPage`（`pickPrimarySession` 与 `register-s3-ux` `mainViewSessionIdOf`）直接过滤掉 `origin === 'subagent'`，在多工作区下点击 HQ 回落去第一个/最近一个工作区（Workspace A），加载错公司的底牌与红线；
3. `RoleProfileTab` 点「直聊该高管」传给 `startRoleSession` 原始子代理 ID，在 `wsSnapshot.items` 找不到匹配项后被 DSH 回落到全局最近活跃的错误工作区新建会话。

## 运行面

`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`DeliverablesTab.tsx`、`LedgerTab.tsx`、`packages/company-pack/src/client/ux/company-guide.tsx`、`company-hq.tsx`、`register-s3-ux.ts`、`packages/company-pack/src/client/index.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ux/company-hub-tabs.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/company-resources.spec.ts
```

1. 主视图打开位于工作区 B 的子代理会话（`origin: 'subagent'`, `parentId: leadB`），同时工作区 A 更近更新；
2. 观察 `LiveMatterDesk` `pulse` 仅读 `props.sessionId`、点击 HQ 打开工作区 A、点 `RoleProfileTab`「直聊该高管」传 `workspaceId: undefined`。

## 根因与证据

1. `live-matter-desk.tsx:453-460` 在算得 `leadSessionId` 前就从 `props.sessionId` 读 `pulse`；`DeliverablesTab.tsx:397-398`、`LedgerTab.tsx:157-158`、`company-guide.tsx:101-104` 均直接读 `props.sessionId` 的投影；
2. `company-hq.tsx:326` 与 `register-s3-ux.ts:58-65` 跳过 `origin === 'subagent'` 却未像 `attention-source.ts:88-134`（`BUG-535`）那样沿 `parentId` 回溯根会话；
3. `index.ts:488-505` `startRoleSession` 直接用原始 `sessionId` 查 `wsSnapshot.items` 漏调 `leadOf(sessionId)`。

## 失败类与同类排查

- 失败类：#9 client 数据面与多工作区隔离（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局检索 `origin === 'subagent'` 与 `startSession(`，`useCompanyData` 与 `attention-source` 已走 `leadOf` / 父链，余下上述 7 处未对齐。

## 修复方案与范围

- `live-matter-desk.tsx`、`DeliverablesTab.tsx`、`LedgerTab.tsx`、`company-guide.tsx`：统一先沿 `leadOf`（或 `useSessions` 父链）取 `leadSessionId` 再读取 `companySessionPulse`；
- `company-hq.tsx` & `register-s3-ux.ts`：当当前 `mainView` 为子代理时沿 `parentId` 防环回溯到根会话参与主会话与当前工作区选型；
- `index.ts:488-505`：`startRoleSession` 先经 `leadOf(sessionId)` 取根会话 ID 再查找 `workspaceId`；
- 补齐 `BUG-622` 单元测试（先红后绿）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/ux/company-hub-tabs.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/company-resources.spec.ts` 全绿（子代理主视图下脉冲、HQ 工作区与新开高管会话均正确锚定所在公司盘）。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/use-company-data.ts`、`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/presence/attention-history.ts`、`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`packages/company-pack/src/client/tabs/DeliverablesTab.tsx`、`packages/company-pack/src/client/tabs/LedgerTab.tsx`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`、`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/register-s3-ux.ts`、`packages/company-pack/src/client/wiring/attention-source.ts`、`packages/company-pack/src/client/wiring/member-navigation.ts`、`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`packages/company-pack/src/lib/presence/presence.ts`、`tests/client/data/company-data-lifecycle.spec.ts`、`tests/client/presence/attention-history.spec.ts`、`tests/client/tabs/attention-tab.spec.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/company-hub-tabs.spec.ts`、`tests/client/wiring/attention-source.spec.ts`、`tests/client/wiring/member-navigation.spec.ts`、`tests/lib/delegation/delegation-tree.spec.ts`、`tests/lib/presence/presence-board.spec.ts`
- 红：新增普通 fork 归类/unknown mode、子代理 `mainView` 锚定、继承 `ceo` 覆写与 depth-2 BFS/切盘清 `boundaries`+`loadSeq` 共 10 个负例后，实跑 9 档 vitest 10 failed（`npx vitest run tests/lib/delegation/delegation-tree.spec.ts tests/client/presence/attention-history.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/wiring/member-navigation.spec.ts tests/lib/presence/presence-board.spec.ts tests/client/data/company-data-lifecycle.spec.ts tests/client/tabs/attention-tab.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/client/ux/company-hq.spec.ts`）
- 绿：补齐 `isSubagentEntry`/`resolveRootSessionId`/`useLeadCompanySessionPulse`、`synthesizeTeamViewFromCatalog` 名册优先及 `subagentHistoryTargets` BFS 与 `loadSeqRef` 重置后，15 档 228 用例与 `pnpm typecheck && pnpm lint && pnpm dup`（`failOpenUndefined` 降至 51）全绿（`npx vitest run tests/lib/delegation/delegation-tree.spec.ts tests/client/presence/attention-history.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/wiring/member-navigation.spec.ts tests/lib/presence/presence-board.spec.ts tests/client/data/company-data-lifecycle.spec.ts tests/client/tabs/attention-tab.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/client/ux/company-hq.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 2a48e001
