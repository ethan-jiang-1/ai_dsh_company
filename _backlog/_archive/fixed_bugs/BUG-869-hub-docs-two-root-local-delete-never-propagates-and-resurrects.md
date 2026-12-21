---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-869：hub-docs 双根（owner + duty）下 owner 本地删除被另一根残留挡住——tombstone 不发、下一秒被拉回复活

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 4ca941050549c5915179b3d2f60ea7154a2b504e

## 症状
`duty-host.ts:254` 生产默认给 `startHubDocsBridge` 传 `roots = [ownerWorkspace, dutyWorkspace]` 两个根。owner 在 owner 盘删掉已同步的共享文档后，duty 盘投影仍有该文件 → `hub-docs.ts:244` 的 `hasLocal = options.roots.some(...)` 为 true → 本地删除 tombstone 永不发出（:245-247 `continue`）；随后 pull 循环把 Hub 旧版写回 owner 盘。结果是 owner **无法删除共享文档**（删了立刻复活）。上一轮 BUG-841 的本地删除修复只在单根 spec 下成立。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-docs.ts`、`duty-host.ts` 的双根调用）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
import { startHubDocsBridge } from './packages/company-pack/src/host/company-node/hub-docs.ts'
const d = mkdtempSync(join(tmpdir(), 'hub-2root-'))
const ownerRoot = join(d, 'owner'); const dutyRoot = join(d, 'duty')
const path = '.dsh-company/deliverables/x/final.md'
const store = new HubStore({ dbPath: join(d, 'hub.sqlite'), companyId: 'co' })
const server = await startHubServer({ store, adminToken: 'admin', port: 0 })
store.registerSeat({ seat: 'ceo', nodeId: 'n', token: 'ceo-token', seatEpoch: 1 })
store.putDoc({ seat: 'ceo', path, text: 'V1', ifMatch: 0 })
mkdirSync(dirname(join(ownerRoot, path)), { recursive: true }); writeFileSync(join(ownerRoot, path), 'V1')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const bridge = startHubDocsBridge({ seat: 'ceo', hubUrl: server.url, token: 'ceo-token', roots: [ownerRoot, dutyRoot], pollMs: 20 })
await sleep(300)
rmSync(join(ownerRoot, path))
await sleep(400)
console.log({ ownerExists: existsSync(join(ownerRoot, path)), dutyExists: existsSync(join(dutyRoot, path)), hubDeleted: store.getDoc(path)?.deleted, hubVersion: store.getDoc(path)?.version, ownerText: existsSync(join(ownerRoot, path)) ? readFileSync(join(ownerRoot, path), 'utf8') : null })
await bridge.stop(); await server.close(); store.close(); rmSync(d, { recursive: true, force: true })
EOF
```
实跑输出：
```text
{ ownerExists: true, dutyExists: true, hubDeleted: false, hubVersion: 1, ownerText: 'V1' }
```

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-docs.ts:244-247`：`const hasLocal = options.roots.some(root => readFileInsideState(root, join(root, doc.path)).kind === 'text')`；任意一根还有文件就 `continue`，tombstone 永不发。同段的 `baseline = options.roots.map(...).find(item => item !== undefined)`（:246）也只看第一个有基线的根。
- `packages/company-pack/src/host/company-node/duty-host.ts:254`（`const roots = [options.ownerWorkspace, dutyWorkspace].filter(root => root !== '')`）→ 双根是生产默认，不是边界。
- 之后 `hub-docs.ts:298-342` 的 pull 看到 owner 根缺失即拉回 `doc.text` → 覆写回删掉的路径（复活）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（纯逻辑 / 编解码 / 数据变换）与 `#6`（会话 / 持久化 / 迁移）。
- 同类排查：所有「全根都缺才算删」的语义（同文件 `hasLocal` 与 baseline `.find()`）；`BUG-841`（单根本地删除复活）与 `BUG-811`（双根 mtime 抢写）都未覆盖双根 `some` 的这半边。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：本地删除判定改为「**每个**根都无该文件才算本地删除」（或只按 owner 根判删除，duty 根只作投影），并给双根 + 本地删除补 spec；baseline 也按根逐一对齐。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（共享文档无法删除 / 删除后复活的数据破坏）。

## 已修判定
- 上述双根复现中 owner 删除后 `hub.deleted === true`、owner 根与 duty 根都不再出现该文件；单根行为不回归；
- 双根 + 删除 + 重建同名文件的 tombstone 竞态仍按原规则处理。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`、`tests/host/company-node/hub-docs.spec.ts`
- 红：修复前 `pnpm test tests/host/company-node/hub-docs.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 通过（绿）。
- 提交：commit 4ca941050549c5915179b3d2f60ea7154a2b504e
