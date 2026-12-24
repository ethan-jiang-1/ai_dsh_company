# Agent Note: 关闭成本、CI 缓存 Precheck、台账去行号与并行 Flake 治理

Status: implemented

> Owns: `tools/lib/release/vendor-artifacts.ts`
> Pin: `tests/tools/vendor-artifacts.spec.ts`
> Supersedes: 部分 notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md
> **部分取代**：CI 定深缓存 `v3` 闭环、非静默回退告警与失败现场留档部分见 [2026-12-24-flake-observability-wait-and-ci-cost-governance.md](../testing/2026-12-24-flake-observability-wait-and-ci-cost-governance.md)。

> 批准：2026-12-13 用户授权（全盘排查与 4 项关闭成本/CI/Flake 治理卡 S1–S5 自驱落地；独立只读盲审 `c43579af-44bb-4781-b048-bb253f47cd0a` 首轮 5 Blocker 修复后二轮 VERDICT: APPROVE，blocker=0）
>
> 归档源卡：
> - CI vendor 产物缓存 ENAMETOOLONG 与 precheck 盲区（`settled_issue: 2026-12-13-ci-vendor-cache-silent-miss-and-precheck`）
> - 本地收尾链路提速与冻结区重扫治理（`settled_issue: 2026-12-13-verify-archive-rescan-and-serial-closing-cost`）
> - 生成式测试台账行号与计数尾税治理（`settled_issue: 2026-12-13-generated-test-ledger-line-churn`）
> - coverage:ratchet 并行 localhost:3000 崩溃根治（`settled_issue: 2026-12-13-coverage-ratchet-parallel-localhost-3000-flake`）

## 问题

1. **CI vendor 缓存静默零命中与 `--check` 盲区**：`ci.yml` 与 `fresh-clone.yml` 对 `vendor/dsh/` 使用 `**` 递归缓存路径导致 `@actions/glob` 沿 pnpm 嵌套符号链接深入并触发 `ENAMETOOLONG` 静默失存；`tools/dev/setup.ts --check` 仅核对少量手写路径，漏检 `native/system` 平台二进制及大量 workspace 包声明导出；`ci.yml` 的 `docs_only` 复用发布语义过窄集且 `drift-eval.yml` 缺少缓存与浅拉优化。
2. **本地收尾链重复扫描与全串行退化**：`pnpm verify` 存在跨门重复 `git` / 文件枚举、`md-links` 全仓双扫、`guard-red-record` 内层循环重复读目录、`asset-lanes` 反复重编译正则、`bare-path` 默认向终端打印大量不可改冻结观察行，以及每次全量重扫 `_backlog/_archive`（随归档规模线性增慢）；`pnpm typecheck` 与 `pnpm lint` 亦全串行执行。
3. **生成式测试台账同步尾税**：`tests/BUG-COVERAGE.generated.md` 记录精确 `:line` 行号且被 spec 做全串相等校验，`tests/CENSUS.generated.md` 写入易变 spec/消费者计数，造成无关增删注释也迫使提交同步生成文档并拖累 CI `docs_only`。
4. **并发覆盖率以串行兜底掩盖真因**：happy-dom 默认源上的未 stub 网络请求在并发 teardown 触发 `ECONNREFUSED` unhandled rejection，而 `checks/audit/coverage-ratchet.ts` 保留的 `BUG-665` `--maxWorkers 1` 重试兜底既拉长收尾耗时又会掩盖真实并发回归。

## 决定

在严格守住 `vendor/dsh/` 零字节只读、`MAX_GATES` / `MAX_SMOKES` / `MAX_PROBES` / `EXPECTED_SKIPS` 封顶及各覆盖率/静态审计基线不降格的前提下，实施四项机制治理：

1. **定深缓存 Glob、全量导出 Precheck 与 CI 分轨（Slice 1）**：
   - 新增 [vendor-artifacts.ts](../../../tools/lib/release/vendor-artifacts.ts)，遍历 `vendor/dsh` 四类 workspace 根的全部 `package.json` 导出/入口及宿主 OS/CPU 匹配的 `prebuilds.json` 平台二进制（空扫或缺失即 fail-closed）；接入 [setup.ts](../../../tools/dev/setup.ts) `--check`。
   - [ci.yml](../../../.github/workflows/ci.yml)、[fresh-clone.yml](../../../.github/workflows/fresh-clone.yml) 与 [drift-eval.yml](../../../.github/workflows/drift-eval.yml) 改用零 `**` 固定深度产物路径与含 `os`/`arch`/Node 主版本/`vendor-pin`/`setup.ts`/lockfile 的 `vendor-full-v2-*` / `vendor-types-v2-*` key；`setup-macos` 继续保持无产物缓存的纯冷构建证明；在 [asset-lanes.ts](../../../tools/lib/core/asset-lanes.ts) 对工作流文件映射精确单测。
   - 在 [docs-only.ts](../../../tools/lib/release/docs-only.ts) 抽离 CI 专用 `CI_DOCS_ONLY_PATTERNS`（纳入 `.agents/skills/**`、`CHANGELOG.md` 等纯文档/技能面），保持 `release --stamp` 使用的 `DOCS_ONLY_PATTERNS` 严格口径不变，并在 `ci.yml` 快速通道追加台账预算单测。
