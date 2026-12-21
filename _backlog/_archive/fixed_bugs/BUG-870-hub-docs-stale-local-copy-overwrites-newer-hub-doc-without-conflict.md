---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-870：hub-docs 不认 baseline——未改动的本地旧副本被当「本地编辑」，拿刚列出的新版 If-Match 静默覆盖 Hub 新内容

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 4ca941050549c5915179b3d2f60ea7154a2b504e

## 症状
owner 本地文件与自己的 synced 基线一致（没改过），而 Hub 上同一 seat 的文档被推进到 v2（同 seat 另一节点 / Hub 备份回拷 / 运维改库）。bridge 下一 tick 把本地旧文当「本地编辑」PUT，`if-match` 取的是**刚 list 到的新版本**（`hub?.version`），200 接受 → Hub v3 正文变回 v1。If-Match 只挡「list 与 PUT 之间」的窗口，挡不住「本地内容已落后」——无 409、无告警、`errors` 为空。`matchesPulled` 与 baseline 的 `version` 算了却从未进入 push 决策。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-docs.ts` push 循环）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
import { startHubDocsBridge } from './packages/company-pack/src/host/company-node/hub-docs.ts'
const d = mkdtempSync(join(tmpdir(), 'hub-stale-')); const root = join(d, 'ws')
const path = '.dsh-company/deliverables/x/drafts/cfo.md'
const store = new HubStore({ dbPath: join(d, 'hub.sqlite'), companyId: 'co' })
const server = await startHubServer({ store, adminToken: 'admin', port: 0 })
store.registerSeat({ seat: 'cfo', nodeId: 'n', token: 'cfo-token', seatEpoch: 1 })
store.putDoc({ seat: 'cfo', path, text: 'V1', ifMatch: 0 })
mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), 'V1')
const errors = []
const bridge = startHubDocsBridge({ seat: 'cfo', hubUrl: server.url, token: 'cfo-token', roots: [root], pollMs: 20, onError: (e) => { errors.push(String(e)) } })
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
await sleep(200)
store.putDoc({ seat: 'cfo', path, text: 'V2-FROM-OTHER-NODE', ifMatch: 1 })
await sleep(500)
console.log({ local: readFileSync(join(root, path), 'utf8'), hub: store.getDoc(path)?.text, version: store.getDoc(path)?.version, errors: errors.length })
await bridge.stop(); await server.close(); store.close(); rmSync(d, { recursive: true, force: true })
EOF
```
实跑输出：
```text
{ local: 'V1', hub: 'V1', version: 3, errors: 0 }
```
（`store.putDoc` 的 v2 正文 `V2-FROM-OTHER-NODE` 被静默回退为 `V1`。）

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-docs.ts:136-141`：`matchesPulled` 只用于双根选根；push 循环 `:189-209` 只判 `hub.sha256 === localSha` 就跳过，未判「本地 == baseline 且 hub 版本更高 → 应 pull」。
- `:205` `'if-match': String(hub?.version ?? 0)` 取自本次 list 的当前版本 → 永远等于当前版本，等于没有乐观锁。
- baseline 的 `version` 字段（`SyncedDocBaseline.version`，:44-48）从未被读来比较。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（纯逻辑 / 数据变换）与 `#6`（持久化状态机）。
- 同类排查：所有「本地落后 → 推回」的路径同源；`BUG-811`/`BUG-841` 引入的 baseline 只用于 TOCTOU 与 tombstone 重建，未用于 push 决策；`BUG-774` 的 409 冲突是另一条（这次是 200 静默覆盖）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：push 前若「本地内容 == 该根 baseline.sha256」且 `hub.version > baseline.version`（或 `hub.sha256 !== baseline.sha256`）→ 不推，走 pull；只有真正偏离基线的本地编辑才推；补「Hub 被推进 → 本地只拉不回写」的 spec。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（Hub 新内容被静默回退、数据丢失）。

## 已修判定
- 上述复现中 Hub 推进 v2 后，本地被拉成 `V2-FROM-OTHER-NODE` 且 Hub 仍为 v2；未改动的本地副本不再被 PUT；
- 真正的本地编辑（与 baseline 不同）仍能正常 push；双根不回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`、`tests/host/company-node/hub-docs.spec.ts`
- 红：修复前 `pnpm test tests/host/company-node/hub-docs.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 通过（绿）。
- 提交：commit 4ca941050549c5915179b3d2f60ea7154a2b504e
