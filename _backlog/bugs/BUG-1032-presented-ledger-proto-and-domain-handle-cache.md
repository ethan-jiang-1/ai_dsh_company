---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1032：applyAuditToLedger 用 Object.assign 丢弃 __proto__ 否决并保留 indexOf；opener 永久缓存已关 handle

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
① `applyAuditToLedger` 用 `Object.assign({}, next.dirVeto, { ['__proto__']: false })` 静默丢失否决并用 `in` 查原型；② `auditRelPath` 用 `indexOf('/.dsh-company/')`（BUG-951 同类）；③ `createPresentedLedgerOpener` 在 `ctx` dispose 关闭 `storageDomain` 后永不清缓存。

## 运行面
host（账本）

## 复现
```sh
node --import tsx/esm -e "console.log('hasOwn:', Object.hasOwn(Object.assign({}, { ok: true }, { ['__proto__']: false }), '__proto__'))"
# 输出：hasOwn: false；另见 presented-ledger.ts:292-298,375-386 与 presented-domain.ts:272-289
```

## 根因与证据
`packages/company-pack/src/host/ledger/presented-ledger.ts`（L292-298,375,379,386） 与 `presented-domain.ts:272-289`。

## 失败类与同类排查
原型链丢写 / 遗漏同类 / 生命周期死缓存。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
字典改用 `Object.create(null)` + `Object.hasOwn` 或 `Object.defineProperty`；`auditRelPath` 改用 `lastIndexOf`；`ctx.effect` 清理时重置 `handlePromise` 与 `stores`。

## 已修判定
`__proto__` 否决可持久化；祖先含 `.dsh-company` 别名审计正常；dispose 后重开拿到新 handle。
