# Agent Note: 统一 CPU 并发预算、负载反压与后台优先级让路

Status: implemented

> Owns: `tools/lib/core/cpu-budget.ts`
> Pin: `tests/tools/cpu-budget.spec.ts`
> Supersedes: 部分 notes/implemented/process/2026-11-27-prepush-fast-path-and-test-budget.md

> 批准：2026-12-24 用户要求汲取同机多仓 CPU 争抢复盘，适配为本仓做法。

## 问题

同一台 10 核（4P+6E）Mac 上并行运行多个 DSH 相关仓库时，测试、门禁、类型检查与静态分析以 `nice 0` 与 `dsh web`、编辑器和浏览器硬抢性能核。此前虽然 BUG-406 已为 Vitest 和 Oxlint 设了并发上限，但仍存在四个缺口：

1. 全仓零调度优先级让路（无 `nice` / `os.setPriority`）；
2. `vitest.config.ts`、`vitest.checks.config.ts`、`coverage-baseline.ts`、`oxlint-check.ts` 维护四份重复公式，且使用 `cpus().length` 与下限 `2`（小核容器易超订）；
3. 非 Vitest 入口过宽或无界：`tools/dev/typecheck.ts` 以 `Promise.all` 无界并发 5 个 `tsc -p`，`checks/gates/security-scan.ts` 硬编码 6 路子进程，`vitest.checks.config.ts` 允许 3 个高频 spawn 子进程的 fork；
4. 缺乏同机高负载反压：邻居仓库已把 1 分钟 load 推高至核数 1.5 倍以上时，本地自动预算仍按满额派生。

## 决定

1. **建立唯一纯 `node:os` 预算与优先级原语 [cpu-budget.ts](../../../tools/lib/core/cpu-budget.ts)**：
   - 集中定义 `WORKER_CEILINGS`（`vitestSpec: 4`、`vitestChecks: 2`、`typecheck: 2`、`oxlint: 4`、`gatePool: 3`），使用 `os.availableParallelism()` 替代 `cpus().length`，并将本地默认公式收敛为 `clamp(floor(cores / 2), 1, cap)`；
   - **多仓负载反压**：仅在本地非 CI 且未显式覆盖时，若 `loadavg()[0] >= cores * 1.5`，自动退让为 `max(1, ceil(base / 2))`（`4→2`、`3→2`、`2→1`、`1→1`）；`CI=true` 保持确定性 `max(1, min(cap, cores - 1))`；
   - **跨平台优先级让路**：`lowerProcessPriority()` 调用 Node 原生 `os.setPriority(0, PRIORITY_BELOW_NORMAL)`（`nice 10`），不提升已有更低优先级，遇 `CI=true`、`DSH_NO_NICE=1/true` 或系统不支持时静默跳过，并由派生子进程/孙进程自然继承；
   - **有界并发池**：`runWithConcurrency()` 保序执行异步任务并夹紧无效并发数。
2. **接线 Vitest 配置与全套 CLI runner（不破坏 `"test": "vitest run"` 契约）**：
   - `vitest.config.ts` 与 `vitest.checks.config.ts` 在模块加载期调用 `lowerProcessPriority()` 并消费各自预算函数，零 stdout 污染（保护 `--reporter=json`）；
   - `checks/audit/coverage-ratchet.ts`（额外打印单行预算与优先级摘要）、`checks/audit/oxlint-check.ts`（保留 `DSH_OXLINT_THREADS` 严格校验）、`checks/audit/flake-audit.ts`、`checks/run-gates.ts`、`checks/pre-push-surfaces.ts`、`checks/lanes/fast-lane.ts`、`checks/lanes/keyless-lane.ts`、`checks/lanes/generative.e2e.ts`、`tools/dev/typecheck.ts`（新增 fail-closed `--concurrency <n>`）与 `tools/dev/setup.ts` 全部接入 `lowerProcessPriority()`；
   - `checks/gates/security-scan.ts` 改用 `gatePoolWorkerBudget()` 与 `runWithConcurrency()`，移除硬编码 6 路并发与本地池副本；
   - `checks/lib/coverage-baseline.ts` 的 `resolveCoverageWorkers()` 委托 `resolveWorkerBudget()` 保持兼容。

