---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-967：hub-docs getHubDocText 丢弃拉取到的 version 与 sha256，写出与文件内容失配的基线

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（6a7a1769）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagent 7a5f5294 — 盲审抓出 safe-file.ts 父目录 EACCES 折叠 missing 残留并修复复核；28/28 + safe-file + typecheck 绿
>
> **留痕**：commit 6a7a1769

## 症状
`GET /docs` 与 `GET /docs/:path` 之间若 Hub 更新为 `V2`，盘上写入的是 `V2` 字节，基线却记录 `version: 1, sha256: sha(V1)`，破坏后续本地删除与陈旧覆盖判断。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-hub-docs.ts
# 输出：C6 mismatched baseline: { file: 'V2', shaV1: 'dae9...', shaV2: '47cf...', baseline: { version: 1, sha256: 'dae9...', deleted: false } }
```

## 根因与证据
`getHubDocText` 解包后只返回 `doc.text`，丢弃了本次 GET 响应里的 `doc.version` 和 `doc.sha256`。

## 失败类与同类排查
Lossy Projection / TOCTOU 基线漂移。

## 修复方案与范围
让 `getHubDocText` 返回 `{ version, sha256, text }`，并以实际落盘内容对应的元数据写 `synced`。

## 已修判定
list=v1、get=v2 时，基线记录的 `version` 与 `sha256` 与落盘 `V2` 一致。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts` BUG-967 getHubDocText 丢弃实际 version/sha256
- 绿：改 getHubDocWithText 返回完整元数据写入基线与 liveSha 复检后 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts` 绿
- 提交：commit 6a7a1769
