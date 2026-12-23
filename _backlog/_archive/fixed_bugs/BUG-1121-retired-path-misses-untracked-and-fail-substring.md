---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1121：retired-path.ts 漏扫未跟踪配置文件且任何含 'FAIL ' 的行整行跳过规则 A

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（bba2fcc2）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：16ba71a7 (7 BLOCKERs fixed: replay-scene-liveness skip narrowing, repo-closed corrupt .git & worktreeDirSet/FileSet fail-closed, company-root-carriers tools/ alias bypass, cordis-health lexical const scope + T*T + overflow, company-static-audit ({}) catch / mutable Map-Set / destructured header / globalThis.process.getBuiltinModule, pack-shape reference path, and full regression tests)
>
> **留痕**：commit bba2fcc2
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`configFaceFiles` 只跑 `git ls-files`（未加 `-co --exclude-standard`），未跟踪新 `.yml`/`.sh` 带退役路径可过 `verify`；Markdown 行含 `'FAIL '` 子串会直接整行豁免规则 A。

## 运行面
checks（结构门禁）

## 复现
```sh
sed -n '75,88p;148,158p' checks/gates/retired-path.ts
# 定位：:77-86 仅扫 tracked；:152 if (line.includes('FAIL ')) return
```

## 根因与证据
`checks/gates/retired-path.ts`（行 77-86,152）。

## 失败类与同类排查
扫描面遗漏 + 过宽豁免（RE-51 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
复用 `worktree-files.ts` 纳入未跟踪非忽略配置；将规则 A 豁免收敛到精确示例语法而非整行 `'FAIL '`。

## 已修判定
未跟踪 `zz-new.sh` 引用退役路径与含 `'FAIL '` 的死路径行均判红。

## 修复证据

- 改动面：`checks/gates/retired-path.ts`、`tests/checks/round7-gate-hardening.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 漏扫未跟踪配置且整行 'FAIL ' 豁免掩盖真实死链
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 13/13 passed（改用 ls-files -co 并收窄豁免为反引号代码段）
- 提交：commit bba2fcc2
