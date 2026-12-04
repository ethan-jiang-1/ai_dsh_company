---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-474：`ensureSecondaryWorkspaceCatalog` 次盘补建目录时读旧工作区路径而非 v3 `presentedDomain` 账本，清空已有呈递标记

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 7de4815d

## 症状

当非启动次工作区 `W2` 此前已在 `<DSH_HOME>` 的 v3 审计账本（`company_run_bundle_ledger` 或 `<DSH_HOME>/company/ledger/<hash>.json`）留有 `presented` 审计记录、而 `W2/.dsh-company/kb/deliverables-index.json` 尚缺失（如首次跨盘加载或索引被清理重生成）时：
宿主 `syncSecondaryCompanyWorkspace(W2)` 调用 `ensureSecondaryWorkspaceCatalog` 不传 `presented` 参数，`regenerateCatalog` 会退回读取已废弃的盘内 `.dsh-company/kb/deliverables-presented.json`，找不到后使用 `emptyPresentedLedger()` 重建 `W2` 索引，导致 `W2` 全部已交付成品瞬间丢失 `presented: true/false` 状态。

## 运行面

`host`（`packages/company-pack/src/host/ledger/catalog.ts`、`packages/company-pack/src/index.ts`）。

## 复现

```sh
git grep -n -C 6 "ensureSecondaryWorkspaceCatalog" packages/company-pack/src/
```

1. 核对 `packages/company-pack/src/index.ts:246`：`syncSecondaryCompanyWorkspace` 调用 `ensureSecondaryWorkspaceCatalog(ctx.logger, cwd, workspace)`，未接入 `ledgerForWorkspace(cwd)`（v3 home domain/file opener）。
2. 核对 `packages/company-pack/src/host/ledger/catalog.ts:164-171, 227-243`：`ensureSecondaryWorkspaceCatalog` 调用不带第二个参数的 `regenerateCatalog(normalized)`，从而触发第 169-170 行去读已废弃的 workspace 内文件账本，读不到即落入 `emptyPresentedLedger()`。

## 根因与证据

`BUG-444` 补全次盘 catalog 时直接无参复用 `regenerateCatalog(normalized)`，没有与 `BUG-466` 在 `index.ts` 新增的 `ledgerForWorkspace(targetWorkspace)` 打通读 `<DSH_HOME>` v3 账本。

## 失败类与同类排查

- 失败类：**次盘修复未接入 v3 home 权威源、静默回退空账本**。
- 同类排查：`initializeCatalog`（`index.ts:440-455`）主盘启动与 `session/event`（`index.ts:312-318`）均已通过 `ledgerForWorkspace` 取真账本；唯 `ensureSecondaryWorkspaceCatalog` 绕开。

## 修复方案与范围

- 让 `syncSecondaryCompanyWorkspace` / `ensureSecondaryWorkspaceCatalog` 通过 `ledgerForWorkspace(cwd)` 读取对应次工作区的 v3 `PresentedLedger` 后再执行 `regenerateCatalog(cwd, ledger)`（或先 `ensureLedger`）。
- 零改 `vendor/dsh/`。

## 已修判定

- 次工作区 `W2` 在 `<DSH_HOME>` 已有 v3 `presented` 账本记录但 `W2/.dsh-company/kb/deliverables-index.json` 缺失时，补建生成的 `deliverables-index.json` 完整保留原来的 `presented: true/false` 状态。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/catalog.ts`、`packages/company-pack/src/index.ts`
- 红：次工作区回填 `deliverables-catalog` 仍读已废弃盘内旧文件而清零 `presented`；运行 `npx vitest run tests/host/index/host-loader-composition.spec.ts` 中 `BUG-474` 相关断言红
- 绿：接入 `ledgerForWorkspace` 与 v3 `ensureLedger` 生成次盘目录；同一命令 `npx vitest run tests/host/index/host-loader-composition.spec.ts` 全绿
- 提交：commit 7de4815d
