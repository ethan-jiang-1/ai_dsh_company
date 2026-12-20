---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-773：Hub 共享文档 `deleted:true` 被 owner 节点的 docs bridge 推回复活

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
Hub 上的共享文档被标记删除（`PUT /docs/<path>` 或 `HubStore.putDoc({ deleted: true })`）后无法保持删除：owner 节点的 `hub-docs` bridge ① pull 时直接跳过 `deleted` 记录，本地旧文件原样保留；② 下一轮 push 把本地旧内容用新的 `If-Match` 推回 Hub，`putDoc` 把 `deleted` 改回 `0`。结果：删除被“复活”，且旧内容重新成为最新版本；本地副本始终留着。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-docs.ts`，共享文档双根同步的删除语义）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
import { startHubDocsBridge } from './packages/company-pack/src/host/company-node/hub-docs.ts'
const dir = mkdtempSync(join(tmpdir(), 'r1-hubdoc-del-'))
const ws = join(dir, 'ws')
const p = '.dsh-company/deliverables/x/final.md'
mkdirSync(join(ws, '.dsh-company/deliverables/x'), { recursive: true })
writeFileSync(join(ws, p), 'ORIGINAL')
const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'co' })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok' })
store.putDoc({ seat: 'ceo', path: p, text: 'ORIGINAL', ifMatch: 0 })
const srv = await startHubServer({ store, adminToken: 'adm', port: 0 })
const bridge = startHubDocsBridge({ seat: 'ceo', hubUrl: srv.url, token: 'tok', roots: [ws], pollMs: 80 })
await new Promise(r => setTimeout(r, 400))
store.putDoc({ seat: 'ceo', path: p, text: '', deleted: true, ifMatch: 1 })
for (let i = 0; i < 40 && store.getDoc(p)?.deleted === true; i++) await new Promise(r => setTimeout(r, 50))
const d = store.getDoc(p)
console.log({ deleted: d?.deleted, version: d?.version, text: d?.text, local: readFileSync(join(ws, p), 'utf8') })
await bridge.stop(); await srv.close(); store.close()
"
```
实跑输出：
```text
{ deleted: false, version: 3, text: 'ORIGINAL', local: 'ORIGINAL' }
```

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-docs.ts:99-105` pull 循环 `if (doc.deleted) continue`，不删除本地投影。
- 同文件 `70-97` 的 `localOwned` 扫描只按 path 比 `sha256`：Hub 删除后的 `sha256` 是空串哈希，与本地旧文本不等，于是 `PUT` 带旧文本与最新版本号（`If-Match`）推送；`HubStore.putDoc` 收到 `deleted` 未提供就写 `deleted = 0`（`hub-store.ts:455-463`）。
- 证据：上面的真 `HubStore` + 真 HTTP 服务器 + 真 `startHubDocsBridge` 实跑出现 `deleted:false / version:3 / text:'ORIGINAL'`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（持久化 / 迁移 / 事件契约）与 `#8`（并发写）。
- 同类排查：`hub-docs.ts` 的 pull 没有删除分支；本地文件删除也无上行删除（push 只会 `text`），因此任何一侧删除都无法传播。`sharedDocOwner` 仍允许同一 path 再次 `putDoc` 复活，Hub 无 tombstone 版本守卫。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：pull 对 `deleted` 记录写下 tombstone / 删除本地副本；push 前识别本地文件曾是 Hub 已删版本，禁止把同一内容自动重推（需要显式新写入/新版本才可复活），并明确删除的归属冲突协议。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（共享文档同步契约行为）。

## 已修判定
- Hub 文档 `deleted:true` 后，owner 节点不再用本地旧内容把它推回为 `deleted:0`；本地旧副本按协议清理；删除在双根同步后仍保持删除；
- 新增回归用例覆盖“真 HubStore + 真 bridge + 删除后多轮 sync”的红→绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 中 BUG-773 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 通过。
- 提交：commit cfe3eefdc006e3b94d4748e5c24aa4af4e031715
