---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-871：Hub 从备份恢复后 `instanceId` 不变而 `seq` 回退——活体 worker 的 cursor 与收件箱 `lastNoticeSeq` 永久跳过恢复后的新消息

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 6197494187de60cbe9f3f94838198f838929ef3a

## 症状
`hub_meta.instanceId` 存在 SQLite 内，随备份原样恢复（`hub-store.ts:158-160` 只 `INSERT OR IGNORE` 播种）；`sqlite_sequence` 也回退。活体 duty worker 的 `since` 与收件箱持久化的 `lastNoticeSeq` 停在恢复前高位（如 4），恢复后新消息 seq 从 3 起 → `listMessages(since=4)` 的 `seq > since` 永远看不见；`notice-router.ts:53-62` 还会因 `seq <= lastNoticeSeq` 把新通知当旧历史 `return true` 吞掉。这是 BUG-821「换库归零」守卫在**备份恢复**场景的失效；恢复后备份里的 pending consult 也会被 pending 回补重跑（重复副作用）。

## 运行面
`host`（`packages/company-pack/src/host/hub/hub-store.ts`、`hub-server.ts:255-261`、`hub-duty.ts:265-274`、`notice-router.ts:53-62`；`tools/lib/dev/hub-backup.ts` 的备份/回拷是现实入口）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
const d = mkdtempSync(join(tmpdir(), 'hub-restore-')); const dbPath = join(d, 'hub.sqlite'); const backupPath = join(d, 'backup.sqlite')
let store = new HubStore({ dbPath, companyId: 'co' })
store.registerSeat({ seat: 'ceo', nodeId: 'n', token: 'ceo-token', seatEpoch: 1 })
store.registerSeat({ seat: 'cfo', nodeId: 'n', token: 'cfo-token', seatEpoch: 1 })
store.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'Q1' })
store.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't1', body: 'N1' })
const instanceId = store.instanceId; store.close(); copyFileSync(dbPath, backupPath)
store = new HubStore({ dbPath, companyId: 'co' })
store.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't1', body: 'N2' })
const cursor = store.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't1', body: 'N3' }).seq
store.close(); copyFileSync(backupPath, dbPath)
for (const s of ['-wal', '-shm']) rmSync(dbPath + s, { force: true })
store = new HubStore({ dbPath, companyId: 'co' })
const fresh = store.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't1', body: 'AFTER-RESTORE' })
const listed = store.listMessages({ seat: 'cfo', since: cursor })
console.log({ sameInstanceId: store.instanceId === instanceId, cursor, freshSeq: fresh.seq, freshVisible: listed.some(m => m.id === fresh.id) })
store.close(); rmSync(d, { recursive: true, force: true })
EOF
```
实跑输出：
```text
{ sameInstanceId: true, cursor: 4, freshSeq: 3, freshVisible: false }
```
（`listMessages(since=4)` 只剩 seq 1 的旧 pending consult；seq 3 的新通知不可见。）

## 根因与证据
- `packages/company-pack/src/host/hub/hub-store.ts:158-160`：instanceId 只 `INSERT OR IGNORE`，恢复旧库带回旧值 → `hub-server.ts:255-261` 照旧回传该 id。
- `packages/company-pack/src/host/company-node/hub-duty.ts:265-274`：只在 `hubInstanceId` 变化时 `cursor = 0`；恢复后不变，不触发。
- `packages/company-pack/src/host/company-node/notice-router.ts:53-62`：`seq <= state.snapshot.lastNoticeSeq` 直接当旧历史丢弃（`lastNoticeSeq` 也持久化在本地收件箱，未随 Hub 回退）。
- 备份入口：`tools/lib/dev/hub-backup.ts`（`backupHubDatabase` 在线快照）与 `restore-local.sh`（卷恢复）都会带回旧 `instanceId` 与旧 `sqlite_sequence`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（持久化 / 迁移）与 `#12`（生成物 / 门禁契约）。
- 同类排查：一切「DB 内持久纪元」在备份/快照/克隆后都回退同一 id——要检测 `seq` 回退（或把 instanceId 放 DB 外/每次恢复重新播种），而不是只比 instanceId。`BUG-821` 修的是「换库（新 instanceId）」，`BUG-855` 是 cursor/pending 回补；都未覆盖「恢复旧库」这一路。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：把 Hub 纪元身份移到 DB 之外（如 sidecar 文件，每次恢复/重建都新 id），或在每次启动/读时检测 `max(seq) < 已见 cursor` 并重置水位；恢复后对旧 pending consult 做 recover 而非回补重跑；补「备份→回拷→新通知必须可见」的 spec。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（恢复后新通知/签核永久失明，且可能重复执行已完成的咨询）。

## 已修判定
- 上述复现中恢复后 `freshVisible === true`（或 `sameInstanceId === false` 触发归零），旧 cursor/`lastNoticeSeq` 不再吞新消息；
- 恢复后不会把已 `claimed` 的旧 consult 当 pending 重跑；新 Hub 正常初始化不受影响。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-store.ts`、`tests/host/hub/hub-store.spec.ts`
- 红：修复前 `pnpm test tests/host/hub/hub-store.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/hub/hub-store.spec.ts` 通过（绿）。
- 提交：commit 6197494187de60cbe9f3f94838198f838929ef3a
