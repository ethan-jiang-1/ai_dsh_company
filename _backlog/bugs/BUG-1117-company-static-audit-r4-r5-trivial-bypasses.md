---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1117：company-static-audit.ts R4/R5 存在多处等价语法绕过（catch return/export fs/带参 Map）

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`catch { return undefined }`、`.catch(() => [])`、`export { readFileSync } from 'node:fs'`、`process.getBuiltinModule('node:fs')`、`new Map([['seed', 1]])`、`globalThis.fetch('/api/...')`、`window.crypto.randomUUID()` 均绕过 cap=0 阻断规则。

## 运行面
checks（AST 审计）

## 复现
```sh
sed -n '998,1018p;1056,1068p;1185,1196p;1428,1452p' checks/lib/company-static-audit.ts
# 定位：silentCatch 仅判 stmts.length === 0；host-direct-fs 仅判 ImportDeclaration；isEmptyCollectionCall 仅判 0 参
```

## 根因与证据
`checks/lib/company-static-audit.ts`（行 998-1017,1058-1065,1187-1193,1247,1430-1449,1485,1538,1565）。

## 失败类与同类排查
AST 规则窄匹配（RE-51 Ch.05）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
扩展 R4/R5 覆盖无日志早返 `catch`、`export ... from`、`require`/`getBuiltinModule`、带初值集合/字面量、`globalThis`/`window` 限定调用与解构读 `s.header`。

## 已修判定
上述 7 类等价写法均被 R4/R5 检出。
