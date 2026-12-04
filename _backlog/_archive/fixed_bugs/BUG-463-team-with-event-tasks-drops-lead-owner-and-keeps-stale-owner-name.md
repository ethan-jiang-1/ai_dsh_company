---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-463：`teamWithEventTasks` 在 `view === null` 时丢失 Lead 任务 `ownerName`，且改派给窗外新成员时保留前任名字

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit 8e2a094c

## 症状

当客户端事件重放处于 `view === null`（例如历史追帧尚未拿到 `agentTeam` 完整投影，或测试/精简环境无 `agentTeam` 投影）时调用 `teamWithEventTasks`：
1. 若某任务被 Lead（`ownerId === event.data.teamId`）认领，因上游 `team/member` 事件只为队友发出、从不为 Lead 发出，任务行的 `ownerName` 会变成 `undefined`，而团队在场表 `presenceFromEvents` 同源事件却显示为 `CEO`；
2. 若任务在后续事件中将 `ownerId` 改派给了事件分页窗口之外的另一个队友，代码回落使用 `previous?.ownerName`，把**前一位已卸任成员**的名字错挂到新 `ownerId` 头上。

## 运行面

`lib` / `client`（`packages/company-pack/src/lib/presence/presence.ts`）。

## 复现

```sh
git grep -n -C 12 "teamWithEventTasks" packages/company-pack/src/lib/presence/presence.ts
```

1. 核对 `vendor/dsh/packages/experimental/agent-team/src/roster.ts:260, 410, 458`（仅 teammate 发 `team/member`）与 `task-view.ts:38-42`、`projection.ts:344-354`（显式把 `task.ownerId === state.id` 映射为 `'lead'`）。
2. 核对 `packages/company-pack/src/lib/presence/presence.ts:139, 162-164`：`nameById` 只收集 `base.members` 与 `team/member` 事件，未把 `event.data.teamId` 设为 `'lead'`；第 162-164 行 `nameById.get(task.ownerId) ?? previous?.ownerName` 在 `previous?.ownerId !== task.ownerId` 时错误保留了旧成员的 `ownerName`。

## 根因与证据

`teamWithEventTasks` 与 `presenceFromEvents`（第 331-335 行）及上游 `projectTaskView` 未共享同一 Lead 身份与改派失效逻辑，导致任务认领人展示与成员在场信息出现撕裂甚至指鹿为马。

## 失败类与同类排查

- 失败类：**纯投影折叠逻辑漏处理主体身份（Lead）与字段变更旧值残留**。
- 同类排查：`presenceFromEvents` 已正确处理 `'lead'` 标识，问题集中在 `teamWithEventTasks`。

## 修复方案与范围

- `teamWithEventTasks` 读取 `teamId` 将其登记到 `nameById` 为 `'lead'`（若 `base` 未提供）；
- 仅在 `previous?.ownerId === task.ownerId` 时才允许复用 `previous.ownerName`，一旦 `ownerId` 发生变更且 `nameById` 查不到对应新成员，显式清空/使用新 `ownerId` 而不冒用前任名字。
- 零改 `vendor/dsh/`。

## 已修判定

- `view === null` 且任务 `ownerId === teamId` 时 `ownerName === 'lead'`；任务从 A 改派给窗外成员 B 时绝不残留 A 的名字；单测红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/presence.ts`
- 红：`teamWithEventTasks` 未将 `teamId` 映射为 `'lead'` 且未按 `ownerId` 校验复用 `previous.ownerName`，运行 `npx vitest run tests/lib/presence/presence-board.spec.ts` 中 `BUG-463` 用例红
- 绿：登记 `teamId -> 'lead'` 并追踪 `ownerIdByTask` 仅在 `previousOwnerId === task.ownerId` 时复用名字，同一命令 `npx vitest run tests/lib/presence/presence-board.spec.ts` 全绿
- 提交：commit 8e2a094c
