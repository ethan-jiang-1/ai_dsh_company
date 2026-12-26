# Agent Note: 门禁 repo-closed 等价化、浅克隆显性告警与 CI 前导缓存治理

Status: implemented

> Owns: `checks/gates/lib/repo-closed.ts`
> Pin: `tests/checks/gates-negative.test.ts`
> Supersedes: 无
>
> **部分取代**：本文中第 4 项关于 CI `vendor-full` / `vendor-types` 含 `**` 的缓存路径、单 `docs_only` 路径清单以及仅抽查少数哨兵的 `setup.ts --check` 规则，已由 [关闭成本、CI 缓存与 flake 治理 Note](./2026-12-13-closing-cost-ci-cache-and-flake-governance.md) 部分取代并升级为定深白名单缓存 + 全工作区导出/native Precheck + `CI_DOCS_ONLY_PATTERNS`；其中 GitHub CI 使用 `macos-latest` 的决定已由 [GitHub CI 全面收敛 Linux 与本地 macOS 分工 Note](./2026-12-26-github-ci-linux-local-macos-split.md) 部分取代（云端统一迁至 `ubuntu-latest`，本地开发仍留 macOS）；`repo-closed` 四门等价化与单 ReactDOM 机制继续现行。

> 批准：2026-12-13 用户授权（S0–S5 全程治理，含摘除 Ubuntu CI 收敛至 macOS-only；独立只读盲审 `72542051-bb57-44e5-824f-755e677dd261` VERDICT: APPROVE，blocker=0）
>
> 归档源卡：
> - 门禁判定依赖本机 gitignored 残留（`settled_issue: 2026-12-13-gates-verdict-depends-on-local-gitignored-residue`）
> - 浅克隆下两道门禁静默丢判定面（`settled_issue: 2026-12-13-shallow-clone-silently-drops-gate-faces`）
> - CI 前导占 95.6%、无路径过滤（`settled_issue: 2026-12-13-ci-preamble-cost-and-path-scope`）
> - 摘除 Ubuntu CI 收敛 macOS-only（`settled_issue: 2026-12-13-retire-ubuntu-ci-macos-only`）

## 问题

1. **门禁判定依赖本机 gitignored 残留**：`bare-path`（尾斜杠剥离导致运行态裸词 `runtime` 与构建产物裸目录绕过前缀匹配，且 `vendor/dsh` 双树存在性把盘上未跟踪残留目录当权威）、`retired-path`（按 `existsSync` 删自动退役条目并缺配置面 repo-closed 判定）、`md-links`（`gitIgnoredTargets` 跳过 `vendor/`）与 `layout-block`（裸词 `runtime` 与 gitignored 存在性）未统一采用 repo-closed 判据，导致本机全部通过但干净工作树与远端 CI 连续红灯。
2. **浅克隆静默降级假绿**：`fresh-clone.yml` 默认浅克隆使 `retired-path` 静默跳过 git 自动推导面仍报通过，`fix-evidence` 跳过提交解析也未进入 `verify` 汇总警示，且需守住 `MAX_GATES` 与 `EXPECTED_SKIPS` 封顶。
3. **CI 前导冗余、双 ReactDOM 与非目标平台噪声**：双 OS 架构下 Ubuntu 无法做全量 `vendor/dsh` 构建却持续触发非目标环境报错且重复付出前导成本；`pnpm -C vendor/dsh install` 后 CJS `@testing-library/react` 绕过 Vite alias 加载第二份 `react-dom`；`.github/**` 在 `pre-push` 仍无差别拉全量 `typecheck` 与 `tests/repo`。

## 决定

在严格守住 `vendor/dsh/` 零字节只读、`MAX_GATES` 与 `EXPECTED_SKIPS` 封顶及面库依赖方向的前提下，完成以下制度与工程收敛：

1. **repo-closed 统一原语与四门等价化**：
   - 在 [repo-closed.ts](../../../checks/gates/lib/repo-closed.ts) 沉淀唯一共享判据原语：`matchesPathPrefix`、`isActiveRuntimePath`（单源复用 `RUNTIME_TOP_DIRS`）、`vendorTrackedPaths`（单次 `git -C vendor/dsh ls-tree -r --name-only -z HEAD` 构建 tracked 文件与祖先目录集合）、`gitIgnoredRelPaths`、`gitIgnoredTargets`（纳入 `vendor/`）、`worktreeDirSet` 与 `isExactGitTopLevel`。
   - 接入 [bare-path.ts](../../../checks/gates/bare-path.ts)、[md-links.ts](../../../checks/gates/md-links.ts)、[retired-path.ts](../../../checks/gates/retired-path.ts) 与 [layout-block.ts](../../../checks/gates/layout-block.ts)，并清理暴露出的过时活指针（`docs/reference/glossary.md` 等，保留合法运行态槽位文档）。
2. **浅克隆显性 WARN 与历史对齐**：
   - [retired-path.ts](../../../checks/gates/retired-path.ts) 与 [fix-evidence.ts](../../../checks/gates/fix-evidence.ts) 在浅克隆或无历史可达提交时走 `warn()` 通道告警，未提供 `warn` 回调时 fail-closed 判红；不新增 `EXPECTED_SKIPS` 成员。
   - [fresh-clone.yml](../../../.github/workflows/fresh-clone.yml) 的 `install-verify` 与 `setup-macos` 改为 `fetch-depth: 0`（主仓全历史 + submodule 浅拉）。
