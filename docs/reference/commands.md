# 命令参考（根 `package.json` 脚本全集）

> 查根 `package.json` 全部 `pnpm <script>` 命令。`checks/gates/command-refs.ts` 双向校验本表与 [`package.json`](../../package.json) `scripts`；独立入口见 [`checks/INDEX.generated.md`](../../checks/INDEX.generated.md)。

## 1. 环境与本地运行

| 命令 | 用途 | 入口 |
|---|---|---|
| `pnpm run setup` | fresh clone 一键配置（须带 `run`） | `tools/dev/setup.ts` |
| `pnpm prepare` | 安装 git hooks | `tools/dev/hooks-install.mjs` |
| `pnpm bundle:init` | 初始化 dev 盘（不覆盖已有盘） | `tools/dev/bundle-init.ts` |
| `pnpm methods:init` | 初始化/同步方法层目录 | `tools/dev/methods-init.ts` |
| `pnpm e2e:clean` | 清 E2E 运行时（默认 dry-run，`--apply` 删） | `tools/repo/e2e-clean.ts` |
| `pnpm company` | dev 打包安装并起观察窗 | `tools/dev/company.ts` |
| `pnpm dev:team` | 2–3 节点协作（`--with-hub` 起 Hub） | `tools/dev/team.ts` |
| `pnpm deploy:sim` | 多容器协作模拟（验收走 P-E-V） | `tools/sim/deploy/run.ts` |
| `pnpm window` | 起观察窗 + 自检（尾行 `READY <URL>`） | `tools/dev/window.ts` |
| `pnpm build:client` | 构建 pack 双半产物并写指纹 | `tools/dev/build-client.ts` |
| `pnpm dev:pack` | 监听 src 增量重编并刷指纹 | `tsc -b --watch` / `tsdown --watch` |
| `pnpm dsh` | 跑钉 SHA 的 vendor DSH CLI | `vendor/dsh/apps/cli/src/bin.ts` |

## 2. 门禁、静态检查与测试

| 命令 | 用途 | 入口 |
|---|---|---|
| `pnpm verify` | 全量结构门禁（支持 `--only`/`--fail-fast`/`--list`） | `checks/run-gates.ts` |
| `pnpm test` | Vitest keyless 回归全集 | `vitest run` |
| `pnpm test:spec` | Vitest 单元/契约 spec（`test` 别名） | `vitest run` |
| `pnpm test:checks` | `tests/checks/*.test.ts` 门禁自测 | `vitest.checks.config.ts` |
| `pnpm test:coverage` | Vitest + V8 覆盖率报告 | `vitest run --coverage` |
| `pnpm test:e2e` | keyless `*.e2e.ts` 车道 | `checks/lanes/keyless-lane.ts` |
| `pnpm test:entry` | keyless `*.entry.ts` 真入口车道 | `checks/lanes/keyless-lane.ts` |
| `pnpm smoke:fast` | pre-push 快速无头车道 | `checks/lanes/fast-lane.ts` |
| `pnpm smoke:surface` | 按面跑真入口车道（`--all`/`--paths`） | `checks/pre-push-surfaces.ts` |
| `pnpm smoke:all` | 全量 keyless 周检车道 | `checks/lanes/keyless-lane.ts` |
| `pnpm audit:escape` | 逃逸率与复发熔断审计 | `checks/audit/escape-rate-audit.ts` |
| `pnpm audit:authorship` | 稿件署名与版本一致审计 | `checks/audit/authorship-audit.ts` |
| `pnpm audit:journal` | 收工留痕缺席审计 | `checks/audit/journal-audit.ts` |
| `pnpm audit:deliverables` | 成品交付与质量环审计 | `checks/audit/deliverables-check.ts` |
| `pnpm audit:quality-loop` | 质量环审计 | `checks/audit/quality-loop-audit.ts` |
| `pnpm audit:tool-usage` | 工具声明 vs 调用审计 | `checks/audit/tool-usage-audit.ts` |
| `pnpm audit:surface-matrix` | preset 声明 vs 运行时面审计 | `checks/audit/surface-matrix-audit.ts` |
| `pnpm audit:refactor-drift` | 重构零漂移测试指纹对比 | `checks/audit/refactor-drift-audit.ts` |
| `pnpm coverage:ratchet` | 覆盖率棘轮（只升不降 + 新文件下限） | `checks/audit/coverage-ratchet.ts` |
| `pnpm typecheck` | 编 pack 并并发检全部 tsconfig 面 | `tools/dev/typecheck.ts` |
| `pnpm lint` | oxlint + `company-static-audit --strict` | `checks/audit/oxlint-check.ts` |
| `pnpm lint:fix` | oxlint `--fix` 自动修风格 | `checks/audit/oxlint-check.ts` |
| `pnpm lint:staged` | 暂存 TS/TSX 快速 oxlint | `oxlint` |
| `pnpm dup` | jscpd 重复代码门禁（0 克隆） | `.jscpd.json` |

