# 命令参考（根 `package.json` 脚本全集）

> 什么时候读：查根 `package.json` 全部 `pnpm <script>` 命令与入口。
> 机械一致性：`checks/gates/command-refs.ts` 双向校验本文件与根 [`package.json`](../../package.json) `scripts` 键一一对应（增删脚本须同 diff 改表）；独立入口见 [`checks/INDEX.generated.md`](../../checks/INDEX.generated.md)。

## 1. 环境初始化与本地运行

| 命令 | 用途 | 实现入口 |
|---|---|---|
| `pnpm run setup` | fresh clone 一键配置（须带 `run` 避内建同名；带参用 tsx 直调） | `tools/dev/setup.ts` |
| `pnpm prepare` | 安装仓库 git hooks（pre-push 接线） | `tools/dev/hooks-install.mjs` |
| `pnpm bundle:init` | 初始化 dev 盘 `company-workspace/.dsh-company/`（不覆盖已有盘） | `tools/dev/bundle-init.ts` |
| `pnpm methods:init` | 初始化或同步公司方法层目录 | `tools/dev/methods-init.ts` |
| `pnpm e2e:clean` | 清理 E2E 运行时（默认 dry-run；`--apply` 删除；保留 `team-sim/`） | `tools/repo/e2e-clean.ts` |
| `pnpm company` | dev 打包安装并起观察窗 | `tools/dev/company.ts` |
| `pnpm dev:team` | 2–3 节点隔离协作（`--with-hub` 起 Hub） | `tools/dev/team.ts` |
| `pnpm deploy:sim` | 重型多容器隔离与协作模拟（`--live-llm`/`--nonce`/`--manifest`，验收走 P-E-V） | `tools/sim/deploy/run.ts` |
| `pnpm window` | 起观察窗 + 自检，尾行 `READY <token URL>` | `tools/dev/window.ts` |
| `pnpm dev:pack` | 监听 src 增量重编类型与双半产物并刷指纹 | `tsc -b --watch` / `tsdown --watch` |
| `pnpm dsh` | 跑钉 SHA 的 vendor DSH CLI（先 source env.sh） | `vendor/dsh/apps/cli/src/bin.ts` |

## 2. 门禁、静态检查与测试回归

| 命令 | 用途 | 实现入口 |
|---|---|---|
| `pnpm verify` | 全量结构门禁（支持 `--only`/`--fail-fast`/`--list`/`--no-cache` 等） | `checks/run-gates.ts` |
| `pnpm test` | 运行 Vitest keyless 回归测试全集 | `vitest run` |
| `pnpm test:spec` | 运行 Vitest 单元/契约 spec（`pnpm test` 别名） | `vitest run` |
| `pnpm test:checks` | 运行 `tests/checks/*.test.ts` 门禁自测与变异断言 | `vitest.checks.config.ts` |
| `pnpm test:coverage` | 运行 Vitest 并产出 V8 覆盖率报告 | `vitest run --coverage` |
| `pnpm test:e2e` | 运行 keyless `*.e2e.ts` 端到端车道 | `checks/lanes/keyless-lane.ts` |
| `pnpm test:entry` | 运行 keyless `*.entry.ts` 真实入口车道 | `checks/lanes/keyless-lane.ts` |
| `pnpm smoke:fast` | 运行 pre-push 快速无头车道（4 项核心烟测） | `checks/lanes/fast-lane.ts` |
| `pnpm smoke:surface` | 按面跑真入口车道（支持 `--all`/`--paths`） | `checks/pre-push-surfaces.ts` |
| `pnpm smoke:all` | 运行全量 keyless 周检车道 | `checks/lanes/keyless-lane.ts` |
| `pnpm audit:escape` | 逃逸率与复发熔断审计（默认上限 10） | `checks/audit/escape-rate-audit.ts` |
| `pnpm audit:authorship` | 稿件署名与版本一致性审计 | `checks/audit/authorship-audit.ts` |
| `pnpm audit:journal` | 收工留痕缺席审计 | `checks/audit/journal-audit.ts` |
| `pnpm audit:deliverables` | 成品交付与质量环审计 | `checks/audit/deliverables-check.ts` |
| `pnpm audit:quality-loop` | 质量环审计 | `checks/audit/quality-loop-audit.ts` |
| `pnpm audit:tool-usage` | 工具声明 vs 调用频率审计 | `checks/audit/tool-usage-audit.ts` |
| `pnpm audit:surface-matrix` | preset 声明 vs 运行时面审计 | `checks/audit/surface-matrix-audit.ts` |
| `pnpm audit:refactor-drift` | 重构零漂移测试指纹对比 | `checks/audit/refactor-drift-audit.ts` |
| `pnpm coverage:ratchet` | 执行覆盖率棘轮检查（只升不降 + 新文件下限） | `checks/audit/coverage-ratchet.ts` |
| `pnpm typecheck` | 先编 pack 再并发检全部 tsconfig 面 | `tools/dev/typecheck.ts` |
| `pnpm lint` | 运行 oxlint 与 `company-static-audit --strict` | `checks/audit/oxlint-check.ts` |
| `pnpm lint:fix` | 运行 oxlint `--fix` 自动修复风格规则 | `checks/audit/oxlint-check.ts` |
| `pnpm lint:staged` | 暂存 TS/TSX 快速 oxlint | `oxlint` |
| `pnpm dup` | 运行 jscpd 重复代码扫描（0 克隆门禁） | `.jscpd.json` |

