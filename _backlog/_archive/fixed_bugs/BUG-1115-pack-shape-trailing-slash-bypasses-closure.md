---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1115：pack-shape.ts findPackClosureProblems 被尾斜杠 lib/types/ 与 lib/types/. 绕过

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（bba2fcc2）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：16ba71a7 (7 BLOCKERs fixed: replay-scene-liveness skip narrowing, repo-closed corrupt .git & worktreeDirSet/FileSet fail-closed, company-root-carriers tools/ alias bypass, cordis-health lexical const scope + T*T + overflow, company-static-audit ({}) catch / mutable Map-Set / destructured header / globalThis.process.getBuiltinModule, pack-shape reference path, and full regression tests)
>
> **留痕**：commit bba2fcc2
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
合法 npm `files` 写法 `"lib/types/"`、`"lib/"` 或 `"lib/types/."` 未先去除尾斜杠，拼接 `${entry}/` 后变成 `"lib/types//"` 永远不匹配任何闭包成员，可把 200+ 份内部 `.d.ts`/`.js` 打进发布包而 `pnpm verify` 绿灯。

## 运行面
checks（发布门禁）

## 复现
```sh
sed -n '182,195p' checks/gates/pack-shape.ts
# 定位：:185 未去尾斜杠；:188 prefix = wildcardAt === -1 ? `${entry}/` : ... 变成 lib/types//
```

## 根因与证据
`checks/gates/pack-shape.ts`（行 185-190,291）（另 `:22` 漏 `/// <reference path="..." />`、`:191-200` 漏 `.mjs`/`.cjs`）。

## 失败类与同类排查
路径归一化漏洞（RE-51 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
使用 `posix.normalize` 并剥离尾斜杠后再构造目录祖先前缀，同时覆盖 `reference path` 与 `.mjs`/`.cjs`。

## 已修判定
`['lib/types/', 'lib/', 'lib/types/.']` 均被 `findPackClosureProblems` 判红。

## 修复证据

- 改动面：`checks/gates/pack-shape.ts`、`tests/checks/round7-gate-hardening.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 尾斜杠 lib/types/、lib/、lib/types/. 绕过闭包检查，且漏扫 reference path
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 13/13 passed（posix.normalize 剥尾斜杠并补全 reference path）
- 提交：commit bba2fcc2
