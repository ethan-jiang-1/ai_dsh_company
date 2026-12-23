---
status: 已修
severity: P0
opened: 2026-12-23
---

# BUG-1113：company-root-carriers.ts 字符串内 /*…*/ 经正则 stripComments 抹除整段活代码致盲 3 项写闸

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：已修（bba2fcc2）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：16ba71a7 (7 BLOCKERs fixed: replay-scene-liveness skip narrowing, repo-closed corrupt .git & worktreeDirSet/FileSet fail-closed, company-root-carriers tools/ alias bypass, cordis-health lexical const scope + T*T + overflow, company-static-audit ({}) catch / mutable Map-Set / destructured header / globalThis.process.getBuiltinModule, pack-shape reference path, and full regression tests)
>
> **留痕**：commit bba2fcc2
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`stripComments` 在 `ts.createSourceFile` 之前跑裸正则 `/\/\*[\s\S]*?\*\//g`，任何字符串里的 `'src/*'` 与 `'*/'` 之间的全部活代码都被抹空，同时致盲 host 写垄断、`WORKSPACE_TOOLING` 与 `session-store-key` 三项核心检查。

## 运行面
checks（结构门禁）

## 复现
```sh
node --import tsx/esm -e "
const s = "import { writeFileSync } from 'node:fs'\nconst g = 'src/*'\nwriteFileSync('.dsh-company/kb/x', 'pwn')\nconst end = '*/'";
console.log(JSON.stringify(s.replace(/\/\*[\s\S]*?\*\//g, b => b.replace(/[^\n]/g, '')).replace(/^\s*\/\/.*$/gm, '')));"
# 实测输出："import { writeFileSync } from 'node:fs'
const g = 'src

'"（writeFileSync 被整行抹除）
```

## 根因与证据
`checks/gates/company-root-carriers.ts`（行 65-69,102,291,346） 词法无关注释剥离；且 `:126-135` `firstWriteCallLine` 仅认裸函数名，可被别名 `writeFileSync as wf` / `fs['writeFileSync']` 绕过。

## 失败类与同类排查
门禁词法绕过（RE-51 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
移除裸正则 `stripComments`，改用 TypeScript Compiler API 真实 AST 与导入别名追踪（与同文件 `:219` 对齐）。

## 已修判定
含 `'src/*'`/`'*/'` 夹层与 `as wf` 别名的未登记 `.dsh-company` 写入全部被检出红灯。

## 修复证据

- 改动面：`checks/gates/company-root-carriers.ts`、`tests/checks/round7-gate-hardening.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 裸正则 stripComments 抹除字符串夹层活代码，且漏检别名与 tools/ 写入
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 13/13 passed（纯 AST 扫描并覆盖 import/变量/解构别名）
- 提交：commit bba2fcc2
