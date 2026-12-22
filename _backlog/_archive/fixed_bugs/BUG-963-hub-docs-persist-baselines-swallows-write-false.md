---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-963：hub-docs persistSyncedBaselines 吞掉 writeTextInside===false 并永久锁死 lastSerialized

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（6a7a1769）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagent 7a5f5294 — 盲审抓出 safe-file.ts 父目录 EACCES 折叠 missing 残留并修复复核；28/28 + safe-file + typecheck 绿
>
> **留痕**：commit 6a7a1769

## 症状
当 `.dsh-company/collaboration-docs-sync.json` 写失败（只读/write-gate 暂停/symlink/磁盘满）时，失败被静默吞掉，但 `lastSerialized` 已前进，后续 tick 永不重试，重启后破坏 BUG-869/870 基线判断。

## 运行面
host（``（L））

## 复现
```ts
// 源码定位：hub-docs.ts:77-85,99-104
// writeTextInside(root, join(root, SYNC_STATE_REL), ...) 返回值未接收
// if (serialized !== lastSerialized) { persistSyncedBaselines(...); lastSerialized = serialized }
```

## 根因与证据
忽略 `writeTextInside` 布尔返回值且无条件推进内存态 `lastSerialized`、不调用 `onError`。第四轮候选复核确认。

## 失败类与同类排查
side-effect loophole / 游标基线未落盘。

## 修复方案与范围
仅当全部根写入成功才推进 `lastSerialized`（或按根追踪持久化状态），失败时经 `onError` 上报以便下一 tick 重试。

## 已修判定
单根写入失败后不推进该根 `lastSerialized` 并回调 `onError`，恢复后下一 tick 成功落盘。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts` BUG-963 基线写失败静默推进 lastSerialized
- 绿：检查 writeTextInside 返回值并在失败时上报重试后 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts` 绿
- 提交：commit 6a7a1769
