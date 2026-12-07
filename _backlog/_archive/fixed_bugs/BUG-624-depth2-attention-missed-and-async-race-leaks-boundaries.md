---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-624：depth-2 子代理从跨会话待办历史扫描彻底漏掉、`AttentionTab` 切换工作区泄漏旧盘边界警告、两处轮询缺少请求序号防覆盖

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `2a48e001`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

1. **depth-2 孙代理待批/问询在跨会话扫描中完全隐身**：`subagentHistoryTargets`（`attention-history.ts:229-285`）仅扫描根会话的直接子代理（1 跳），当 Lead → VP → depth-2 专员卡在审批或问询且未在当前主视挂载（或刷新页面后），`AttentionTab`、「本案现场」卡点区与顶栏角标均显示 0 项待办，委派静默卡死；
2. **`AttentionTab` 切工作区泄漏上一盘扫描边界横幅**：从工作区 A（触发 `history.failed > 0` 或窗口截断警告）切到工作区 B 时，`history` 状态未随 `historyKey`/工作区清空重置，且 `boundaries` 未按工作区隔离，导致工作区 A 的失败/截断告警贴在工作区 B 面板上；
3. **`useWorkspaceText` 与 `AttentionTab` 并发轮询无 `loadSeq` 序号守卫**：后台静默定时刷新与切回标签页 `visibilitychange` 共享旧响应覆盖风险——慢响应晚到会用过期内容/错误覆盖较新结果。

## 运行面

`packages/company-pack/src/client/presence/attention-history.ts`、`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`packages/company-pack/src/client/data/workspace-text.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/presence/attention-history.spec.ts tests/client/data/company-data-lifecycle.spec.ts
```

1. 构造 `lead -> vpChild -> grandchild`（depth 2）传给 `subagentHistoryTargets` → `grandchild` 缺失；
2. 模拟 `useWorkspaceText` 或 `AttentionTab` 首次慢读取与第二次 `visibilitychange` 快读取并发完成，以及切换 `historyKey` 到失败的工作区 B → 旧态与跨盘 `boundaries` 泄漏。

## 根因与证据

1. `attention-history.ts:239-283` 使用单跳 `parentSet.has(parentId)` 过滤而非防环 BFS 向下展开 `subagentCatalog` 与 `byId` 子代理；
2. `AttentionTab.tsx:247-294` 仅对 `history.items` 按 `hostCwd` 过滤但未重置/隔离 `boundaries`，且未像 `cultivation-data.ts:272,281` 使用 `loadSeq` 丢弃乱序响应；
3. `workspace-text.ts:182-217` 单效应内共享同一 `AbortController` 却在并发 `run()` 调用间缺乏序号校验。

## 失败类与同类排查

- 失败类：#6 多层谱系边界 + #9 异步竞态与工作区隔离（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局核对客户端异步读盘与历史扫描 hook，`cultivation-data.ts` 已具 `loadSeq`，其余仅 `workspace-text.ts` 与 `AttentionTab.tsx` 缺少序号守卫与切盘清理。

## 修复方案与范围

- `attention-history.ts`：`subagentHistoryTargets` 改为有界防环 BFS（如深度上限 `<= 6`），覆盖 depth-2+ 真子代理；
- `AttentionTab.tsx`：切换 `historyKey` / 工作区时立即重置 `history`（清掉旧盘 `boundaries`），并加 `loadSeqRef` 拒绝乱序过期响应；
- `workspace-text.ts`：在 `useWorkspaceText` 效应内加 `loadSeq` 计数防止并发读乱序覆盖；
- 补齐 `BUG-624` 单元测试（先红后绿）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/presence/attention-history.spec.ts tests/client/data/company-data-lifecycle.spec.ts` 全绿（含 depth-2 目标扫出、`AttentionTab` 切盘零旧边界残留、乱序并发读不覆写新态）。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/use-company-data.ts`、`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/presence/attention-history.ts`、`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`packages/company-pack/src/client/tabs/DeliverablesTab.tsx`、`packages/company-pack/src/client/tabs/LedgerTab.tsx`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`、`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/register-s3-ux.ts`、`packages/company-pack/src/client/wiring/attention-source.ts`、`packages/company-pack/src/client/wiring/member-navigation.ts`、`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`packages/company-pack/src/lib/presence/presence.ts`、`tests/client/data/company-data-lifecycle.spec.ts`、`tests/client/presence/attention-history.spec.ts`、`tests/client/tabs/attention-tab.spec.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/company-hub-tabs.spec.ts`、`tests/client/wiring/attention-source.spec.ts`、`tests/client/wiring/member-navigation.spec.ts`、`tests/lib/delegation/delegation-tree.spec.ts`、`tests/lib/presence/presence-board.spec.ts`
- 红：新增普通 fork 归类/unknown mode、子代理 `mainView` 锚定、继承 `ceo` 覆写与 depth-2 BFS/切盘清 `boundaries`+`loadSeq` 共 10 个负例后，实跑 9 档 vitest 10 failed（`npx vitest run tests/lib/delegation/delegation-tree.spec.ts tests/client/presence/attention-history.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/wiring/member-navigation.spec.ts tests/lib/presence/presence-board.spec.ts tests/client/data/company-data-lifecycle.spec.ts tests/client/tabs/attention-tab.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/client/ux/company-hq.spec.ts`）
- 绿：补齐 `isSubagentEntry`/`resolveRootSessionId`/`useLeadCompanySessionPulse`、`synthesizeTeamViewFromCatalog` 名册优先及 `subagentHistoryTargets` BFS 与 `loadSeqRef` 重置后，15 档 228 用例与 `pnpm typecheck && pnpm lint && pnpm dup`（`failOpenUndefined` 降至 51）全绿（`npx vitest run tests/lib/delegation/delegation-tree.spec.ts tests/client/presence/attention-history.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/wiring/member-navigation.spec.ts tests/lib/presence/presence-board.spec.ts tests/client/data/company-data-lifecycle.spec.ts tests/client/tabs/attention-tab.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/client/ux/company-hq.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 2a48e001
