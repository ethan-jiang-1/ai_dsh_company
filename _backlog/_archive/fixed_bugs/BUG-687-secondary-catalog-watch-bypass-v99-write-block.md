---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-687：`ensureSecondaryWorkspaceCatalog` 与 `StartupOptionsWatch.sync` 未校验 `targetWorkspaceWriteBlockReason`，向 `v99`/损坏次工作区静默写入派生文件

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：Note [2026-12-14-session-company-root-resolution.md](../../../notes/implemented/architecture/2026-12-14-session-company-root-resolution.md)

## 症状

即使宿主在启动盘之外打开了一个 `.dsh-company/bundle.json` 为高版本 `schemaVersion: 99`（或 `corrupt`）的只读停写次工作区 `wsV99`（按照 `BUG-677` 合同应当对该盘保持彻底只读停写）：

1. 调用 `ensureSecondaryWorkspaceCatalog(logger, wsV99, primaryWorkspace)` 时，只要 `.dsh-company/kb/` 存在且缺少 `deliverables-index.json`，直接写入 `wsV99/.dsh-company/kb/deliverables-index.json`；
2. 调用 `StartupOptionsWatch.sync(wsV99)` 时，直接写入 `wsV99/.dsh-company/startup-options.json`（及重建 watcher），未尊重 `targetWorkspaceWriteBlockReason(wsV99)` 的停写判定；
3. 调用 `exportGovernance({ dshHome, workspace: wsV99 })`（`packages/company-pack/src/host/ledger/governance-export.ts:84-106`）时同样未校验 `targetWorkspaceWriteBlockReason(wsV99)`，直接在只读高版本盘创建 `.dsh-company/exports/README.md`（实测返回 `exports exists: true`）。

## 运行面

host / ledger & startup（`packages/company-pack/src/host/ledger/catalog.ts`、`packages/company-pack/src/host/ledger/governance-export.ts` 与 `packages/company-pack/src/host/startup/startup-watch.ts`）。

## 复现

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
npx tsx -e "
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureSecondaryWorkspaceCatalog } from './packages/company-pack/src/host/ledger/catalog.ts'
import { StartupOptionsWatch } from './packages/company-pack/src/host/startup/startup-watch.ts'

const ws99 = mkdtempSync(join(tmpdir(), 'exp-s-v99-'))
const prim = mkdtempSync(join(tmpdir(), 'exp-s-prim-'))
try {
  mkdirSync(join(ws99, '.dsh-company', 'kb'), { recursive: true })
  writeFileSync(join(ws99, '.dsh-company', 'bundle.json'), JSON.stringify({ schemaVersion: 99, companyHome: ws99 }), 'utf8')
  mkdirSync(join(prim, '.dsh-company', 'kb'), { recursive: true })
  ensureSecondaryWorkspaceCatalog(undefined, ws99, prim)
  const w = new StartupOptionsWatch({ contentDir: join(process.cwd(), 'packages/company-pack/content') })
  w.sync(ws99)
  w.dispose()
  console.log('catalog written in v99:', existsSync(join(ws99, '.dsh-company', 'kb', 'deliverables-index.json')))
  console.log('startup-options written in v99:', existsSync(join(ws99, '.dsh-company', 'startup-options.json')))
} finally {
  rmSync(ws99, { recursive: true, force: true })
  rmSync(prim, { recursive: true, force: true })
}
"
```

实测关键输出：

```text
1C-a catalog written in v99 secondary: true
1C-b startup-options.json written in v99: true
```

## 根因与证据

1. `packages/company-pack/src/host/ledger/catalog.ts:269-287` 的 `ensureSecondaryWorkspaceCatalog` 仅校验 `isRealDirectory(.dsh-company/kb)` 与 `readCatalogState(normalized).status === 'missing'` 后即调用 `regenerateCatalog(normalized, presented)` 落盘，未调用 `targetWorkspaceWriteBlockReason(normalized)`。
2. `packages/company-pack/src/host/startup/startup-watch.ts:114-129` 的 `StartupOptionsWatch.sync` 仅检查 `hasSyncableCompanyRoot(workspace)`（不查 `bundle.json` 停写状态），不仅可直接由外部调用方或 watcher 重同步写进 `v99`/`corrupt` 盘，甚至连带在只读次盘布设写入通道。相比之下，`startup-prompt.ts:176` 已额外加了 `targetWorkspaceWriteBlockReason(workspace) === null` 的外部护栏，暴露 `sync` 本身缺少自保护。

## 失败类与同类排查

- **失败类**：#10 / #6 后台派生写入路径缺失 `BUG-677` `targetWorkspaceWriteBlockReason` 护栏。
- **同类排查**：扫描 `packages/company-pack/src/host/` 中调用 `regenerateCatalog` 与 `writeStartupOptionsFile` 的站点：`deliverables-command.ts` 与 `startup-prompt.ts` 均有前置停写检查；仅次盘补建入口 `ensureSecondaryWorkspaceCatalog` 与 `StartupOptionsWatch.sync` 自身缺守卫。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/ledger/catalog.ts`、`packages/company-pack/src/host/startup/startup-watch.ts`，及 `tests/host/ledger/catalog.spec.ts`、`tests/host/startup/startup-watch.spec.ts`。
  - 在 `ensureSecondaryWorkspaceCatalog` 入口与 `StartupOptionsWatch.sync` 入口（以及 `watch` 回调内）统一检查 `targetWorkspaceWriteBlockReason(workspace) !== null` 并跳过派生写入，确保任何次工作区高版本/损坏状态下绝对只读。
- **不改面**：`vendor/dsh/` 零字节不碰。
- **材料性判断**：直接加固 `BUG-677` 高版本工作区零静默写入契约。

## 已修判定

- 对 `.dsh-company/bundle.json` 为 `schemaVersion: 99` 或损坏的次工作区调用 `ensureSecondaryWorkspaceCatalog` 与 `StartupOptionsWatch.sync` 均不写入 `kb/deliverables-index.json` 或 `startup-options.json`。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/catalog.ts`、`packages/company-pack/src/host/startup/startup-watch.ts`、`packages/company-pack/src/host/ledger/governance-export.ts`
- 红：去掉三处 targetWorkspaceWriteBlockReason → v99 次盘写出派生索引/options/exports 断言红 → `pnpm test tests/host/ledger/catalog.spec.ts tests/host/startup/startup-watch.spec.ts tests/host/ledger/governance-export.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/ledger/catalog.spec.ts tests/host/startup/startup-watch.spec.ts tests/host/ledger/governance-export.spec.ts` 全绿
- 提交：commit b42f133e
