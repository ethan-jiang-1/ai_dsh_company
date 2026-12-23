---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1120：seed-integrity.ts 规则④从未实现且规则③仅做 basename 子串匹配

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（bba2fcc2）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：16ba71a7 (7 BLOCKERs fixed: replay-scene-liveness skip narrowing, repo-closed corrupt .git & worktreeDirSet/FileSet fail-closed, company-root-carriers tools/ alias bypass, cordis-health lexical const scope + T*T + overflow, company-static-audit ({}) catch / mutable Map-Set / destructured header / globalThis.process.getBuiltinModule, pack-shape reference path, and full regression tests)
>
> **留痕**：commit bba2fcc2
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
头注承诺规则④「`guide.md` 里的 `kb/` 路径行不得指向清单外条目」，但 `run()` 完全未解析 `guide.md` 的 `kb/` 路径；规则③仅查 `guide.includes(base)`，`company.md` 可被 `my-company.md` 混过。

## 运行面
checks（内容门禁）

## 复现
```sh
sed -n '5,15p;96,108p' checks/gates/seed-integrity.ts
# 定位：:8-9 承诺规则④，run() 零实现；:100-103 裸 substring 匹配 base
```

## 根因与证据
`checks/gates/seed-integrity.ts`（行 8-9,100-103）。

## 失败类与同类排查
注释/契约与实现不符（RE-51 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
实现规则④校验 `guide.md` 中全部 `.dsh-company/kb/` 引用，并将规则③改为完整路径段精确匹配。

## 已修判定
新增死路径 `.dsh-company/kb/ghost.md` 与 `my-company.md` 伪匹配均触发 `seed-integrity` 红灯。

## 修复证据

- 改动面：`checks/gates/seed-integrity.ts`、`tests/checks/round7-gate-hardening.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 缺失规则④且规则③子串伪匹配放行 my-company.md
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 13/13 passed（补齐规则④清单外 kb 引用检出与词边界正则）
- 提交：commit bba2fcc2
