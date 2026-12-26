---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1228：「我提交的」里 rejected 记录丢 expectation（也丢 title / body）

> 严重级别：P1（内容丢失：被拒的建议只剩 reason，看不到自己提了什么）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`CultivationBoardSections.tsx` 的 mine 分支里，rejected 记录只把 row-task 换成 `mineReason`（:114-116），没有 processed 分支（:84）的 expectation Tag；title/body 也不渲染。SSR：records 唯一一条 suggestion（proposer=ceo、target=cfo、status=rejected、expectation 带标记）→ 页面含 reason，不含 expectation/title/body。

## 运行面

client 培养：我提交的 / 我处理的看板 mine 分区。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-cultivation/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-cultivation/hunt-pure.spec.ts -t "HUNT C" --reporter=verbose
# contains expectation? false / contains title? false / contains body? false
```

## 根因与证据

- `packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx:93-123`：mine 分支只渲染 mineReason；processed 分支 :84 才有 expectation。

## 失败类与同类排查

失败类 9（视图缺字段）。去重：无。

## 最低层下沉

client 纯渲染（react-dom/server）。载体：`tests/client/cultivation/*.spec.tsx`。

## 修复方案与范围

mine 分支与 processed 一样展示 expectation（及 title/body 摘要）；被拒理由与原文同屏。

## 已修判定

rejected 行必含 expectation；pending/adopted 行不回归。
