---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-919：restoreRecordFile 是唯一不带 assertCompanyWritesAllowed 的 cultivation 写入口——写闸 block 时 recoverPendingRevoke 仍把记录改回旧全文

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 76c86465470eb2a8ca2759e7708ba0d289493c73

## 症状
`blockCompanyWrites()` 生效期间调用 `recoverPendingRevoke()`：它把 `.dsh-company/cultivation/records/<id>.md` 从「已带 revokedAt」的目标全文改回旧全文（writeFileSync + rename 已落盘）；函数最后在 `clearPendingRevoke()` 才因 `assertCompanyWritesAllowed()` 抛错并被 catch 成 `status:'error'`（「公司数据已停写」）——写已经发生了，回执却只说停写。可达入口：`registerCultivation()` 的启动恢复（cultivation.ts:1655-1664）只查 boot 快照 `dataBlocked`，不查运行时 `companyWriteBlockReason()`；运行中丢租约后重新注册就会走到。

## 运行面
`host`（`packages/company-pack/src/host/cultivation/cultivation-storage.ts:415-430`；`revoke-journal.ts:144,164`；`cultivation.ts:1655-1664`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { nodeCultivationStorage, applyRecordUpdates } from './packages/company-pack/src/host/cultivation/cultivation-storage.ts'
import { writePendingRevoke, recoverPendingRevoke, pendingRevokePath } from './packages/company-pack/src/host/cultivation/revoke-journal.ts'
import { blockCompanyWrites, unblockCompanyWrites } from './packages/company-pack/src/host/run-bundle/write-gate.ts'
const root = mkdtempSync(join(tmpdir(), 'r3b-wg-'))
const records = join(root, '.dsh-company/cultivation/records'); const methods = join(root, 'methods')
try {
  const id = nodeCultivationStorage.writeRecord(records, { kind: 'correction', targetRole: 'ceo', proposerRole: 'ceo', proposerKind: 'human', source: 'test', expectation: 'e', body: 'body' })
  const old = nodeCultivationStorage.readRecord(records, id).text
  nodeCultivationStorage.updateRecord(records, id, { status: 'adopted', methodSlug: 'm' }, old)
  const old2 = nodeCultivationStorage.readRecord(records, id).text
  nodeCultivationStorage.installMethod(methods, 'ceo', 'm', 'skill body')
  const revokedAt = '2026-12-21T00:00:00.000Z'
  nodeCultivationStorage.updateRecord(records, id, { revokedAt }, old2)
  writePendingRevoke(root, { schema: 1, role: 'ceo', slug: 'm', revokedAt, createdAt: revokedAt, records: [{ id, text: old2 }] })
  blockCompanyWrites('simulated mid-run lease loss', 'simulated mid-run lease loss')
  const before = readFileSync(join(records, `${id}.md`), 'utf8')
  const result = recoverPendingRevoke(root, methods, nodeCultivationStorage)
  const after = readFileSync(join(records, `${id}.md`), 'utf8')
  console.log(JSON.stringify({ result, beforeHasRevokedAt: before.includes('revokedAt'), afterHasRevokedAt: after.includes('revokedAt'), afterEqualsOld: after === old2, journalStillExists: existsSync(pendingRevokePath(root)) }))
} finally { unblockCompanyWrites(); rmSync(root, { recursive: true, force: true }) }
EOF
```
实跑输出：
```text
{"result":{"status":"error","problem":"公司数据已停写：simulated mid-run lease loss","problemEn":"Company data writes are paused: simulated mid-run lease loss"},"beforeHasRevokedAt":true,"afterHasRevokedAt":false,"afterEqualsOld":true,"journalStillExists":true}
```

## 根因与证据
- `packages/company-pack/src/host/cultivation/cultivation-storage.ts:415-430`：`restoreRecordFile` 的 `writeFileSync` + `renameSync` 前没有 `assertCompanyWritesAllowed()`。同文件其它写入口（`updateRecordFile:392`、`archiveRecordFile:435`、`purgeArchiveFiles:474`、`removeRecord:608`、`installMethod:628`、`removeMethod:651`、`writeRecord`）都有——这是唯一漏的写 helper。
- `packages/company-pack/src/host/cultivation/revoke-journal.ts:144` 调 `storage.restoreRecord(...)`；`:164` 才 `clearPendingRevoke()`（其 :79 有 assert，但已晚），`:166-172` 的 catch 把写闸错误折成 `{status:'error'}`。
- 可达入口：`cultivation.ts:1655-1664` 的 `registerCultivation()` 恢复只判 boot 快照 `dataBlocked`，不查运行时 `companyWriteBlockReason()`。命令入口（`:390-397`）已拦，rollback 路径（`:1131-1157`）同步无 await 不可达。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#8`（子进程 / 沙箱）与 `#6`（会话 / 持久化）。

- 同类排查：`grep assertCompanyWritesAllowed packages/company-pack/src/host/cultivation/` 的 7 处写入口唯独 `restoreRecordFile` 缺失；`revoke-journal.ts:144` 是唯一不经 gate 就调 `restoreRecord` 的调用点。`recoverPendingRevoke` 的 `updateRecord` 分支走 `updateRecordFile` 会被 gate 拦住（不写），与 restore 分支不一致。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`restoreRecordFile` 补 `assertCompanyWritesAllowed()`；`registerCultivation` 的恢复条件加 `companyWriteBlockReason() === null`（或在 `recoverPendingRevoke` 入口查一次 live gate）。若 rollback 需要停写期可回滚，应显式给受限 force 路径。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现 `blockCompanyWrites` 生效时记录文件不再被改（`afterHasRevokedAt:true` / `afterEqualsOld:false`），返回 error；未 block 时恢复照常。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-storage.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`tests/host/cultivation/revoke-journal.spec.ts`
- 红：修复前 `pnpm test tests/host/cultivation/revoke-journal.spec.ts` 的 BUG-919 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/cultivation/revoke-journal.spec.ts` 通过（绿）。
- 提交：commit 76c86465470eb2a8ca2759e7708ba0d289493c73
