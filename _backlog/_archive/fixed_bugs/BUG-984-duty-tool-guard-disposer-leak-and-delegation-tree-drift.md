---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-984：registerDutyToolGuard 丢弃 disposer 且空工作区退回 cwd；delegation-tree 漏 parentSessionId

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（13ace731）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — research subagent 20c2c386 — 盲审抓出 3 处 blocker，已在 c3fb189a 全部修复复核；143/143 + typecheck 绿
>
> **留痕**：commit 13ace731

## 症状
1) `registerDutyToolGuard` 丢弃 `tools.guard` 与 `ctx.on` 的 disposer（HMR 叠加泄漏），且 `dutyWorkspace: ""` 回退 `process.cwd()`；2) `delegation-tree` 忽略 `parentSessionId` 并把 `cancelled` 报成 `completed`；3) `delegationSeatOf` 把无 `parentSession` 的 `side` 会话及 `undefined` preset 判成公司 `lead`。

## 运行面
host / lib（``（L）；`duty-tools.ts:47`；`lib/delegation/delegation-tree.ts:223,239`；`seat.ts:95-132`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch8.ts
# 输出：E7 duty guard effectRegistered: false / E7 dutyDraftWriteProblem empty ws: undefined
# 输出：E10 delegation tree: c1 missing, c2.terminal === 'completed'
pnpm exec tsx runtime/tmp/round5/verify-batch9.ts
# 输出：E12 seat side: { preset: undefined, teamRole: 'lead', teamLead: true, ... }
```

## 根因与证据
守卫未通过 `ctx.effect` 注册清理函数且未判空串；`delegation-tree` 与 `resolveSessionDisplayRole` 分叉；`seat.ts` 未同步 `origin === "side"|"subagent"` 检查。

## 失败类与同类排查
HMR 生命周期泄漏 / 双实现漂移 / 席位越权误判。

## 修复方案与范围
拆分修复：守卫用 `ctx.effect` 管理 disposer 并对空工作区 fail-closed；`delegation-tree` 对齐 `parentSessionId` 与 `cancelled`；`seat.ts` 拒绝将 `side`/`undefined` preset 升为公司 lead。

## 已修判定
卸载后无残留守卫；空工作区拒绝写；`c1` 进树、`cancelled` 不报 `completed`；`side` 不判 `lead`。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/duty-tool-guard.ts`、`packages/company-pack/src/host/company-node/duty-tools.ts`、`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`packages/company-pack/src/host/delegation/seat.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/duty-tool-guard.spec.ts tests/lib/delegation/delegation-tree.spec.ts tests/host/delegation/seat.spec.ts` BUG-984 disposer 泄漏、空 ws 退回 cwd、漏 parentSessionId 及 side 判 lead
- 绿：disposer 交 ctx.effect、空 ws fail-closed、识别 parentSessionId/cancelled 与拒绝 side/subagent 升 lead 后 `pnpm exec vitest run tests/host/delegation/duty-tool-guard.spec.ts tests/lib/delegation/delegation-tree.spec.ts tests/host/delegation/seat.spec.ts` 绿
- 提交：commit 13ace731
