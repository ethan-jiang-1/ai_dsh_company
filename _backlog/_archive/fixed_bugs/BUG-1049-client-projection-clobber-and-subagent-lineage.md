---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1049：手写对象展开复现 BUG-898；collectNonCompanySessionIds 等漏看 subagentCatalog

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（0d7c53d8）｜授权：用户授权（2026-12-23 第六轮全部自主修完）｜审查：盲审（1d5bab12，PASS）
>
> **留痕**：commit 0d7c53d8
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
`company-hq.tsx` 与 `contextual-actions.tsx` 手写 `{ ...summaryValues, ...liveValues }`，用 `undefined` 键抹掉 `companySessionPulse`/`agentTeam`；`workspace-text.ts` 两函数仅查 `entry.origin === 'subagent'`，错分类 DSH 0.2.2+ 目录子会话。

## 运行面
client（HQ/上下文）

## 复现
```sh
sed -n '1649,1657p' packages/company-pack/src/client/ux/company-hq.tsx && sed -n '119,127p' packages/company-pack/src/client/ux/contextual-actions.tsx && sed -n '418,435p;577,584p' packages/company-pack/src/client/contract/workspace-text.ts
```

## 根因与证据
未复用 `mergeSessionProjectionValues()`（BUG-898）与 `isSubagentEntry()`（BUG-621）。

## 失败类与同类排查
共享原语旁路 / 契约漂移。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
全部改用 `mergeSessionProjectionValues` 与 `isSubagentEntry`。

## 已修判定
实时值含 `undefined` 不抹掉摘要投影；无 `origin` 的 `subagentCatalog` 子会话归类一致。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/contextual-actions.tsx`、`packages/company-pack/src/client/contract/workspace-text.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/contract/workspace-text.spec.ts`
- 红：`pnpm exec vitest run tests/client/ux/company-hq.spec.ts tests/client/contract/workspace-text.spec.ts`（修前手写对象展开覆盖摘要投影且漏认 subagentCatalog 子会话）
- 绿：`pnpm exec vitest run tests/client/ux/company-hq.spec.ts tests/client/contract/workspace-text.spec.ts`（全绿）
- 提交：commit 0d7c53d8
