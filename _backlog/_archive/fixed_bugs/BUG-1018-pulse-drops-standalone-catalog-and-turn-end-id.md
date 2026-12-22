---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1018：company-session-pulse 在后台工作流活跃时吞独立 subagent/catalog 且 turn/end 忽略 childSessionId

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c634a581）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 10a4f265 — 盲审确认保留 BUG-456 且 turn/end 覆盖 childSessionId
>
> **留痕**：commit c634a581
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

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
状态机并发错乱（RE-31 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
仅当子会话显式归属工作流或 pending call 时才跳过；`turn/end` 复用同时检查 `seat.id` 与 `seat.childSessionId` 的统一谓词。

## 已修判定
并发后台工作流期间独立子会话正常计数，且 `seat.id !== seat.childSessionId` 的在途子席位不被 `turn/end` 误结案。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/company-session-pulse.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/company-session-pulse.spec.ts` BUG-1018 吞独立 subagent/catalog 且漏查 childSessionId
- 绿：放行独立带名 continuable 子会话并让 turn/end 同时检查 seat.id/childSessionId 后 `pnpm exec vitest run tests/host/delegation/company-session-pulse.spec.ts` 绿
- 提交：commit c634a581
