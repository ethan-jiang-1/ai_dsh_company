---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-707：`presentedOf` 的 slug 回退不绑目录：呈递一个同 slug 的新目录，会给从未呈递的真成品盖上 `presented=true`

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

真成品 `deliverables/2026-12-01-motion`（meta `slug: motion-x`）从未呈递；只呈递 `deliverables/2026-12-14-decoy`（同 `slug: motion-x`）后：

- 真成品在 catalog 里 `presented=true`（期望 `null`）；
- 不同 slug 的对照仍 `null`。

## 运行面

host/ledger（`presentedOf`/`recordPresented`）+ catalog。

## 复现

```sh
pnpm exec vitest run --config runtime/tmp/e2e-2026-12-14/anchor-hunt/vitest.probe.config.ts --reporter=verbose
```

关键输出（[C]）：

```text
decoy_presented: true
victim_marked: true
control_other_slug: null
```

## 根因与证据

1. `presented-ledger.ts:186` 在 path 未命中时回退 `slugs[slug]===true`；`slugs` 由任何 present 的 meta `slug:` 写入（`:464`），不绑目录。
2. `false` 一侧早有目录域 `dirVeto`（BUG-383），`true` 一侧没有对应 `dirApprove`。
3. 归档根与 live 共用 slug 命名空间（`deliverables-archive`）。

## 失败类与同类排查

- **失败类**：#1 审计背书跨目录泄漏；#13 账本语义。
- **同类排查**：BUG-704（false 被 present 抹）、BUG-706（事件锚点）、`applyAuditToLedger` true 分支同样写 `slugs`。

## 修复方案与范围

- **改动面**：`presented-ledger.ts`：slug 回退加目录域（`slugs` 键 = dir+slug 或路径域）；或移除 true 的 slug 回退，仅按路径；迁移旧账本。
- **不改面**：同目录正常 present/audit；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 审计视图可被模型伪造。

## 已修判定

- 呈递同 slug 的新目录不会给未呈递的真成品盖 true；同目录仍正常；归档/live 隔离。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-ledger.ts`
- 红：恢复 slugs[metaSlug] 的 true 回退 → decoy 给 victim 盖章断言红 → `pnpm test tests/host/ledger/catalog.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/ledger/catalog.spec.ts` 全绿
- 提交：commit 24cb162b
