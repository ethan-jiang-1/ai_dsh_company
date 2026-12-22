---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-964：hub-docs 本地删除将 unsafe（symlink / EACCES）误判为已删，向 Hub 推送墓碑抹除共享文档

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（6a7a1769）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagent 7a5f5294 — 盲审抓出 safe-file.ts 父目录 EACCES 折叠 missing 残留并修复复核；28/28 + safe-file + typecheck 绿
>
> **留痕**：commit 6a7a1769

## 症状
当 owner 根的已同步文件变成 symlink、目录或暂时不可读（`chmod 000`）时，bridge 向 Hub 发送 `PUT { deleted: true, text: "" }` 抹除全公司共享文档。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-hub-docs.ts
# 输出：C3 symlink treated as delete: [ { deleted: true, text: '' } ]
```

## 根因与证据
`hub-docs.ts:253` 判断 `.kind === "text"` 就 `continue`，把 `"missing"` 和 `"unsafe"` 一并当成“本地已删”。

## 失败类与同类排查
fail-open / 破坏性副作用（RE-31 Ch.07）。

## 修复方案与范围
改为严格判断 `readFileInsideState(...).kind !== "missing"` 即 `continue`（仅明确缺失才推墓碑）。

## 已修判定
文件替换为 symlink 或 `chmod 000` 时不发送 `PUT { deleted: true }`。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`、`packages/company-pack/src/host/fs/safe-file.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts tests/host/fs/safe-file.spec.ts` BUG-964 symlink/父目录 EACCES 被判缺失推墓碑
- 绿：改判 kind !== 'missing' 且 lstatSync 仅 ENOENT 映射 missing 后 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts tests/host/fs/safe-file.spec.ts` 绿
- 提交：commit 6a7a1769
