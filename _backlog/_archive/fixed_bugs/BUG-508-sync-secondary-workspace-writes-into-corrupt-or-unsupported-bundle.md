---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-508：`syncSecondaryCompanyWorkspace` 在次工作区 `bundle.json` 为 `corrupt` 或高版本 `unsupported` 时仍执行回填与写入

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 7de4815d

## 症状

当主工作区的 `bundle.json` 损坏（`corrupt`）或属于更高版本 pack（`unsupported`，如 schema v99）时，`runtime-guard.ts` 会保护性地触发 `dataBlocked` 并拒绝改写公司盘；但对于通过会话或工作区注册表进入的次工作区，[index.ts:233-260](../../../packages/company-pack/src/index.ts#L233-L260) 的 `syncSecondaryCompanyWorkspace` 从未检查 `readBundleManifestState(cwd, currentPackMetadata())`，直接向其写入 `CHARTER.md`/`org.md`/`owners.md`、`deliverables-index.json` 与 `startup-options.json`（同时第 236 行用 `existsSync(join(cwd, '.dsh-company', 'kb'))` 判断存在性，也会顺着 symlink 写进外部 `.dsh-company`）。

## 运行面

`host`（`packages/company-pack/src/index.ts`）。

## 复现

```sh
sed -n '233,260p' packages/company-pack/src/index.ts
```

1. 准备次工作区 `wsBeta`，写入高版本 `{"schema": 99, ...}` 或损坏的 `.dsh-company/bundle.json`。
2. `workspaceRegistry` / `api-session/added` 触发 `syncSecondaryCompanyWorkspace(wsBeta)`。
3. 未经任何 `bundle.json` 兼容性检查即调用 `backfillWorkspaceRoles`、`ensureSecondaryWorkspaceCatalog` 与 `startupWatch.sync`。

## 根因与证据

[index.ts:233-260](../../../packages/company-pack/src/index.ts#L233-L260) 假设次工作区只需要 `kb` 目录存在即可安全写入，没有复用 `runtime-guard.ts` 对 `bundle.json` 状态与 `.dsh-company` 非符号链接的准入门禁。

## 失败类与同类排查

- 失败类：**单工作区保护（`bundle.json` 版本/损坏门禁）未扩展到次工作区同步通道**。
- 同类排查：与 `BUG-477`（运行期 lease 丢锁后次盘/账本写入继续放行）同属次工作区写入缺同一道前门守卫。

## 修复方案与范围

- `syncSecondaryCompanyWorkspace` 在任何写操作前检查 `.dsh-company` 驻留安全并调用 `readBundleManifestState(cwd, currentPackMetadata())`，若状态为 `corrupt` 或 `unsupported` 立即只读跳过并记录结构化告警。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/index.ts`
- 红：`syncSecondaryCompanyWorkspace` 未校 `bundle.json` 即往 `corrupt`/`unsupported` 次盘写补丁与目录；运行 `npx vitest run tests/host/index/host-loader-composition.spec.ts` 中 `BUG-508` 相关断言红
- 绿：增加 `readBundleManifestState` 与合法根守卫，损坏/高版本次盘跳过只读并记告警；同一命令 `npx vitest run tests/host/index/host-loader-composition.spec.ts` 全绿
- 提交：commit 7de4815d
