---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-542：`removeMethod` 绕过 `assertCompanyWritesAllowed()`，租约被接管后 `/cultivation revoke --orphan` 报停写错却已删空磁盘方法目录

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（cultivation 存储层与命令层对齐运行时 write-gate 阻断）

## 症状

当运行期写入租约被另一个宿主机接管（`lease.ts:179` 调用 `blockCompanyWrites`）后，执行 `/cultivation revoke <slug> --orphan`：
1. 返回 `{ kind: 'error', text: '公司数据已停写：...' }`（声称因写闸阻止了操作）；
2. 但盘上 `<methodRoot>/<role>/<slug>/` 方法目录**已经被 `rmSync(..., { recursive: true })` 永久删除**，且没有任何撤回日志记录，无法回滚。

## 运行面

- `host`：
  - `packages/company-pack/src/host/cultivation/cultivation-storage.ts:555-560`
  - `packages/company-pack/src/host/cultivation/cultivation.ts`（第 274-277、561-588 行）
  - `packages/company-pack/src/host/run-bundle/lease.ts:179`

## 复现

```sh
npx vitest run tests/host/cultivation/cultivation-command.spec.ts -t BUG-542
```

vitest 实测（运行期触发 `blockCompanyWrites('Writer lease was taken over')` 后调 `/cultivation revoke m1 --orphan`）：返回值 `kind: 'error'`（「公司数据已停写：Writer lease was taken over」），而同时盘上检查 `stillExists: false`（方法目录已被删除）。

## 根因与证据

1. `cultivationCommandHandlerInner`（第 274 行）只检查启动期静态 `dataBlocked` 布尔值，未检查运行期 `companyWriteBlockReason()`；
2. 与 `cultivation-storage.ts` 中其他写方法不同，`removeMethod`（第 555-560 行）既不位于 `.dsh-company/` 内（不受 `assertCompanyResidency` 拦截）也**未调用 `assertCompanyWritesAllowed()`**；
3. `--orphan` 路径跳过 `writePendingRevoke`/`updateRecord` 后直接调 `storage.removeMethod(...)` 删除方法目录，直到第 581 行 `clearPendingRevoke` 才触发 `assertCompanyWritesAllowed()` 抛错返回。

## 失败类与同类排查

- 失败类：**破坏性删除原语漏接全局写闸守卫（先删盘后判闸）**。
- 同类排查：核查 `cultivation-storage.ts` 全部导出写/删原语，仅 `removeMethod` 遗漏 `assertCompanyWritesAllowed()`。

## 修复方案与范围

- 在 `cultivationCommandHandlerInner`（对变更型子命令）与 `nodeCultivationStorage.removeMethod` 入口均调用 `assertCompanyWritesAllowed()`，确保写闸阻断时磁盘零改动。
- 零改 `vendor/dsh/`。

## 已修判定

- 运行期触发 `blockCompanyWrites` 后调用 `/cultivation revoke <slug> --orphan` 返回停写错误，且 `<methodRoot>/<role>/<slug>/` 目录完好保留。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-storage.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：旧版 `removeMethod` 缺写守卫且 `cultivationCommandHandlerInner` 只查静态 `dataBlocked`，运行中激活停写后 `/cultivation revoke --orphan` 先删目录再报错；运行 `npx vitest run tests/host/cultivation/cultivation-command.spec.ts -t BUG-542` 红
- 绿：在 `removeMethod` 补齐 `assertCompanyWritesAllowed()` 并在命令入口检查实时 `companyWriteBlockReason()` 及透传 `CompanyWriteBlockedError`；同一命令 `npx vitest run tests/host/cultivation/cultivation-command.spec.ts -t BUG-542` 全绿
- 提交：commit 46bc57a1
