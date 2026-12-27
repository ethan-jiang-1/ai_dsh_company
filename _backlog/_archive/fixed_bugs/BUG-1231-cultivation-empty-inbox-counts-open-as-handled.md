---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1231：空收件箱把「待对方处理」的 open 建议算进「已处理」（共 N 条，已处理的在下面）

> 严重级别：P2（文案误导：同一屏行写「待对方处理」，抬头写「已处理」）｜发现：2026-12-27｜状态：已修（33ec9ffa）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 33ec9ffa → 889da077 复验）— PASS（BLOCKER=0；首轮 1 blocker 全修后 delta 复验通过）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 33ec9ffa9d31ccc83b8b29eea015f04cc0e23fad

## 症状

`CultivationInbox.tsx` 的 handledCount = mine ∪ processed ∪ adopted 的 id 集（含 open mine）。`inboxNoPending(handledCount)` 于是说「没有需要你处理的记录（共 1 条，已处理的在下面）」——同一屏那一行却写「待对方处理」。SSR 实测已复现。

## 运行面

client 培养：CultivationInbox 的空态文案。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/cultivation/cultivation-board.spec.ts -t "BUG-1231" --reporter=verbose
# 修复前（红）：唯一 open mine（待对方处理）被算成「已处理」；修复后（绿）：空态单列等待对方处理，processed 计数正确。
```

## 根因与证据

- `packages/company-pack/src/client/cultivation/CultivationInbox.tsx:89-109`（handledCount 含 open mine）。
- 文案 `inboxNoPending`（copy :150）。

## 失败类与同类排查

失败类 9（空态计数口径）。同族 BUG-1187 等“边界文案”。

## 最低层下沉

client SSR。载体：`tests/client/cultivation/*.spec.tsx`。

## 修复方案与范围

handled 只数真正已处理（processed/adopted），把 open mine 单列；文案按真实状态生成。

## 已修判定

唯一 open mine 时，空态不得说「已处理」；有 processed 时计数正确。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationInbox.tsx`、`packages/company-pack/src/client/contract/cultivation-copy.ts`、`tests/client/cultivation/cultivation-board.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1231 的回归测试）运行 `npx vitest run tests/client/cultivation/cultivation-board.spec.ts -t "BUG-1231"` 实测 1 failed | 52 skipped (53)（open mine 被算成「已处理」，空态文案误导）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/cultivation/cultivation-board.spec.ts -t "BUG-1231"` 实测 1 passed | 52 skipped (53)；同批 7 套 306 用例、typecheck/lint/dup 绿、全量 pnpm test 5096 passed。
- 提交：commit 33ec9ffa9d31ccc83b8b29eea015f04cc0e23fad
