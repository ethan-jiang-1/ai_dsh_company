---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1202：BoardDecisionCard 没有 ask_user_question 的「跳过」路：多题批必须全答才能提交

> 严重级别：P1（流程堵死：多题询问只答一题时 submit 灰掉，无跳过控件，只能编答案或取消）｜发现：2026-12-27｜状态：已修（ab74f2f8）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 ab74f2f8）— PASS（BLOCKER=0；3 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) 询问/决定卡分支
>
> **留痕**：commit ab74f2f8e602eebd9e874494e8dca2ab9e36a493

## 症状

vendor QuestionComposer 有「跳过」按钮（QuestionComposer.tsx:622-631、:859-864），工具契约允许答案项 empty selected + no custom = skipped（`skippedAnswerGuidance`）。company 的 BoardDecisionCard 只有「收起先看对话 / 选项 A/B / 上一题 / 下一题 / 确认拍板」：答 Q1 后「确认拍板」disabled，没有任何 skip 控件。2 题批里只愿意答一题的用户只能伪造第二题答案，或取消整个询问。

## 运行面

client UI：`BoardDecisionCard` 多题批次（`draft.selected`/`custom`/`answers` 构造）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-signoff-vitest.config.ts runtime/tmp/hunt-signoff-skip.spec.tsx --reporter=verbose
# fail（断言正确行为）：
# buttons: ["收起先看对话","A","B","上一题","下一题","确认拍板"]
# has skip control: false
# after answering only Q1 -> submit disabled: true has skip control: false
```

## 根因与证据

- `board-decision-card.tsx:453-455`：`allAnswered = answeredCount === drafts.length`；`:458-461` hint 分支；`:750` submit disabled。无 skip action，answer builder 无 skipped path。
- vendor：`QuestionComposer.tsx:622-631`（跳过按钮）、`:859-864`（渲染）；`vendor/dsh/packages/interaction/tool-ask-user/src/timed.ts`（skippedAnswerGuidance 说明 empty selected + no custom 即跳过）。
- 现有 board 主 spec 只测「全答后提交」。

## 失败类与同类排查

失败类 9（client UI）/ 与 vendor 契约缺功能。同类：single-select / multi-select 的 unused path；「上一题/下一题」已有但差 skip。去重：无。

## 最低层下沉

最低层 = component harness（hunt-signoff-skip.spec.tsx）。并 `tests/client/ux/board-decision-card.spec.ts`。

## 修复方案与范围

给每题加 skip（置 `skipped` 并在 answer item 用 `selected: []` 无 custom），提交 allowed when **所有题 answered or skipped**；copy vendor 语义；补 2 题部分跳过用例。

## 已修判定

2 题批只答 Q1 + skip Q2 → submit 可用，payload 含 Q2 的 skipped 形（empty selected, no custom）；不 skip 时行为不变。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/board-decision-card.tsx`、`packages/company-pack/src/client/locales.ts`、`tests/client/ux/board-decision-card.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1202 的回归测试）运行 `npx vitest run tests/client/ux/board-decision-card.spec.ts -t "BUG-1201|BUG-1202"` 实测 2 failed（多题批没有跳过控件、submit 门禁卡死）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/board-decision-card.spec.ts -t "BUG-1201|BUG-1202"` 实测 2 passed；同批 8 套 163 用例全绿，typecheck/lint 绿。
- 提交：commit ab74f2f8e602eebd9e874494e8dca2ab9e36a493
