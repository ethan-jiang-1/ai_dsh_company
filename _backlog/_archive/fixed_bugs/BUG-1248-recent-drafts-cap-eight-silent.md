---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1248：listRecentMotionDrafts 截在 8 条却打印「8 份草稿」：无 capped、最老动议的过程稿先被丢

> 严重级别：P2（静默截断：9+ drafts 看不见，也无「还有 N 份」）｜发现：2026-12-27｜状态：已修（c0a42586）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 85ef86c4 → c0a42586 复验）— PASS（首轮 1 blocker：1242 只扣 stale pulse seat；修后 delta BLOCKER=0）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit c0a425864948d4673a38e092d4a34c4eb96ea471

## 症状

`listRecentMotionDrafts` 在 MAX_DRAFT_ITEMS=8 处截断（日期优先），UI 只显示「8 份草稿」，没有 capped 计数/「还有 N 份」。9+ 条跨 slug 时最老动议的草稿先被丢且无从得知；对照 activityCapped / historyTruncated / candidatesCapped 都有边界。

## 运行面

client 本案现场：边跑边读·过程草稿列表。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1248" --reporter=verbose
# 修复前（红）：9 份草稿只显示 8 份且无 capped 提示；修复后（绿）：8 条可见 + 「还有 1 份草稿未显示」。
```

## 根因与证据

- `packages/company-pack/src/client/tabs/live-matter-desk.tsx:75`（MAX_DRAFT_ITEMS=8）、`:101-118`（slice）、`:790`（只印 count）。

## 失败类与同类排查

失败类 9（边界静默）。同族 BUG-1187 / BUG-1220。

## 最低层下沉

client 纯函数 + 渲染。载体：`tests/client/tabs/live-matter-desk*.spec.tsx`。

## 修复方案与范围

返回 capped/剩余数并在 UI 显示「还有 N 份草稿」；或升上限。

## 已修判定

9 条 drafts → 可见 8 + 提示还有 1，不得静默。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/tabs/hub-types.ts`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/locales.ts`、`tests/client/ux/company-hub-tabs.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1248 的回归测试）运行 `npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1248"` 实测 1 failed | 21 skipped (22)（9 份草稿只显示 8 份且无 capped 提示）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1248"` 实测 1 passed | 21 skipped (22)；同批 4 套 76 用例、typecheck/lint/dup 绿。
- 提交：commit c0a42586
- 首修 85ef86c4 → 盲审 blocker 修复 c0a42586（最终）
