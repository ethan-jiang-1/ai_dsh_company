---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-583：已中断/空闲会话上 `HuddleRibbon` 与 `LiveMatterDesk` 永久显示「1 位高管推进中」与暴走计时器（2268:12）

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（`HuddleRibbon` 与 `LiveMatterDesk` 按 DSH 0.2.2 权威子会话运行态/终态收敛活跃计数与计时器）

## 症状

在真浏览器打开已结束且空闲的历史推进会话 `委派 CMO 起草 MRD 并评审`（12 月 5 日运行，其中子代理 VP-Eng 终态为 `中断` / `status: 'inactive'`、`terminal: 'interrupted'`）：
1. 主对话框上方常驻出现 `1 位高管推进中 2268:11 展开本案现场 →`，秒表持续走字超过 37 小时；
2. 右栏「本案现场」顶部同样显示 `1 位推进中 · 1 位已交稿 已用 2268:12`，且 VP-Eng 席位被标为蓝色 `推进中` 而非 `失败/中断`，导致老板看不到「让 CEO 重派」异常恢复按钮。

## 运行面

`packages/company-pack/src/client/tabs/live-matter-desk.tsx`（`mergeExecutiveSeats`、`activeCount`、`LiveMatterDesk`）、`packages/company-pack/src/client/ux/huddle-ribbon.tsx`（`HuddleRibbon`）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/ux/huddle-ribbon.spec.ts tests/client/ux/company-hub-tabs.spec.ts
```

实测：当 `agentTeam.tasks` / `companySessionPulse` 遗留未结算 `in_progress` / `activeDelegations: 1` 与旧 `activeSince`，而 `byId` 中子会话已 `running: false` 且 `terminal: 'interrupted'`（或父子会话均已空闲）时，`mergeExecutiveSeats` 仍产出 `status: 'running'`，`HuddleRibbon` 与 `LiveMatterDesk` 持续渲染「推进中」与实时暴走计时器。

## 根因与证据

1. `live-matter-desk.tsx:242-285` 中，`mergeExecutiveSeats` 在处理 `rows`（含 `agentTeam` 遗留 `in_progress` 任务）和 `pulseSeats` 时，优先信任旧的 `'running'` 态，忽略了 `treeById.get(id)` 中来自 DSH 权威运行时状态的 `node.status === 'inactive'` 与 `node.terminal`（`'interrupted' | 'aborted' | 'failed' | 'completed' | 'lost' | 'refusal' | 'max-tokens'`）；
2. `live-matter-desk.tsx:392` 计算 `activeCount = seats.filter(running).length || (pulse?.activeDelegations ?? 0)`，即使全部席位已非运行态，仍被过期的 `pulse.activeDelegations` 兜回非零并驱动 `LiveElapsedClock` 无限计时；
3. `huddle-ribbon.tsx:169-178` 直接读取 `pulse.activeDelegations` 与 `pulse.activeSince`，未结合 `byId` 会话与子会话真实 `running` 态及 `companyDelegationTerminal` 对账，导致已中断会话被误报为「高管推进中」且计时器跨天暴走。

## 失败类与同类排查

- 失败类：#9 client UI / 多高管在场与活跃度对账契约（`tests/failure-classes.md`）。
- 同类排查：检查 `HuddleRibbon` 与 `LiveMatterDesk` 两处消费 `pulse.activeDelegations` / `pulse.activeSince` / `pulse.seats` 的视图，统一以 `byId` 权威运行态与终态调和过时脉冲（保留无 `byId` 子会话的最小单测桩向后兼容）。

## 修复方案与范围

- `mergeExecutiveSeats`：当 `treeById` 中存在对应子会话且 `!node.missing` 且 `node.status === 'inactive'` 时，按其权威终态覆盖过时的 `'running'`：`interrupted` / `aborted` / `failed` / `lost` / `refusal` / `max-tokens` → `'failed'`（从而正确展示异常态与「让 CEO 重派」恢复按钮），`completed` → `'done'`；
- `LiveMatterDesk`：若 `seats.length > 0`（已展开席位视图），`activeCount` 严格取真实 `running` 席位数（不再被过期 `pulse.activeDelegations` 覆回非零）；仅 `activeCount > 0` 时展示 `LiveElapsedClock`；
- `HuddleRibbon`：依据 `byId` 中该会话及其子会话的权威运行态与终态调和 `activeCount` 与 `failedCount`——当对应 `childSessionId` 在 `byId` 中已 `running: false` 时，不计入运行中而按终态归类为失败/已结束，且无任何运行中会话或委派时隐藏计时器（若存在失败席位仍以「需要关注 / 阻塞」态静默提示而非暴走计时）。
- 补充 `BUG-583` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-583` 回归用例：历史会话子代理 `running: false` + `terminal: 'interrupted'` 且 `pulse.activeDelegations: 1` / 旧 `activeSince` 时，`mergeExecutiveSeats` 判该席位为 `'failed'` 并露出「让 CEO 重派」，`LiveMatterDesk` 与 `HuddleRibbon` 的运行计数为 `0` 且不显示暴走计时器；先红后绿；
- `pnpm exec vitest run tests/client/ux/huddle-ribbon.spec.ts tests/client/ux/company-hub-tabs.spec.ts` 全绿；真浏览器打开 `委派 CMO` 会话确认 `2268:xx` 暴走计时消失且 VP-Eng 诚实标为异常并带「让 CEO 重派」。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/huddle-ribbon.tsx`、`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`tests/client/ux/huddle-ribbon.spec.ts`、`tests/client/ux/company-hub-tabs.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ux/huddle-ribbon.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/lib/delegation/delegation-tree.spec.ts tests/client/tabs/dag-panel.spec.ts` → 5 failed（`BUG-583`：已中断会话 `HuddleRibbon` 仍渲染 `"1 位高管推进中2266:40"` 暴走计时器，`LiveMatterDesk` 将已中断子代理标为 running）
- 绿：增加 `reconcilePulseDelegations` 与 `authoritativeTreeSeatStatus` 后复跑 `npx vitest run tests/client/ux/huddle-ribbon.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/lib/delegation/delegation-tree.spec.ts tests/client/tabs/dag-panel.spec.ts` → 38/38 PASS；真浏览器实测已中断会话零暴走计时器（显示「本案 2 位高管已交稿」）
- 提交：commit b0114c90