> `verify` 参数面为什么这么定 = [Note](../../notes/implemented/process/2026-12-08-single-gate-verify-rerun.md)。

## 3. 诊断、只读审计与目录生成

| 命令 | 用途 | 实现入口 |
|---|---|---|
| `pnpm orient` | keyless 运行态全景 | `probes/analyze/orient-probe.ts` |
| `pnpm diagnose` | 会话失败摘要（`--session`） | `probes/analyze/diagnose-probe.ts` |
| `pnpm notes:audit` | `notes/` 死链与三边审计 | `probes/analyze/notes-audit-probe.ts` |
| `pnpm notes:for` | 按路径查活跃 Note（`--archived` 考古） | `probes/analyze/notes-audit-probe.ts` |
| `pnpm notes:drift` | Note 漂移候选 | `probes/analyze/notes-audit-probe.ts` |
| `pnpm notes:seal` | 归档封条校验/追加 | `tools/repo/notes-seal.ts` |
| `pnpm backlog:gc` | 归档剪枝（默认 dry-run，`-- --apply` 落盘） | `tools/repo/backlog-gc.ts` |
| `pnpm backlog:history` | 回溯归档 L0/L1/L2（`-- --list` 列 epoch） | `tools/repo/backlog-history.ts` |
| `pnpm gen:catalog` | 生成包目录索引（`-- --write` 写） | `tools/repo/gen-catalog.ts` |

## 4. 发布与分发

| 命令 | 用途 | 实现入口 |
|---|---|---|
| `pnpm release` | 发布主入口（按子参数执行 check/prepare/verify/stamp/all） | `tools/release/release.ts` |
| `pnpm release:check` | 发布就绪检查 | `tools/release/release.ts` |
| `pnpm release:prepare` | 生成 tarball 与手册 | `tools/release/release.ts` |
| `pnpm release:verify` | 全套发布验收（verify + 棘轮 + 真装冒烟） | `tools/release/release.ts` |
| `pnpm release:stamp` | 为当前发布版本打指纹戳与清单记录 | `tools/release/release.ts` |
| `pnpm release:shape` | 校验已导出 tarball 的 shipped 文件形状与链接 | `tools/release/shipped-shape.ts` |
| `pnpm release:all` | 串行准备、校验、落戳 | `tools/release/release.ts` |
| `pnpm market:hosted` | 托管市场索引一致性 | `tools/release/market-index.ts` |