> `verify` 参数面 = [Note](../../notes/implemented/process/2026-12-08-single-gate-verify-rerun.md)。

## 3. 诊断、审计与归档杠杆

| 命令 | 用途 | 入口 |
|---|---|---|
| `pnpm orient` | keyless 运行态全景 | `probes/analyze/orient-probe.ts` |
| `pnpm diagnose` | 会话失败摘要（`--session`） | `probes/analyze/diagnose-probe.ts` |
| `pnpm notes:audit` | `notes/` 死链与三边审计 | `probes/analyze/notes-audit-probe.ts` |
| `pnpm notes:for` | 按路径查活跃 Note（`--archived` 考古） | `probes/analyze/notes-audit-probe.ts` |
| `pnpm notes:for-diff` | 按 `git diff` 批量查关联 Note 与 `rejected/` | `probes/analyze/notes-audit-probe.ts` |
| `pnpm notes:drift` | Note 漂移候选 | `probes/analyze/notes-audit-probe.ts` |
| `pnpm notes:archive` | 归档 Note（插 `Archived:` + 改活入链 + 封存） | `tools/repo/notes-archive.ts` |
| `pnpm notes:seal` | 归档封条校验/追加 | `tools/repo/notes-seal.ts` |
| `pnpm backlog:close` | 一键结案归档卡（改头/搬迁/改链/双边表） | `tools/repo/backlog-close.ts` |
| `pnpm backlog:gc` | 归档剪枝（默认 dry-run，`-- --apply` 落盘） | `tools/repo/backlog-gc.ts` |
| `pnpm backlog:history` | 回溯归档 L0/L1/L2（`-- --list` 列 epoch） | `tools/repo/backlog-history.ts` |
| `pnpm gen:catalog` | 生成包目录索引（`-- --write` 写） | `tools/repo/gen-catalog.ts` |

## 4. 发布与分发

| 命令 | 用途 | 入口 |
|---|---|---|
| `pnpm release` | 发布主入口（check/prepare/verify/stamp/all） | `tools/release/release.ts` |
| `pnpm release:check` | 发布就绪检查 | `tools/release/release.ts` |
| `pnpm release:prepare` | 生成 tarball 与手册 | `tools/release/release.ts` |
| `pnpm release:verify` | 发布验收（verify + 棘轮 + 真装冒烟） | `tools/release/release.ts` |
| `pnpm release:stamp` | 写版本指纹戳与清单 | `tools/release/release.ts` |
| `pnpm release:shape` | 校验 tarball shipped 形状与链接 | `tools/release/shipped-shape.ts` |
| `pnpm release:all` | 串行准备、校验、落戳 | `tools/release/release.ts` |
| `pnpm market:hosted` | 托管市场索引一致性 | `tools/release/market-index.ts` |
