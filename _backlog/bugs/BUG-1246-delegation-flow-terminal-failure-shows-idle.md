---
status: 修复就绪
severity: P2
opened: 2026-12-27
---

# BUG-1246：DelegationFlowPanel 的 stateOf 忽略 terminal 失败：failed/interrupted 节点给 idle 状态点

> 严重级别：P2（同屏判据分裂：terminal Tag 写 failed，StateDot 还是 idle/inactive）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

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
