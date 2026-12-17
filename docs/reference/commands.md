# 命令参考（根 `package.json` 脚本全集）

> 什么时候读：查找本仓库所有可执行的 `pnpm <script>` 命令、用途与对应入口脚本时。
> 机械一致性：`checks/gates/command-refs.ts` 双向校验本文件与根 [`package.json`](../../package.json) `scripts` 键一一对应（新增或删除脚本须同 diff 更新本表）；非 `package.json` 的独立 `node` 检查/探针/工具入口清单见 [`checks/INDEX.generated.md`](../../checks/INDEX.generated.md)。

## 1. 环境初始化与本地运行

| 命令 | 用途 | 实现入口 |
|---|---|---|
| `pnpm run setup` | fresh clone 一键配置与构建验证（须带 `run` 避 pnpm 内建 `setup`；带参用 `tsx tools/dev/setup.ts`） | `tools/dev/setup.ts` |
| `pnpm prepare` | 安装仓库 git hooks（pre-push 接线） | `tools/dev/hooks-install.mjs` |
| `pnpm bundle:init` | 初始化 dev 盘 `company-workspace/.dsh-company/`（不覆盖已有盘） | `tools/dev/bundle-init.ts` |
| `pnpm methods:init` | 初始化或同步公司方法层目录 | `tools/dev/methods-init.ts` |
| `pnpm e2e:clean` | 清理 E2E 运行时 `runtime/e2e/`（默认 dry-run；`--apply` 删除；`--legacy` 清 dev home 旧会话；`--all` 两者；保留 `team-sim/`） | `tools/repo/e2e-clean.ts` |
| `pnpm company` | repo dev-only：打包 + `plugin add file:` + 启动 Web 观察窗（支持 `--no-open` / `--link` / `--install-only`） | `tools/dev/company.ts` |
| `pnpm window` | 起观察窗 + 自检，尾行 `READY <token URL>`；支持 `--detach` / `--stop` / `--no-probe` | `tools/dev/window.ts` |
| `pnpm dev:pack` | 监听 `packages/company-pack/src` 增量重编类型、双半产物并刷新 `.build-fingerprint`（配合 `pnpm company --link` 迭代） | `tsc -b --watch` / `tsdown --watch` |
| `pnpm dsh` | 从钉 SHA 的 `vendor/dsh` 源码运行 DSH CLI（先 `source tools/dev/env.sh`） | `vendor/dsh/apps/cli/src/bin.ts` |

## 2. 门禁、静态检查与测试回归

| 命令 | 用途 | 实现入口 |
|---|---|---|
| `pnpm verify` | 执行全量结构门禁（`checks/gates/` 全集）；支持 `--only <id>` / `--fail-fast` / `--list` / `--verbose` / `--no-cache` | `checks/run-gates.ts` |
| `pnpm test` | 运行 Vitest keyless 回归测试全集 | `vitest run` |
| `pnpm test:spec` | 运行 Vitest 单元/契约 spec（`pnpm test` 别名） | `vitest run` |
| `pnpm test:checks` | 运行 `tests/checks/*.test.ts` 门禁自测与变异断言 | `vitest.checks.config.ts` |
| `pnpm test:coverage` | 运行 Vitest 并产出 V8 覆盖率报告 | `vitest run --coverage` |
| `pnpm test:e2e` | 运行 keyless `*.e2e.ts` 端到端车道 | `checks/lanes/keyless-lane.ts` |
| `pnpm test:entry` | 运行 keyless `*.entry.ts` 真实入口车道 | `checks/lanes/keyless-lane.ts` |
| `pnpm smoke:fast` | 运行 pre-push 快速无头车道（4 项核心烟测） | `checks/lanes/fast-lane.ts` |
| `pnpm smoke:surface` | 按改动面一键运行真入口车道（`client-load`/`preset`/`replay`；支持 `--all`/`--paths`） | `checks/pre-push-surfaces.ts` |
| `pnpm smoke:all` | 运行全量 keyless 周检车道 | `checks/lanes/keyless-lane.ts` |
| `pnpm coverage:ratchet` | 执行覆盖率棘轮检查（只升不降 + 新文件下限） | `checks/audit/coverage-ratchet.ts` |
| `pnpm typecheck` | 先编 `packages/company-pack`，再并发检查四套 `tsconfig.test-*.json` 与 `tsconfig.scripts.json` | `tools/dev/typecheck.ts` |
| `pnpm lint` | 运行 oxlint 与 `company-static-audit --strict` | `checks/audit/oxlint-check.ts` |
| `pnpm lint:fix` | 运行 oxlint `--fix` 自动修复风格规则 | `checks/audit/oxlint-check.ts` |
| `pnpm lint:staged` | 对暂存 TS/TSX 跑快速无类型感知 oxlint（`.oxlintrc.staged.json`） | `oxlint` |
| `pnpm dup` | 运行 jscpd 重复代码扫描（0 克隆门禁） | `.jscpd.json` |

