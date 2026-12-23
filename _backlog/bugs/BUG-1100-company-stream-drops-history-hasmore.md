---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1100：company-stream.ts 丢弃 history 帧 hasMore 标志导致全站页签静默虚报完整历史

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`companyFrames` 已转发 `hasMore: true`（`BUG-899`），但 `StreamWindow` 与 `applyStreamFrame` 直接丢弃该字段，`useCompanyData` 返回 `activityCapped: 0`，使 `PresenceTab` / `LiveMatterDesk` / `BoardTab` / `DagTab` / `TasksTab` 把已截断历史误报为完整。

## 运行面
client（contract）

## 复现
```sh
node --import tsx/esm -e "
import { applyStreamFrame, EMPTY_STREAM_WINDOW } from './packages/company-pack/src/client/contract/company-stream.ts';
console.log(applyStreamFrame(EMPTY_STREAM_WINDOW, { kind: 'history', events: [], hasMore: true }));"
# 实测输出：{ items: [], dropped: 0 }（hasMore 丢失）
```

## 根因与证据
`packages/company-pack/src/client/contract/company-stream.ts:12-39` 与 `use-company-data.ts:146-196`。

## 失败类与同类排查
有损投影丢关键不变量字段（RE-51 Ch.03 / `BUG-899` 同族遗漏）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
`StreamWindow` 记录 `historyTruncated`（由 `frame.hasMore === true` 置位）并在 `useCompanyData` 与下游视图显式透出。

## 已修判定
`history` 帧带 `hasMore: true` 时下游 `useCompanyData` 显式标记截断。
