---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1236：StrategyPanel 不看 face.loaded：首读前就渲染「自动」和「公司内容里还没有可选项」等假值

> 严重级别：P1（初值冒充已读：loaded=false 的面板显示全自动 + 无选项）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

StrategyPanel 没有消费 `StartupFace.loaded`；store 默认 loaded=false 时它就渲染三行「自动」的 fake 值，且 `nothingToPick` 判 `face.options.productTypes.length===0` → 同时出现「公司内容里还没有可选项」。StrategyButton 已经守了 loaded，面板没守。用户打开页面第一眼看到假值。

## 运行面

client StrategyPanel / startup face（loaded 语义）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-decision/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-decision/loaded-and-review.spec.tsx -t "loaded" --reporter=verbose
# unloaded store html contains strategy.noOptions 与「自动」假值
```

## 根因与证据

- `packages/company-pack/src/client/startup/StrategyPanel.tsx:341-345`（nothingToPick）、`:351-361`（直接渲染 rows）。
- `client/contract/startup-store.ts:24` 的 `loaded` 注释：「未读 = … 不冒充实值」。

## 失败类与同类排查

失败类 9（loading 态缺失）。同族 BUG-1186（loading 不得说没有）。

## 最低层下沉

client Slot 渲染。载体：`tests/client/startup/*.spec.ts`。

## 修复方案与范围

loaded=false 时渲染加载态（不显示行值与 noOptions）；加载完成后再判定。

## 已修判定

loaded=false 的 store → 有 loading 文案、无「自动」值行、无 noOptions；loaded → 行为不变。
