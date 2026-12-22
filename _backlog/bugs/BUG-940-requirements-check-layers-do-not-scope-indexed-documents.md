---
status: 调查中
severity: P2
opened: 2026-12-22
---
# BUG-940：`layers:` 声明不约束被索引文档：范围外层文档照样进 definitions/counts，且可让 `/req check` 变红

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：调查中
>
> **留痕**：（本轮用户委托只报不修；修复归档时按章程填 `Note …` / `commit <sha>` / `none — 理由`）

## 症状
meta 写 `layers: MRD StRS PRD`，但 drafts 里还有 `syrs.md`（`layer: SyRS`）：`checkRequirements` 返回 `ok=true`、`layers=['MRD','StRS','PRD']`，但 `counts.REQ=3`（含范围外 SyRS 的 REQ-005）、definitions 5 条 vs baseline（无 syrs）REQ=2。层口径与计数口径矛盾。范围外层文档的孤儿/重复照样报错；而相邻层覆盖检查又按 `layers.includes(next)` 跳过 → 范围外层「有人管」却没有覆盖。

## 运行面
`lib`（`packages/company-pack/src/lib/docs/requirements-check.ts:602` 的 `layers` 过滤、`:606` 的无条件 `for (const doc of snapshot.docs)`、`:620-641`、`:759-760`、`:769`；`host/commands/req-command.ts` 同样全读）。

## 复现
```sh
node --import tsx/esm runtime/tmp/round4/w7-probe1.mjs
```
实跑输出：
```text
BASELINE req ok= true []
BASELINE prd ok= true []
D3 out-of-scope SyRS req ok= true layers= [ 'MRD', 'StRS', 'PRD' ] errors= [] counts= { MR: 1, REQ: 3, IF: 0, TC: 0, AC: 1 }
```

## 根因与证据
- `requirements-check.ts:602` 的 `layers = LAYERS.filter(layer => declared.includes(layer))` 只用于缺层/覆盖判断。
- `:606` 的 `for (const doc of snapshot.docs)` 没有 `if (!declared.includes(layer)) continue`；`:620-641` 对所有文档照常校验 layer/definition 并 presentLayers.add，`:769` 的 counts 由全部 definitions 汇总。
- `:759-760` 的覆盖检查又用 `layers.includes(next)` 判要不要做相邻层覆盖。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12`（文档 / 生成物 / 契约）与 `#1`（纯逻辑）。
- 同类排查：`req-command.ts` 读 REQ_DOCS 也是全读（无 layers 过滤）；`options.layers` 仅用于缺层/覆盖；`validateProductTypeLayers` 只看声明值。round3 候选 3，本轮实跑确认（BUG-900 是 splitter 分裂，不是范围）。

## 修复方案与范围
- 根因方向（未修）：`checkRequirements` 按 `declared.includes(layer)` 过滤被索引文档（或产品决定明确不受 layers 约束时同步改标题/计数口径）；补范围外 SyRS 负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- 声明 `layers: MRD StRS PRD` 时 syrs.md 不进 definitions/counts、不报错误；带 syrs 的 counts 与 baseline 一致。
