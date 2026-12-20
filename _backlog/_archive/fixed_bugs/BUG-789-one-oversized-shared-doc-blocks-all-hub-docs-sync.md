---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-789：一个超限共享文档让 Hub docs bridge 整轮抛错——其余文档永不推送/拉取

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`hub-docs.ts` 的 `syncOnce` 对 `localOwned` 逐个 `PUT`；任何一个返回非 2xx（例如 >2,000,000 字节的共享文件被 Hub `readJson` 返回 413）就 `throw`。`runBridge` 的唯一 catch 只上报 `onError` 后 `sleep(pollMs)`，下一轮仍从同一个坏文件开始——**整个节点的所有共享文档同步永远卡死**：本地其它正常文件不会推送到 Hub，Hub 上的其它新文档也不会被拉回。实测：本地 2.1MB 的 `deliverables/a-large/final.md` + 正常小文件 `b-small/final.md` + Hub 上一条 CFO draft，600ms 内 bridge 报错 8 次、`b-small` 未推送、CFO draft 未拉取。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-docs.ts:79-97`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
import { startHubDocsBridge } from './packages/company-pack/src/host/company-node/hub-docs.ts'
const dir = mkdtempSync(join(tmpdir(), 'r1-hubdoc-block-')); const ws = join(dir, 'ws')
mkdirSync(join(ws, '.dsh-company/deliverables/a-large'), { recursive: true }); mkdirSync(join(ws, '.dsh-company/deliverables/b-small'), { recursive: true })
writeFileSync(join(ws, '.dsh-company/deliverables/a-large/final.md'), 'x'.repeat(2_100_000))
writeFileSync(join(ws, '.dsh-company/deliverables/b-small/final.md'), 'SMALL-DOC')
const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'co' })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok' }); store.registerSeat({ seat: 'cfo', nodeId: 'cfo', token: 'tok-cfo' })
const remotePath = '.dsh-company/deliverables/x/drafts/cfo.md'
store.putDoc({ seat: 'cfo', path: remotePath, text: 'REMOTE-DOC', ifMatch: 0 })
const srv = await startHubServer({ store, adminToken: 'adm', port: 0 })
let errors = 0
const bridge = startHubDocsBridge({ seat: 'ceo', hubUrl: srv.url, token: 'tok', roots: [ws], pollMs: 60, onError: () => { errors += 1 } })
await new Promise(r => setTimeout(r, 600))
const docs = store.listDocs()
let pulled = null; try { pulled = readFileSync(join(ws, remotePath), 'utf8') } catch {}
console.log(JSON.stringify({ errors, smallPushed: docs.some(d => d.path.includes('b-small')), remotePulled: pulled }))
await bridge.stop(); await srv.close(); store.close()
"
```
实跑输出：
```text
{"errors":8,"smallPushed":false,"remotePulled":null}
```

## 根因与证据
- `hub-docs.ts:79-97` 的 push 循环没有逐文件 try/catch：`if (!response.ok) throw new Error(...)`（`:93`）逃出 `syncOnce`，`runBridge`（`:50-57`）`catch` 后 sleep，下一轮同样第一个文件失败；`syncOnce` 的 pull 段（`:98-105`）永远到不了。
- `readJson` 的 2,000,000 字节（`hub-server.ts:421-490`）→ 413；一个正常的 2.1MB 文档就能持续阻塞。
- 证据：实跑 600ms 8 次 error，`b-small` 未 push，CFO draft 未 pull。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#8`（并发/失败隔离）＋ `#6`（持久化同步）。
- 同类排查：pull 循环里的 `getHubDocText` 抛错同样会中断全部拉取；`writeTextInside` 返回 false 被忽略（另一个静默失败，见 BUG-795）。超限文档、403/500 单文件失败都应隔离并告警，不应饿死整轮。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：逐个文件捕获错误并 `onError`/标记坏文件继续下一项；为超限文档给出明确状态（不参与重试或提示人工）；对连续失败做指数退避，不阻塞其它文档。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（同步健壮性修复型）。

## 已修判定
- 一个超限/失败文档存在时，其它本地文档仍可 push、Hub 新文档仍可 pull，错误可观察；不会每轮重试同一个文件卡住全局；
- 回归用例含 bad big + good small + remote doc，断言 good 正常同步。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 中 BUG-789 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 通过。
- 提交：commit cfe3eefdc006e3b94d4748e5c24aa4af4e031715
