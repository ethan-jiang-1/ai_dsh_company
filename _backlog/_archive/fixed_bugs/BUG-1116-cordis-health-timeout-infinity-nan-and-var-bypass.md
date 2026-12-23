---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1116：cordis-health.ts cordis-tool-timeout 被 Infinity/NaN、简写 { timeoutMs } 与变量描述符绕过

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（bba2fcc2）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：16ba71a7 (7 BLOCKERs fixed: replay-scene-liveness skip narrowing, repo-closed corrupt .git & worktreeDirSet/FileSet fail-closed, company-root-carriers tools/ alias bypass, cordis-health lexical const scope + T*T + overflow, company-static-audit ({}) catch / mutable Map-Set / destructured header / globalThis.process.getBuiltinModule, pack-shape reference path, and full regression tests)
>
> **留痕**：commit bba2fcc2
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`hasValidTimeoutMs` 对简写 `{ timeoutMs }`、`timeoutMs: Infinity`/`NaN` 默认返回 `true`，且 `checkHostToolTimeouts` 仅检查内联对象字面量，变量 `const def = { name: 'hang' }; ctx.tools.register(def)` 直接跳过。

## 运行面
checks（组合门禁）

## 复现
```sh
sed -n '335,352p;818,840p' checks/gates/cordis-health.ts
# 定位：:335-349 fail-open return true；:836 仅查 ts.isObjectLiteralExpression(arg)
```

## 根因与证据
`checks/gates/cordis-health.ts`（行 335-349,820-836）（对比同文件 `:266` 严格判正整数）。

## 失败类与同类排查
AST 校验 fail-open（RE-51 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
仅对正有限数字字面量/可解析常量放行，对简写/变量引用解析定义或显式要求标注/fail-closed。

## 已修判定
`Infinity`、`NaN`、`undefined` 简写与缺 `timeoutMs` 变量描述符均被拦截。

## 修复证据

- 改动面：`checks/gates/cordis-health.ts`、`tests/checks/round7-gate-hardening.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` timeoutMs 放行 Infinity/NaN/溢出/遮蔽/let 与变量描述符
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 13/13 passed（词法作用域 const 数值求值，且不误伤 T * T）
- 提交：commit bba2fcc2
