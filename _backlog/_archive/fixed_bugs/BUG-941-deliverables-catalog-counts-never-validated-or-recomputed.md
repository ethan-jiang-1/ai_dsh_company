---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-941：catalog 的 `counts` 从不校验/重算：篡改后 entries 未变就永久保留假数

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 7a2dd0cf2b3c5a16d7eeacb4ec0d2018d94b6a99

## 症状
`kb/deliverables-index.json` 是 workspace 内文件（模型可写）。把 `counts` 改成 99（entries 不变）再调 `regenerateCatalog`：`written=false`、返回 `previous`，**伪造 counts 原样保留**（entries=1）。`DeliverablesTab.tsx:191-207` 的头部数字、筛选器（notPresented/unledgered 计数）全用 counts → 显示面永久错误，直到 entries 变化。`readCatalogState` 也只校验 entries，不校验 counts 形状。

## 运行面
`host`（`packages/company-pack/src/host/ledger/catalog-state.ts:39-51`、`host/ledger/catalog.ts:226-227`；显示面 `client/tabs/...DeliverablesTab.tsx:191-207`）。

## 复现
```sh
node --import tsx/esm runtime/tmp/round4/w7-probe2.mjs
```
实跑输出：
```text
catalog first written= true counts= {"total":1,"active":1,...}
catalog after tamper written= false counts= {"total":99,"active":99,"archive":99,"unledgered":99,"presented":99,"notPresented":99,"presentUnknown":99} entries= 1
```

## 根因与证据
- `catalog-state.ts:39-51`：只校验 schema/entries 形状与 presented 布尔，没有 counts 的形状校验/重算。
- `catalog.ts:226-227`：`if (previous !== null && JSON.stringify(previous.entries) === JSON.stringify(catalog.entries)) return { written: false, catalog: previous, ... }` —— 只比 entries，新算的正确 counts 被丢弃，previous 原样返回。
- `buildDeliverablesCatalog` 自己按 rows 派生 counts 是对的；坏在读取后短路复用这一路。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑）与 `#6`（会话 / 持久化）。
- 同类排查：readCatalogState 的 BUG-698 presented 对账有做，counts 没做；round3-ledger 候选「不校验/重算 counts」本轮实跑确认。其他派生字段（generatedAt）同被 previous 保留（无害）。

## 修复方案与范围
- 根因方向（未修）：读 catalog 时校验/重算 counts（或把 counts 从持久化字段改为每次从 entries 派生），`regenerateCatalog` 的 early-return 也要比 counts。补篡改 counts 负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- 篡改 counts 后再 regenerate：返回/写入的 counts 与 entries 一致（不保留 99）；正常未变时仍可 written=false。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/catalog-state.ts`、`tests/host/ledger/catalog.spec.ts`
- 红：临时回退本批源码后 `pnpm exec vitest run tests/lib/docs/requirements-check.spec.ts tests/host/commands/delivery-command.spec.ts tests/host/commands/req-command.spec.ts tests/host/ledger/catalog.spec.ts` → 6 failed / 173 passed（BUG-941 的断言红）
- 绿：接回后 `pnpm exec vitest run tests/lib/docs/requirements-check.spec.ts tests/host/commands/delivery-command.spec.ts tests/host/commands/req-command.spec.ts tests/host/ledger/catalog.spec.ts` → 179 passed
- 提交：commit 7a2dd0cf2b3c5a16d7eeacb4ec0d2018d94b6a99
