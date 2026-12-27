---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1238：BoardDecisionCard 提交失败/未答完的提示不会随编辑清除（vendor updateDraft 会清 error）

> 严重级别：P2（状态残留：改了答案仍挂着「请先完成所有题目」/「提交失败」）｜发现：2026-12-27｜状态：已修（0a743349）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 0a743349）— PASS（BLOCKER=0；1241 按证伪+护栏收口，独立复验确认原诊断前提不成立）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7

## 症状

`showUnansweredHint` 置 :494-501，渲染 :789 的 `|| showUnansweredHint` 在 allAnswered 变 true 后仍显示（只有 Ctrl+Enter 能触发）；`updateCurrentDraft`（:437-441）从不重置 submission。vendor 的 updateDraft 会 `setError(null)`。两种过时提示都会留在屏幕上。

## 运行面

client BoardDecisionCard：submission / showUnansweredHint 状态机。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/board-decision-card.spec.ts -t "BUG-1238" --reporter=verbose
# 修复前（红）：答完最后一题 / 编辑答案后过时提示不清；修复后（绿）：编辑清 error 与 unansweredHint。
```

## 根因与证据

- `packages/company-pack/src/client/ux/board-decision-card.tsx:494-501`、`:789`、`:437-441`。
- vendor 对照：`QuestionComposer.tsx:518-529`（updateDraft 内 setError(null)）。

## 失败类与同类排查

失败类 9（反馈状态残留）。去重：无。

## 最低层下沉

client happy-dom / SSR。载体：`tests/client/ux/board-decision-card.spec.ts`。

## 修复方案与范围

任何 draft 改动清 submission.error 与 showUnansweredHint；allAnswered 后清 hint。

## 已修判定

答完最后一题 hint 消失；改答案后错误提示消失；提交失败后改选项会清错误。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/board-decision-card.tsx`、`tests/client/ux/board-decision-card.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1238 的回归测试）运行 `npx vitest run tests/client/ux/board-decision-card.spec.ts -t "BUG-1238"` 实测 1 failed | 8 skipped (9)（编辑答案不清 submission error/unansweredHint）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/board-decision-card.spec.ts -t "BUG-1238"` 实测 1 passed | 8 skipped (9)；同批受影响 spec 与 typecheck/lint/dup 绿、全量 pnpm test 之后跑。
- 提交：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7
