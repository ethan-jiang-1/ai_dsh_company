---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1235：startup-options 读不到时把已存的 productType/deliveryMode 误报为「公司内容里已经没有这个值」

> 严重级别：P2（双错误提示：读坏被说成内容缺失）｜发现：2026-12-27｜状态：已修（0a743349）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 0a743349）— PASS（BLOCKER=0；1241 按证伪+护栏收口，独立复验确认原诊断前提不成立）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7

## 症状

`startup-options` 不可读（optionsUnreadable）时，`startupRows` 用 EMPTY options 校验当前 settings 的合法值 → 每个已存 productType/deliveryMode 都额外挂一句「公司内容里已经没有这个值」。只该出 optionsUnreadable 一条。这是 BUG-085 / BUG-082「读坏不得冒充内容缺失」的同族。

## 运行面

client StrategyPanel：startupRows 的 invalid 判定。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1235" --reporter=verbose
# 修复前（红）：options 不可读时把已存 productType/deliveryMode 误报成「公司内容里已经没有这个值」；修复后（绿）：只出 unreadable 横幅。
```

## 根因与证据

- `packages/company-pack/src/client/startup/StrategyPanel.tsx:112-116`、`:341-345`（用 EMPTY options 判 invalid）。
- `client/startup/startup-settings.ts` 的 startupRows（约 :420-434）。

## 失败类与同类排查

失败类 9（边界文案）。同族 BUG-085/082。

## 最低层下沉

client 纯函数。载体：`tests/client/startup/*.spec.ts`。

## 修复方案与范围

optionsUnreadable 时跳过 invalid 判定（保持读不到 ≠ 不存在），只展示 unreadable 横幅。

## 已修判定

不可读 options：有 unreadable 横幅、无 invalid 文案；可读但值确实缺失时仍有 invalid 文案。

## 修复证据

- 改动面：`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`tests/client/startup/strategy-panel.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1235 的回归测试）运行 `npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1235"` 实测 1 failed | 35 skipped (36)（options unreadable 时已存值误报「公司内容里已经没有这个值」）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1235"` 实测 1 passed | 35 skipped (36)；同批受影响 spec 与 typecheck/lint/dup 绿、全量 pnpm test 之后跑。
- 提交：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7
