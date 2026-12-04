---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-477：运行期失去 lease 后 `presented` 与 `/deliverables` 仍继续写盘、`!lease.acquired` 卸载错清全局停写锁，且 catalog 写败误报成功

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 9cc47fc0

## 症状

同 `DSH_HOME` writer lease 与写闸门存在三处联锁漏洞：
1. **运行期丢锁可继续写账本**：Host 启动拿到 lease 后，若运行期心跳检测锁被接管并调用 `blockCompanyWrites(...)`，`index.ts:306`（`deliverables/presented` 实时写账本与重生成 catalog）与 `deliverables-command.ts:74`（`/deliverables audit`）仍只判断启动静态布尔 `dataBlocked`，不检查 `companyWriteBlockReason()`，且 `presented-domain.ts` 写方法自身不调用 `assertCompanyWritesAllowed()`，导致丢锁后继续并发写坏 `company_run_bundle_ledger` / `deliverables-index.json`；
2. **未持锁纤维卸载解除停写**：`runtime-guard.ts:105` 在 `!lease.acquired` 停写分支清理闭包里无条件调用 `unblockCompanyWrites()`，一旦该分支卸载/reload，即便真 writer lease 仍被他人持有或另一句柄已丢锁，也会清掉进程级全局 `blockedReason`；
3. **写失败假成功**：`/deliverables audit` 即使在 `regenerateCatalog` 写入 `deliverables-index.json` 失败返回 `{ written: false, warnings: ['catalog 写入失败...'] }` 时，仍向用户返回 `kind: 'success'`（“索引已重生成”）。

## 运行面

`host`（`packages/company-pack/src/host/run-bundle/runtime-guard.ts`、`packages/company-pack/src/index.ts`、`packages/company-pack/src/host/commands/deliverables-command.ts`、`packages/company-pack/src/host/ledger/presented-domain.ts`）。

## 复现

```sh
git grep -n -C 4 "unblockCompanyWrites\|companyWriteBlockReason\|options\.dataBlocked" packages/company-pack/src/host/ packages/company-pack/src/index.ts
```

1. 核对 `runtime-guard.ts:100-106`：`!lease.acquired` 分支在 `cleanup` 调用 `unblockCompanyWrites()`。
2. 核对 `index.ts:306` 与 `deliverables-command.ts:74-100`：均只检查启动布尔 `dataBlocked`；且 `deliverables-command.ts:91-100` 不检查 `regenerated.written === false` / `warnings` 中写入错误即返回 `success`。
3. 核对 `presented-domain.ts:129-176`：`write` 未校验 `assertCompanyWritesAllowed()`。

## 根因与证据

静态启动布尔 `runtime.dataBlocked` 无法反映运行期心跳吊销导致的 `write-gate` 状态变化；全局可写锁清理未区分是否由自己持锁或主动停写；命令返回未消费 `CatalogResult` 的写失败态。

## 失败类与同类排查

- 失败类：**进程级写锁状态机与命令/事件守卫脱节 + I/O 失败假报成功**。
- 同类排查：`cultivation-storage.ts`、`governance-export.ts`、`company-root.ts` 已直接调用 `assertCompanyWritesAllowed()`，唯 `presented-domain.ts` / `index.ts:306` / `deliverables-command.ts` 遗漏运行期锁检查。

## 修复方案与范围

- `runtime-guard.ts` `!lease.acquired` 仅清理自己设置的停写原因（或使用带 ownership token 的 `write-gate`）；
- `presented-domain.ts` 写路径及 `/deliverables`、`deliverables/presented` handler 均实时校验 `companyWriteBlockReason() === null`；
- `/deliverables audit` 当 `regenerate` 发生写入报错且未成功落地时返回 `error` 或明确错误警示。
- 零改 `vendor/dsh/`。

## 已修判定

- 运行期触发 `blockCompanyWrites` 后，`/deliverables audit` 与 `deliverables/presented` 均拒绝写入；`!lease.acquired` 卸载不解除现存写锁；catalog 写盘抛错时不回 `kind: 'success'`。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/write-gate.ts`、`packages/company-pack/src/host/run-bundle/runtime-guard.ts`、`packages/company-pack/src/host/commands/deliverables-command.ts`、`packages/company-pack/src/host/ledger/catalog.ts`、`packages/company-pack/src/host/ledger/presented-domain.ts`、`packages/company-pack/src/index.ts`
- 红：运行期丢租约后写通道仍放行、未持锁卸载清锁，且写 `deliverables-index.json` 失败仍报成功；运行 `npx vitest run tests/host/run-bundle/runtime-guard.spec.ts tests/host/commands/deliverables-command.spec.ts tests/host/ledger/presented-domain.spec.ts` 中 `BUG-477` 相关断言红
- 绿：增加 owner token、`companyWriteBlockReason()` 全链路拦截与写失败 `writeError` 显式报错；同一命令 `npx vitest run tests/host/run-bundle/runtime-guard.spec.ts tests/host/commands/deliverables-command.spec.ts tests/host/ledger/presented-domain.spec.ts` 全绿
- 提交：commit 9cc47fc0
