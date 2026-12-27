---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1213：共享 attention 历史源在首次扫描落地前就 `ready:true` → HQ 立刻当它已覆盖（空共享历史）

> 严重级别：P1（假绿：ready 早于扫描；HQ 跳过自己的扫描并用空 boundary 下结论）｜发现：2026-12-27｜状态：已修（09b64109）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 09b64109 / delta 3440e8cc）— PASS（BLOCKER=0；首轮 6 条非阻断、首帧 loading 已补修并复验）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 09b641099b1d4da050e4a6012151a3931b89d95b

## 症状

`createMergedAttentionObservable` 的 history snapshot 在订阅当刻 `ready:true`（只要 `pageHistory !== undefined`），此时首轮扫描还没开始；`company-hq` 的 `isSharedHistoryCovering` 只看 `ready && cwd` 即 `useSharedHistory = true`，于是跳过自己的 `historyState` 扫描，并把全 0 的 shared boundary 当成已扫完的结论 → 又回到「当前没有需要你拍板的事项」绝对空态。

## 运行面

client 共享 attention 源（`createMergedAttentionObservable`）→ HQ 消费 `isSharedHistoryCovering`。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-hq/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-hq/stale.spec.tsx -t "ready before" --reporter=verbose
# [B] immediate shared history snap: {"ready":true,"cwd":"/ws/a","items":0,"boundary":{...0...}}
# pageHistory calls in flight: 1, notifications: []
```

## 根因与证据

- `packages/company-pack/src/client/contract/attention-source.ts:388-393`：初始 `historySnapshot.ready = pageHistory !== undefined`；`:398-414` 的 `syncHistorySnapshot` 同款。
- `packages/company-pack/src/client/ux/company-hq.tsx:537-544`：`isSharedHistoryCovering` 判 `ready===true` 即算覆盖 → `useSharedHistory`；`:980-990` 用空 boundary 覆盖 `historyState`。
- 现有测试只在 settled 之后断言 ready，没有钉「在途 → 未 ready」。

## 失败类与同类排查

失败类 9；同族 BUG-1186 / BUG-1212（本轮）。去重：不同机制（源侧 ready 语义 vs HQ 自己缺 loading）。

## 最低层下沉

client contract 单元（fake pageHistory 返回 pending Promise）+ HQ Slot 渲染。载体：`tests/client/contract/attention-source*.spec.ts`、`_backlog/research/user-story-e2e-round3/probes/hunt-hq/stale.spec.tsx`。

## 修复方案与范围

把 `ready` 定义成「该 cwd 首轮扫描已落地」；补 pending/loading 状态位；`isSharedHistoryCovering` 只在 settled 后为真，或把 pending 传给 HQ 的空态判据。

## 已修判定

订阅当刻 / 扫描未 resolve 时 `ready === false` 或有 loading 边界；resolve 后才 ready；HQ 不再用空 boundary 说「没有待办」。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/attention-source.ts`、`tests/client/wiring/attention-round3.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1213 的回归测试）运行 `npx vitest run tests/client/wiring/attention-round3.spec.ts -t "BUG-1213"` 实测 1 failed | 2 skipped (3)（订阅当刻 ready 已为 true（未等首轮扫描落地））；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/wiring/attention-round3.spec.ts -t "BUG-1213"` 实测 1 passed | 2 skipped (3)；同批受影响 spec 与 typecheck/lint/dup 绿，`pnpm test` 全量 5096 passed。
- 提交：commit 09b641099b1d4da050e4a6012151a3931b89d95b
