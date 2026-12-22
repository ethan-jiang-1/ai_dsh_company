---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1056：preset-required-config 非平衡正则在嵌套 z.object 处截断并误标父字段 defaulted

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（5c2ef56d）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent adfe13fe — 盲审通过
>
> **留痕**：commit 5c2ef56d
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
vendor 插件 Schema 含嵌套 `z.object({ inner: z.string().default('x') })` 时，正则提前在内部 `})` 处结束，丢弃后续必填字段并把含子 `.default()` 的父对象误标为可选。

## 运行面
checks（preset 门禁）

## 复现
```sh
sed -n '40,55p;96,120p' checks/gates/preset-required-config.ts
# 非贪婪 [\s\S]*?\n\s*\}\) 无法匹配嵌套对象
```

## 根因与证据
`checks/gates/preset-required-config.ts`（L41-53,97-118） 未用平衡括号/AST 解析。

## 失败类与同类排查
ParseGap / 门禁盲区。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
改用 TypeScript AST 解析顶层 `Config` 对象属性与其链式调用。

## 已修判定
嵌套 `z.object` 之后的必填字段与无自身 `.default()` 的父对象均能被准确识别。

## 修复证据

- 改动面：`checks/gates/preset-required-config.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gates-negative.test.ts` BUG-1056 嵌套 `z.object` 被非平衡正则截断漏查
- 绿：改为花括号平衡切分嵌套对象并覆盖 YAML 缩进检查后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gates-negative.test.ts` 绿
- 提交：commit 5c2ef56d
