---
status: 调查中
severity: P0
opened: 2026-12-20
---

# BUG-809：`runtime.dataBlocked === true` 时仍启动 Hub duty worker 与 docs bridge，导致双写脑裂并绕过写闸

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：调查中
>
> **留痕**：（待修复归档时填写：`Note <notes/ 下真实路径>` ｜ `commit <sha>` ｜ `none — 理由`）

## 症状
当 `prepareCompanyRuntime` 因写入租约被占（已有一个活着的同 `dshHome` 进程）或 `bundle.json` 损坏/更高版本（`v4`）置 `runtime.dataBlocked = true` 并调用 `blockCompanyWrites(...)` 时，`src/index.ts:137` 仍无条件启动 `registerDutyConsultHost`：
1. 第二进程启动 `startHubDutyWorker` 后立刻发 `POST /messages/recover`，**直接把第一进程正在执行的全部 in-flight `claimed` consult 杀成 `failed`**，并与第一进程争抢认领新 consult（脑裂）；
2. `startHubDocsBridge` 通过 `writeTextInside`/`removeTextInside` 读写/删除 `ownerWorkspace` 与 `dutyWorkspace` 文件，完全绕过 `write-gate`，向高版本/损坏/无租约公司盘写入或删除文件。

## 运行面
`host`（`src/index.ts`、`duty-host.ts`、`hub-duty.ts`、`hub-docs.ts` 与 `safe-file.ts`）。

## 复现
静态核对（源码实证，未在本轮双进程起真宿主复跑）：
```sh
rg -n "dataBlocked|registerDutyConsultHost" packages/company-pack/src/index.ts
rg -n "assertCompanyWritesAllowed|companyWriteBlockReason" packages/company-pack/src/host/company-node/duty-host.ts packages/company-pack/src/host/fs/safe-file.ts
rg -n "client\.recover" packages/company-pack/src/host/company-node/hub-duty.ts
```
核对结果：`src/index.ts:124-144` 调用 `registerDutyConsultHost` 前不检查 `runtime.dataBlocked`；`duty-host.ts:52-293` 不查 `companyWriteBlockReason()`；`hub-duty.ts:182-188` 启动即发 `POST /messages/recover`；`safe-file.ts:132-173` 的 `writeTextInside`/`removeTextInside` 零写闸校验。

## 根因与证据
- `packages/company-pack/src/index.ts:124-144`：无 `!runtime.dataBlocked` 守卫即调用 `registerDutyConsultHost`。
- `packages/company-pack/src/host/company-node/duty-host.ts:52-293` 与 `hub-duty.ts:182-188`：未遵守 `write-gate` / writer lease 单写语义。
- `packages/company-pack/src/host/company-node/hub-docs.ts:144, 156` 调用 `packages/company-pack/src/host/fs/safe-file.ts:132-173` 的 `writeTextInside`/`removeTextInside`，直接 `mkdirSync`/`writeFileSync`/`unlinkSync`，绕过 `assertCompanyWritesAllowed`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#8`（多进程/写锁）与 `#6`（停写门禁与持久化契约）。
- 同类排查：与 [BUG-803](BUG-803-company-root-symlink-bypasses-safe-file-exfiltrates-hub-token.md) 同属 `src/index.ts` 启动链忽略 `runtime.dataBlocked`；现有 `tests/host/company-node/duty-host.spec.ts` 直调 `registerDutyConsultHost` 并 mock worker，从未从 `apply()` 测 `dataBlocked: true`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`src/index.ts` 在 `runtime.dataBlocked === true` 时禁止启动 `registerDutyConsultHost`（含 `startHubDutyWorker` 与 `startHubDocsBridge`），并在 `writeTextInside`/`removeTextInside` 内（或所有调用点）统一接入 `assertCompanyWritesAllowed` / `targetWorkspaceWriteBlockReason`。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（突破 writer lease 与高版本停写保护，导致活体 consult 被误杀与数据覆写）。

## 已修判定
- 以 `dataBlocked: true`（双进程同 `dshHome` 或 `v: 99` `bundle.json`）启动 `apply()` 时，不发起 `POST /messages/recover`、不启动 `startHubDutyWorker`/`startHubDocsBridge`，也不发生任何公司盘写入/删除；
- `writeTextInside`/`removeTextInside` 在写闸生效时拒绝修改目标盘；补齐 `apply()` 级单测。
