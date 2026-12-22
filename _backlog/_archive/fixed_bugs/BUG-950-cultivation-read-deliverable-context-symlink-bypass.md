---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-950：readDeliverableContext 裸用 readFileSync 读 catalog.json，symlink 可读仓外 JSON

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（788941a1）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation 152 passed 与 typecheck 绿
>
> **留痕**：commit 788941a1

## 症状
当 `.dsh-company/catalog.json`（或父目录）是指向仓外的 symlink 时，`/cultivation correct --context=...` 会读取仓外 JSON 内容并写入培养记录 `excerpt`。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch7.ts
# 输出：A4 readDeliverableContext symlink leak: { context: { kind: 'deliverable', ..., title: 's', excerpt: 'LEAKED_SECRET' } }
```

## 根因与证据
`cultivation-context-read.ts:153` 直接调用 `readFileSync(join(companyRoot, RUN_BUNDLE_PATHS.catalog), "utf8")`，绕过了 `readCompanyText` / `plainFileProblem` 驻留与 symlink 校验。

## 失败类与同类排查
ParseGap / workspace-fence symlink 绕过。同类：`migrateLegacyMethodLayers` 亦存在 `<profile.name>` 与冲突 `dest` symlink 缺口（`cultivation-storage.ts:190-225`）。

## 修复方案与范围
改用 `readCompanyText` / `readFileInsideState` 读取 catalog，拒绝 symlink 与越界路径。

## 已修判定
symlink 指向仓外的 catalog.json 被拒绝读取，不返回 `excerpt`。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-context-read.ts`
- 红：修复前 `pnpm exec vitest run tests/host/cultivation/cultivation-context.spec.ts` BUG-950 symlink catalog 泄漏内容
- 绿：改走 readFileInsideState 后 `pnpm exec vitest run tests/host/cultivation/cultivation-context.spec.ts` 绿
- 提交：commit 788941a1