> `verify` 参数面为什么这么定 = [Note](../../notes/implemented/process/2026-12-08-single-gate-verify-rerun.md)。

## 3. 诊断、只读审计与目录生成

| 命令 | 用途 | 实现入口 |
|---|---|---|
| `pnpm orient` | keyless 只读运行态全景（home、凭据、profiles、run trace） | `probes/analyze/orient-probe.ts` |
| `pnpm diagnose` | 读取会话日志输出失败摘要（支持 `--session <slug>/<id>`） | `probes/analyze/diagnose-probe.ts` |
| `pnpm notes:audit` | `notes/` 审计：死路径、取代回链、孤儿 `rejected`、收据与三边 | `probes/analyze/notes-audit-probe.ts` |
| `pnpm notes:for` | 按 `<path>` 查活跃 Note（`Owns` 置顶 + `rejected` + 合同反查；考古 `--archived`） | `probes/analyze/notes-audit-probe.ts` |
| `pnpm notes:drift` | 漂移候选：owner 面晚于 Note 最后编辑（git 待读队列） | `probes/analyze/notes-audit-probe.ts` |
| `pnpm notes:seal` | 归档封条校验/追加（只追加） | `tools/repo/notes-seal.ts` |
| `pnpm backlog:gc` | 归档池三层代谢剪枝（默认 dry-run；`-- --apply` 落盘 L1 `ledger.json`） | `tools/repo/backlog-gc.ts` |
| `pnpm backlog:history` | 只读回溯归档 L0 热池 / L1+L2 Git 历史对象（`-- --list` 列 epoch） | `tools/repo/backlog-history.ts` |
| `pnpm gen:catalog` | 校验或生成 `docs/reference/package-catalog.generated.md`（`-- --write` 写入） | `tools/repo/gen-catalog.ts` |

## 4. 发布与分发

| 命令 | 用途 | 实现入口 |
|---|---|---|
| `pnpm release` | 发布主入口（按子参数执行 check/prepare/verify/stamp/all） | `tools/release/release.ts` |
| `pnpm release:check` | 检查 `_dist/` 与源码指纹的发布就绪状态 | `tools/release/release.ts` |
| `pnpm release:prepare` | 生成 `_dist/` tarball 与安装手册两件套 | `tools/release/release.ts` |
| `pnpm release:verify` | 全套发布验收（`verify`、`coverage:ratchet`、真实 tarball 安装与入口冒烟） | `tools/release/release.ts` |
| `pnpm release:stamp` | 为当前发布版本打指纹戳与清单记录 | `tools/release/release.ts` |
| `pnpm release:shape` | 校验已导出 tarball 的 shipped 文件形状与链接 | `tools/release/shipped-shape.ts` |
| `pnpm release:all` | 串行执行准备、校验与落戳完整发布流 | `tools/release/release.ts` |
| `pnpm market:hosted` | 检查托管市场索引与发布包一致性 | `tools/release/market-index.ts` |
