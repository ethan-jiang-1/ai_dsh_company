---
status: 已修
severity: P0
opened: 2026-12-07
---

# BUG-597：`attention-observers.ts` 挂在 `remote.$on` FIFO 瀑布下游被 `ui-approval` / `ui-user-questions` 短路，HQ 跨工作区待批横幅与实时待办流失效

> 严重级别：P0（阻断）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

在真实 DSH 0.2.2 运行态下，`packages/company-pack/src/client/wiring/attention-observers.ts` 通过 `remote.$on('approval/request', ...)` 与 `remote.$on('user-questions/request', ...)` 注册的两个观察者监听器**永远不会被触发**：
1. `attentionRegistry` 在生产环境永远保持为空（`[]`）；
2. Dream Team HQ 顶栏的跨工作区待批提醒横幅（`[data-hq-cross-ws-notice]` / `hq.crossWsPending`）**100% 死掉**，因为 `company-hq.tsx:1149-1152` 仅消费 `livePendingItems`；
3. `HeaderAttentionUtility`、`CompanyGuideHub`、`AttentionTab`、`SessionRowPulseHover` 与 `MotionCommandDock` 均无法实时感知 live `approval/request` 与 `user-questions/request`，既丢失无历史 `callId` 的实时问询，也无法在审批/问询结算后瞬时清零，只能滞后 15s 依赖历史轮询。

## 运行面

`packages/company-pack/src/client/wiring/attention-observers.ts`、`packages/company-pack/src/client/index.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/wiring/attention-observers.spec.ts
```

按真 DSH 组合顺序（`vendor/dsh/packages/bundle/web-app/cordis.patch.yml:352-353`）在 `dsh-company-pack` 之前先挂载 `ui-approval` / `ui-user-questions` 的 `remote.$on` 监听（它们对已知会话返回 `await pending.result` 而不调用 `next()`），再派发一次 `approval/request` 或 `user-questions/request`：`attention-observers.ts` 的 `remote.$on` 回调从未执行，`attentionRegistry.snapshot()` 为空。

## 根因与证据

1. `vendor/dsh/packages/api/gateway/src/client/remote-events.ts:88-98` 通过 `privateEvents(callerCtx).on(key, listener)` 以 FIFO 尾部追加方式注册监听；Cordis `waterfall()`（`node_modules/@deepseek-ai/cordis/src/events.ts:246-267`）按注册顺序执行，前序监听只要不调用 `next()` 即短路后续全部监听；
2. `vendor/dsh/packages/bundle/web-app/cordis.patch.yml:352-353` 内置 `ui-approval` 与 `ui-user-questions` 先于外部扩展 `dsh-company-pack` 挂载；两者对有效 `sessionId` 均直接 `return await pending.result`（`ui-approval/src/client/index.ts:38-72,107-109`；`ui-user-questions/src/client/index.ts:210-280,401-403`）；
3. DSH 0.2.2 已在 `uiSession.sessionStatus`（`vendor/dsh/packages/client/ui-session/src/client/index.ts:299-305`）公开跨会话统一的 `HostObservable<SessionStatusSnapshot>`，`PendingApproval`（`kind: 'approval'`）与 `PendingQuestion`（`kind: 'question'`）均实时发布在 `status.pendingInteraction` 上，但 `attention-observers.ts` 未订阅该官方可观察面。

## 失败类与同类排查

- 失败类：#2 服务/注册表/事件生命周期 + #10 组合装配（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局扫描 `packages/company-pack/src/client/` 下 `remote.$on` 调用点：其余调用为通知类事件（非瀑布消费）或已有单测；仅 `attention-observers.ts` 试图旁路观察瀑布型交互事件 `approval/request` 与 `user-questions/request`。

## 修复方案与范围

- 在 `attention-observers.ts` 新增对官方 `uiSession.sessionStatus`（`HostObservable<SessionStatusSnapshot>`）的实时桥接 `registerSessionStatusAttentionObserver`：订阅每个会话的 `status.pendingInteraction`，识别 `kind === 'approval'`（读取 `key`/`callId`/`toolName`/`reason`/`displayReason`）与 `kind === 'question'`（读取 `key`/`questions`），按 `sessionId + interaction.key` 登记进 `AttentionRegistry`，当该交互消失或替换时立即调用 `done()` 销账，且在 `dispose` 时清理全部句柄；
- `installAttentionObservers` 注入 `uiSession`（可选/存在时挂 `sessionStatus` 桥接，同时保留 `remote.$on` 退路以兼容仅在无内置消费者时的纯 `remote` 测试与降级路径，并对同 `callId`/同 `key` 去重避免双登记）；
- 新增 `BUG-597` 真瀑布顺序组合测试：先挂短路型上游 `approval/request` 与 `user-questions/request` 消费者并把 `PendingApproval` / `PendingQuestion` 发布到 `uiSession.sessionStatus`，验证 `attentionRegistry` 与 `summarizeCrossWorkspacePending` 实时亮起并在结算后瞬间清零（先红后绿）。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-597` 用例验证：① 上游 `ui-approval`/`ui-user-questions` 先挂载短路瀑布时，经 `uiSession.sessionStatus` 发布的审批与问询实时进入 `attentionRegistry` 并驱动跨工作区待批计数；② 交互结算/切换后立即销账；③ fiber `dispose` 后无残留监听与悬挂项；先红后绿；
- `npx vitest run tests/client/wiring/attention-observers.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/attention-observers.ts`、`tests/client/wiring/attention-observers.spec.ts`
- 红：移除 `installAttentionObservers` 的 `uiSession.sessionStatus` 桥接后上游短路 `remote.$on` 时 `registry.list()` 为空（1 failed），实跑 `npx vitest run tests/client/wiring/attention-observers.spec.ts` 失败
- 绿：接入 `uiSession.sessionStatus` 实时桥接、`plan-review`/`displayReason` 适配与 `(sessionId, kind)` 协调去重（13/13 PASS），实跑 `npx vitest run tests/client/wiring/attention-observers.spec.ts` 全绿
- 提交：commit 01319ad8
