---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-424：pnpm v11 忽略项目 `.npmrc` 与 `npm_config_store_dir`，导致 `pnpm company` 报 `ERR_PNPM_UNEXPECTED_STORE` 且 11 支隔离车道失效

> 严重级别：P1（日常 dev 入口 `pnpm company` 在既有 `.pnpm-store/v11` 链接的 `runtime/harness-home` 上直接失败 `ERR_PNPM_UNEXPECTED_STORE`；fresh profile 与 11 支隔离车道/升 pin 脚本静默逃逸读写宿主 `~/Library/pnpm/store/v11`，违反 `docs/policy.md §P4` 仓内隔离原则）｜发现：2026-11-28｜状态：已修（`d46eb6b1`）｜审查：用户当场确认授权修复并完成真机实测与全量门禁验证｜留痕：commit d46eb6b1

## 症状

1. 在已链接到仓库 `.pnpm-store/v11` 的 `runtime/harness-home` 上执行 `source run/env.sh && pnpm company --workspace "$PWD/company-workspace" --no-open`，`dsh plugin --profile company add file:<tgz>` 直接失败退出（exit 1）：
   `[ERR_PNPM_UNEXPECTED_STORE] Unexpected store location: ... linked from <repo>/.pnpm-store/v11 ... pnpm now wants to use ~/Library/pnpm/store/v11`
2. 尽管 `runtime/harness-home/profiles/company/.npmrc` 中写有 `store-dir=.../.pnpm-store` 与 `cache-dir=.../cache/pnpm`，且 `tools/repo/sync-dsh.mjs` 与 11 支 `checks/lanes/*.entry.mjs` 传入了 `npm_config_store_dir` / `npm_config_verify_deps_before_run`，但均被 `pnpm@11.28.5` 静默忽略。

## 运行面

- **面 = tooling / lanes**：
  - [dev-install.mjs](../../../tools/lib/core/dev-install.mjs)
  - [company.mjs](../../../tools/dev/company.mjs)
  - [sync-dsh.mjs](../../../tools/repo/sync-dsh.mjs)
  - `checks/lanes/{release,revoke-recovery,channel-matrix,isolation-matrix,multi-install,interrupted-install,upgrade-while-running,permissions-recovery,external-workspace,concurrent-home,profile-row}.entry.mjs`
  - [policy.md](../../../docs/policy.md) · [bootstrap.md](../../../docs/guides/bootstrap.md)

## 复现

```sh
pnpm exec vitest run tests/repo/release/dev-install.spec.ts
```

1. 在含 `store-dir=.../.pnpm-store` 的 `runtime/harness-home/profiles/company/` 下执行 `pnpm config get store-dir` 与 `npm_config_store_dir=... pnpm config get store-dir`：均输出 `undefined`（`.npmrc` 与 `npm_config_*` 均被 pnpm v11 忽略）。
2. 在未手动设 `pnpm_config_store_dir` 的 shell 中执行 `source run/env.sh && pnpm company --workspace "$PWD/company-workspace" --link --install-only && pnpm company --workspace "$PWD/company-workspace" --install-only`：修复前 `dsh plugin add` 报 `ERR_PNPM_UNEXPECTED_STORE` exit 1。

## 根因与证据

- 仓库升至 `pnpm@11.28.5`（`8ceb633b`）后，pnpm v11 破坏性移除了对项目 `.npmrc` 中 pnpm 专属键（`store-dir`/`cache-dir`）以及 `npm_config_store_dir` / `npm_config_verify_deps_before_run` 环境变量的支持，仅认 `pnpm_config_store_dir`、`pnpm_config_cache_dir` 与 `pnpm_config_verify_deps_before_run`（实测 `pnpm_config_store_dir=... pnpm config get store-dir` 返回预期路径，`pnpm_config_verify_deps_before_run=false` 返回 `false`）。
- [company.mjs](../../../tools/dev/company.mjs) 原先未向子进程注入 `pnpm_config_store_dir` / `pnpm_config_cache_dir`，且全仓 12 处隔离脚本仍沿用失效的 `npm_config_store_dir` / `.npmrc`。

