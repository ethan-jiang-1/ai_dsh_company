---
status: 已修
severity: P1
opened: 2026-12-22
---
# BUG-930：meta 标量坏引号被折成「未声明」：`deliveryMode` 静默回落 `productized` 跳过整道交付闸门；`productType` 同根回落 company 默认

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 7a2dd0cf2b3c5a16d7eeacb4ec0d2018d94b6a99

## 症状
`meta.md` 写 `deliveryMode: "project-services`（漏闭合引号）时，`parseDeliveryMode()` 返回 `'productized'`。「/delivery check」走 productized 分支直接 success；`prd-gate` 的 `mode !== 'productized'` 判定整段跳过 `validateDeliveryRules` → 缺 SOW/UAT/MILESTONES 也能 present。`/req check` 回执只写「交付模式 = productized（默认）」，无任何报错。同一份 `metaScalarField` 的 `problem` 被丢掉：`productType` 坏引号同样回落 company.md 默认（如 hardware-software → business-software，layers 也换一套）。合同（notes/archived/bug-fix/2026-11-24-meta-single-source-and-presence-parity.md:16）要求「坏引号 = 已声明但非法，保留原文报错，不折成未声明」。

## 运行面
`host`（`packages/company-pack/src/lib/docs/delivery-check.ts:41-46` `parseDeliveryMode`；`host/commands/req-command.ts:74-79` `parseProductType`、`:82-96` `parseDeclaredLayers`/`hasDeclaredDeliveryMode`；跳过点 `host/commands/prd-gate.ts:339-340`、`host/commands/delivery-command.ts:159-166`）。

## 复现
```sh
node --import tsx/esm runtime/tmp/round4/w7-probe3.mjs
```
实跑输出：
```text
deliveryMode(bad quote) = productized
productType bad quote -> {"id":"business-software","source":"company","error":null}
productType good -> {"id":"hardware-software","source":"motion"}
```

## 根因与证据
- `parseDeliveryMode`（`delivery-check.ts:41-46`）：
  ```ts
  const field = metaScalarField(text, 'deliveryMode')
  if (!field.declared || field.problem !== null) return 'productized'
  ```
- `parseProductType`（`req-command.ts:74-79`）同形：`if (!field.declared || field.problem !== null) return null`。
- 对照 `numberingMarker` 正确把 `problem !== null` 当 `declared:true, valid:false` → `numberingVocabularyError` 报错（同一 `metaScalarField` 的另外消费点）。`hasDeclaredDeliveryMode`（`:92-96`）同样把 problem 当未声明。
- 测试端只有合法/未声明两种输入，没有坏引号负例。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑）与 `#12`（文档 / 生成物 / 契约）。
- 同类排查：同一 `metaScalarField` 的消费点 `parseDeclaredLayers`（`:82-91`）坏标量 → `[]`，也被当作没声明 layers 回落默认。同根因 = `metaScalarField.problem` 被丢弃，只报这一条卡（两处症状并写）。

## 修复方案与范围
- 根因方向（未修）：当 `field.problem !== null` 时保留「已声明但非法」状态：`/req check` 与 `/delivery check` 报错，`prd-gate` 不得当作 productized 放行；补模板坏引号负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- `deliveryMode: "project-services` 的 meta 在 `/req check` / `/delivery check` 报非法（不返回 productized）；`productType: "hardware-software` 报非法（不静默回落 business-software）。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/delivery-check.ts`、`packages/company-pack/src/host/commands/req-command.ts`、`packages/company-pack/src/host/commands/delivery-command.ts`、`packages/company-pack/src/host/commands/prd-gate.ts`、`tests/host/commands/delivery-command.spec.ts`、`tests/host/commands/req-command.spec.ts`
- 红：临时回退本批源码后 `pnpm exec vitest run tests/lib/docs/requirements-check.spec.ts tests/host/commands/delivery-command.spec.ts tests/host/commands/req-command.spec.ts tests/host/ledger/catalog.spec.ts` → 6 failed / 173 passed（BUG-930 三条）
- 绿：接回后 `pnpm exec vitest run tests/lib/docs/requirements-check.spec.ts tests/host/commands/delivery-command.spec.ts tests/host/commands/req-command.spec.ts tests/host/ledger/catalog.spec.ts` → 179 passed
- 提交：commit 7a2dd0cf2b3c5a16d7eeacb4ec0d2018d94b6a99
