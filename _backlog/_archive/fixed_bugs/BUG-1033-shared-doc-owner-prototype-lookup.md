---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1033：sharedDocOwner 命中 Object.prototype 绕过非共享文档拒绝

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c207605c）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit c207605c
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
输入 `constructor`/`toString`/`__proto__` 时 `NAMED_DRAFT_OWNER[filename]` 返回原型函数而非 `undefined`，绕过 `owner === undefined` 并把原生函数文本拼进错误提示。

## 运行面
lib（协作）

## 复现
```sh
node --import tsx/esm -e "import { sharedDocOwner } from './packages/company-pack/src/lib/company/shared-doc-paths.ts'; console.log(typeof sharedDocOwner('.dsh-company/deliverables/s/drafts/constructor'))"
# 输出：function
```

## 根因与证据
`packages/company-pack/src/lib/company/shared-doc-paths.ts:40-49` 直接下标查普通对象。

## 失败类与同类排查
原型链绕过。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
使用 `Object.hasOwn(NAMED_DRAFT_OWNER, filename)` 或改用 `Map`。

## 已修判定
上述原型键均返回 `undefined`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/shared-doc-paths.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/company/shared-doc-paths.spec.ts` BUG-1033 原型键返回 Function
- 绿：改为 `Object.hasOwn(NAMED_DRAFT_OWNER, filename)` 后 `pnpm exec vitest run tests/lib/company/shared-doc-paths.spec.ts` 绿
- 提交：commit c207605c
