---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1229：跨角色 suggestion 提交成功后「刚记下」高亮永不出现（只 inbox 行渲染 highlightId）

> 严重级别：P2（反馈缺失：提交后只有 toast/记录，列表不回显刚提交的那条）｜发现：2026-12-27｜状态：已修（33ec9ffa）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 33ec9ffa → 889da077 复验）— PASS（BLOCKER=0；首轮 1 blocker 全修后 delta 复验通过）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 33ec9ffa9d31ccc83b8b29eea015f04cc0e23fad

## 症状

`CultivationBoard.tsx:89` onSubmitted → setHighlightId；但只有 `CultivationInbox.tsx:139`（needsDecision 行）会渲染 highlightId。跨角色 suggestion（targetRole≠viewer）只进 CultivationMine，Mine 完全没有高亮 → 刚提交的那条“刚记下”永远不出现。happy-dom：提交 cfo suggestion 后含「给 CFO 的建议 待对方处理」，但无「刚记下」。

## 运行面

client 培养：onSubmitted → highlightId → inbox/mine 列表。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/cultivation/cultivation-board-actions.spec.ts -t "BUG-1229" --reporter=verbose
# 修复前（红）：跨角色 suggestion 提交成功后「刚记下」永不出现（只 Inbox 渲染 highlightId）；修复后（绿）：Mine 行出现「刚记下」。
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

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx`、`packages/company-pack/src/client/cultivation/CultivationBoard.tsx`、`tests/client/cultivation/cultivation-board-actions.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1229 的回归测试）运行 `npx vitest run tests/client/cultivation/cultivation-board-actions.spec.ts -t "BUG-1229"` 实测 1 failed | 46 skipped (47)（跨角色 suggestion 落 Mine 后没有「刚记下」高亮）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/cultivation/cultivation-board-actions.spec.ts -t "BUG-1229"` 实测 1 passed | 46 skipped (47)；同批 7 套 306 用例、typecheck/lint/dup 绿、全量 pnpm test 5096 passed。
- 提交：commit 33ec9ffa9d31ccc83b8b29eea015f04cc0e23fad
