---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1108：TasksAction 与 AssistantCultivateAction 对远程载荷缺 isRecord/数组守卫导致 TypeError 崩溃

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
会话投影含 `agentTeam.tasks: [null]` 或 `agentTeam.members: [null]`/`{}` 时，直接读 `task.status` / `members.find(m => m.id)` 抛 `TypeError`，打崩整个会话头操作区或每条助手消息动作栏。

## 运行面
client（tabs / ux）

## 复现
```sh
sed -n '174,182p' packages/company-pack/src/client/tabs/TasksPanel.tsx && sed -n '110,120p' packages/company-pack/src/client/ux/contextual-actions.tsx
# 定位：TasksPanel.tsx:177-178 未判 isRecord(task)；contextual-actions.tsx:114 未判 isUnknownArray/isRecord
```

## 根因与证据
`packages/company-pack/src/client/tabs/TasksPanel.tsx:177-178` 与 `packages/company-pack/src/client/ux/contextual-actions.tsx:114`（对比 `workspace-text.ts:102` 已判）。

## 失败类与同类排查
远程畸形载荷崩溃（`BUG-989`/`BUG-1040` 同族）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
遍历前先做 `isUnknownArray` 与 `isRecord` 过滤。

## 已修判定
注入 `[null]` 与 `{}` 畸形投影均不抛异常。
