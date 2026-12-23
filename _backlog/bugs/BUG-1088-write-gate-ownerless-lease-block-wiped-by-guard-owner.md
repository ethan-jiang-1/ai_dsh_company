---
status: 调查中
severity: P0
opened: 2026-12-23
---

# BUG-1088：lease.ts 无 owner 写闸封锁被 unblockCompanyWrites(guardOwner) 静默清空引发脑裂写

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
租约心跳检测到盘上 token 被接管时调 `blockCompanyWrites(reason, ...)` 未传 `owner`（`blockedOwner === null`）；而 `write-gate.ts` 的 `unblockCompanyWrites(guardOwner)` 两个守卫条件全为假，会直接清空该封锁，使已失租进程继续写入 `.dsh-company/`。

## 运行面
host（run-bundle）

## 复现
```sh
node --import tsx/esm -e "
import { blockCompanyWrites, unblockCompanyWrites, companyWriteBlockReason } from './packages/company-pack/src/host/run-bundle/write-gate.ts';
const guardOwner = Symbol('guard');
blockCompanyWrites('writer lease taken over');
unblockCompanyWrites(guardOwner);
console.log('after owned unblock:', companyWriteBlockReason());"
# 实测输出：after owned unblock: null（封锁被静默解除）
```

## 根因与证据
`packages/company-pack/src/host/run-bundle/write-gate.ts:38-41` 漏判 `blockedOwner === null && owner !== undefined`；`lease.ts`（行 263,269） 未传独立 owner symbol（对比 `runtime-guard.ts:71`）。

## 失败类与同类排查
所有权令牌不对称 / 脑裂写（RE-31 Ch.07 `RES-REM`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
`lease.ts` 持有独立 `leaseOwner` symbol 传给 `blockCompanyWrites`/`unblockCompanyWrites`，并在 `write-gate.ts` 拒绝不同 owner（含 `null` vs symbol）互相解锁。

## 已修判定
无 owner 或不同 owner 的封锁不被 `unblockCompanyWrites(guardOwner)` 解除。
