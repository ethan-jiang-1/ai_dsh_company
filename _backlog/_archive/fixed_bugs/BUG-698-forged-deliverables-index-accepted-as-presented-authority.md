---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-698：公司角色可写 `.dsh-company/kb/deliverables-index.json`，伪造 `presented: true` 条目即使 `final.md` 不存在也会被 `readCatalog`/UI 当作已呈递成品

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

角色用 `write` 覆盖派生的 `deliverables-index.json`，加入 `presented: true`、任意 `path`/`summary` 的条目（`final.md` 可以根本不存在）。`readCatalogState` 判 `ok`，`readCatalog` 原样返回该条目与 `counts.presented`；HQ「决策与成品」/ `DeliverablesTab` 读这份索引并展示为已呈递。宿主只在 boot/audit/present 事件时重新生成，运行中的伪造可保留到下一次重建。

## 运行面

host/ledger（`catalog-state.ts`/`catalog.ts`）+ client（`readCatalog` → `DeliverablesTab`/HQ）+ host/fs 围栏。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/forged-index-probe.ts
```

关键输出：

```text
state: ok
entries: [ { slug: 'forged-delivery', presented: true, path: '.dsh-company/deliverables/2026-12-14-forged-delivery/final.md' } ]
counts: { ..., presented: 1, ... }
final exists on disk? false
```

围栏判据：写 `.dsh-company/kb/deliverables-index.json` 在 anchor 内 => allow。

## 根因与证据

1. `catalog-state.ts` 只校验 `schema`/`entries` 形状与 `metaProblem`，不把 `presented` 与 `presented` 账本或磁盘 `final.md` 对账；`readCatalog` 直接返回。
2. 客户端 `DeliverablesTab`/HQ 以索引为数据源（`readCatalog`），没有二次校验/重建触发。
3. 围栏允许模型写索引；数据模型 `docs/contracts/data-model.md:28` 明确索引是“派生、可删可重建”，不是权威。
4. 同类：`startup-options.json` 也可伪造（P2）；`presented` 账本在 home，模型不可写（正确）。

## 失败类与同类排查

- **失败类**：#1 派生缓存被当权威/自报；#9 客户端显示不可信。
- **同类排查**：`presented-ledger` 的 `slugs` 背书（BUG-707）、`presented` 事件锚点（BUG-706）、`meta.md` 的 `presented` 字段。

## 修复方案与范围

- **改动面**：`catalog-state.ts`/`readCatalog` 或客户端读面：`presented` 标记与 home 账本对账，`entries` 的 `final.md` 不存在时显示为坏形状而不是已呈递；`workspace-fence` 对 `deliverables-index.json` 的模型写 deny（由 host 独占）。
- **不改面**：宿主正常重建路径与 `/deliverables audit` 合法写入；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 用户可见审计状态可被模型伪造，需拍板。

## 已修判定

- 角色写出的伪造索引不会让 UI 显示未呈递/不存在的成品为已呈递；宿主重建后的索引与账本/磁盘一致；模型对索引的写被拒。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/catalog-state.ts`、`packages/company-pack/src/host/fs/workspace-fence-rules.ts`
- 红：去掉 presented 与盘上 final.md 对账或索引写拒绝 → 伪造索引/写索引断言红 → `pnpm test tests/host/ledger/catalog.spec.ts tests/host/fs/workspace-fence.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/ledger/catalog.spec.ts tests/host/fs/workspace-fence.spec.ts` 全绿
- 提交：commit b42f133e