## 失败类与同类排查

- **失败类**：包管理器大版本升级后，环境变量前缀与配置文件约定静默失效（静默逃逸到宿主默认目录或撞既有 store）。
- **同类排查**：全局 `rg "npm_config_store_dir|npm_config_cache|store-dir|cache-dir|\.npmrc" tools/ checks/ probes/ run/ docs/ tests/` 逐文件清点：`tools/dev/company.mjs`、`tools/repo/sync-dsh.mjs` 与 11 支 `checks/lanes/*.entry.mjs` 全部纳入统一辅助函数；确认仓根 `node_modules/.modules.yaml` 指向系统 store 而 dev profile 指向 `.pnpm-store/v11`，因此不在 `run/env.sh` 全局污染 shell，只在启动器与隔离车道子进程精确注入。

## 已修判定

- 在 [dev-install.mjs](../../../tools/lib/core/dev-install.mjs) 新增单一真源 `pnpmIsolationEnv({ storeDir, cacheDir, npmCacheDir, verifyDepsBeforeRun, baseEnv })`，生成 pnpm v11 生效的 `pnpm_config_store_dir` / `pnpm_config_cache_dir` / `pnpm_config_verify_deps_before_run` 并保留 `npm_config_cache` 给 `npm pack`；
- 全量接入 [company.mjs](../../../tools/dev/company.mjs)、[sync-dsh.mjs](../../../tools/repo/sync-dsh.mjs) 与 11 支 `checks/lanes/*.entry.mjs`，清理 `release.entry.mjs` / `revoke-recovery.entry.mjs` 失效的 `.npmrc` 写入，并同步 [policy.md](../../../docs/policy.md) 与 [bootstrap.md](../../../docs/guides/bootstrap.md)；
- 在 [dev-install.spec.ts](../../../tests/repo/release/dev-install.spec.ts) 新增 `BUG-424` 回归守卫（单测 + 全仓扫描零残留 `npm_config_store_dir` / `npm_config_verify_deps_before_run`），并在清掉环境变量的 shell 中实测 `pnpm company --link --install-only && pnpm company --install-only` 真装通过。

## 修复证据

- 改动面：`tools/lib/core/dev-install.mjs` · `tools/dev/company.mjs` · `tools/repo/sync-dsh.mjs` · `checks/lanes/release.entry.mjs` · `checks/lanes/revoke-recovery.entry.mjs` · `checks/lanes/channel-matrix.entry.mjs` · `checks/lanes/isolation-matrix.entry.mjs` · `checks/lanes/multi-install.entry.mjs` · `checks/lanes/interrupted-install.entry.mjs` · `checks/lanes/upgrade-while-running.entry.mjs` · `checks/lanes/permissions-recovery.entry.mjs` · `checks/lanes/external-workspace.entry.mjs` · `checks/lanes/concurrent-home.entry.mjs` · `checks/lanes/profile-row.entry.mjs` · `docs/policy.md` · `docs/guides/bootstrap.md` · `tests/repo/release/dev-install.spec.ts`
- 红：`pnpm exec vitest run tests/repo/release/dev-install.spec.ts tests/repo/structure/layering.spec.ts` 失败（缺失 `pnpmIsolationEnv` 且 `tools/repo/sync-dsh.mjs` 与 10 支 `checks/lanes/*.entry.mjs` 仍含被 pnpm v11 忽略的 `npm_config_store_dir`；真机清环境执行 `pnpm company` 报 `ERR_PNPM_UNEXPECTED_STORE` exit 1）。
- 绿：`pnpm exec vitest run tests/repo/release/dev-install.spec.ts tests/repo/structure/layering.spec.ts` 全数通过（2 files / 20 tests），且清掉 `pnpm_config_*` 环境变量后 `source run/env.sh && pnpm company --workspace "$PWD/company-workspace" --link --install-only && pnpm company --workspace "$PWD/company-workspace" --install-only` 真安装全部退出 0（`Done in 273ms` / `Done in 358ms`），`pnpm verify` / `pnpm typecheck` / `pnpm lint` / `pnpm dup` 全绿。
- 提交：commit d46eb6b1
