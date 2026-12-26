---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1201：BoardDecisionCard 破坏 DSH ask_user_question 的「(Recommended)」选项契约（不预选、后缀泄漏进答案）

> 严重级别：P1（答案值被污染 + 与 vendor QuestionComposer 契约分裂）｜发现：2026-12-27｜状态：已修（ab74f2f8）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 ab74f2f8）— PASS（BLOCKER=0；3 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) 询问/决定卡分支
>
> **留痕**：commit ab74f2f8e602eebd9e874494e8dca2ab9e36a493

## 症状

vendor 的 ask_user_question 工具说明让模型把推荐项放第一并追加 `（推荐）`/`(Recommended)`；vendor QuestionComposer 对它：预选 recommendedOptions、提交时 strip 后缀成 submittedLabel、review 时按 stripped 值映射回原 label。company 的 BoardDecisionCard 没有这三件：
1. 初始 option 的 aria-pressed = [false,false]（推荐项未预选）；
2. 点推荐项提交 → 答案 payload 带后缀 `"Approve 8.5x discount（推荐）"`（污染模型看到的答案值）；
3. 历史 review 显示 selected:["Approve 8.5x discount"]（无后缀）时两个 option 都 aria-pressed=false（选中的没显示出来）。

## 运行面

client UI：conversation.composer priority -1 的 `BoardDecisionCard`（ask_user_question 卡）→ 选项渲染 / 提交 payload / 历史 review。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-signoff-vitest.config.ts runtime/tmp/hunt-signoff-recommended.spec.tsx --reporter=verbose
# 2 failed（断言正确行为）：
# initial aria-pressed: [ 'false', 'false' ]
# payload: {"answers":[{"id":"decision-1","selected":["Approve 8.5x discount（推荐）"]}]}
# review aria-pressed: [ 'false', 'false' ]
```

## 根因与证据

- `packages/company-pack/src/client/ux/board-decision-card.tsx:404-416`：toggleOption 存 raw opt.label；`:464-471` handleSubmit 复制 `draft.selected` raw；`:161-173` buildInitialDrafts 复制 `recorded.selected` raw；`:660` data-selected 直接比 raw label。全文件 grep 推荐/recommended = 0。
- vendor 对照：`vendor/dsh/packages/client/ui-user-questions/src/client/QuestionComposer.tsx:47-52, 58-61, 72-80, 85-96, 288-298`；tool 描述 `vendor/dsh/packages/interaction/tool-ask-user/src/index.ts:58-60`。
- 现有 board spec 只用普通 label（Option A: Keep list price…）且断言 raw-label payload（约 :249）→ 从没测 suffix。

## 失败类与同类排查

失败类 9（client UI）/ 契约分裂（vendor 已有语义，卡没跟）。同类：recommended 的预选 / strip / 回显三处全部缺。去重：BUG-604/625（draft/倒计时 parity）不同。

## 最低层下沉

最低层 = 纯函数 + component harness（现有 hunt-signoff-recommended.spec.tsx）。可直接并 `tests/client/ux/board-decision-card.spec.ts`。

## 修复方案与范围

引入 `parseRecommendedLabel` / `submittedLabel` / `recordedOptionLabel` 的等价逻辑（可参照 vendor 3 处），预选 recommended options、提交时去后缀、回显时按 stripped 值匹配原 option；补 recommended 三例；不要改 vendor。

## 已修判定

同一 3 项推荐选项：初始 recommended 项 aria-pressed=true；提交 payload 的 selected 无 `（推荐）` 后缀；history selected（无后缀）能高亮原 option。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/board-decision-card.tsx`、`packages/company-pack/src/client/locales.ts`、`tests/client/ux/board-decision-card.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1201 的回归测试）运行 `npx vitest run tests/client/ux/board-decision-card.spec.ts -t "BUG-1201|BUG-1202"` 实测 2 failed（推荐项不预选、无 skip 路）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/board-decision-card.spec.ts -t "BUG-1201|BUG-1202"` 实测 2 passed；同批 8 套 163 用例全绿，typecheck/lint 绿。
- 提交：commit ab74f2f8e602eebd9e874494e8dca2ab9e36a493
