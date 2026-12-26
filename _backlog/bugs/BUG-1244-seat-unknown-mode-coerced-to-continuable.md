---
status: 调查中
severity: P2
opened: 2026-12-27
---

# BUG-1244：mergeExecutiveSeats 把 presence 行的 unknown mode 强制成 continuable → 错显示「推门直聊」/错 mode

> 严重级别：P2（判据不一致：tree-only 同 node 是 unknown，row+tree 变 continuable）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`mergeExecutiveSeats` 的 presence-row 分支：`mode: isExternal ? 'unknown' : (nodeMode !== 'unknown' ? nodeMode : 'continuable')`。row c1 + tree node {mode:'unknown'} → seat.mode='continuable'（同 node 无 row 时保持 'unknown'）。UI 因此显示「推门直聊」并给 openMemberAside 传 continuable；对真实 one-shot/unknown 的子代理是错的。

## 运行面

client 本案现场：mergeExecutiveSeats 的 mode 归一。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-desk/hunt-desk-vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-desk/seat-status.spec.tsx -t "probe B" --reporter=verbose
# row + tree node mode unknown → seat.mode = continuable
```

## 根因与证据

- `packages/company-pack/src/client/tabs/live-matter-desk.tsx:348`：`mode: isExternal ? 'unknown' : (nodeMode !== 'unknown' ? nodeMode : 'continuable')`。
- 契约：mode 应如实区分 continuable / one-shot（契约文案 & BUG-1185 同族）。

## 失败类与同类排查

失败类 9（判据 fallback 过宽）。同族 BUG-1185。

## 最低层下沉

client 纯函数（mergeExecutiveSeats）。载体：`tests/client/tabs/live-matter-desk*.spec.tsx`。

## 修复方案与范围

unknown 时保持 unknown（不要造 continuable）；只按真实 catalog/summary mode 显示动作。

## 已修判定

unknown mode 的 seat 不显示「推门直聊」，mode 保持 unknown。
