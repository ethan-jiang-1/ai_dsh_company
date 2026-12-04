---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-457：生产账本 `presented-domain.ts` 与 `mergePresented` 丢失 `dirVeto`、`dirSlugs` 及自定义 `meta.md` `slug:`

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit 96a1a2b1

## 症状

尽管 `presented-ledger.ts` 的 `presentedOf` 与 `setPresentedAudit` 已实现 `dirVeto`（防止人工否决 `presented=false` 在归档搬迁后被旧 `slug: true` 翻案，`BUG-383`）与 `dirSlugs`（防止自定义 `meta.md` `slug:` 与目录名混淆，`BUG-357`），但在真实宿主生产路径中：
1. `/deliverables audit ... false` 执行时若走 `presented-domain.ts` 的 `auditLedger`，会跳过 `setPresentedAudit`、忽略 `meta.md` 自定义 `slug:` 且完全不写 `dirVeto`/`dirSlugs`；
2. `presented-domain.ts` 的 `ledgerRecordSchema` 与 `stateFromRecord` 每次读库都会丢掉 `dirVeto` 和 `dirSlugs`；
3. 下一次会话触发 `present` 调 `mergePresented` 时，返回值 `{ schema: 1, updatedAt, paths, slugs }` 会直接覆盖擦除已有的 `dirVeto` 与 `dirSlugs`。

## 运行面

`host`（`packages/company-pack/src/host/ledger/presented-domain.ts`、`packages/company-pack/src/host/ledger/presented-ledger.ts`）。

## 复现

```sh
git grep -n "dirVeto\|dirSlugs" packages/company-pack/src/host/ledger/
```

1. 核对 `packages/company-pack/src/host/ledger/presented-domain.ts:41-47`：`ledgerRecordSchema` 只定义 `workspace / schema / updatedAt / paths / slugs`，缺少 `dirVeto` 与 `dirSlugs`。
2. 核对 `presented-domain.ts:93-102`：`stateFromRecord` 只返回 `{ schema: 1, updatedAt, paths, slugs }`。
3. 核对 `presented-domain.ts:284-290`：`auditLedger` 直接构造 `{ paths, slugs }`，既未读 `meta.md` 自定义 `slug:`，也未写入 `dirVeto`/`dirSlugs`。
4. 核对 `packages/company-pack/src/host/ledger/presented-ledger.ts:110-111`：`mergePresented` 返回 `{ schema: 1, updatedAt: now.toISOString(), paths, slugs }`，未透传保留 `ledger.dirSlugs` 与 `ledger.dirVeto`。

## 根因与证据

从文件存储 `presented.json` 迁移到 Storage Domain（`presented-domain.ts`）以及维护 `mergePresented` 时，仅拷贝了 `paths`/`slugs` 两个基础表，遗漏了后续在 `presented-ledger.ts` 新增的 `dirVeto` 与 `dirSlugs` 契约字段，且 `auditLedger` 重复了一套简陋的路径/slug 逻辑。

## 失败类与同类排查

- 失败类：**生产实现与域工具契约分裂 / 字段落盘持久化丢失**。
- 同类排查：`catalog.ts` 通过 `presentedOf` 消费 `dirVeto`/`dirSlugs`，而源头生产读写（`presented-domain.ts` + `mergePresented`）将其剥除，导致相关测试只在直接测 `presented-ledger.ts` 文件存储时通过、真实宿主路径失效。

## 修复方案与范围

- `presented-domain.ts` 的 `ledgerRecordSchema` / `stateFromRecord` 增加并保留 `dirSlugs` 与 `dirVeto`；
- `auditLedger` 复用 `presented-ledger.ts` 的规范合并/审计更新逻辑（支持 `meta.md` `slug:`、`dirVeto`、`dirSlugs`）；
- `mergePresented` 保留既有 `dirSlugs` 与 `dirVeto`（并在观测写入时同步 `dirSlugs`）。
- 零改 `vendor/dsh/`。

## 已修判定

- 在 Storage Domain 生产链路下对含自定义 `meta.md` `slug:` 的成品执行 `/deliverables audit <path> false`、归档搬迁后再由另外会话触发 `present` + `regenerateCatalog`，`dirVeto` 与 `dirSlugs` 完整保留且该成品 `presented` 仍严格保持 `false`。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-domain.ts`、`packages/company-pack/src/host/ledger/presented-ledger.ts`
- 红：`presented-domain` schema/读出丢弃 `dirSlugs`/`dirVeto` 且 `auditLedger`/`mergePresented` 不读写或覆盖 `dirVeto`/`dirSlugs`，运行 `npx vitest run tests/host/ledger/presented-domain.spec.ts` 中 `BUG-457` 用例红
- 绿：补全 `ledgerRecordSchema`/`stateFromRecord`、`auditLedger` 复用 `applyAuditToLedger` 且 `mergePresented` 保留/同步 `dirSlugs` 与 `dirVeto`，同一命令 `npx vitest run tests/host/ledger/presented-domain.spec.ts` 全绿
- 提交：commit 96a1a2b1
