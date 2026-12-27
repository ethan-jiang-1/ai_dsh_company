---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1236：StrategyPanel 不看 face.loaded：首读前就渲染「自动」和「公司内容里还没有可选项」等假值

> 严重级别：P1（初值冒充已读：loaded=false 的面板显示全自动 + 无选项）｜发现：2026-12-27｜状态：已修（0a743349）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 0a743349）— PASS（BLOCKER=0；1241 按证伪+护栏收口，独立复验确认原诊断前提不成立）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7

## 症状

StrategyPanel 没有消费 `StartupFace.loaded`；store 默认 loaded=false 时它就渲染三行「自动」的 fake 值，且 `nothingToPick` 判 `face.options.productTypes.length===0` → 同时出现「公司内容里还没有可选项」。StrategyButton 已经守了 loaded，面板没守。用户打开页面第一眼看到假值。

## 运行面

client StrategyPanel / startup face（loaded 语义）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1236" --reporter=verbose
# 修复前（红）：loaded=false 渲染「自动」值行与 noOptions；修复后（绿）：只显示「正在读取启动策略…」。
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

## 修复证据

- 改动面：`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`packages/company-pack/src/client/locales.ts`、`tests/client/startup/strategy-panel.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1236 的回归测试）运行 `npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1236"` 实测 1 failed | 35 skipped (36)（loaded=false 渲染「自动」假值/noOptions）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1236"` 实测 1 passed | 35 skipped (36)；同批受影响 spec 与 typecheck/lint/dup 绿、全量 pnpm test 之后跑。
- 提交：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7
