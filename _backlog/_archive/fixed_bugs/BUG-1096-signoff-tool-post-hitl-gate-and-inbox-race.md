---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1096：signoff-tool.ts 等待 HITL 审批后未复检写闸且并发调用互相覆写收件箱与签字记录

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（388215ef）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 a0599f2d）— 修复全部 6 处 blocker（自环软链 ELOOP、非 .dsh-company 父目录软链、lastIndexOf 真红用例、bootstrap .. 词法折叠、governance-export 写闸用例与 lstat 错误、signoff-tool 损坏收件箱 fail-closed）后复验通过
>
> **留痕**：commit 388215ef
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`companyWriteBlockReason()`、`targetWorkspaceWriteBlockReason(root)` 与 `readCollaborationInbox(root)` 都在 `await ctx.approval.request(...)` 前读取；审批期间失租/损坏 `bundle.json` 后仍写盘，且两个并发 `request_signoff` 一批一拒会使盘上记录与收件箱状态分裂。

## 运行面
host（commands / signoff-tool）

## 复现
```sh
sed -n '295,372p' packages/company-pack/src/host/commands/signoff-tool.ts
# 定位：:330 await 后未复检写闸即调 :355 writeCompanyAtomic / :365 updateCollaborationInbox；:346 仅保护 allowed-once
```

## 根因与证据
`packages/company-pack/src/host/commands/signoff-tool.ts`（行 295-305,310,330-370） 跨越异步 HITL 等待未重检写闸且无并发终态保护。

## 失败类与同类排查
异步边界 TOCTOU（RE-31 Ch.07 `ToFu`）。同类对比：`src/index.ts`（行 471,476） 在 `await` 后已复检。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`await` 返回后复检全局与目标盘写闸；在 `updateCollaborationInbox` 内按最新状态裁决且避免 `allowed-once`/`rejected` 互相覆写。

## 已修判定
审批等待期间封锁写闸则拒绝落盘；并发大批一拒后盘上文件与收件箱终态一致。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/signoff-tool.ts`
- 红：修复前 `pnpm exec vitest run tests/host/commands/signoff-tool-coverage.spec.ts` BUG-1096 审批等待后未复检写闸与收件箱态仍写签字记录
- 绿：修复后 `pnpm exec vitest run tests/host/commands/signoff-tool-coverage.spec.ts` 等待返回后复检全局/目标盘写闸及 readCollaborationInboxState 并在更新内判 open
- 提交：commit 388215ef
