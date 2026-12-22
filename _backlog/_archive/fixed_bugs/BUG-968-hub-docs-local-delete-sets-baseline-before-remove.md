---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-968：hub-docs 本地删除在 removeProjection 前写入 deleted:true 且忽略失败，致墓碑复活

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（6a7a1769）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagent 7a5f5294 — 盲审抓出 safe-file.ts 父目录 EACCES 折叠 missing 残留并修复复核；28/28 + safe-file + typecheck 绿
>
> **留痕**：commit 6a7a1769

## 症状
双根下 owner 删文件推送墓碑后，若 `removeProjection(dutyRoot, doc.path)` 失败，基线已被写成 `deleted: true` 而旧文件仍在盘上；下一 tick 命中 `baseline.deleted === true` 误判为重建，将旧文件推回 Hub 复活墓碑。

## 运行面
host（``（L））

## 复现
```ts
// 源码定位：hub-docs.ts:269-273
// synced.set(`${root}\u0000${doc.path}`, { ..., deleted: true })
// removeProjection(root, doc.path)  // 未检查返回的 string | null 错误！
```

## 根因与证据
与 pull-delete 分支相反，BUG-869 本地删分支在 `removeProjection` 执行前即无条件推进 `deleted: true` 并丢弃返回值。

## 失败类与同类排查
部分写 / 副作用顺序错乱 / 墓碑复活。

## 修复方案与范围
仅当 `removeProjection(root, doc.path) === null` 时将该根基线更新为 `deleted: true`；失败则报 `onError` 下轮重试。

## 已修判定
`removeProjection` 失败时不推进该根 `deleted: true`，且下轮不将残留投影推回 Hub。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts` BUG-968 先将基线置 deleted:true 再删投影
- 绿：改为 removeProjection 成功后才置 deleted:true 并加 blockedPull 后 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts` 绿
- 提交：commit 6a7a1769
