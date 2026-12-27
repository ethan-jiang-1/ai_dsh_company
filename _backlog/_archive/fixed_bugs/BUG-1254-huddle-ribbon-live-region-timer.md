---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1254：huddle-ribbon 的 role=status/aria-live 包里含每秒重渲染的计时器 → 读屏每秒念一次

> 严重级别：P2（无障碍：实时区把每秒 elapsed 变化当公告播报）｜发现：2026-12-27｜状态：已修（5518851e）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 5518851e → 483b0388 复验）— PASS（首轮 1 blocker：1253 真实 DOM 结构；修后 delta BLOCKER=0）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 5518851eda7bee84f94e80a30701658742d4722d

## 症状

`huddle-ribbon.tsx:204` 每秒 setNowMs，`:219-224` 把含 elapsed 文本的整个丝带包在 `role="status" aria-live="polite"` 里。屏幕阅读器会每秒播报新的 elapsed 值。计时器应 aria-hidden / 移出 live region，只播报状态变化。

## 运行面

client input dock huddle-ribbon（a11y）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/huddle-ribbon.spec.ts -t "BUG-1254" --reporter=verbose
# 修复前（红）：role=status 的 live 区包含每秒变化的 elapsed；修复后（绿）：live 区只包状态文本，elapsed 移出并 aria-hidden。
```

## 根因与证据

- `packages/company-pack/src/client/ux/huddle-ribbon.tsx:204`、`:219-224`（live region 包计时器）。

## 失败类与同类排查

失败类 9（a11y）。去重：无。

## 最低层下沉

client SSR / DOM 结构判据。载体：`tests/client/ux/huddle-ribbon.spec.ts`。

## 修复方案与范围

elapsed 独立节点 aria-hidden，或只在状态文本上放 aria-live 且不包含计时值。

## 已修判定

aria-live 区域不含每秒变化的数字。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/huddle-ribbon.tsx`、`packages/company-pack/src/client/ux/huddle-ribbon.module.css`、`tests/client/ux/huddle-ribbon.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1254 的回归测试）运行 `npx vitest run tests/client/ux/huddle-ribbon.spec.ts -t "BUG-1254"` 实测 1 failed | 9 skipped (10)（role=status 的 live 区包含每秒变化的 elapsed）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/huddle-ribbon.spec.ts -t "BUG-1254"` 实测 1 passed | 9 skipped (10)；同批 5 套 53 用例、typecheck/lint/dup 绿。
- 提交：commit 5518851e
- 首修 5518851e；1253 盲审 blocker 后最终提交 483b0388。
