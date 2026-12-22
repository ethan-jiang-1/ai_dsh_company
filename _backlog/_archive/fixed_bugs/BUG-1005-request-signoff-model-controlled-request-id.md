---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1005：request_signoff 允许模型在 args 中自带 [signoff-request: <id>] 越权关闭无关审批

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（64dcbf4e）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 16c76ac7 — 盲审拦截模型可控 slug 旁路后跟踪 slugFromUserTurn 并校验 line 一致
>
> **留痕**：commit 64dcbf4e
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
用户当前轮不含 `[signoff-request: <id>]` 时，模型可在无关的无害 `request_signoff` 调用的 `args.detail` 里塞入他人的 `open` `requestId`；人类点批准后直接把对方 `open` 请求标为已决并发出 `signoff-receipt`。

## 运行面
host（审批工具）

## 复现
```sh
rg -n "extractSignoffRequestId|matchOpenSignoffRequest" packages/company-pack/src/host/commands/signoff-tool.ts
# 定位：:296 混入模型可控 args.line/summary/detail；:149-160 未核对 entry.line === args.line
```

## 根因与证据
`packages/company-pack/src/host/commands/signoff-tool.ts:296` 将模型可控 `args.line/summary/detail` 传给 `extractSignoffRequestId`；`:149-160` 的 `matchOpenSignoffRequest` 匹配 `requestId` 后不校验 `entry.line` 与 `args.line` 一致。

## 失败类与同类排查
授权绑定绕过 / 工具参数走私（RE-31 Ch.07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`requestId` 仅允许从权威用户轮提取（或与 `entry.line`、`deliverableSlug` 严格匹配）。

## 已修判定
仅 `args.detail` 含他人 `requestId` 或 `line` 不匹配时返回 `request-unmatched`，不关闭目标请求。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/signoff-tool.ts`
- 红：修复前 `pnpm exec vitest run tests/host/commands/signoff-tool-coverage.spec.ts` BUG-1005 args.detail 走私他人 requestId 误关请求
- 绿：仅从权威 user 轮提取 requestId 且核对 sign line/slug 来源后 `pnpm exec vitest run tests/host/commands/signoff-tool-coverage.spec.ts` 绿
- 提交：commit 64dcbf4e
