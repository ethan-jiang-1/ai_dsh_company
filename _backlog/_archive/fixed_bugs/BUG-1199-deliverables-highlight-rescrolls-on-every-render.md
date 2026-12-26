---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1199：成品目录 highlightedTarget 从不清理 → 任何一次重渲染都重新 scrollIntoView 抢回焦点的行

> 严重级别：P2（滚动被抢：聚焦后用户往下翻，下一次 pulse 重渲染把他拉回 highlighted 行）｜发现：2026-12-27｜状态：已修（9c3118a0）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 9c3118a0）— PASS（首轮 1 blocker 修复后复验 BLOCKER=0；4 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) HQ 滚动/焦点分支
>
> **留痕**：commit 9c3118a05949d0671d1d8fbd1c761ec719134e29

## 症状

`deliverablesFocusStore.publish` 聚焦某目标 → highlight 渲染并 `scrollIntoView` 1 次；此后再来一次无关 re-render（父层 pulse，`parseCatalog` 每次返回新 entries 数组 → `filtered` 新 identity），`useEffect` 又调 `scrollIntoView`（calls 1 → 2），`data-highlighted` 仍为 true。用户滚走之后会被反复拉回。

## 运行面

client UI：HQ 决策与成品 / 右栏档案室 → `DeliverablesTab` 的 focus 通道（`deliverables-focus-store`）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-hq-vitest.config.ts runtime/tmp/hunt-hq-unverified.spec.tsx -t "highlightedTarget" --reporter=verbose
# 1 failed（断言正确行为）：
# scrollIntoView calls after unrelated re-render: 2
# highlight still set: true
# expected 2 to be 1
```

## 根因与证据

- `packages/company-pack/src/client/tabs/DeliverablesTab.tsx:178-182`：`useEffect(… scrollIntoView …)` 的依赖是 `[highlightedTarget, filtered]`；`catalog = parseCatalog(state.text)` 在 :378 每次渲染都产生新 entries → `filtered` identity 必变。
- `highlightedTarget` 只由搜索输入（:217）与 sessionId 变化（:116-123）清除；focus 应用后从不 set null（:124-137 只 set），所以永远挂着。
- 每次 pulse / HQ 的 `interfaceRefreshTick`（multi-node 5s 一次）都重渲染 → 都有新 `filtered` → 再滚。

## 失败类与同类排查

失败类 9（client UI）/ focus 状态未消费+依赖 identity 抖动。同类：别的 `useEffect(...,[filtered])` 依赖重算数组的地方（`LedgerTab` 无 glance 滚动）。去重：无。

## 最低层下沉

最低层 = client Slot 级组件测试（同 harness：publish → rerender → 数 scrollIntoView）。载体：`hunt-hq-unverified.spec.tsx`。

## 修复方案与范围

一次性消费：scroll 后清 `highlightedTarget`（仍要保留高亮样式可用另一态），或按「已滚过的目标 id」去重；把卷宗依赖从 `[filtered]` 改为不影响一次性滚动的 key。补 rerender 不应再 scroll 的 spec。

## 已修判定

publish 后 1 次 scroll；随后无关重渲染 scroll 次数不增；用户滚动不被抢。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/DeliverablesTab.tsx`、`tests/client/tabs/deliverables-tab-states.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1199 的回归测试）运行 `npx vitest run tests/lib/deliverables/deliverables-catalog.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/ux/company-resources.spec.ts -t "BUG-1188|BUG-1205|BUG-1199|BUG-1204|BUG-1206|BUG-1207"` 实测 6 failed（BUG-1199：无关重渲染再次 scrollIntoView）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/lib/deliverables/deliverables-catalog.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/ux/company-resources.spec.ts -t "BUG-1188|BUG-1205|BUG-1199|BUG-1204|BUG-1206|BUG-1207"` 实测 6 passed；同批 6 套 84 用例全绿，typecheck/lint 绿。
- 提交：commit 9c3118a05949d0671d1d8fbd1c761ec719134e29