2. **收尾去重、`archive-cache` 与有界并发（Slice 2）**：
   - 新增 [gate-run-cache.ts](../../../checks/lib/gate-run-cache.ts) 基于 `AsyncLocalStorage` 为单轮 `verify` 提供请求作用域只读快照（覆盖 `worktree-files`、`repo-closed`、`link-debt`、`surface-coverage`、`tracked-portability`），合并 [md-links.ts](../../../checks/gates/md-links.ts) 单遍校验、`guard-red-record.ts` 预读、`asset-lanes.ts` 正则缓存，让 [bare-path.ts](../../../checks/gates/bare-path.ts) 默认紧凑汇总（`--verbose` 展开明细），并在 [run-gates.ts](../../../checks/run-gates.ts) 异步重叠 `security-scan` 与提供 `--no-cache` 绕过开关。
   - 新增 [archive-cache.ts](../../../checks/gates/lib/archive-cache.ts) 在 `runtime/cache/verify/`（已在 [runtime.md](../../../docs/contracts/runtime.md) 与 [repository-layout.ts](../../../tools/lib/core/repository-layout.ts) 登记）按仓根精确校验（`--show-toplevel`）、浅克隆检测、git 祖先与监视区脏树/未跟踪校验、门禁及依赖源码 `codeHash`、`package.json` 脚本哈希、`--no-cache` 多重 fail-closed 条件缓存 [fix-evidence.ts](../../../checks/gates/fix-evidence.ts)（含磁盘命令目标 `checkedTargets` 与 `bins` 复验）与 [backlog-liveness.ts](../../../checks/gates/backlog-liveness.ts)（含外部 `Owns`/`Pin` 目标 `archiveNoteRefs` 重验）的冻结归档计算结果。
   - 新增并发型检调度器 [typecheck.ts](../../../tools/dev/typecheck.ts)（先 `-b` 后并发 `-p`）与 [oxlint-check.ts](../../../checks/audit/oxlint-check.ts) `--with-static-audit` 并发合流，接入 [package.json](../../../package.json) 与 [commands.md](../../../docs/reference/commands.md)。
3. **生成式台账去行号与去易变计数（Slice 3）**：
   - 在 [bug-coverage.ts](../../../tools/lib/repo/bug-coverage.ts) 用前 2KB 行边界截断扫描（跨界或超长头部自动回落整文件读取）提取 `status` / `opened` / 一级标题元数据，并从 `bugGuards` 移除 `:line` 仅输出去重排序后的守卫文件路径；在 [test-census.ts](../../../tools/lib/repo/test-census.ts) 移除易变 `spec` 行数并将消费者计数收敛为存活布尔态，全部硬顶与 `noConsumer === 0` 断言保持原强度。
4. **根治 happy-dom `:3000` 泄漏并退役 `BUG-665` 串行兜底（Slice 4）**：
   - 新增 [block-happy-dom-origin-fetch.ts](../../../tests/support/block-happy-dom-origin-fetch.ts) 并注册到 [vitest.config.ts](../../../vitest.config.ts) `setupFiles`，阻断所有指向 happy-dom 默认源 `*:3000` 的未 stub `fetch` 并在 `afterEach` 点名失败用例（放行非 3000 端口 loopback mock server）。
   - 在 [company-client-lifecycle-and-surface.spec.ts](../../../tests/client/company-client-lifecycle-and-surface.spec.ts) 为触发 `ui-open-in-app` `/open-in-app/apps` 请求的测试注入显式 `fetch` stub 并等待异步 promise 收敛后再恢复全局 `fetch`。
   - 拆除 [coverage-ratchet.ts](../../../checks/audit/coverage-ratchet.ts) 中 `BUG-665` 单 worker 降级重跑分支，并发失败即刻直红。

## 备选方案

- **继续微调 `**` + `!node_modules` 排除模式或扩充手工哨兵清单**：`@actions/glob` 先递归后否定仍会 `ENAMETOOLONG`，且上游增改包会持续击穿手工清单，不采纳。
- **彻底删除 `BUG-COVERAGE.generated.md` / `CENSUS.generated.md`**：先采用低风险去 `:line` 与去易变计数方案，既大幅消解同步尾税又保留仓内直读视图，不采纳。
- **跳过冻结归档校验或长期保留 `BUG-665` 串行重试**：会削弱归档不变量防线或掩盖未来并发回归，不采纳。

