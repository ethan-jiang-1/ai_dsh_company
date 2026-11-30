---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-409：HQ「台账与成品」页漏传 `useProjection`，导致 Host `companySessionPulse` 实时失效刷新在总部失效

> 严重级别：P1（功能断接：总部「台账与成品」通过 `as unknown as` 绕过 TS 类型检查漏传 `useProjection`，新成品 `present` 或动议台账更新推送 `companySessionPulse` 后总部不会自动失效重读，台账悄然退回 30s 轮询）｜发现：2026-11-28｜状态：已修（`acbeb827` / `a586b619`）｜审查：独立只读盲审两轮通过（`cb8cce44-b1f2-40a6-84de-e920b6427d70`，0 阻断）｜留痕：Note [2026-11-28-flagship-ux-ui-dsh-showcase.md](../../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)

## 症状

1. 在 `CompanyHqPage` 切换到「台账与成品」分栏后，即使主会话发生 `deliverables/presented` 或 `turn/end` 使 Host `companySessionPulse` 的 `presentedCount` / `revision` 递增，HQ 内的 `<DeliverablesTab>` 与 `<LedgerTab>` 均不会自动触发重读。
2. 由于 `compact: true` 隐藏了 `PanelFrame` 的新鲜度副标题，此前仅靠文本断言 `不包含「每 30 秒同步」` 掩盖了 `pulse === undefined` 的断接事实。

## 运行面

- **面 = client**：
  - [company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx#L772-L808)

## 复现

```sh
pnpm test tests/client/ux/company-hq.spec.ts
```

渲染 `CompanyHqPage` 的 `ledger` 分栏，当 `projectionsBySession[primarySession.id].values.companySessionPulse` 的 `presentedCount` 与 `revision` 递增重渲染时，旧实现下 `readCatalog` 与 `readLedger` 调用次数均停留在 `1`（不自动重读）。

## 根因与证据

- [company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx#L780-L805) 渲染 `<DeliverablesTab>` 与 `<LedgerTab>` 时通过 `as unknown as DeliverablesTabProps` / `as unknown as LedgerTabProps` 强转，漏传了 `useProjection` prop；
- 两组件内部通过 `useCompanySessionPulse(props.useProjection)` 读取 `companySessionPulse` 作为 `useWorkspaceText` 的 `invalidationKey`（[DeliverablesTab.tsx](../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx#L349-L350)、[LedgerTab.tsx](../../../packages/company-pack/src/client/tabs/LedgerTab.tsx#L153-L154)），缺席时恒得 `undefined`。

## 失败类与同类排查

- **失败类**：`as unknown as` 强转掩盖组件契约字段缺口，导致响应式失效信号链路静默断接。
- **同类排查**：全量检索 `<DeliverablesTab` 与 `<LedgerTab` 消费方（`company-hub-tabs.tsx` 已通过 `{...tabRest}` 透传槽位 `useProjection`，`company-hq.tsx` 是唯一缺失消费方）。

## 已修判定

- 同一条命令 `pnpm test tests/client/ux/company-hq.spec.ts` 修前红、修后绿；
- `CompanyHqPage` 基于已订阅的 `projectionsBySession[primarySession.id]?.values` 构造 `useProjection` 透传给 `<DeliverablesTab>` 与 `<LedgerTab>`；当 `companySessionPulse.presentedCount` / `revision` 递增时，两者立即各触发一次重读（`readCatalog` / `readLedger` 调用次数 1→2），且无多刷或空指针错误。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/ux/company-hq.spec.ts`。
- 红：先加 `BUG-409` 脉冲失效测试后实跑 `pnpm test tests/client/ux/company-hq.spec.ts` → `2 failed | 15 passed (17)`（`companySessionPulse` 递增后 `readCatalog` 与 `readLedger` 调用次数均停留在 `1`，未触发重读）。
- 绿：`CompanyHqPage` 派生 `usePrimaryProjection`（同形支持上游 `UseProjection` 二参 `selector` 重载与 `projectionsBySession → primarySession.projectionValues` 按 key 回退）透传至 `<DeliverablesTab>` 与 `<LedgerTab>` 后复跑 `pnpm test tests/client/ux/company-hq.spec.ts` → `17 passed (17)`（`projectionsBySession` 1→2 与 `projectionValues` 回退 3→4 均实时重读；首修 `acbeb827`，N1 加固 `a586b619`）。
- 提交：commit a586b619
