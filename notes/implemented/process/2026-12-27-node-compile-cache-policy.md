# Agent Note: 启用 NODE_COMPILE_CACHE（CI runner.temp 与本地仓内 cache）并维持 Node 24 基线

Status: implemented

> Owns: `tools/dev/env.sh#NODE_COMPILE_CACHE`
> Pin: `tests/repo/release/ci-cache-hygiene.spec.ts`
> Supersedes: 无

## 问题

CI 与本地开发链路包含高频短命 Node、`pnpm` 与 `tsx` 子进程（门禁、smoke、probe、pre-push）。未显式重定向 `NODE_COMPILE_CACHE` 时，Node/pnpm 编译缓存默认落在 CI runner 根分区 `/tmp` 上（存在写满根分区风险，上游 `vendor/dsh` CI 已显式重定向至 `runner.temp`）；同时“升级 Node 26 提速”的议题易反复重开，却不对应本仓真实瓶颈（串行单体 job、全量 `tsc` 文件扫描、子进程 spawn 数）。

## 决定

1. **CI 全量 Node job 重定向至 `runner.temp`**：在全部 5 条工作流的 7 个 Node/pnpm job（`ci.yml:ci-linux`、`fresh-clone.yml:{install-verify,setup-linux,install-channel}`、`drift-eval.yml:drift-eval`、`docker-smoke.yml:docker-smoke`、`sim-deploy.yml:sim-deploy`）中，于首个 `corepack`/`actions/setup-node`/`pnpm` 步骤之前将 `NODE_COMPILE_CACHE=${{ runner.temp }}/node-compile-cache` 写入 `$GITHUB_ENV`。纯 shell job `sim-deploy.yml:plan` 不注入；不做 `actions/cache` 跨 job 持久化；不改动 `tools/deploy/Dockerfile`。
2. **本地项目级默认落仓内 `runtime/cache/node-compile-cache`**：在唯一启动入口 `tools/dev/env.sh`（受 `[ -f "$_repo_root_dev/package.json" ]` 保护）与 `.githooks/pre-push` 中仅当 `NODE_COMPILE_CACHE` 未设置时导出 `<repo>/runtime/cache/node-compile-cache`。CI 或调用方显式设置值原样保留，允许通过 `NODE_DISABLE_COMPILE_CACHE=1` 关闭。不预先 `mkdir -p`，由 Node 进程退出时按需创建并按版本/架构/uid 隔离子目录。
3. **维持 Node 24 基线**：保持 `engines.node: "^24.22.3 || >=26.13.1"`、`.nvmrc` 为 `24`、CI `node-version: 24`，不因编译缓存议题升级 Node 26。重评估触发条件：Node 24 临近维护期结束、上游 `vendor/dsh` 默认运行时切到 26 且产物要求 26、或出现确证依赖 26 才能解决的问题。
4. **正确性与覆盖率边界**：V8 模块编译缓存与 `NODE_V8_COVERAGE`/覆盖率模式自动互斥，不改变覆盖率精度；本项是运行时透明字节码缓存，不构成跳过检查的磁盘判据旁路。

## 备选方案

- **本地写入 `~/.cache/node-compile-cache` 并新增 `.envrc`（direnv）**：违背 `docs/policy.md` §P4 零越界写 `$HOME` 铁律（Seatbelt `workspace-write` 沙箱下会静默受阻），且本仓单启动入口是 `tools/dev/env.sh`、未依赖 `direnv`——拒。
- **使用 `actions/cache` 跨 job 持久化 `NODE_COMPILE_CACHE`**：ephemeral 目录内单 job 命中已拿走主要收益；跨 job 命中率低、挤占 10 GB cache 配额并引入失效管理成本——拒。
- **升级 CI 与本地运行时至 Node 26 以换性能**：当前耗时大头是串行单体 job、全量 `tsc` 与 spawn 数量，Node 26 的 V8/Undici/Temporal 改动不解决这些瓶颈，反而引入迁移与 ABI 成本——拒。
- **向 `tools/deploy/Dockerfile` 或 `.githooks/pre-commit` 注入**：容器构建不继承宿主环境且运行态容器为长驻服务，受益极小；`pre-commit` 仅单次调用 `oxlint` shim——拒。

## 后果

- **买到**：CI 全部 Node/pnpm job 避开根分区 `/tmp` 堆积风险并吃到同 job 内模块编译缓存；本地 `env.sh` / `pre-push` 短命脚本免越界写 `$HOME` 且保持零弹窗兼容；明确了不升 Node 26 的重评估门限。
- **付出与边界**：单 job 收益有限，不替代拆分并行 job 或增量 typecheck 等结构性优化；覆盖率运行自动禁用编译缓存，不吃加速；缓存目录归入既有 `runtime/cache/` 封闭槽位，随 `tools/repo/prune-runtime.ts --include-cache` 整清，零新增清理代码。

## 验证

- [ci-cache-hygiene.spec.ts](../../../tests/repo/release/ci-cache-hygiene.spec.ts)：校验全部 7 个 Node job 在首个 `corepack`/`setup-node`/`pnpm` 前注入 `NODE_COMPILE_CACHE=${{ runner.temp }}/node-compile-cache`，纯 shell `sim-deploy.yml:plan` 未注入，且无 `actions/cache` 持久化 `node-compile-cache`/`runner.temp`；删掉任一步骤、移到 `corepack`/`setup-node` 之后、向 `plan` 注入或把缓存目录塞进 `actions/cache` 即红。
- [hooks-wiring.spec.ts](../../../tests/repo/release/hooks-wiring.spec.ts)：校验 `.githooks/pre-push` 可执行且在 `run-gates.ts` 前按未设置默认导出仓内 `runtime/cache/node-compile-cache`；去掉判空守卫或移到 `run-gates.ts` 后即红。
- [gates-negative.test.ts](../../../tests/checks/gates-negative.test.ts)：在 bash 与 zsh 下实测 `tools/dev/env.sh` 默认导出仓内缓存路径、保留调用方/CI 已有值，且无根 `package.json` 的临时夹具不导出；覆盖既有值或移除守卫即红。
- [runtime-layout.spec.ts](../../../tests/repo/structure/runtime-layout.spec.ts) 与 [repository-layout.spec.ts](../../../tests/tools/repository-layout.spec.ts)：确保 `runtime/cache/` 保持在封闭槽位注册表与 `docs/contracts/runtime.md` 中；写入未登记槽位即红。
- `pnpm verify`（`doc-budget`、`notes-format`、`notes-supersession`、`tracked-portability`、`md-links`）：守 `docs/contracts/runtime.md` 字节预算与 5% headroom、Note 三边与无收据语法、活文档入链与跨平台卫生；超预算、孤儿 Note、缺边或混入收据行即红。
