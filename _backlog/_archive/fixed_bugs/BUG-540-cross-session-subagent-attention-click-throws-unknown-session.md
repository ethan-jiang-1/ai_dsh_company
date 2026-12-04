---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-540：点击 `AttentionTab` 或 `CompanyHqPage` 跨会话子代理待办抛出 `sessions.retain: unknown session <childId>`

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（跨会话子代理待办改传结构化 targetSession）

## 症状

在同一工作区拥有 `>= 2` 个 Lead 会话时（例如页面刷新后尚未逐一点开 `leadB`），`subagentHistoryTargets` 已正确扫出未打开 Lead 名下子代理 `childB` 的待审批/待问询并展示在右栏「待办」（`AttentionTab`）与总部「总览」（`CompanyHqPage`）；但点击该条待办的「去处理 / 打开会话」按钮直接抛出未捕获异常 `Error: sessions.retain: unknown session <childId>`，完全无法跳转。

## 运行面

- `client`：
  - `packages/company-pack/src/client/tabs/AttentionTab.tsx`（第 338-346 行）
  - `packages/company-pack/src/client/tabs/company-tab-registration.ts:78-81`
  - `packages/company-pack/src/client/ux/company-hq.tsx:972-979`
  - `packages/company-pack/src/client/ux/register-s3-ux.ts:142-145`
  - `packages/company-pack/src/client/presence/attention-history.ts`（第 130-136、219-254 行）
- 上游权威：`vendor/dsh/packages/api/session-controller/src/client/sessions/manager.ts`（第 135-143、160-181、324-339 行）、`vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts`（第 279-281、500-525 行）。

## 复现

```sh
npx vitest run tests/client/presence/attention-history.spec.ts tests/client/tabs/attention-tab.spec.ts tests/client/ux/company-hq.spec.ts -t BUG-540
```

对接真实 `vendor/dsh` `SessionManager` 实测（`leadB` 未加载，仅通过 `subagentCatalog` 投影发现 `child-b` 待办）：点击 `AttentionTab` 与 `CompanyHqPage` 处理按钮均抛出 `sessions.retain: unknown session child-b`；改传 `{ parentSessionId: 'lead-b', childSessionId: 'child-b', mode: 'continuable' }` 则正常打开。

## 根因与证据

1. `readPendingAcrossSessions` 仅把 `item.jumpTo` 设为裸字符串 `childId`，未附带 `parentSessionId` 与 `mode`。
2. `AttentionTab.tsx:342` 与 `company-hq.tsx:976` 直接将裸 `childId` 传给 `uiWorkspace.openSession(childId)`。
3. 真实 DSH 的 `SessionManager.subagentAddress(childId)` 仅从已打开/已加载的 `projectionStores` 与 `summaries` 查子会话，未打开的 `leadB` 下的持久化子会话 `childB` 必须传入结构化 `{ parentSessionId, childSessionId, mode }` 才能定位。

## 失败类与同类排查

- 失败类：**跨会话子代理历史跳转丢失 `parentSessionId` + `mode` 结构化地址**。
- 同类排查：与 `makeOpenMember`（`member-navigation.ts`）对比，后者对子会话已传结构化目标。

## 修复方案与范围

- 在待办项结构中保留子会话的 `parentSessionId`（及可选 `mode`），`AttentionTab` 与 `CompanyHqPage` 跳转时传入 `{ parentSessionId, childSessionId, mode }` 给 `openSession`。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述对接真实 `SessionManager` 复现中点击未打开 Lead 下的子代理待办不再抛 `unknown session`，成功导航到目标子会话。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/attention.ts`、`packages/company-pack/src/client/presence/attention-history.ts`、`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`、`packages/company-pack/src/client/ux/register-s3-ux.ts`
- 红：旧版点击跨会话子代理待办仅传裸 `childId` 给 `openSession`，真实 `SessionManager.retain` 抛 `unknown session`；运行 `npx vitest run tests/client/presence/attention-history.spec.ts tests/client/tabs/attention-tab.spec.ts tests/client/ux/company-hq.spec.ts -t BUG-540` 红
- 绿：保留 `targetSession { parentSessionId, childSessionId, mode }` 并经 `resolveAttentionOpenTarget` 打开子代理视图；同一命令 `npx vitest run tests/client/presence/attention-history.spec.ts tests/client/tabs/attention-tab.spec.ts tests/client/ux/company-hq.spec.ts -t BUG-540` 全绿
- 提交：commit 46bc57a1
