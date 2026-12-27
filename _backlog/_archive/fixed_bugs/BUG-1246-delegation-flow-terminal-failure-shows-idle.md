---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1246：DelegationFlowPanel 的 stateOf 忽略 terminal 失败：failed/interrupted 节点给 idle 状态点

> 严重级别：P2（同屏判据分裂：terminal Tag 写 failed，StateDot 还是 idle/inactive）｜发现：2026-12-27｜状态：已修（c0a42586）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 85ef86c4 → c0a42586 复验）— PASS（首轮 1 blocker：1242 只扣 stale pulse seat；修后 delta BLOCKER=0）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit c0a425864948d4673a38e092d4a34c4eb96ea471

## 症状

`stateOf(node)` 只看 missing/status==='unknown'/running：terminal 为 failed/interrupted/aborted 的节点（status inactive）拿到 idle 的 StateDot 与 data-status=inactive，只有小 Tag 写 failed。对照 mergeExecutiveSeats 已经把该 terminal 映射为 danger。

## 运行面

client 右栏委派流程面板（DelegationFlowPanel）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/tabs/dag-panel.spec.ts -t "BUG-1246" --reporter=verbose
# 修复前（红）：terminal failed/interrupted 节点给 idle 状态点；修复后（绿）：给 warning。
```

## 根因与证据

- `packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx:51-54`：stateOf 忽略 terminal。
- 对照 `live-matter-desk.tsx` 的 FAILURE_TERMINALS 映射。

## 失败类与同类排查

失败类 9（状态判据分裂）。同族 BUG-1185。

## 最低层下沉

client 纯函数（stateOf）+ SSR。载体：`tests/client/tabs/*.spec.tsx`。

## 修复方案与范围

stateOf 读 terminal（failed/interrupted/aborted → warning/danger），与 seat 状态同源。

## 已修判定

failed/interrupted terminal 的节点 StateDot 为 warning/failed，不再 idle。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx`、`tests/client/tabs/dag-panel.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1246 的回归测试）运行 `npx vitest run tests/client/tabs/dag-panel.spec.ts -t "BUG-1246"` 实测 1 failed | 20 skipped (21)（terminal 失败节点状态点 idle）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/tabs/dag-panel.spec.ts -t "BUG-1246"` 实测 1 passed | 20 skipped (21)；同批 4 套 76 用例、typecheck/lint/dup 绿。
- 提交：commit c0a42586
- 首修 85ef86c4 → 盲审 blocker 修复 c0a42586（最终）
