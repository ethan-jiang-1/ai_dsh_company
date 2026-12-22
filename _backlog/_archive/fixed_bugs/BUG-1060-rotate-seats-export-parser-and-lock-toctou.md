---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1060：rotate-seats 双解析漏 export KEY=... 且锁抢占存在 TOCTOU 与无归属删锁

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（fc66eb77）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 87e17956 — 盲审拦截锁格式破坏上游 withFileLock 与 tab export 后对齐 `${pid}\n`+dev/ino 校验
>
> **留痕**：commit fc66eb77
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
`parseEnvFile` 剥离 `export ` 而 `updateEnvFileTokens` 不剥，导致轮换报告成功却保留旧 `export DSH_HUB_TOKEN_CEO=old` 且未拒 `\n/\r/\0`；`withCredentialsLockSync` 检查死 PID 后无复核 `rmSync`，`finally` 也无归属校验删锁。

## 运行面
tools（运维）

## 复现
```sh
sed -n '30,52p;72,102p;117,140p' tools/lib/dev/rotate-seats.ts
# :35 剥离 export 而 :128 未剥；:73-99 存在 TOCTOU 删活锁
```

## 根因与证据
`tools/lib/dev/rotate-seats.ts`（L32,73-99,119-138）。

## 失败类与同类排查
双解析分裂 + TOCTOU 锁竞态。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
两函数共用同一行解析逻辑并拒绝控制字符；锁文件规范化至 realpath 且加 token 归属校验。

## 已修判定
轮换 `export KEY=old` 正确替换且无旧 token 残留；并发抢占死锁不误删活锁。

## 修复证据

- 改动面：`tools/lib/dev/rotate-seats.ts`
- 红：修复前 `pnpm exec vitest run tests/tools/deploy-assets.spec.ts` BUG-1060 漏替换 export KEY=old 且未拒换行/空字节
- 绿：共享 `parseEnvAssignmentLine`（含 tab）、拒控制字符并对齐上游锁格式与 record-scoped 接管护栏后 `pnpm exec vitest run tests/tools/deploy-assets.spec.ts` 绿
- 提交：commit fc66eb77
