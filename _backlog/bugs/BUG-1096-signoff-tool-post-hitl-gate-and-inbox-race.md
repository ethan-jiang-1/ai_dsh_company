---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1096：signoff-tool.ts 等待 HITL 审批后未复检写闸且并发调用互相覆写收件箱与签字记录

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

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
异步边界 TOCTOU（RE-31 Ch.07 `ToFu`）。同类对比：`src/index.ts`（行 471,476） 在 `await` 后已复检。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
`await` 返回后复检全局与目标盘写闸；在 `updateCollaborationInbox` 内按最新状态裁决且避免 `allowed-once`/`rejected` 互相覆写。

## 已修判定
审批等待期间封锁写闸则拒绝落盘；并发大批一拒后盘上文件与收件箱终态一致。
