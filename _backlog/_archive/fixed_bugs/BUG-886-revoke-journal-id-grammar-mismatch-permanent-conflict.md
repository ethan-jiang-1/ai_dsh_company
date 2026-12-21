---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-886：revoke 日志的 record id 文法与记录读取面不一致——写进去的日志自己读不回来，revoke 永久卡在 conflict

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit eae089d9aefe289bfc23b5128c752d202b0e3f84

## 症状
`commandRevoke` 先写 `.dsh-company/cultivation/.pending-revoke.json`（`cultivation.ts:1118`），但 `readPendingRevoke` 用更窄的 `SAFE_RECORD_ID_RE` 校验 id（`revoke-journal.ts:43`、`revoke-journal.ts:62`），而记录读取面 `isSafeRecordId`（`cultivation-storage.ts:60-65`）接受更宽的 id（中文、空格等 legacy text）。若记录 id 含这些字符（`loadRecords` 从文件名取 id，`parseRecord` 不校验 id 字符集，`readRecord` 也接受），journal 写成功但 `readPendingRevoke` 返回 null → `recoverPendingRevoke` 走 `existsSync` 分支返回 **conflict**（`revoke-journal.ts:101-108`）。于是 `commandRevoke` 每次先报「有一笔未完成的 revoke 需要先处理…」并拒绝后续所有 revoke（`cultivation.ts:1075-1078`），重启后也只会 warn conflict；除非人手删 journal，否则永久卡死。

## 运行面
`host`（`packages/company-pack/src/host/cultivation/revoke-journal.ts:43`、`revoke-journal.ts:62`、`revoke-journal.ts:101-108`、`cultivation-storage.ts:60-65`、`cultivation.ts:1075-1078`、`cultivation.ts:1102-1125`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { nodeCultivationStorage } from './packages/company-pack/src/host/cultivation/cultivation-storage.ts'
import { writePendingRevoke, readPendingRevoke, recoverPendingRevoke, pendingRevokePath } from './packages/company-pack/src/host/cultivation/revoke-journal.ts'
const root = mkdtempSync(join(tmpdir(), 'revoke-id-')); const records = join(root, '.dsh-company/cultivation/records'); const methods = join(root, 'methods')
mkdirSync(records, { recursive: true })
const id = '记录一'
const text = '---\nkind: correction\ntargetRole: ceo\nproposerRole: ceo\nproposerKind: human\nsource: t\nexpectation: e\nstatus: adopted\nmethodSlug: m\n---\n\nbody\n'
writeFileSync(join(records, `${id}.md`), text)
console.log('readRecord accepts legacy id:', nodeCultivationStorage.readRecord(records, id) !== null)
nodeCultivationStorage.installMethod(methods, 'ceo', 'm', 'skill')
writePendingRevoke(root, { schema: 1, role: 'ceo', slug: 'm', revokedAt: new Date().toISOString(), createdAt: new Date().toISOString(), records: [{ id, text }] })
console.log('journal written, readPendingRevoke =', readPendingRevoke(root))
console.log('recoverPendingRevoke =', JSON.stringify(recoverPendingRevoke(root, methods, nodeCultivationStorage)))
console.log('journal still exists:', existsSync(pendingRevokePath(root)))
rmSync(root, { recursive: true, force: true })
EOF
```
实跑输出：
```text
readRecord accepts legacy id: true
journal written, readPendingRevoke = null
recoverPendingRevoke = {"status":"conflict","problem":"revoke 恢复日志损坏，未自动处理","problemEn":"the pending revoke recovery journal is corrupted and was left untouched"}
journal still exists: true
```

## 根因与证据
- `packages/company-pack/src/host/cultivation/revoke-journal.ts:43`：`SAFE_RECORD_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,160}$/`；`:62` 校验失败直接 `return null` → `:101-108` 被当「日志损坏」conflict。
- `packages/company-pack/src/host/cultivation/cultivation-storage.ts:60-65`：`isSafeRecordId` 只禁 `/ \ NUL :` 与绝对路径，**接受** `记录一`、`foo bar` 等。
- `cultivation.ts:1102-1125`：pendingRecords 原样写入 journal，无 round-trip 校验；`:1075-1078` journal 读不回 → conflict → 拒绝后续所有 revoke。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（纯逻辑 / 编解码）与 `#6`（持久化 / 迁移）。
- 同类排查：`writePendingRevoke` 的写入方与 `readPendingRevoke` 的读取方是两套 id 文法；`isSafeRecordId` 与 `SAFE_RECORD_ID_RE` 应对齐成单一判据。`BUG-800` 只加了 `revokedAt` 单行 ISO 与 id 的 SAFE 正则（防注入），未覆盖「写方比读方正则可写更宽 id」的 round-trip 失配。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：把两处 id 判据统一成同一函数（同一正则）；`writePendingRevoke` 前做「写→读」往返校验；旧宽 id 的 journal 要能读回（向后兼容），不能当损坏 conflict 永久卡死。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（revoke 永久卡 conflict，后续所有 revoke 被拒）。

## 已修判定
- 上面复现的 `readPendingRevoke` 非 null、`recoverPendingRevoke` 不再 conflict；合法 id 与 legacy id 的 journal 都能往返；
- 真正损坏的 journal 仍 conflict。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/revoke-journal.ts`、`packages/company-pack/src/host/cultivation/cultivation-storage.ts`、`tests/host/cultivation/revoke-journal.spec.ts`
- 红：修复前 `pnpm test tests/host/cultivation/revoke-journal.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/cultivation/revoke-journal.spec.ts` 通过（绿）。
- 提交：commit eae089d9aefe289bfc23b5128c752d202b0e3f84
