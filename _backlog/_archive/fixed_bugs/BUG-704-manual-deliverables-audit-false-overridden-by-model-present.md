---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-704：人工 `/deliverables audit … false` 的否决会被模型一次 `present` 抹成 true，且账本同时保留互斥的 `paths=false` 与 `dirVeto=false`

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

操作员 `/deliverables audit <final.md> false` 后，账本 `paths[rel]=false`、catalog `presented=false`；随后模型对该路径 `present`：

- `paths[rel]` 变 true（`presented=true`），但 `dirVeto[dir]=false` 仍存在；
- catalog 回到 `presented=true`，归档副本仍 `presented=false`；
- 人侧唯一的否决权被抹平。

## 运行面

host/ledger（`presented-ledger.ts` 的 `recordPresented`/`presentedOf`）+ `present` 事件投影。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/deliverables-hunt/v1-hash-and-ledger.ts
```

关键输出（L1）：

```text
audit false 之后 : { ".dsh-company/deliverables/2026-12-01-demo/final.md": false } | catalog presented = false
present 之后      : { ...: true } | dirVeto = { "2026-12-01-demo": false } | catalog presented = true
```

## 根因与证据

1. `presented-ledger.ts:107` 的 `if (paths[rel] !== true) paths[rel] = true` 不看现值 false；`recordPresented` 把任何 present 都写 true。
2. `:179-180` 的 `byPath` 优先于 `dirVeto`，两者互斥时选择 true。
3. BUG-457 只修了“别人的 present 不许抹 dirVeto”，同路径的 `false` 仍可被 present 抹掉；操作员否决没有不可覆盖标记。

## 失败类与同类排查

- **失败类**：#1 人工权威被模型事件覆盖；#13 present 投影。
- **同类排查**：`presentedOf` 的 slug 回退（BUG-707）、audit false 的 `paths=false` 语义、`present` 事件锚点（BUG-706）。

## 修复方案与范围

- **改动面**：`presented-ledger.ts`：`paths[rel]=false` 视为操作员权威，后续 present 不得翻 true（或需新的显式 audit true 才可）；`byPath` 与 `dirVeto` 冲突时优先 false。
- **不改面**：正常 present→true；audit true 覆盖 false 的人侧通道；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 人工否决可被模型抹平。

## 已修判定

- audit false 后，模型 present 同一路径不能把账本/catalog 翻回 true；只有人再跑 audit true 才能改；账本不出现互斥结论。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-ledger.ts`
- 红：让 mergePresented 把 false 翻 true / byPath 优先于 dirVeto → 人工否决断言红 → `pnpm test tests/host/ledger/catalog.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/ledger/catalog.spec.ts` 全绿
- 提交：commit 24cb162b
