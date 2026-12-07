---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-602：`openMemberAside`、`DagTab.inspectAssignee` 与 `PresenceTab` 仍将 `external` / `one-shot` 子代理强转为 `mode=continuable` 坏侧栏页签

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

1. 在协作网络 `DagTab` 中点击某个 `mode === 'external'` 外部子代理节点，或在在场视图 `PresenceTab` 中点击外部/一次性（`one-shot`）队友的侧栏查看按钮时，`openMemberAside` 会把 `'external'` 与 `undefined` 统一强转为 `mode: 'continuable'`，在右侧边栏打开 `dsh-resource://subagentchat/session/<id>?parent=<lead>&mode=continuable`；
2. 对于没有本地 DSH 子会话的 `external` 代理，该页签直接失败成坏页签；对于 `one-shot` 代理，错误打开成 `continuable` 互动态而非只读回看态（`BUG-585` 仅修补了 `LiveMatterDesk` 与 `DelegationFlowPanel`，漏掉这 3 处同类入口）。

## 运行面

`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/wiring/member-navigation.ts`、`packages/company-pack/src/client/tabs/company-tabs.tsx`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`、`packages/company-pack/src/client/tabs/company-tab-registration.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/tabs/company-tabs-smoke.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts
```

1. 渲染 `DagTab` 包含 `{ id: 'ext-1', name: 'vp-eng', mode: 'external' }` 的 `subagentCatalog` 并点击该负责人节点 → 仍触发 `openMemberAside` 打开侧栏；
2. 渲染 `PresenceTab` 包含 `mode: 'one-shot'` 或 `mode: 'external'` 的在场成员并点击查看按钮 → 调用 `openMemberAside(sessionId, row.id)` 丢失 `{ parentId, mode }`，`openMemberAside` 强转成 `mode: 'continuable'`。

## 根因与证据

1. `packages/company-pack/src/client/index.ts:525-544`：`openMemberAside` 未拦截 `target?.mode === 'external'`，且用三元表达式把 `'external'` 与 `undefined` 全部回落为 `'continuable'`；
2. `packages/company-pack/src/client/tabs/company-tabs.tsx:157-180`（`DagTab.inspectAssignee`）：`member` 匹配与 `childNode` 回落均未排除 `mode === 'external'`；
3. `packages/company-pack/src/client/tabs/company-tabs.tsx:255-285`（`PresenceTab`）：直接调 `openMemberAside(props.sessionId, row.id)`，既未过滤 `external` 子代理也未透传 `subagentCatalog` 中真实的 `{ parentId, mode }`。

## 失败类与同类排查

- 失败类：#9 client UI / DSH 0.2.2 `subagentchat` 门控契约（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：对照 `vendor/dsh/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:71-98`（`parseSubagentChatAddress` 显式拒绝 `mode=external`）检查全仓所有 `openMemberAside` / `openSubagentAside` 调用点，确认其余两处（`LiveMatterDesk`、`DelegationFlowPanel`）已在 `BUG-585` 收口，补齐 `index.ts`、`DagTab` 与 `PresenceTab` 即全仓闭环。

## 修复方案与范围

- `index.ts`（抽出纯守卫函数或直接强化 `openMemberAside`）：遇到 `target?.mode === 'external'` 直接 return 拒绝打开无效 `subagentchat` 地址；并在调用方未显式传 `mode` 时优先从 `sessions` 的父会话 `subagentCatalog` 反查真实 `mode`（仍命中 `'external'` 则拦截，命中 `'one-shot'` 则透传 `'one-shot'`）；
- `company-tabs.tsx`：`DagTab.inspectAssignee` 跳过 `mode === 'external'` 成员与子节点；`PresenceTab` 从 `subagentCatalog` / 委派树解析每行的真实 `mode` 与 `parentId`，对 `external` 行隐藏推门按钮并显示外置只读标识，对 `one-shot`/`continuable` 行透传准确 `{ parentId, mode }`；
- 补充 `BUG-602` 回归用例覆盖 `openMemberAside`、`DagTab` 与 `PresenceTab` 三处入口（先红后绿）。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-602` 用例验证：① `openMemberAside` 对 `mode: 'external'` 不调用 `openSubagentAside`；② `DagTab.inspectAssignee` 不对 `external` 子代理触发打开；③ `PresenceTab` 对 `external` 不提供推门按钮、对 `one-shot` 透传 `mode: 'one-shot'`；先红后绿；
- `npx vitest run tests/client/tabs/company-tabs-smoke.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/wiring/member-navigation.ts`、`packages/company-pack/src/client/tabs/company-tabs.tsx`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`、`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts`、`tests/client/wiring/member-navigation.spec.ts`、`tests/client/tabs/company-tabs-body.spec.ts`、`tests/client/ux/company-triggers-shortcuts.spec.ts`
- 红：`makeOpenMember` / `openMemberAside` / `openSubagentAside` / `DagTab` / `PresenceTab` 将 `external` 与 `one-shot` 强转为 `continuable`（3 failed），实跑 `npx vitest run tests/client/wiring/member-navigation.spec.ts tests/client/tabs/company-tabs-body.spec.ts tests/client/ux/company-triggers-shortcuts.spec.ts` 失败
- 绿：全链路拦截 `external`（`PresenceTab` 禁主按钮并展示外置 Tag）且为 `one-shot`/depth-2 透传真实 `mode` 与 `parentId`（18/18 PASS），实跑 `npx vitest run tests/client/wiring/member-navigation.spec.ts tests/client/tabs/company-tabs-body.spec.ts tests/client/ux/company-triggers-shortcuts.spec.ts` 全绿
- 提交：commit 01319ad8
