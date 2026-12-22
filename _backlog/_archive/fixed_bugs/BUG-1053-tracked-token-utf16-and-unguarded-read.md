---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1053：tracked-token 按 UTF-8 读 UTF-16 文件漏检；runSecretAssignments 裸读盘崩溃

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（5c2ef56d）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent adfe13fe — 盲审拦截奇长 UTF-16BE swap16 崩溃后修复复验
>
> **留痕**：commit 5c2ef56d
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
含 token URL 的 UTF-16LE/BE BOM 文件被 `runTokenUrls` 用 `readFileSync(abs, 'utf8')` 解码导致 0 命中；同文件 `runSecretAssignments` 裸调 `readFileSync` 在并发删文件时崩门禁。

## 运行面
checks（安全门禁）

## 复现
```sh
sed -n '26,38p;65,70p' checks/gates/tracked-secrets.ts
# :28-34 处理了 UTF-16 但无 try/catch；:67 强制 utf8
```

## 根因与证据
`checks/gates/tracked-secrets.ts`（L28-36,67） 同文件解码口径分裂且缺读取异常守卫。

## 失败类与同类排查
编码分裂 / TOCTOU 崩溃。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
抽取统一带 `try/catch` 与 BOM 解码的文本读取函数，两个子检查复用。

## 已修判定
UTF-16LE 文件中 token URL 被检出，读取已删文件不崩溃门禁。

## 修复证据

- 改动面：`checks/lib/tracked-secrets.ts`、`checks/gates/tracked-secrets.ts`
- 红：修复前 `pnpm exec vitest run tests/repo/security/tracked-secrets.spec.ts` BUG-1053 漏检 UTF-16 token URL 与读取异常
- 绿：支持 UTF-16 解码（含奇长保护）与读取 fail-closed 后 `pnpm exec vitest run tests/repo/security/tracked-secrets.spec.ts` 绿
- 提交：commit 5c2ef56d
