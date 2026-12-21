---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-841：`hub-docs.ts` 同步状态机三重数据破坏——二次拉取窗口覆写编辑、重启删重建文档、本地删除复活

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`BUG-811` 仅修补了 `await getHubDocText` 窗口内的并发编辑且只靠进程内内存 `Map`（`synced`），留下三重静默数据破坏：
1. **覆写本地新编辑**：在推送循环或第二次 `await listHubDocs`（第 176 行）异步窗口内保存的新编辑 `v2` 会被第 206 行当作 `pullBaselines` 记录，随即 `liveSha !== baselineSha` 为 `false`，被陈旧 `v1` 覆写回退；
2. **重启删除重建文档**：`synced` 仅存内存，节点重启后若 Hub 头部仍为 `deleted: true` 墓碑，owner 新创建的同路径文档因 `tombstoneSynced === false` 既不推送也不入 `blockedPull`，在拉取阶段被 `removeProjection` 物理删除；
3. **本地删除 1s 后复活**：在 owner 本地 `rmSync` 删除已同步文档后，下一轮 tick（1s 后）拉取阶段从 Hub 把旧 `v1` 内容重新写回磁盘；同时 `listPlainTextFilesInside` 每秒无过滤同步 `readFileSync` `.dsh-company/**` 全树（含大附件/PDF/日志），存在事件循环阻塞与 OOM 风险。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-docs.ts`、`packages/company-pack/src/host/fs/safe-file.ts`）。

## 复现
使用 mock Hub 与临时 `ownerRoot` 依次跑三组 `startHubDocsBridge` 场景（`node --import tsx/esm --input-type=module`）：
```sh
node --import tsx/esm --input-type=module <<'EOF'
// 场景 1：mock fetchImpl 在第二次 GET /docs 解析前写入 'v2-owner-local-edit' -> 1 tick 后读盘被覆写回 'v1'
// 场景 2：Hub 保持 v2 (deleted: true)，重启 bridge 前写入新本地文件 -> 1 tick 后 existsSync 为 false
// 场景 3：Hub 与本地已同步 v1，本地 rmSync 后等 1 tick -> v1 内容被重新写回磁盘
EOF
```
实跑结果：
1. 第二次 `listHubDocs` 期间本地编辑 `v2-owner-local-edit` → 被回退为 `v1`；
2. 带 Hub 墓碑 `v2 (deleted: true)` 重启并新建本地文件 → `file survived?: false`；
3. 本地 `rmSync` 后 → `resurrected on disk?: true v1 content`。

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-docs.ts:58`：`const synced = new Map<string, SyncedDocBaseline>()` 仅在内存维护，重启丢失。
- `packages/company-pack/src/host/company-node/hub-docs.ts:86-125`：初始扫描与推送循环未将“相对 `synced` 已脏的本地文件”加入 `blockedPull`；第 109-115 行在 `tombstoneSynced === false` 时仅 `continue`，未拦截后续 `removeProjection`。
- `packages/company-pack/src/host/company-node/hub-docs.ts:176-236`：第 204-216 行直接以第 206 行读到的新编辑作为 `pullBaselines`，漏判 `currentSha !== synced.get(key)?.sha256`；第 226 行 `liveSha !== baselineSha` 放行回写陈旧 `v1`。
- `packages/company-pack/src/host/fs/safe-file.ts:178-198`：`listPlainTextFilesInside` 在 `hub-docs.ts:88` 过滤 `sharedDocOwner` 前同步 `readFileSync` `.dsh-company/**` 全树文件。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（多节点文档同步状态机与持久化基线）与 `#11`（周期扫描性能预算）。
- 同类排查：`BUG-811` 仅覆盖了 `getHubDocText` 单一窗口且未持久化 `synced`；墓碑守卫顺序漏洞另立 `BUG-840`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：持久化 `synced` 基线到公司盘状态文件；在 pull 决策前检查本地是否相对 `synced` 发生本地修改或本地删除（脏/删除态绝不被远端陈旧版本覆写或复活，而应推进推送/墓碑或显式冲突保留）；为 `listPlainTextFilesInside` 或 `hub-docs` 增加路径过滤前置与异步/分批读取，避免全树同步读取非共享大文件。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（静默覆写、删除重建文档、复活已删文档，绕过 `BUG-811`）。

## 已修判定
- 二次 `listHubDocs` 与 `PUT` 并发窗口内的本地编辑不被陈旧版本回退；
- 携带 Hub 墓碑重启后新建的同路径 owned 文档不被删除且能正常推送；
- owner 本地删除已同步文档后不会被下一轮 pull 复活；
- 仅按白名单路径读取文件内容，不扫描大附件。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/company-node/hub-docs.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
