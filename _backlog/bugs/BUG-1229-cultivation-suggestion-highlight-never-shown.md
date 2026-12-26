---
status: 调查中
severity: P2
opened: 2026-12-27
---

# BUG-1229：跨角色 suggestion 提交成功后「刚记下」高亮永不出现（只 inbox 行渲染 highlightId）

> 严重级别：P2（反馈缺失：提交后只有 toast/记录，列表不回显刚提交的那条）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`CultivationBoard.tsx:89` onSubmitted → setHighlightId；但只有 `CultivationInbox.tsx:139`（needsDecision 行）会渲染 highlightId。跨角色 suggestion（targetRole≠viewer）只进 CultivationMine，Mine 完全没有高亮 → 刚提交的那条“刚记下”永远不出现。happy-dom：提交 cfo suggestion 后含「给 CFO 的建议 待对方处理」，但无「刚记下」。

## 运行面

client 培养：onSubmitted → highlightId → inbox/mine 列表。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-cultivation/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-cultivation/hunt-highlight.spec.ts --reporter=verbose
# after submit text has justSaved? false
```

## 根因与证据

- `packages/company-pack/src/client/cultivation/CultivationBoard.tsx:89`（setHighlightId）；
- `packages/company-pack/src/client/cultivation/CultivationInbox.tsx:139`（只在 inbox 行渲染 highlightId）；
- `CultivationMine` 无 highlightId 入参。

## 失败类与同类排查

失败类 9（反馈态漏段）。去重：无。

## 最低层下沉

client happy-dom 交互。载体：`tests/client/cultivation/*.spec.tsx`。

## 修复方案与范围

把 highlightId 也传给 Mine（或全页共享高亮），在对应行渲染高亮并在超时/切换后清掉。

## 已修判定

提交跨角色 suggestion 后，Mine 中该行有 highlight；切走后无残留。
