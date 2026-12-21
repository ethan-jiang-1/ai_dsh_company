---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-840：`hub-docs.ts` 的 `doc.deleted` 分支置于 `ownerSeat`/`sharedDocOwner` 守卫之前，可删除工作区内任意文件

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`startHubDocsBridge` 拉取 `GET /docs` 时，`if (doc.deleted)` 分支在 `doc.ownerSeat === 'host'` 与 `sharedDocOwner(doc.path) === undefined` 客户端纵深防御守卫**之前**执行并 `continue`。只要 Hub 返回一条 `deleted: true` 的墓碑条目（如 `path: '.dsh-company/bundle.json'`、`.dsh-company/kb/company.md` 或任意用户源码/文件 `important-user-file.txt`），`removeProjection` 就会在 `ownerWorkspace` 和 `dutyWorkspace` 全部根目录下执行物理删除。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-docs.ts`）。

## 复现
用返回墓碑 `{ path: 'important-user-file.txt', ownerSeat: 'host', deleted: true, version: 1 }` 的 mock Hub 运行一次 `startHubDocsBridge` tick：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { startHubDocsBridge } from './packages/company-pack/src/host/company-node/hub-docs.ts'
const ws = mkdtempSync(join(tmpdir(), 'hub-del-'))
const victim = join(ws, 'important-user-file.txt')
writeFileSync(victim, 'keep me')
// mock fetchImpl: GET /docs 返回 [{ path: 'important-user-file.txt', ownerSeat: 'host', sha256: '', version: 1, updatedAt: 1, deleted: true, scope: 'company' }]
// 跑一轮 syncOnce 后检查 existsSync(victim)
EOF
```
实跑结果：墓碑 `{ path: 'important-user-file.txt', ownerSeat: 'host', deleted: true, version: 1 }` 执行后，`existsSync(victim)` = `false`（工作区内非共享、host 所有的文件被直接删除）。

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-docs.ts:176-201`：
  - 第 178 行 `if (doc.deleted)` 直接对 `options.roots` 全量调用 `removeProjection(root, doc.path)` 并 `continue`；
  - 第 199-200 行 `if (doc.ownerSeat === 'host') continue` 与 `if (sharedDocOwner(doc.path) === undefined) continue` 位于墓碑分支之后，对 `doc.deleted === true` 完全失效（仅 `removeTextInside` 拦了越出 `root` 的路径逃逸）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（多节点同步协议 / 客户端纵深防御）与 `#8`（文件系统删除越界）。
- 同类排查：未在 `BUG-797..831` 中覆盖；同期 `hub-docs.ts` 其他三重数据破坏见 `BUG-841`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：将 `doc.ownerSeat === 'host'` 与 `sharedDocOwner(doc.path) === undefined` 守卫上提至 `if (doc.deleted)` 之前（并核验 `doc.ownerSeat` 与 `sharedDocOwner(doc.path)` 一致），任何非白名单或 host 所有路径的墓碑一律拒删并记录告警。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（恶意或异常 Hub 墓碑可删除双盘内任意文件）。

## 已修判定
- Hub 下发 `ownerSeat: 'host'` 或 `sharedDocOwner(path) === undefined` 的 `deleted: true` 墓碑时，`ownerWorkspace` 与 `dutyWorkspace` 下对应文件均完整保留；
- 白名单共享投影的合法墓碑删除流程不回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/company-node/hub-docs.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
