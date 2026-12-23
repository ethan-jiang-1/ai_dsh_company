---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1108：TasksAction 与 AssistantCultivateAction 对远程载荷缺 isRecord/数组守卫导致 TypeError 崩溃

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（58063273）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 286fdc72）— 修复全部 3 处 blocker（tool-output-sanitizer 改用真实 tools/post-execute value 回归用例、环回边返回 [circular] 与超深返回 [truncated]、presented-domain 拆分兼容旧文件的 ledgerReadSchema）及高价值 NIT 后复验通过并完成真浏览器 client-load 验收
>
> **留痕**：commit 58063273
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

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
远程畸形载荷崩溃（`BUG-989`/`BUG-1040` 同族）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
遍历前先做 `isUnknownArray` 与 `isRecord` 过滤。

## 已修判定
注入 `[null]` 与 `{}` 畸形投影均不抛异常。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/TasksPanel.tsx`、`packages/company-pack/src/client/ux/contextual-actions.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/tabs/company-panels.spec.ts tests/client/ux/contextual-actions.spec.ts` BUG-1108 agentTeam.tasks/members 含 null 或非数组抛 TypeError
- 绿：修复后 `pnpm exec vitest run tests/client/tabs/company-panels.spec.ts tests/client/ux/contextual-actions.spec.ts` 遍历前过滤 null/非对象/数组条目，畸形投影下 TasksAction 准确计数 (1)
- 提交：commit 58063273
