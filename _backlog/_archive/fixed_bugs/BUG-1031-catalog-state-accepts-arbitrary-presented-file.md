---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1031：readCatalogState 接受任意盘内文件与空白 final.md 作为 presented:true

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（d92ac972）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit d92ac972
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
模型可编辑 `deliverables-index.json` 把 `presented: true` 挂到 `bundle.json` 或空白 `final.md` 上，`readCatalogState` 仅判 `file.kind === 'text'`，放行伪造呈递记录。

## 运行面
host（成品目录）

## 复现
```sh
sed -n '62,72p' packages/company-pack/src/host/ledger/catalog-state.ts
# 未校验 path 形貌与 file.text.trim() !== ''
```

## 根因与证据
`packages/company-pack/src/host/ledger/catalog-state.ts:65-70` 与 `catalog.ts:82-92` 判据不一致。

## 失败类与同类排查
双校验分裂 / fail-open。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
对齐 `catalog.ts` 口径：限制为 `deliverables(-archive)/<dir>/final.md`、要求非空正文，并校验 `root`/`ledgered` 字段类型。

## 已修判定
指向 `bundle.json` 或空白 `final.md` 的 `presented: true` 被归一为 `null`。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/catalog-state.ts`
- 红：修复前 `pnpm exec vitest run tests/host/ledger/catalog-secondary-guards.spec.ts` BUG-1031 伪造 bundle.json 或空白 final.md 被当作 presented:true
- 绿：限制 `deliverables(-archive)/<dir>/final.md` 形貌、非空正文与复用 `CATALOG_ROOTS`/boolean 校验后 `pnpm exec vitest run tests/host/ledger/catalog-secondary-guards.spec.ts` 绿
- 提交：commit d92ac972
