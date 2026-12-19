---
status: 调查中
severity: P1
opened: 2026-12-20
---

# BUG-774：Hub docs 409 冲突后 bridge 拉回远端内容，静默覆盖本地 owner 编辑

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：调查中
>
> **留痕**：（待修复归档时填写：`Note <notes/ 下真实路径>` ｜ `commit <sha>` ｜ `none — 理由`）

## 症状
owner 本地对共享文档做了编辑，bridge 取 Hub 版本后 `PUT` 带旧 `If-Match` 收到 409；`syncOnce` 对 409 只是 `continue`，随后拉 `GET /docs` 的最新正文并 `writeTextInside` 写回两个根。于是刚刚的本地编辑被远端赢家**静默覆盖**，用户没有任何冲突提示，本地文件内容变成远端版本。这与架构合同“同一路径并发用 If-Match 409，绝不静默覆盖”相反。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-docs.ts`，Hub docs 冲突处理）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
import { startHubDocsBridge } from './packages/company-pack/src/host/company-node/hub-docs.ts'
const dir = mkdtempSync(join(tmpdir(), 'r1-hubdoc-409-'))
const ws = join(dir, 'ws')
const p = '.dsh-company/deliverables/x/final.md'
mkdirSync(join(ws, '.dsh-company/deliverables/x'), { recursive: true })
writeFileSync(join(ws, p), 'LOCAL-EDIT')
const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'co' })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok' })
store.putDoc({ seat: 'ceo', path: p, text: 'BASE-VERSION', ifMatch: 0 })
const srv = await startHubServer({ store, adminToken: 'adm', port: 0 })
let raced = false
const fetchImpl = (async (url, init) => {
  if (!raced && init?.method === 'PUT') {
    raced = true
    store.putDoc({ seat: 'ceo', path: p, text: 'REMOTE-WINNER', ifMatch: 1 })
  }
  return fetch(url, init)
})
const bridge = startHubDocsBridge({ seat: 'ceo', hubUrl: srv.url, token: 'tok', roots: [ws], pollMs: 80, fetchImpl })
await new Promise(r => setTimeout(r, 700))
console.log({ raced, local: readFileSync(join(ws, p), 'utf8'), hub: store.getDoc(p)?.text, version: store.getDoc(p)?.version })
await bridge.stop(); await srv.close(); store.close()
"
```
实跑输出：
```text
{
  raced: true,
  local: 'REMOTE-WINNER',
  hub: 'REMOTE-WINNER',
  version: 2
}
```

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-docs.ts:92` 对 409 仅 `continue`，既未保留本地冲突副本也未报 onError；`98-105` 紧接着重新列 Hub 文档并写回本地两份根。
- 合同原文见 [company-hub Note](../../notes/implemented/architecture/2026-12-18-company-hub.md) “docs 同步的节点桥”：“同一路径并发用 If-Match 409，绝不静默覆盖。”
- 上面的逐字复现用 fetch 包装在 bridge 的列表与 PUT 之间插入一次真实的 Hub 版本更新（模拟另一个并发写者）；本地 `LOCAL-EDIT` 变成 `REMOTE-WINNER`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#8`（并发写）与 `#6`（持久化契约）。
- 同类排查：409 也出现在同一个 `syncOnce` 的 push 循环；双根 `localOwned` 只按 mtime 选赢家，另一边同样可能被覆盖。删除路径（BUG-773）也走同一拉取覆写段。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：409 后保留本地冲突副本（如 `.conflict` / 待审区）并在 UI/日志显式告警；未确认前不得写回覆盖本地编辑，也不要静默继续重试。明确 owner 写与 Hub 写冲突的裁决协议。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（共享文档并发契约）。

## 已修判定
- 构造并发写 409 后，本地编辑内容仍是 `LOCAL-EDIT`（或可审阅的冲突副本），且状态/错误可见；不再被远端内容静默覆盖；
- 回归用例模拟 bridge list→PUT 之间 Hub 版本变化，断言本地编辑不丢且冲突可观察。
