---
status: 已修
severity: P0
opened: 2026-12-07
---

# BUG-576：async apply() 下 presented-domain 与 localized-command 误将 Cordis LOADING 期 fiber.inertia 当成卸载态，致 storageDomain 账本每次启动均静默回退本地文件

> 严重级别：P0（阻断）｜发现：2026-12-07｜状态：已修｜审查：agent（`d4b2966f` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `a425fe02`（DSH 0.2.2 迁移后全量实测根因补修）

## 症状

1. 运行全量测试资产 `source tools/dev/env.sh && node checks/lanes/keyless-lane.mjs` 时，`install-lifecycle.entry.mjs` 第 ③ 节实测 FAIL：
   `FAIL remove 后 workspace run bundle / home 身份 / presented 账本仍在`（`<DSH_HOME>/storages/company_run_bundle_ledger.json` 从未生成）。
2. 在干净 `DSH_HOME` 下用真实全局 `dsh 0.2.2-rc.5` 启动 `dsh-company-pack@0.12.0` 后，`storages/` 仅含 `workspace.json`，presented 审计账本静默回退写入 `<DSH_HOME>/company/ledger/<hash>.json` 且 `company-host.log` 无任何告警。

## 运行面

`packages/company-pack/src/host/ledger/presented-domain.ts`（`isFiberDisposingOrDead`）与同族克隆 `packages/company-pack/src/host/commands/localized-command.ts`（`isEffectContextActive`）。零改动 `vendor/dsh/`。

## 复现

```sh
source tools/dev/env.sh && node checks/lanes/install-lifecycle.entry.mjs
# ③ interrupted-install: FAIL remove 后 workspace run bundle / home 身份 / presented 账本仍在
```

最小单测/源码复现（已实跑验证）：
- 在 Cordis 4.1.0 + `@deepseek-ai/dsh-storage` + `@deepseek-ai/dsh-storage-json` + `@deepseek-ai/dsh-storage-domain` 下，于 `async apply(ctx)` 内调用 `createPresentedLedgerOpener(ctx, home)(ws)`：直接 `ctx.storageDomain.open(presentedDomain)` 成功，但 `createPresentedLedgerOpener` 返回 `store.kind === 'file'`，且 `storages/` 为空、`company/ledger/<hash>.json` 被写入。

## 根因与证据

- DSH 0.2.2 迁移 Slice 1（`d9500395`）为兼容 `sessionProjections.register` 异步化，将 `packages/company-pack/src/index.ts:91` 的宿主入口由同步 `apply()` 改为 `export async function apply()`。
- 在 Cordis 4.1.0（`vendor/dsh/vendor/cordis/src/fiber.ts:147-154, 639`）中，插件处于初始异步加载期（`FiberState.LOADING === 1`）时，`fiber.inertia` 被赋值为 `this._reload()`（非 `undefined`），直至 `async apply()` resolve 后才在行 704 置回 `undefined`。
- `packages/company-pack/src/host/ledger/presented-domain.ts:206-209` 的 `isFiberDisposingOrDead(ctx)` 写成：
  `return fiber !== undefined && (fiber.uid === null || fiber.inertia !== undefined)`。
  当 `facility.open(presentedDomain)` 在 `async apply()` 尚未结束时 resolve，行 237 误判 fiber 正在卸载，立即调用 `handle.close()` 并返回 `undefined`，静默回退到 `fileStore`（`<DSH_HOME>/company/ledger/<hash>.json`）。
- 叠加影响：`packages/company-pack/src/index.ts:79` 的 `inject` 列表不含 `storageDomain`（虽然 web profile 下 `workspaceRegistry` 已间接保证 `storageDomain` 激活，但在不经 `workspaceRegistry` 的组合中若 `storageDomain` 异步启动较晚，`storageDomainOf(ctx)` 也会返回 `undefined`）。

## 失败类与同类排查

- 失败类：#2 注册 / 生命周期 / 卸载（`tests/failure-classes.md`）+ #6 会话与宿主持久化。
- 全仓 `git grep -n "inertia\|fiber\." packages/company-pack/src/` 同类排查命中 2 处，无第 3 处：
  1. `packages/company-pack/src/host/ledger/presented-domain.ts:206-209`（本次实测触发点）；
  2. `packages/company-pack/src/host/commands/localized-command.ts:13-15`（`isEffectContextActive` 同样用 `fiber.inertia !== undefined`，在 `async apply()` 尚未结束期间若语言切换会误跳过重注册）。

## 修复方案与范围

- 将 `presented-domain.ts` 与 `localized-command.ts` 中对卸载态的判定从 `fiber.inertia !== undefined` 改为基于 Cordis `FiberState`（仅在 `fiber.uid === null` 或 `fiber.state === FiberState.DISPOSED (4) || fiber.state === FiberState.UNLOADING (5)` 时判为失活/卸载；对 `LOADING (1)` / `ACTIVE (2)` 放行，兼容缺失 `state` 字段的测试桩仅在明确 `disposed` 信号或 `uid === null` 时判停）。
- 核对 `presented-domain.ts:231` 的 `catch` 分支补齐日志，不再静默吞错。
- 在 `tests/host/ledger/` 新增在真实 Cordis 4.1.0 `async apply()` + `dsh-storage-domain` 下验证 `store.kind === 'domain'` 与 `storages/company_run_bundle_ledger.json` 真实落盘的回归用例，并保留 BUG-479 卸载期间关闭句柄守卫。

## 已修判定

- 新增 `BUG-576` 回归用例先红后绿（在真实 Cordis `async apply()` 内 `createPresentedLedgerOpener` 返回 `kind: 'domain'` 且写入 `storages/company_run_bundle_ledger.json`，卸载时仍零泄漏句柄）；
- `source tools/dev/env.sh && node checks/lanes/install-lifecycle.entry.mjs` 全部 PASS（`0 FAILURE(S)`）；
- `pnpm verify && pnpm typecheck && pnpm lint && pnpm test` 全绿，`vendor/dsh/` 0 字节改动。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-domain.ts`、`packages/company-pack/src/host/commands/localized-command.ts`、`tests/host/ledger/presented-domain.spec.ts`、`tests/host/commands/command-language.spec.ts`
- 红：改前实跑 `pnpm exec vitest run tests/host/ledger/presented-domain.spec.ts tests/host/commands/command-language.spec.ts` → `BUG-576` 两用例均红（`storeKind` 返回 `'file'` 而非 `'domain'`，`registerCount` 为 `1` 而非 `2`）；另在 dev 环境实跑 `node checks/lanes/install-lifecycle.entry.mjs` 第 ③ 节 `presented 账本` FAIL
- 绿：改后复跑 `pnpm exec vitest run tests/host/ledger/presented-domain.spec.ts tests/host/commands/command-language.spec.ts` → 20/20 PASS；复跑 `node checks/lanes/install-lifecycle.entry.mjs` → `ALL PASS`
- 提交：commit a425fe02
