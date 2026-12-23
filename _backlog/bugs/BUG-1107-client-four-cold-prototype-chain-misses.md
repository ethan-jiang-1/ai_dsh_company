---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1107：客户端 4 处冷路径原型链漏网（context-wiring / roles / DelegationCard / title-state）

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
传入 `'toString'` / `'constructor'` 等键时，4 处动态下标查表直接命中 `Object.prototype` 函数对象，绕过存在性检查或把函数字符串插进 UI / `document.title`。

## 运行面
client（contract / ui / wiring）

## 复现
```sh
node --import tsx/esm -e "
import { DELEGATION_TOOL_ROLES } from './packages/company-pack/src/lib/shared/role-copy.ts';
console.log('DELEGATION_TOOL_ROLES[constructor]:', typeof DELEGATION_TOOL_ROLES['constructor']);" && rg -n "state\.byId\[context\.ref|DELEGATION_TOOL_ROLES\[toolName\]|input\.roleShort\[preset\]" packages/company-pack/src/client/contract/context-wiring.ts packages/company-pack/src/client/roles.ts packages/company-pack/src/client/ui/DelegationCard.tsx packages/company-pack/src/client/wiring/title-state.ts
```

## 根因与证据
`context-wiring.ts:74`、`roles.ts:32`、`DelegationCard.tsx:84`、`title-state.ts:31` 均未用 `Object.hasOwn`（`BUG-985`/`986`/`1050` 遗漏同类）。

## 失败类与同类排查
原型链查表缺陷（RE-31 Ch.03）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
4 处全部收口为 `Object.hasOwn` 安全查找 helper（同时检查 `picker-store.ts` `allById` 读取点）。

## 已修判定
传入 `'toString'` / `'constructor'` 均返回 `undefined`/`null` 或兜底文案，不触发 `openSession` 或输出函数体。