## 备选方案

- **把 `package.json` 的 `test` 改成 POSIX `nice -n 10 vitest run` 包装器**：会被 `tests/repo/structure/layering.spec.ts` 对 `"test": "vitest run"` 的字面量守卫拦截，且不跨平台、对直接调用 `vitest run` 的命令无效。
- **在 `/tmp` 放置跨仓库全局测试锁文件**：违反 `docs/policy.md §P4` 仓库内写入边界，且跨仓异常退出易留下死锁或拖慢无关仓库。
- **在 `vitest*.config.ts` 内无条件 `console.log` 打印预算**：会污染 `vitest run --reporter=json` 的标准输出，改由 `coverage-ratchet.ts` 等 CLI runner banner 输出。

## 后果

- **买到**：测试、门禁、类型检查、lint、车道与 setup 的整棵进程树统一在 `nice 10` 让路给宿主界面；同机高负载时自动收紧并发；全仓并发上限与公式收敛到单一事实源。
- **代价与边界**：
  - 高负载下本地单次验证墙钟时间会主动变慢（以换取宿主与兄弟仓库不卡死），确需满速时可用 `VITEST_MAX_WORKERS` / `DSH_CHECKS_WORKERS` / `DSH_TYPECHECK_WORKERS` / `DSH_OXLINT_THREADS` / `DSH_GATE_CONCURRENCY` 与 `DSH_NO_NICE=1` 显式覆盖；
  - `vitest` 的 `isolate: true` 会异步回收旧 fork，`maxWorkers` 约束的是并发任务数而非瞬时存活进程数；
  - 不拦截同机多仓同时跑全量测试的总量叠加，只保证本仓温和退让。

## 验证

- **纯逻辑、源码接线与 live fork 优先级**：[cpu-budget.spec.ts](../../../tests/tools/cpu-budget.spec.ts)（公式越界、负载反压失效、CI/覆盖优先级错位、runner 未接 `lowerProcessPriority()`、或 live Vitest worker 优先级低于 `nice 10` 即红）；
- **真实子/孙进程优先级继承与 CLI 参数面**：[cpu-budget-runtime.test.ts](../../../tests/checks/cpu-budget-runtime.test.ts)（`vitest.checks.config.ts` fork 未降权、子/孙进程未继承 `setPriority`、`DSH_NO_NICE=1` 或 `CI=true` 误改优先级、`typecheck --concurrency` 非法值未返回 exit 2、`resolveOxlintThreads` 回归即红）；
- **既有契约回归**：[coverage-baseline.spec.ts](../../../tests/tools/coverage-baseline.spec.ts)、[coverage-ratchet-retry.spec.ts](../../../tests/tools/coverage-ratchet-retry.spec.ts)、[layering.spec.ts](../../../tests/repo/structure/layering.spec.ts)、[face-boundaries.spec.ts](../../../tests/repo/structure/face-boundaries.spec.ts)、[entry-import-graph.spec.ts](../../../tests/repo/structure/entry-import-graph.spec.ts) 与 [test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts)。
- **红→绿反证指针**（制造回归后观察对应判据变红，还原后转绿）：
  - 从 `vitest.checks.config.ts` 删掉 `lowerProcessPriority()` → [cpu-budget-runtime.test.ts](../../../tests/checks/cpu-budget-runtime.test.ts) 的 fork 优先级用例红于 `expected priority >= 10, got 0`；还原转绿。
  - 把 `cpu-budget.ts` 的 `LOAD_THROTTLE_RATIO` 改为 `100` 关掉负载反压 → [cpu-budget.spec.ts](../../../tests/tools/cpu-budget.spec.ts) 负载反压用例红于高负载下 worker 数未收紧；还原转绿。
