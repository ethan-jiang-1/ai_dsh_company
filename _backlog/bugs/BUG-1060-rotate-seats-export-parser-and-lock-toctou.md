---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1060：rotate-seats 双解析漏 export KEY=... 且锁抢占存在 TOCTOU 与无归属删锁

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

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
双解析分裂 + TOCTOU 锁竞态。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
两函数共用同一行解析逻辑并拒绝控制字符；锁文件规范化至 realpath 且加 token 归属校验。

## 已修判定
轮换 `export KEY=old` 正确替换且无旧 token 残留；并发抢占死锁不误删活锁。
