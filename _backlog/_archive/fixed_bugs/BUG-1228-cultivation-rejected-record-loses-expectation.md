---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1228：「我提交的」里 rejected 记录丢 expectation（也丢 title / body）

> 严重级别：P1（内容丢失：被拒的建议只剩 reason，看不到自己提了什么）｜发现：2026-12-27｜状态：已修（33ec9ffa）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 33ec9ffa → 889da077 复验）— PASS（BLOCKER=0；首轮 1 blocker 全修后 delta 复验通过）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 33ec9ffa9d31ccc83b8b29eea015f04cc0e23fad

## 症状

`CultivationBoardSections.tsx` 的 mine 分支里，rejected 记录只把 row-task 换成 `mineReason`（:114-116），没有 processed 分支（:84）的 expectation Tag；title/body 也不渲染。SSR：records 唯一一条 suggestion（proposer=ceo、target=cfo、status=rejected、expectation 带标记）→ 页面含 reason，不含 expectation/title/body。

## 运行面

client 培养：我提交的 / 我处理的看板 mine 分区。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/cultivation/cultivation-board.spec.ts -t "BUG-1228" --reporter=verbose
# 修复前（红）：mine rejected 只剩 reason，expectation/title/body 全丢；修复后（绿）：原文与理由同屏。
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

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx`、`tests/client/cultivation/cultivation-board.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1228 的回归测试）运行 `npx vitest run tests/client/cultivation/cultivation-board.spec.ts -t "BUG-1228"` 实测 1 failed | 52 skipped (53)（mine rejected 只剩 reason，expectation/title/body 全丢）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/cultivation/cultivation-board.spec.ts -t "BUG-1228"` 实测 1 passed | 52 skipped (53)；同批 7 套 306 用例、typecheck/lint/dup 绿、全量 pnpm test 5096 passed。
- 提交：commit 33ec9ffa9d31ccc83b8b29eea015f04cc0e23fad
