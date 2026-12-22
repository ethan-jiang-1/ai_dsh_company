---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-946：AttentionTab 流断时仍同时显示空态「暂无待你拍板的事项」——`hasBoundary` 没有 streamError 维度

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 9455f4f3

## 症状
`AttentionTab` 的 follow 流抛错会 `setStreamError(message)` 并在上方渲染「动态流不可用：…」错误行（`AttentionTab.tsx:309`）；但 `waiting.length === 0` 的空态只用 `hasBoundary(boundaries)`（`:331-333`）选文案，而 `AttentionBoundaries` / `hasBoundary`（`lib/presence/attention.ts:586-613`）没有 stream error 维度。实测挂载（follow 立刻 throw，`getPending: []`，会话 cwd 已知）：文本同时出现「动态流不可用：stream-down-now」与「暂无待你拍板的事项（涵盖本会话与同工作区其它会话）」——断流期间把「读不到」说成「没有」。

## 运行面
`client`（`packages/company-pack/src/client/tabs/AttentionTab.tsx:309`、`:331-333`；`packages/company-pack/src/lib/presence/attention.ts:586-613` 的 `AttentionBoundaries`/`hasBoundary`）。

## 复现
```sh
pnpm exec vitest run --config runtime/tmp/round4/vitest.tmp.config.ts --reporter=verbose
```
实跑输出：
```text
HAS_STREAM_ERROR = true
HAS_EMPTY_WAITING = true
HAS_EMPTY_BOUNDED = false
TEXT= 待办实时同步浮出动态流不可用：stream-down-now等你处理暂无待你拍板的事项（涵盖本会话与同工作区其它会话）。刚完成暂无近期交付通知。
```

## 根因与证据
- `AttentionTab.tsx:309` 只把 `streamError` 当错误行渲染，不进 `boundaries`。
- `:331-333` 的空态分支：`hasBoundary(boundaries) ? <bounded> : <attention.emptyWaiting>`。
- `lib/presence/attention.ts:606-613` 的 `hasBoundary` 只查 eventsTruncated / candidates / capped / window / failed，没有 streamError。
- 与 BUG-305/317/318/320/323/328 的「任一边界存在就不能说没有等你的事」口径相悖（本例 bounds 全无异常）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client UI）与 `#1`（纯逻辑）。
- 同类排查：round3 presence 候选 1 本轮首次 React 实跑确认（用临时 vitest config 挂载，探针在 runtime/tmp/round4/attention-stream-error.spec.tsx）。

## 修复方案与范围
- 根因方向（未修）：把 streamError 纳入边界（`hasBoundary` 或另给空态文案），断流时不得显示「暂无待你拍板」。补「follow throws → 无正常空态」回归。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- follow 抛错 + 无条目时，文本含 stream error 但**不含**「暂无待你拍板的事项」（改为带边界的占位/空态）。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`packages/company-pack/src/lib/presence/attention.ts`、`tests/client/tabs/attention-tab.spec.ts`、`tests/client/wiring/attention.spec.ts`
- 红：临时移除 `streamError` 边界维度后 `pnpm exec vitest run tests/client/tabs/attention-tab.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/contract/workspace-text.spec.ts` → 4 failed / 70 passed（BUG-946 断言红）
- 绿：接回后 `pnpm exec vitest run tests/client/tabs/attention-tab.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/contract/workspace-text.spec.ts` → 74 passed
- 提交：commit 9455f4f341739dded38cd269ad06d9864246250b
