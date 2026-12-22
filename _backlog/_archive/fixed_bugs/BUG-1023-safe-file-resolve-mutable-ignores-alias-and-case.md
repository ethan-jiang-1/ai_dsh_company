---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1023：resolveMutableTargetInside 忽略大小写折叠与 macOS /var -> /private/var 别名

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（9fa8b887）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent dcfcfba6 — 盲审 PASS 并补修双别名 hasSymlinkBetween
>
> **留痕**：commit 9fa8b887
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
在 macOS/Windows 上当 `root` 与 `path` 经软链别名（如 `/var` vs `/private/var`）或大小写不同时，`isInside` 判真，但 `writeTextInside`/`removeTextInside` 静默返回 `false`，导致 `hub-docs` 基线/投影同步静默丢写。

## 运行面
host（FS 围栏）

## 复现
```sh
node --import tsx/esm -e "import { writeTextInside, isInside } from './packages/company-pack/src/host/fs/safe-file.ts'; import { mkdtempSync, mkdirSync, symlinkSync, rmSync, existsSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; const ws=mkdtempSync(join(tmpdir(),'r6-sf-')); const r=join(ws,'real'); const a=join(ws,'alias'); mkdirSync(r); symlinkSync(r,a); console.log({ isInside: isInside(a, join(r,'out.txt')), writeTextInside: writeTextInside(a, join(r,'out.txt'), 'hi'), exists: existsSync(join(r,'out.txt')) }); rmSync(ws,{recursive:true,force:true})"
# 输出：{ isInside: true, writeTextInside: false, exists: false }
```

## 根因与证据
`packages/company-pack/src/host/fs/safe-file.ts:259-265`（及 `displayPath:161-166`）使用原始 `relative(resolve(root), resolve(path))`，未对齐 BUG-997 与 `ddc9f80d` 引入的 `canonicalRealPath`/`pathComparisonKey`。

## 失败类与同类排查
第五轮不完整修复 / 跨函数口径分裂（RE-31 Ch.02）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`resolveMutableTargetInside` 与 `displayPath` 统一基于 `canonicalRealPath` 与平台大小写折叠比较。

## 已修判定
上述别名与大小写差异用例 `writeTextInside` 与 `removeTextInside` 均返回 `true`。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/safe-file.ts`
- 红：修复前 `pnpm exec vitest run tests/host/fs/safe-file-edges.spec.ts` BUG-1023 别名/大小写差异下写删返回 false
- 绿：对齐 `pathComparisonKey`、父目录 `canonicalRealPath` 与双别名软链检查后 `pnpm exec vitest run tests/host/fs/safe-file-edges.spec.ts` 绿
- 提交：commit 9fa8b887
