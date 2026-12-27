---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1212：HQ 要务历史扫描在途时仍渲染「当前没有需要你拍板的事项」绝对空态（无 loading 边界）

> 严重级别：P1（假绿：pageHistory 还在扫就断言没有待办；与 BUG-1186 同口径）｜发现：2026-12-27｜状态：已修（3440e8cc）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 09b64109 / delta 3440e8cc）— PASS（BLOCKER=0；首轮 6 条非阻断、首帧 loading 已补修并复验）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 3440e8cc665a60ed4a03957af6c3c21dc2fb077c

## 症状

HQ 要务页在 `pageHistory` 首次 resolve 之前把 `historyState` 当 `EMPTY_HISTORY_STATE`（total 0），直接渲染「当前没有需要你拍板的事项」，也没有「正在扫描」或任何边界提示，顶部 attention 角标同样不出现。AttentionTab 早已有 loading 边界（BUG-1186），HQ 这一条独立的 historyState 扫描路径漏了同一判据。

## 运行面

client UI：`CompanyHqPage` 要务四桶（`historyState` / `hqPendingBounded`）与顶部角标。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-hq/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-hq/stale.spec.tsx -t "in-flight" --reporter=verbose
# 现状（探针钉错；通过 = 复现成立）：
# [A] pageHistory calls in flight: 2
# has hq.pendingEmpty: true / has attention.historyScanning: false / has any boundary node: false / badge present: false
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-hq.tsx:526`：`historyState` 初始 = `EMPTY_HISTORY_STATE`；`:942-978` 的异步扫描 effect 发起时**不置 loading**；`:1138-1142` 的 `hqPendingBounded` 只看 boundary 数值，没有 in-flight 维度；`:1207` 因此走 `hq.pendingEmpty`。
- 同源判据：BUG-1186（AttentionTab loading）、BUG-1197（unknown workspace → 绝对 0）都是同一「没读到不得说没有」契约。

## 失败类与同类排查

失败类 9（client UI 空态假绿）。同族：BUG-1186、BUG-1197（已修）以及本轮 BUG-1213。去重：不重复——这是 HQ 自己的独立 `historyState` 路径，不是 AttentionTab。

## 最低层下沉

client Slot 级（`CompanyHqPage` 经真 SlotRenderer）——载体：`tests/client/ux/company-hq.spec.ts` + 探针 `_backlog/research/user-story-e2e-round3/probes/hunt-hq/stale.spec.tsx`。

## 修复方案与范围

`historyState` 增 `loading` 维度（本轮扫描在途）；`hqPendingBounded` 含 loading → 空态说「正在扫描」而不是「没有」；角标在 loading 时不得报精确 0。

## 已修判定

用永不 resolve 的 `pageHistory` 渲染 CompanyHqPage：不出现 `hq.pendingEmpty`、出现 scanning 文案、无「0」角标；resolve 后照常显示条目或真实空态。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/ux/company-hq-round3.spec.tsx`
- 红：修复前（未改产品代码、只加入带 BUG-1212 的回归测试）运行 `npx vitest run tests/client/ux/company-hq-round3.spec.tsx -t "BUG-1212"` 实测 1 failed | 3 skipped (4)（在途仍渲染 hq.pendingEmpty；首帧也闪空态）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hq-round3.spec.tsx -t "BUG-1212"` 实测 1 passed | 3 skipped (4)；同批受影响 spec 与 typecheck/lint/dup 绿，`pnpm test` 全量 5096 passed。
- 提交：commit 3440e8cc665a60ed4a03957af6c3c21dc2fb077c
