---
status: 已修
severity: P0
opened: 2026-12-23
---

# BUG-1088：lease.ts 无 owner 写闸封锁被 unblockCompanyWrites(guardOwner) 静默清空引发脑裂写

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：已修（76c535eb）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 3a6b8111）— 修复全部 6 处 blocker（prd-gate 全量扫描 .dsh-company 段、lease per-call owner symbol 与 runtime-guard 传递、compliance-guards 三处 Object.hasOwn、duty-tools 共享 resolveDutySessionCwd、for-each-agent 瞬时抛错与重入保护、verdict-hash-tool O_NOFOLLOW+fstat+大小上限）并去重 workspace-fence helper 后复验通过
>
> **留痕**：commit 76c535eb
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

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
所有权令牌不对称 / 脑裂写（RE-31 Ch.07 `RES-REM`）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`lease.ts` 持有独立 `leaseOwner` symbol 传给 `blockCompanyWrites`/`unblockCompanyWrites`，并在 `write-gate.ts` 拒绝不同 owner（含 `null` vs symbol）互相解锁。

## 已修判定
无 owner 或不同 owner 的封锁不被 `unblockCompanyWrites(guardOwner)` 解除。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/write-gate.ts`、`packages/company-pack/src/host/run-bundle/lease.ts`、`packages/company-pack/src/host/run-bundle/runtime-guard.ts`
- 红：修复前 `pnpm exec vitest run tests/host/run-bundle/write-gate.spec.ts tests/host/run-bundle/runtime-guard.spec.ts` BUG-1088 无 owner 写闸被 fiber.dispose/lease 误清空
- 绿：修复后 `pnpm exec vitest run tests/host/run-bundle/write-gate.spec.ts tests/host/run-bundle/runtime-guard.spec.ts` acquireCompanyLease 每调用生成独立 symbol，runtime-guard 传递 guardOwner 且不清空外部无 owner 封锁
- 提交：commit 76c535eb
