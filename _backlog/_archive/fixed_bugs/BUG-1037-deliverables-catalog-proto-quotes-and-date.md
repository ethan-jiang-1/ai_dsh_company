---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1037：normalizeMetaType/Result 返回原型函数；parseMeta 拒引号/注释且放行 2026-02-31

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c207605c）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit c207605c
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
`type: constructor` / `result: toString` 返回函数污染 `CatalogEntry`；`type: "decision" # 决策` 与 `kickoff: "2026-11-24"` 被误拒；`kickoff: 2026-02-31` 通过 `metaProblemsOf`。

## 运行面
lib（成品目录）

## 复现
```sh
node --import tsx/esm -e "import { normalizeMetaType, normalizeMetaResult, parseMeta, metaProblemsOf } from './packages/company-pack/src/lib/deliverables/deliverables-catalog.ts'; console.log(typeof normalizeMetaType('constructor'), typeof normalizeMetaResult('toString'), metaProblemsOf(parseMeta('type: \"decision\" # note\nkickoff: 2026-02-31').fields), metaProblemsOf(parseMeta('type: decision\nkickoff: 2026-02-31').fields))"
# 输出：function function；拒绝带引号 type；2026-02-31 零报错
```

## 根因与证据
`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`（L42-56,92-112,182-193）。

## 失败类与同类排查
原型链 + 双解析器分裂 + 日期边界（RE-31 Ch.02/03）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
映射改用 `Object.hasOwn`；`parseMeta` 复用 `yamlScalar`；日期校验复用 `isCalendarDate`。

## 已修判定
原型键原样作字符串；引号/注释正常解析；`2026-02-31` 被判非法。

## 修复证据

- 改动面：`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`、`packages/company-pack/src/lib/docs/prd-check.ts`
- 红：修复前 `pnpm exec vitest run tests/host/ledger/catalog.spec.ts` BUG-1037 原型键返回函数且放行 2026-02-31
- 绿：改用 `Object.hasOwn`、复用 `yamlScalar` 与 `isCalendarDate` 后 `pnpm exec vitest run tests/host/ledger/catalog.spec.ts` 绿
- 提交：commit c207605c
