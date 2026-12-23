---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1118：preset-row-deps.ts src-dep-mirror 漏检动态/副作用 import、require 且未扫 src 实验包

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（bba2fcc2）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：16ba71a7 (7 BLOCKERs fixed: replay-scene-liveness skip narrowing, repo-closed corrupt .git & worktreeDirSet/FileSet fail-closed, company-root-carriers tools/ alias bypass, cordis-health lexical const scope + T*T + overflow, company-static-audit ({}) catch / mutable Map-Set / destructured header / globalThis.process.getBuiltinModule, pack-shape reference path, and full regression tests)
>
> **留痕**：commit bba2fcc2
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
正则 `/from\s+['"](@deepseek-ai\/[^/'"]+)/g` 必须含 `from` 关键字，漏检 `import('@deepseek-ai/...')`、`import '@deepseek-ai/...'` 与 `require(...)`；且 `findDisallowedExperimentalPackage` 未在 `src/` 上执行。

## 运行面
checks（组合门禁）

## 复现
```sh
sed -n '155,176p' checks/gates/preset-row-deps.ts
# 定位：:159 仅匹配 from '...'；实验包检查仅在 YAML 行执行
```

## 根因与证据
`checks/gates/preset-row-deps.ts:159-173`。

## 失败类与同类排查
正则导入扫描盲区（RE-51 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
改用 TS AST 或共享导入提取原语覆盖 static/side-effect/dynamic `import`/`require`，并对 `src/` 同跑实验包禁用检查。

## 已修判定
动态 `import('@deepseek-ai/dsh-nonexistent')` 与 `import '@deepseek-ai/dsh-cua'` 均判红。

## 修复证据

- 改动面：`checks/gates/preset-row-deps.ts`、`tests/checks/round7-gate-hardening.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 漏检动态/副作用 import、require 及 src 实验包
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 13/13 passed（TS AST 覆盖全导入形态并抑制 fail 后 ok 输出）
- 提交：commit bba2fcc2
