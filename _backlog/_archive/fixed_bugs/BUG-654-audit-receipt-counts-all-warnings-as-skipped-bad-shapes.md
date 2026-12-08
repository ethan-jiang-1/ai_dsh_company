---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-654：`/deliverables audit` 回执把"任意告警条数"说成「N 条坏形状被跳过」

> 严重级别：P2（用户可见计数张冠李戴：旧索引不可读/备份失败也被算成"坏形状"）｜发现：2026-12-09｜状态：已修｜审查：agent — 单测先红后绿
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `f0462b96`（审计回执坏形状计数结构化）

## 症状

`deliverables-command.ts` 的 `regenerationOutcome` 用 `result.warnings.length` 当"坏形状条数"，回执写：

```
已审计 …（presented 账本 = …；索引已重生成；另有 N 条坏形状被跳过）
```

但 `regenerateCatalog` 的 `warnings` 是**混合数组**：既有扫描阶段跳过的坏形状（目录冒充文件），也有
「旧索引不可读，按重建处理」「旧索引备份失败：…」「catalog 输出目录不安全：…」。于是这些告警也会被说成"坏形状被跳过"。

## 运行面

`packages/company-pack/src/host/commands/deliverables-command.ts`（`regenerationOutcome`）、
`packages/company-pack/src/host/ledger/catalog.ts`（`CatalogResult`）。

## 复现

```sh
npx vitest run tests/host/commands/deliverables-command.spec.ts   # BUG-654 用例在本机复现同一形状
```

真浏览器侧：把交付物目录的 `deliverables-index.json` 写成坏 JSON，再 `/deliverables audit <final.md> true`，
回执会声称"坏形状被跳过"，而实际没有条目是坏形状。

## 根因与证据

`CatalogResult.warnings` 的注释本来写的是「扫描时跳过的坏形状」，但实现里后续又往同一个数组 push 了旧索引/备份/目录不安全三类告警
（`catalog.ts` 里三处 `warnings.push(...)`），调用方于是无法区分；`regenerationOutcome` 直接用了数组长度。

## 失败类与同类排查

- 失败类：#2 文案/计数语义（与写入失败七站点同族：把内部混合信息直接当回执）。
- 同类排查：`/cultivation archive|purge|check` 的计数都来自结构化结果（`archived`/`purged` 数字），不受影响；
  `catalog.spec.ts` 里 BUG-276 的"备份失败/写入失败"断言只查 `warnings.some(...)`，不涉及本卡的计数语义。

## 修复方案与范围

`CatalogResult` 新增结构化 `badShapeCount`（= 扫描阶段告警条数，在任何追加告警之前取）；`regenerationOutcome` 只用它算 `skipped`。
`warnings` 保持全量（供 callers 记日志）。

## 已修判定

- `tests/host/commands/deliverables-command.spec.ts` 的 BUG-654 用例：`warnings` 非空但 `badShapeCount: 0` 时回执**不含**「坏形状被跳过」；
- `tests/host/ledger/catalog.spec.ts`：旧索引损坏 + 备份目标被目录占用 ⇒ `warnings.length > 0` 而 `badShapeCount === 0`；
  `meta.md` 换成目录 ⇒ `badShapeCount > 0`；
- 修复前同用例红（`skipped` 回落 `warnings.length`），修复后绿；`pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/catalog.ts`、`packages/company-pack/src/host/commands/deliverables-command.ts`、`tests/host/commands/deliverables-command.spec.ts`、`tests/host/ledger/catalog.spec.ts`
- 红：`npx vitest run tests/host/commands/deliverables-command.spec.ts`
- 绿：`npx vitest run tests/host/commands/deliverables-command.spec.ts`
- 提交：commit f0462b96

红 = 把 `skipped` 改回 `result?.warnings?.length ?? 0` ⇒ 「BUG-654：只有坏形状条数才进回执」用例红
（回执在只有旧索引/备份告警时也写了「坏形状被跳过」）；绿 = 只用 `badShapeCount` 后同用例通过，
catalog 侧另两条用例分别钉住「告警非坏形状 ⇒ badShapeCount 为 0」与「meta.md 换成目录 ⇒ badShapeCount > 0」。
`pnpm test` 344 文件 3574 用例、typecheck/lint/dup/verify 全绿。