## 后果

- **买到**：远端 CI vendor 产物缓存跨次复用且零 `ENAMETOOLONG` 失存；`setup.ts --check` 全量校验上游 workspace 导出与平台原生二进制；本地 `verify`/`typecheck`/`lint` 消除重复扫描与全串行瓶颈且冷/热 `verify` 严格等价；生成台账不再随注释/行号微小变动抖动；并行 `coverage:ratchet` 摆脱 `localhost:3000` 并发 flake 并恢复并发故障的诚实 fail-loud 语义。
- **边界与未覆盖**：
  1. 若上游 `vendor/dsh` 未来调整目录层级导致产物落在新深度，[ci-cache-hygiene.spec.ts](../../../tests/repo/release/ci-cache-hygiene.spec.ts) 与 `setup.ts --check` 会阻断提示同步固定深度缓存路径；
  2. `ci.yml` 的 `docs_only` 快速通道在分流前仍运行 `pnpm -C vendor/dsh install --frozen-lockfile --ignore-scripts`（供 `verify`/`test:checks` 导入 vendored 工作区类型解析）；
  3. [block-happy-dom-origin-fetch.ts](../../../tests/support/block-happy-dom-origin-fetch.ts) 仅守卫 `globalThis.fetch` 对 `*:3000` 的请求（不拦截 `XMLHttpRequest` / `WebSocket` / `EventSource`，若未来引入需另建守卫）；
  4. [vendor-artifacts.ts](../../../tools/lib/release/vendor-artifacts.ts) 仅检查声明 `prebuilds.json` 的目录内存在 `bin/*.node`，未逐条解析 `prebuilds.json` 的 `binaries[].path` 字段；
  5. `archive-cache.ts` 仅缓存干净全历史结果，浅克隆、被监视目录存在修改/未跟踪文件或传入 `--no-cache` 时一律回退全量重算。

## 验证

- **缓存预检、工作流契约与 `docs_only`**：[vendor-artifacts.spec.ts](../../../tests/tools/vendor-artifacts.spec.ts)、[ci-cache-hygiene.spec.ts](../../../tests/repo/release/ci-cache-hygiene.spec.ts)、[docs-only.spec.ts](../../../tests/repo/release/docs-only.spec.ts)、[lane-match.spec.ts](../../../tests/tools/lane-match.spec.ts) 与 [cli-entry-smoke.test.ts](../../../tests/checks/cli-entry-smoke.test.ts)（删除任意导出/平台 `.node` 缺失、`ci.yml` 引入 `**`、`CI_DOCS_ONLY_PATTERNS` 吞入代码路径或缺少跨工作流映射即红）；对应检查命令 `pnpm test`、`pnpm test:checks`。
- **`archive-cache`、`gate-run-cache` 与并发调度**：[gate-run-cache.spec.ts](../../../tests/tools/gate-run-cache.spec.ts)、[backlog-liveness.spec.ts](../../../tests/tools/backlog-liveness.spec.ts)、[verify-cli.test.ts](../../../tests/checks/verify-cli.test.ts)、[fix-evidence.test.ts](../../../tests/checks/fix-evidence.test.ts) 与 [gates-negative.test.ts](../../../tests/checks/gates-negative.test.ts)（`verify --no-cache` 与热缓存输出失配、脏树/未跟踪/改脚本/`codeHash` 失配/rebase 非祖先/磁盘命令目标被删/外部 `Owns`/`Pin` 失效/浅克隆未失活或 [commands.md](../../../docs/reference/commands.md) 与 `package.json` 失配即红）；对应检查命令 `pnpm verify --no-cache`、`pnpm verify`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`。
- **台账去行号、防泄漏与并行棘轮**：[bug-coverage-fixed-bugs.spec.ts](../../../tests/tools/bug-coverage-fixed-bugs.spec.ts)、[bug-coverage.spec.ts](../../../tests/repo/budget/bug-coverage.spec.ts)、[test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts)、[coverage-ratchet-retry.spec.ts](../../../tests/tools/coverage-ratchet-retry.spec.ts) 与 [company-client-lifecycle-and-surface.spec.ts](../../../tests/client/company-client-lifecycle-and-surface.spec.ts)（台账出现 `:line` 或跨 2KB 头截断丢标题、恢复 `runCoverage(1)`、或 happy-dom 发出未 stub `*:3000` `fetch` 即红）；对应检查命令 `pnpm test`、`pnpm coverage:ratchet --force`、`pnpm notes:audit --strict`。
