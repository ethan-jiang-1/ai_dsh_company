---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1071：tracked-secrets 仍静默跳过含单字节 NUL 的 UTF-8 与奇长 UTF-16BE（与 ci-security-gates 分裂）

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（bba2fcc2）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：16ba71a7 (7 BLOCKERs fixed: replay-scene-liveness skip narrowing, repo-closed corrupt .git & worktreeDirSet/FileSet fail-closed, company-root-carriers tools/ alias bypass, cordis-health lexical const scope + T*T + overflow, company-static-audit ({}) catch / mutable Map-Set / destructured header / globalThis.process.getBuiltinModule, pack-shape reference path, and full regression tests)
>
> **留痕**：commit bba2fcc2
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
B2（`c7e7a895`）加固 `ci-security-gates/lib.ts` 以扫描含少量 `\0` 的 UTF-8 与奇长 UTF-16BE，但 B1（`5c2ef56d`）的 `checks/gates/tracked-secrets.ts` `readTextCandidate` 仍对含任意单个 `\0` 的缓冲区或奇长 UTF-16BE 返回 `null`（且与其注释自相矛盾）。

## 运行面
checks（安全门禁）

## 复现
```sh
sed -n '20,40p' checks/gates/tracked-secrets.ts && sed -n '155,190p' checks/lib/ci-security-gates/lib.ts
# tracked-secrets.ts:24-33：if (buffer.includes(0)) return null 与 if (payload.length % 2 !== 0) return null
```

## 根因与证据
`checks/gates/tracked-secrets.ts:24-33` 与 `checks/lib/ci-security-gates/lib.ts:155-186` 各自实现文本解码逻辑，形成差分盲区。

## 失败类与同类排查
差分分裂 / 门禁逃逸（RE-31 Ch.02 / RE-51 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
将 `readTextCandidate` 收口复用 `ci-security-gates/lib.ts`（或抽共享唯一原语）保证两处解码口径 100% 一致。

## 已修判定
含单 `\0` 字节 UTF-8 与奇长 UTF-16BE 的凭证/token 文件在两处门禁均被检出。

## 修复证据

- 改动面：`checks/gates/tracked-secrets.ts`、`tests/checks/round7-gate-hardening.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 单 NUL UTF-8 与奇长 UTF-16BE 被跳过，未检出凭据赋值
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 13/13 passed（复用 isText + decodeCandidateText，两端均检出）
- 提交：commit bba2fcc2
