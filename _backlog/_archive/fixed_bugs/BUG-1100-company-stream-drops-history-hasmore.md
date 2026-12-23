---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1100：company-stream.ts 丢弃 history 帧 hasMore 标志导致全站页签静默虚报完整历史

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（da1d3d5f）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 7d695e73）— 修复全部 6 处 blocker（CompanyData/StreamWindow 类型补 historyTruncated 并接通 PresencePanel/company-tabs/live-matter-desk、useCultivationBoard 渲染期同步自增 scopeGenRef 并迁移 openContextOf、BUG-1105 补测 viewerSeatsStore 切盘立即重置）并完成真浏览器 client-load + ui-scene --isolated --expected 验收通过
>
> **留痕**：commit da1d3d5f
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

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
有损投影丢关键不变量字段（RE-51 Ch.03 / `BUG-899` 同族遗漏）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`StreamWindow` 记录 `historyTruncated`（由 `frame.hasMore === true` 置位）并在 `useCompanyData` 与下游视图显式透出。

## 已修判定
`history` 帧带 `hasMore: true` 时下游 `useCompanyData` 显式标记截断。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/company-stream.ts`、`packages/company-pack/src/client/contract/use-company-data.ts`、`packages/company-pack/src/client/tabs/company-panels.tsx`、`packages/company-pack/src/client/tabs/company-tabs.tsx`、`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/locales.ts`
- 红：修复前 `pnpm exec vitest run tests/client/contract/company-stream.spec.ts tests/client/tabs/company-panels.spec.ts` BUG-1100 company-stream 丢弃 history 帧 hasMore:true 致页签虚报完整历史
- 绿：修复后 `pnpm exec vitest run tests/client/contract/company-stream.spec.ts tests/client/tabs/company-panels.spec.ts` StreamWindow/CompanyData 透出 historyTruncated 并接入 PresencePanel/company-tabs/live-matter-desk
- 提交：commit da1d3d5f
