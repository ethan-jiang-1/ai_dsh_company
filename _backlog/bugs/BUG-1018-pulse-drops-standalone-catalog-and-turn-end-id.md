---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1018：company-session-pulse 在后台工作流活跃时吞独立 subagent/catalog 且 turn/end 忽略 childSessionId

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
有任意 `bgwf:` 运行时，新到达的独立 `subagent/catalog` 事件因 `hasActiveWorkflow()` 为真被吞，不记入 `activeDelegationIds`/`delegationCount`；当 `seat.id !== seat.childSessionId` 时，`turn/end` 只查 `seat.id`，把仍在跑的子席位提前翻为 `done`/`failed`。

## 运行面
host（委派脉冲）

## 复现
```sh
sed -n '555,582p;920,932p' packages/company-pack/src/host/delegation/company-session-pulse.ts
# :558 hasActiveWorkflow 全局短路；:923-926 只查 seat.id
```

## 根因与证据
`packages/company-pack/src/host/delegation/company-session-pulse.ts`（L557-579,922-928） 归属判断过宽且与 `updateSeatStatus` 的 ID 口径不一致。

## 失败类与同类排查
状态机并发错乱（RE-31 Ch.05）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
仅当子会话显式归属工作流或 pending call 时才跳过；`turn/end` 复用同时检查 `seat.id` 与 `seat.childSessionId` 的统一谓词。

## 已修判定
并发后台工作流期间独立子会话正常计数，且 `seat.id !== seat.childSessionId` 的在途子席位不被 `turn/end` 误结案。
