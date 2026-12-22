---
status: 调查中
severity: P0
opened: 2026-12-23
---

# BUG-1000：acquireCompanyLease 接管 stale/空锁无 token 校验，存在 TOCTOU 双写竞态

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
两个 host 并发接管过期或刚创建（0 字节）的 `company-pack.lock` 时，后恢复的进程会删掉对方刚建好的活锁并成功写入自己的锁，双方在 30s 心跳窗口内都认为持有排他写租约；另同 PID 经 symlink 别名 `dshHome` 调获取时 `held` 未命中会自删活锁。

## 运行面
host（run-bundle）

## 复现
```sh
node --import tsx/esm -e "import { acquireCompanyLease } from './packages/company-pack/src/host/run-bundle/lease.ts'; console.log(typeof acquireCompanyLease)"
# 缺陷定位：lease.ts:249-303（无条件 unlinkSync，且 leaseAgeMs 用 statSync 跟随软链）
```

## 根因与证据
`packages/company-pack/src/host/run-bundle/lease.ts:249-303` 读取旧锁判断 stale（或 `parseHolder("") === null`）后直接 `unlinkSync(path)`（`:303`），未校验当前盘上 token/inode，也未把 `leasePath` 规范化到 realpath。`leaseAgeMs`（`:93-95`）用 `statSync` 跟随软链，`touchLease`（`:98-107`）缺 `lstatSync` 检查。

## 失败类与同类排查
并发锁竞态 / TOCTOU（RE-31 Ch.05）。同类：`tools/lib/dev/rotate-seats.ts:73-99`（见 BUG-1060）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
规范化 `dshHome` 物理路径；对 0 字节新建锁给予宽限避免误删；接管改用基于 token/inode 复核或独占 takeover 锁；`leaseAgeMs`/`touchLease` 改用 `lstatSync`。不改 vendor。

## 已修判定
模拟并发 stale 接管、0 字节 `wx` 窗口与 symlink 别名同 PID 重入时，最多仅一个 writer 持有租约。
