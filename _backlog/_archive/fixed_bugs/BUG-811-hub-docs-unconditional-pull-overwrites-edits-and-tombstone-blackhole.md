---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-811：`hub-docs` 无条件 pull 竞态覆盖 owner 并发编辑，且 tombstone 永久吞掉重建文档

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
`hub-docs.ts` 双根共享文档同步存在两处静默丢数缺陷：
1. **TOCTOU pull 覆盖 owner 并发编辑**：每 1s 轮询对 Hub 上所有文档（含自身未变动文档）无条件逐个 `GET /docs/<path>` 并调用非原子 `writeTextInside`（`writeFileSync` 截断重写）。若 owner 在 `push` 比对完成到 `GET` 返回的异步窗口内写入新内容 `"V2"`，随后返回的旧 `"V1"` 会直接覆写销毁 `"V2"`；且每秒非原子重写会对并发读者暴露 0 字节/半截文件；
2. **tombstone 永久黑洞**：某文档在 Hub 被删（`deleted: true`, v2）后，若 owner 之后合法重新创建同名文档（如重签 `signoffs/cfo.md` 或重生成 `kb/cfo/interface.md`），push 永远跳过 `hub?.deleted === true`，pull 在 1s 内无条件 `unlinkSync` 删掉新建本地文件，永久无法重建（尽管 `HubStore.putDoc` 支持 v2 deleted -> v3 recreated）。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-docs.ts` 与 `safe-file.ts`）。

## 复现
HEAD `79963262` 动态实跑（真实 `HubStore` + 真实 `startHubServer` + 真实 `startHubDocsBridge`，`fetch` 注入延迟模拟并发写入）：
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
import { startHubDocsBridge } from './packages/company-pack/src/host/company-node/hub-docs.ts'
// 场景 A：Hub v2 deleted:true 后 owner 重建本地文件 -> bridge 1s 内 unlinkSync 销毁
// 场景 B：push 比对完成进入 GET /docs/<path> 期间 owner 写入 V2 -> pull 返回 V1 覆盖回 V1
"
```
本轮实跑已验证输出（完整脚本于临时目录运行后清理）：
```text
POC-5B tombstone destroys recreated owner doc: { fileStillExists: false, hubDeleted: true }
POC-5A TOCTOU pull overwrites concurrent owner edit: { contentAfterPoll: 'V1-OLD' }
```

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-docs.ts:87-104`：push 循环跳过 `hub?.deleted === true`（永不推送重建），且 `hub.sha256 === localSha` 时未加入 `blockedPull`。
- `packages/company-pack/src/host/company-node/hub-docs.ts:138-168`：pull 循环对每个文档（包括自身拥有的文档与未变文档）每轮都拉取并用 `writeTextInside` 无条件覆盖；对 `doc.deleted` 直接 `removeProjection`（`unlinkSync`），无本地版本/墓碑基线比对。
- `packages/company-pack/src/host/fs/safe-file.ts:139-158`：`writeTextInside` 直接 `writeFileSync`，非原子临时文件+rename。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（共享文档同步契约）与 `#8`（并发读写竞争）。
- 同类排查：现有 `tests/host/company-node/hub-docs.spec.ts` 从未在 async pull 期间并发写本地文件，也未测删除墓碑后重建文档；另见 [BUG-818](BUG-818-hub-docs-put-response-envelope-unwrapped-breaks-every-push.md)（同文件 `PUT /docs` 响应解包 bug）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：记录已同步的本地 `(path, version, sha256, deleted)` 基线：① pull 写入前比对目标磁盘当前内容哈希是否仍等于轮询前快照（不等即跳过并留待下轮 push）；② 对未变化且已匹配的自身文档跳过重复下载与重写；③ 落盘改原子写入（写同目录临时文件再 `rename`）；④ 区分“删除前遗留旧副本（需清理）”与“清理后 owner 新建内容（允许带 `ifMatch` 升版本重建）”。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（静默销毁交付物、签核文件与名片卡）。

## 已修判定
- owner 在 async pull 窗口内写入 `V2` 后，轮询不得把文件覆写回 `V1`；
- 已同步删除后的路径由 owner 重新创建新内容后，bridge 推送为 Hub `deleted: false` 新版本且本地新文件保留；补齐两项真实 HTTP 回归测试。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 对应 BUG 回归断言为红（旧实现无哈希基线复检、tombstone 清理后阻塞 owner 重建，且双根 TOCTOU 下 dutyWs 新 mtimeMs 投影反覆盖 ownerWs。）。
- 绿：修复后同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 通过（按 (root, path) 独立记录 pre-GET 基线 SHA，已同步投影不压过未同步编辑，tombstone 同步后允许重建。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
