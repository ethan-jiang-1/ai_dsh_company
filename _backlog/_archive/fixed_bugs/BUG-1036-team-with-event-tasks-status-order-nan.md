---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1036：teamWithEventTasks STATUS_ORDER 原型查找致 NaN 绕过回退与 gap 守卫

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c207605c）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit c207605c
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
投影任务无 `revision` 且事件携带 `status: 'toString'` 时，`STATUS_ORDER['toString']` 返回非 nullish 函数，后续数值比较全为 `false`，篡改已完成任务。

## 运行面
lib（在场）

## 复现
```sh
node --import tsx/esm -e "import { teamWithEventTasks } from './packages/company-pack/src/lib/presence/presence.ts'; console.log(JSON.stringify(teamWithEventTasks({ enabled: true, members: [], tasks: [{ id: 't1', status: 'completed', subject: 'x' }] }, [{ type: 'team/task', data: { task: { id: 't1', status: 'toString', subject: 'x' } } }])?.tasks))"
# 输出：[{"id":"t1","subject":"x","status":"toString"}]
```

## 根因与证据
`packages/company-pack/src/lib/presence/presence.ts`（L234,297-307） 未使用 `Object.hasOwn(STATUS_ORDER, ...)`。

## 失败类与同类排查
原型链 + `NaN` 比较失效。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
封装 `statusRankOf(status)` 使用 `Object.hasOwn` 查表，未命中返回 `-1`。

## 已修判定
伪状态不会覆盖 `completed`，且 `revisionGap` 正确置为 `true`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/presence.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/presence/presence-board.spec.ts` BUG-1036 status=toString 绕过回退与 gap 守卫
- 绿：封装 `statusRankOf` 使用 `Object.hasOwn` 后 `pnpm exec vitest run tests/lib/presence/presence-board.spec.ts` 绿
- 提交：commit c207605c
