---
status: 已修
severity: P2
opened: 2026-12-20
---

# BUG-796：`hub-docs` 拉取忽略 `writeTextInside` 的 false——本地目标不可写时 Hub 文档永不落盘且无错误

> 严重级别：P2（次要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`hub-docs.ts` 的 pull 循环 `for (const root of options.roots) writeTextInside(root, join(root, doc.path), text)` 丢弃了返回值。`writeTextInside`（`safe-file.ts:138-157`）在目标已有目录/符号链接/异路径时返回 `false`，但不抛；bridge 于是认为这轮成功，没有 `onError`、没有告警、下一轮仍然静默失败——Hub 上已存在且合法的共享文档在本地永远不可见（两个投影根都可能受影响）。实测在本地 `.dsh-company/deliverables/x/drafts/cfo.md` 占一个目录时，Hub 有同 path 的 CFO 文档，bridge 300ms 后 `errors:0` 且内容从未落盘。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-docs.ts:104`；返回值未检查）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
import { startHubDocsBridge } from './packages/company-pack/src/host/company-node/hub-docs.ts'
const dir = mkdtempSync(join(tmpdir(), 'r1-docs-dir-block-')); const ws = join(dir, 'ws')
const p = '.dsh-company/deliverables/x/drafts/cfo.md'
mkdirSync(join(ws, p), { recursive: true })
const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'co' })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok' }); store.registerSeat({ seat: 'cfo', nodeId: 'cfo', token: 'tok-cfo' })
store.putDoc({ seat: 'cfo', path: p, text: 'REMOTE', ifMatch: 0 })
const srv = await startHubServer({ store, adminToken: 'adm', port: 0 })
let errors = 0
const bridge = startHubDocsBridge({ seat: 'ceo', hubUrl: srv.url, token: 'tok', roots: [ws], pollMs: 60, onError: () => { errors += 1 } })
await new Promise(r => setTimeout(r, 300))
console.log({ errors })
await bridge.stop(); await srv.close(); store.close()
"
```
实跑输出：
```text
{ errors: 0 }
```

## 根因与证据
- `hub-docs.ts:104` 调用 `writeTextInside(...)` 不检查返回 boolean；`safe-file.ts:138-157` 对 `rel` 越界、已有非普通文件（目录/symlink）等返回 `false`，不抛。
- 对比 push 段对 `!response.ok` 会 throw（另一个根因见 BUG-789）；pull 段静默失败，桥的 onError 永远不触发。
- 证据：目标为目录时 300ms 内 `errors:0`，文档内容未落盘。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（持久化同步）＋ `#2`（错误传播）。
- 同类排查：pull 循环与 push 循环对失败面的处理不一致；`writeTextInside` 在别处（hub docs等）也常被忽略返回值，但本 2B/相邻面里这是共享文档（含 interface.md/signoff）不可见的路径。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：检查返回值并对失败 `onError`/状态上报；对本地路径冲突（目录/symlink）明确告警，不要静默成功；可考虑记录每文档 last-sync 状态。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（错误处理修复型）。

## 已修判定
- 目标路径不可写时 bridge 发出错误/告警而不是 `errors:0`；本地状态可看到失败原因，文档在冲突消除后能落盘；
- 新增目录占位 path 的 pull 回归用例。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 中 BUG-796 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 通过。
- 提交：commit cfe3eefdc006e3b94d4748e5c24aa4af4e031715
