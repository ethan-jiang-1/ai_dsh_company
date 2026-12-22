---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1022：workspace_doors 冷水合 await 后未复检 removedIds/doorFacts 复活已删会话

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c634a581）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 10a4f265 — 盲审 PASS
>
> **留痕**：commit c634a581
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
在 `hydrateColdSessions` 等待 `query.observeSession(sid)` 期间，若会话被删除或变为 `running: true`，返回后仍无条件 `doorFacts.set(sid, { ..., running: false })`，导致幽灵重复门告警与状态倒退。

## 运行面
host（工作区）

## 复现
```sh
sed -n '133,179p' packages/company-pack/src/host/workspace/workspace-doors.ts
# removedIds/doorFacts 仅在 await 前校验，:172 无条件覆写
```

## 根因与证据
`packages/company-pack/src/host/workspace/workspace-doors.ts:135-177` 缺 `await` 后的二次守卫。

## 失败类与同类排查
异步水合复活竞态（RE-31 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`await` 返回后重查 `removedIds.has(sid) || doorFacts.has(sid)`，若已变则丢弃旧水合结果。

## 已修判定
水合期间触发 `removed` 或 `added/status(running:true)` 时，最终 `doorFacts` 保留实时态。

## 修复证据

- 改动面：`packages/company-pack/src/host/workspace/workspace-doors.ts`
- 红：修复前 `pnpm exec vitest run tests/host/workspace/workspace-doors.spec.ts` BUG-1022 冷水合复活已删会话
- 绿：await 后复检 `removedIds.has(sid) || doorFacts.has(sid)` 丢弃旧结果后 `pnpm exec vitest run tests/host/workspace/workspace-doors.spec.ts` 绿
- 提交：commit c634a581