3. **Vitest 单一 React CJS/ESM 锚定**：
   - 新增 [single-react.ts](../../../tests/support/single-react.ts) 并写入 [vitest.config.ts](../../../vitest.config.ts) `setupFiles`，经 Node `module.registerHooks` 与 `remapVendorReactUrl` 把 `react`/`react-dom` 强制钉回根 `node_modules`，使其在 `pnpm -C vendor/dsh install` 之后依然共享单份 ReactDOM Dispatcher。
4. **摘除 Ubuntu CI、单一 macOS 作业缓存预检与 pre-push 收窄**：
   - [ci.yml](../../../.github/workflows/ci.yml) 正式收敛为单一 `ci-macos`（`runs-on: macos-latest`）作业：使用 [docs-only.ts](../../../tools/lib/release/docs-only.ts) 与 `git diff --name-status -z -M` 判别 `docs_only` 与 `run_mount`，文档改动走同作业快速通道，代码改动走 `vendor-full` 缓存（排除 `node_modules`）+ `--step pack` + `--check` 预检回退全量构建与真浏览器车道；[fresh-clone.yml](../../../.github/workflows/fresh-clone.yml) 全线使用 `macos-latest`（`setup-macos` 保留无构建产物缓存的每周冷构建证明，`install-channel` 复用 `vendor-types` 缓存 + `--check-types`）。继续保留 [tracked-portability.ts](../../../checks/gates/tracked-portability.ts) 静态跨平台守卫。
   - [setup.ts](../../../tools/dev/setup.ts) 提供 `--check-types` 与只读 `DSH_SETUP_ROOT` 哨兵校验；[asset-lanes.ts](../../../tools/lib/core/asset-lanes.ts) 将 `.github/**` 精准收敛至 `verify` 与 4 个工作流 spec，不再触发全量 `typecheck`。

## 备选方案

- **在 CI 预建空 `runtime/` 并清理 `vendor/dsh/` 磁盘残留**：只掩盖门禁对本地残留的依赖且把清理伸进只读子模块树，不采纳。
- **新建独立门禁或扩 `EXPECTED_SKIPS` 接管浅克隆**：触碰 `MAX_GATES` 与 `EXPECTED_SKIPS` 天花板，既有 `warn()` 通道已足以为界，不采纳。
- **继续保留 `ubuntu-latest` CI 或缓存 `vendor/dsh/**/node_modules`**：`vendor/dsh` 全量构建仅认证 macOS，且 pnpm 符号链接农场跨缓存还原易坏；改为 macOS-only 单一认证作业 + 纯产物缓存与 fail-closed 预检。
- **`ci.yml` 用 workflow 级 `paths` 过滤跳过文档提交**：会漏跑结构门禁与文档单测，改为同作业 `docs_only` 快速通道。

## 后果

- **买到**：本地暖树与干净 checkout / 远端 CI 的结构门禁判定完全等价；浅克隆降级显性可测、不可静默假绿；CJS/ESM 混合加载彻底免疫安装顺序差异；消除双 OS 前导浪费并将远程 `ci.yml` 恢复至全绿。
- **付出与边界**：`repo-closed` 首推全量依赖 `git check-ignore` 与 `git -C vendor/dsh ls-tree`，运行环境须保留 `git`；`.github/workflows/ci.yml` 依赖 `git diff` 基线可达（不可达时自动 fail-closed 回退全链）。
- **Linux CI 重启条件**：仅当上游 `vendor/dsh` 官方正式支持无双锁的 Linux 全量构建与原生运行环境，且本仓明确将 Linux 纳入发行运行目标矩阵时，方可通过新决策重启 Linux CI 作业；此前跨环境文本与脚本卫生由 `tracked-portability` 静态门禁机械守护。S4 Docker 容器交付面已另立窄路径 `docker-smoke.yml`（仅跑容器验收、不重复跑宿主单测），见 [S4 Docker 验证分档与分层缓存 Note](../architecture/2026-12-21-docker-verification-tiering-and-build-caching.md)。

## 验证

- **repo-closed 双态与变异负控**：`pnpm test:checks` 中的 [gates-negative.test.ts](../../../tests/checks/gates-negative.test.ts) 与 [gate-mutation.test.ts](../../../tests/checks/gate-mutation.test.ts) 使用真实 `git init` + 子模块夹具覆盖 `gitignored` / `vendor/dsh` 残留与干净工作树双态切换及分支删改变异（注入被忽略路径指针或删去 `isExactGitTopLevel` 即红）。
- **浅克隆告警与 `--check-types` 脱敏哨兵**：[fix-evidence.test.ts](../../../tests/checks/fix-evidence.test.ts) 与 [cli-entry-smoke.test.ts](../../../tests/checks/cli-entry-smoke.test.ts) 分别验证浅克隆 `WARN` / 无 `warn` 通道 fail-closed 与临时夹具缺失类型哨兵即退出非零。
- **单一 React CJS/ESM 与工作流收敛**：[single-react.spec.ts](../../../tests/repo/structure/single-react.spec.ts)、[lane-match.spec.ts](../../../tests/tools/lane-match.spec.ts) 与 [asset-lanes.spec.ts](../../../tests/repo/budget/asset-lanes.spec.ts) 验证跨 `vendor/dsh` `.pnpm` 加载同一 ReactDOM 实例及 `.github/**` 精准分派；`pnpm verify`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test`、`pnpm notes:audit --strict` 与远端 `ci.yml` `ci-macos` 均经实际运行确认。
