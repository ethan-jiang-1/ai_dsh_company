---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-621：普通历史分叉会话（`origin !== 'subagent'`）被误判为子代理且未明模式默认强转为 `'continuable'`，触发 `subagent/unauthorized` 打不开

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `2a48e001`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

1. **普通历史 fork 会话被当成子代理**：DSH 0.2.2（`service.ts:660`、`lineage.ts:63-64`）保留普通用户分叉会话的 `parentId`，同时以 `origin === 'subagent'` 区分真子代理；且对非子代理打开 `SubagentAddress` 会直接抛出 `RemoteError('subagent/unauthorized')`（`history.ts:80-84`）。本包 `delegation-tree.ts`、`attention-history.ts`、`workspace-text.ts`、`attention-source.ts` 仅凭 `parentId !== undefined` 判定子代理，导致普通分叉会话混入「本案现场」高管席位与委派流程图，在「待办/去处理」点它触发 `subagent/unauthorized` 报错打不开，且归档原会话会连带隐藏活跃分叉会话的待办；
2. **未知模式的 `one-shot` 子代理被强转成 `'continuable'`**：`openMemberAside`（`index.ts:562-565`）与 `makeOpenMember`（`member-navigation.ts:45-48`）将非字面量的 `resolvedMode` 默认回落为 `'continuable'` 而非 DSH 0.2.2 的 `'unknown'`，点击冷态/depth-2 `one-shot` 子代理时被 `history.ts:100-104` 拒之门外（`subagent/unauthorized`）。

## 运行面

`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`packages/company-pack/src/client/presence/attention-history.ts`、`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/wiring/attention-source.ts`、`packages/company-pack/src/client/wiring/member-navigation.ts`、`packages/company-pack/src/client/index.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/lib/delegation/delegation-tree.spec.ts tests/client/presence/attention-history.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/wiring/member-navigation.spec.ts
```

1. 构造普通分叉会话（`origin: undefined` 或 `origin: 'fork'`，带 `parentId: leadId` 且不在 `subagentCatalog`）并调用 `buildDelegationTree` / `resolveAttentionOpenTarget` / `expandArchivedSessionIds` → 被误收进子代理树或返回 `SubagentAddress`；
2. 构造 `mode: 'subagent'` / `null` 的子代理传给 `openMember` / `openMemberAside` → 传出 `mode: 'continuable'` 而非 `'unknown'`。

## 根因与证据

1. `vendor/dsh/packages/api/session-controller/src/client/sessions/lineage.ts:63-64` 注释明文指出：`Historical ordinary forks may retain a parent id without being subagents`；
2. `vendor/dsh/packages/api/session-controller/src/history.ts:80-84,100-104` 强制校验 `origin === 'subagent'` 与非 `'unknown'` 模式一致性；
3. `packages/company-pack` 4 处谱系判断只看了 `parentId`，两处打开函数把未知模式猜成 `'continuable'`。

## 失败类与同类排查

- 失败类：#6 会话/持久化/谱系契约 + #9 client 导航（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局检索 `.parentId` 与 `continuable`：上述 6 文件为全仓全部消费点（为兼容既有不设 `origin` 仅写 `subagentCatalog` 的单元测试夹具，当条目显式 `origin === 'subagent'` 或在父会话 `subagentCatalog` 名册中时仍视作子代理，排除 `origin !== 'subagent'` 且不在 `subagentCatalog` 中的普通分叉）。

## 修复方案与范围

- `delegation-tree.ts:209-213`：`byId` 扫漏仅收纳 `candidate.origin === 'subagent'` 的条目（普通分叉不混入委派树）；
- `attention-history.ts:344-358`、`workspace-text.ts:271-276`、`attention-source.ts:104,127`：仅对真子代理（`origin === 'subagent'` 或存在于父会话 `subagentCatalog`）走子代理打开地址、归档传播与 `parentId` 归根；普通分叉按独立根会话处理；
- `index.ts:562-565` & `member-navigation.ts:45-48`：未确认模式一律传 `'unknown'`（遵守 DSH 0.2.2 契约）；
- 补齐上述 4 处 `BUG-621` 测试（先红后绿）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/lib/delegation/delegation-tree.spec.ts tests/client/presence/attention-history.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/wiring/member-navigation.spec.ts` 全绿（普通 fork 零误归入子代理/零 `SubagentAddress`、未知模式一律传 `'unknown'`）。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/use-company-data.ts`、`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/presence/attention-history.ts`、`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`packages/company-pack/src/client/tabs/DeliverablesTab.tsx`、`packages/company-pack/src/client/tabs/LedgerTab.tsx`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`、`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/register-s3-ux.ts`、`packages/company-pack/src/client/wiring/attention-source.ts`、`packages/company-pack/src/client/wiring/member-navigation.ts`、`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`packages/company-pack/src/lib/presence/presence.ts`、`tests/client/data/company-data-lifecycle.spec.ts`、`tests/client/presence/attention-history.spec.ts`、`tests/client/tabs/attention-tab.spec.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/company-hub-tabs.spec.ts`、`tests/client/wiring/attention-source.spec.ts`、`tests/client/wiring/member-navigation.spec.ts`、`tests/lib/delegation/delegation-tree.spec.ts`、`tests/lib/presence/presence-board.spec.ts`
- 红：新增普通 fork 归类/unknown mode、子代理 `mainView` 锚定、继承 `ceo` 覆写与 depth-2 BFS/切盘清 `boundaries`+`loadSeq` 共 10 个负例后，实跑 9 档 vitest 10 failed（`npx vitest run tests/lib/delegation/delegation-tree.spec.ts tests/client/presence/attention-history.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/wiring/member-navigation.spec.ts tests/lib/presence/presence-board.spec.ts tests/client/data/company-data-lifecycle.spec.ts tests/client/tabs/attention-tab.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/client/ux/company-hq.spec.ts`）
- 绿：补齐 `isSubagentEntry`/`resolveRootSessionId`/`useLeadCompanySessionPulse`、`synthesizeTeamViewFromCatalog` 名册优先及 `subagentHistoryTargets` BFS 与 `loadSeqRef` 重置后，15 档 228 用例与 `pnpm typecheck && pnpm lint && pnpm dup`（`failOpenUndefined` 降至 51）全绿（`npx vitest run tests/lib/delegation/delegation-tree.spec.ts tests/client/presence/attention-history.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/wiring/member-navigation.spec.ts tests/lib/presence/presence-board.spec.ts tests/client/data/company-data-lifecycle.spec.ts tests/client/tabs/attention-tab.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/client/ux/company-hq.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 2a48e001
