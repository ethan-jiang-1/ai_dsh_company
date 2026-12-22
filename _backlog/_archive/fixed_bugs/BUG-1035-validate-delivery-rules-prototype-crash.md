---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1035：validateDeliveryRules 原型键崩溃且允许字符串逐字符迭代

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c207605c）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit c207605c
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
`delivery-rules.json` 含 `documents.constructor` 时 `rules.requiredSections['constructor']` 命中 `Object` 绕过 `?? []`，`for..of` 崩溃；若为字符串则按单字符当必填章节名核查。

## 运行面
lib（文档检查）

## 复现
```sh
node --import tsx/esm -e "import { validateDeliveryRules } from './packages/company-pack/src/lib/docs/delivery-check.ts'; validateDeliveryRules({ documents: { constructor: { file: 'drafts/a.md' } }, requiredSections: {} }, () => ({ kind: 'text', text: '# Hi' }))"
# 抛错：TypeError: function is not iterable
```

## 根因与证据
`packages/company-pack/src/lib/docs/delivery-check.ts`（L62-68,128-133） 无 `Object.hasOwn` 且缺 `Array.isArray` 校验。

## 失败类与同类排查
原型链崩溃 / 缺 schema 校验。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
使用 `Object.hasOwn` 读取 `requiredSections` 并校验值为字符串数组。

## 已修判定
`constructor` 键与非数组 `requiredSections` 不崩溃且安全拒绝/忽略。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/delivery-check.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/docs/delivery-check.spec.ts` BUG-1035 constructor 键崩溃且非数组逐字符迭代
- 绿：使用 `Object.hasOwn` 并校验 string 数组后 `pnpm exec vitest run tests/lib/docs/delivery-check.spec.ts` 绿
- 提交：commit c207605c
