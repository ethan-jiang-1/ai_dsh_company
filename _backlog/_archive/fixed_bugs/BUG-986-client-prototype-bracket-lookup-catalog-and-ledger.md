---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-986：deliverables-index 与 LedgerTab 对不可信字段直接用普通对象下标查找命中原型函数

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（e5e58abf）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全套 B2 spec 与 typecheck 绿
>
> **留痕**：commit e5e58abf

## 症状
目录或账本文件中 `result: "toString"` / `type: "constructor"` / `kind: "toString"` 时，`resultTone("toString")` 返回 `Object.prototype.toString` 函数，导致 `t(undefined)` / `t(Object)` 渲染错乱。

## 运行面
client（``（L）；`client/tabs/LedgerTab.tsx:34-37`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
# 输出：F3 resultTone toString: function
```

## 根因与证据
`RESULT_TONES`、`TYPE_KEYS`、`RESULT_KEYS`、`LEDGER_KIND_CANONICAL` 均直接 `[key]` 下标访问未做 `Object.hasOwn` 检查。

## 失败类与同类排查
原型链混淆 / 有损 UI 投影。

## 修复方案与范围
统一改用 `Object.hasOwn` 守卫（或 `Map`）。

## 已修判定
`resultTone("toString") === "outline"`，`ledgerKindLabel("toString", t) === "toString"`。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/deliverables-index.ts`、`packages/company-pack/src/client/tabs/LedgerTab.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/contract/catalog-contract.spec.ts` BUG-986 返回 Object.prototype.toString
- 绿：改为 Object.hasOwn 后 `pnpm exec vitest run tests/client/contract/catalog-contract.spec.ts` 绿
- 提交：commit e5e58abf
