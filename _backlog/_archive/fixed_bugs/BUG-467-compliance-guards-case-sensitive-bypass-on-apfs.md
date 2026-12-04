---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-467：`compliance-guards` 路径与文件名校验大小写敏感，在 macOS APFS 上可用 `FINAL.md`/`Drafts/MRD.md` 绕过闸门覆写实件

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit 96a1a2b1

## 症状

确定性合规围栏 `compliance-guards.ts` 旨在阻断非 CEO 改写交付终稿 `final.md`、跨角色代笔功能草稿（如 `drafts/mrd.md`、`drafts/prd.md`）以及缺上游 MRD 时抢写 PRD。但在大小写不敏感文件系统（macOS APFS——本仓库当前唯一认证开发平台——及 Windows NTFS）上，代理只需将路径写成：
- `.dsh-company/deliverables/<slug>/FINAL.md` 或 `Final.md`；
- `.dsh-company/deliverables/<slug>/Drafts/MRD.md` 或 `drafts/PRD.md`；
即可 100% 绕过 `write`/`edit` 合规守卫并直接覆盖盘上真实的 `final.md` / `drafts/mrd.md` / `drafts/prd.md`。

## 运行面

`host`（`packages/company-pack/src/host/delegation/compliance-guards.ts`、`src/host/commands/prd-gate.ts` 同型路径）。

## 复现

```sh
git grep -n -C 8 "parseDeliverableTarget" packages/company-pack/src/host/delegation/compliance-guards.ts
```

1. 核对 `packages/company-pack/src/host/delegation/compliance-guards.ts:119-138`：第 130 行使用大小写敏感 `norm.indexOf('.dsh-company/deliverables/')`，第 136 行使用 `parts[1] === 'final.md'`，第 137 行使用 `parts[1] === 'drafts'`，第 194 行按原串索引 `DRAFT_OWNER_BY_FILE[target.draftFile]`，第 202 行判断 `target.draftFile === 'prd.md'`。
2. 对比客户端 `packages/company-pack/src/client/ux/contextual-actions.tsx:16` 与 `deliverables-focus-store.ts:21` 均已加 `/i` 标志处理大小写；`compliance-guards.ts`（以及 `prd-gate.ts:84-85, 98, 151`）均未小写归一化目录/文件名段。

## 根因与证据

安全围栏默认 POSIX 大小写严格区分，未针对默认 macOS APFS 大小写不敏感（大小写折叠指向同一 inode）做小写比对，导致守卫语义被大小写变体绕过。

## 失败类与同类排查

- 失败类：**安全边界路径规范化缺失（大小写变体绕过）**。
- 同类排查：`prd-gate.ts:84-98, 151` 对 `.dsh-company`/`deliverables` 同样大小写敏感（present `.../FINAL.md` 可绕过 `/prd` 闸门）。

## 修复方案与范围

- `parseDeliverableTarget`（以及 `prd-gate.ts` 路径识别）将 `.dsh-company`、`deliverables`、`drafts`、`final.md` 与 `DRAFT_OWNER_BY_FILE` / `prd.md` 匹配段统一转小写比较，防止任何大小写变体漏出围栏。
- 零改 `vendor/dsh/`。

## 已修判定

- 非 CEO 写入 `.dsh-company/deliverables/m1/FINAL.md`、`Drafts/mrd.md`、`drafts/PRD.md`（在无 `mrd.md` 时）全部被 `evaluateCompanyComplianceGuard` 精确拦截；对应 `prd-gate` 同步覆盖，单测红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`、`packages/company-pack/src/host/commands/prd-gate.ts`
- 红：`parseDeliverableTarget` 与 `inspectDeliverablePath` 对 `.dsh-company`/`deliverables`/`drafts`/`final.md` 大小写敏感，运行 `npx vitest run tests/host/delegation/compliance-guards.spec.ts tests/host/commands/prd-gate.spec.ts` 中 `BUG-467` 用例红
- 绿：匹配段统一小写比对并保留 `prd-gate` 未归约 `relInsideCompany`（`c2b6ce6a`），同一命令 `npx vitest run tests/host/delegation/compliance-guards.spec.ts tests/host/commands/prd-gate.spec.ts` 全绿
- 提交：commit 96a1a2b1
