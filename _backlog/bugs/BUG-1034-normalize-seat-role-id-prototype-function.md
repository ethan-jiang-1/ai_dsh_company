---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1034：normalizeSeatRoleId 返回原型函数导致多处下游 TypeError

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
输入 `constructor`/`toString`/`valueOf` 等原型键时返回 `Function` 伪装为 `string | undefined`，传入 `delegation-tree`/`presence`/`company-session-pulse` 引发 `value.trim is not a function` 或污染状态。

## 运行面
lib（在场）

## 复现
```sh
node --import tsx/esm -e "import { normalizeSeatRoleId } from './packages/company-pack/src/lib/presence/session-events.ts'; console.log(typeof normalizeSeatRoleId('constructor'))"
# 输出：function
```

## 根因与证据
`packages/company-pack/src/lib/presence/session-events.ts:242-270` 同时使用直接下标与 `in` 查普通对象。

## 失败类与同类排查
原型链类型混淆。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
统一改用 `Object.hasOwn(TOOL_OR_ALIAS_TO_ROLE, key)`。

## 已修判定
所有原型属性名输入均返回 `undefined`。
