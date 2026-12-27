---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1237：BoardDecisionCard 只读回看看不到「已跳过本题」——skipped 虽算了却只在最小化摘要用

> 严重级别：P2（回看缺标记：review 中跳过与空白看不出区别）｜发现：2026-12-27｜状态：已修（0a743349）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 0a743349）— PASS（BLOCKER=0；1241 按证伪+护栏收口，独立复验确认原诊断前提不成立）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7

## 症状

`buildInitialDrafts` 对 recorded.selected=[] 且无 custom 算出 skipped=true（:192-211），但只在最小化摘要（:553）用。展开的只读回看（:607+）没有任何「已跳过本题」标记；vendor QuestionComposer 有 `review.skipped`，company 的 `boardDecision.skipped` 也新加了却没用在这里。

## 运行面

client BoardDecisionCard 只读回看（review）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/board-decision-card.spec.ts -t "BUG-1237" --reporter=verbose
# 修复前（红）：只读回看里被跳过的题没有「已跳过本题」标记；修复后（绿）：review skipped 有显式标记。
```

## 根因与证据

- `packages/company-pack/src/client/ux/board-decision-card.tsx:192-211`（算 skipped），`:553`（仅最小化用），`:607+`（review 渲染缺 note）。
- vendor `QuestionComposer.tsx:805-807` 有 review.skipped。

## 失败类与同类排查

失败类 9（只读态缺信息）。同族 BUG-1202（skip 控件，已修）。

## 最低层下沉

client SSR。载体：`tests/client/ux/board-decision-card.spec.ts`。

## 修复方案与范围

review 展开态对 skipped 题显示「已跳过本题」；live 态回到跳过题也应能看出。

## 已修判定

只读回看里被跳过的题有明确标记。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/board-decision-card.tsx`、`tests/client/ux/board-decision-card.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1237 的回归测试）运行 `npx vitest run tests/client/ux/board-decision-card.spec.ts -t "BUG-1237"` 实测 1 failed | 8 skipped (9)（review 展开态 skipped 无「已跳过本题」标记）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/board-decision-card.spec.ts -t "BUG-1237"` 实测 1 passed | 8 skipped (9)；同批受影响 spec 与 typecheck/lint/dup 绿、全量 pnpm test 之后跑。
- 提交：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7
