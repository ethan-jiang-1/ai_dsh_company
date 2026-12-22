---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-966：hub-docs 无基线墓碑判定混用本机 mtimeMs 与 Hub updatedAt+5s，时钟偏移致墓碑复活或误删

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（6a7a1769）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagent 7a5f5294 — 盲审抓出 safe-file.ts 父目录 EACCES 折叠 missing 残留并修复复核；28/28 + safe-file + typecheck 绿
>
> **留痕**：commit 6a7a1769

## 症状
缺少本地基线时（新节点/基线损坏/BUG-963），若本机时钟比 Hub 快 >5s，旧本地残留文件会被误判为“删除后重建”并 `PUT` 回 Hub 复活已删文档；反之快慢颠倒会误删刚重建的新文件。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-hub-docs.ts
# 输出：C5 tombstone clock skew resurrection: [ { text: 'STALE_LOCAL' } ]
```

## 根因与证据
直接比较两套无关时钟（本地文件系统 `mtimeMs` 与服务端 `hub.updatedAt`）加固定 `5000ms` 容差。第四轮候选复核确认。

## 失败类与同类排查
分布式时钟偏移不变量破损。

## 修复方案与范围
无基线遇墓碑时不凭跨机时钟直接复活或删除，须显式冲突隔离或要求重新确认重建意图。

## 已修判定
无基线且存在墓碑时，陈旧本地文件不会仅因 `mtimeMs > updatedAt + 5000` 自动复活墓碑。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts` BUG-966 无基线按 mtimeMs > updatedAt+5000 复活墓碑
- 绿：移除跨机时钟比较并保守隔离未基线墓碑冲突后 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts` 绿
- 提交：commit 6a7a1769
