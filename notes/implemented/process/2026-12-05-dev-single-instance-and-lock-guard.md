# Agent Note: 开发态单实例沙箱判活与同 Home session.lock 幽灵持有者清理

Status: implemented

> Owns: `tools/lib/core/dev-instance.mjs`
> Pin: `tests/tools/dev-instance.spec.ts`
> Supersedes: 无

> （2026-12-05）
> 上游卡：[2026-12-05-dev-single-instance-and-lock-contention](../../../_backlog/_archive/settled_issues/2026-12-05-dev-single-instance-and-lock-contention.md)

## 问题

[window.mjs](../../../tools/dev/window.mjs) 此前仅凭 `process.kill(pid, 0)` 判断实例存活且只认 `<DSH_HOME>/tmp/window/last.json`，既存在 PID 复用误判/误杀风险，又对 `pnpm company`、崩溃残留或其它启动方式留在 `runtime/harness-home` 里继续持有 `sessions/**/session.lock`（`vendor/dsh` 非阻塞 `flock(2)`）的幽灵 `dsh` 进程完全盲视；在 macOS Seatbelt 等受限沙箱下，若单纯加 `/bin/ps` 校验还会因 `EPERM` 误判活实例为死。

## 决定

1. **抽离纯逻辑层与进程驱动层**：在 [dev-instance.mjs](../../../tools/lib/core/dev-instance.mjs) 统一实例账本结构（`<DSH_HOME>/tmp/window/last.json` 含 `dshPid` 与 `<DSH_HOME>/tmp/dev-instances/instance-*.json`，严守 [runtime.md](../../../docs/contracts/runtime.md) 封闭七槽）、`ps`/`lsof` 解析与沙箱回退纯判据 `evaluateDshOpenNames`（对 `home` 与打开路径同时 `realpathSync` 归一，消除 macOS `/var` ↔ `/private/var` 符号链接失配）；由 [dev-process.mjs](../../../tools/drivers/dev-process.mjs) 承接 `ps`/`lsof`/`kill` 驱动。
2. **沙箱 `EPERM` 双重回退防误杀**：`verifyPidIsDshInstance` 先 `kill(0)` 再跑 `ps -p <pid> -o command=`，仅当 `ps` 抛 `EPERM`/`EACCES` 时回退至 `lsof -p <pid>` 核对监听端口（匹配 `entry.url`）与目标 `DSH_HOME` / `vendor/dsh` 句柄，拒绝把无关进程（如测试跑者 `process.pid`）判为活实例。
3. **严格隔离同 Home 持锁扫描与清场**：`findLiveHomeHolders` 扫描当前隔离 `DSH_HOME` 下打开句柄与 `session.lock` / `company-pack.lock`（`lsof` 不可用时显式置 `available: false` 降级）；`stopHomeDshHolders` 经 [runtime-home.mjs](../../../tools/lib/core/runtime-home.mjs) `devHomeStatus` 拒绝 `~/.dsh`；[window.mjs](../../../tools/dev/window.mjs) 启动前检出孤儿持锁即 fail-fast 报 PID 并指路 `--fresh` / `--stop-home-holders`，[company.mjs](../../../tools/dev/company.mjs) 补充 `--stop-home-holders` 与实例账本生命周期清理。

## 备选方案

- **在 `window.mjs` 保留裸 `process.kill(pid, 0)`，只把旧 PID 判活**：无法解决 PID 复用误杀与沙箱 `EPERM` 下的身份核验，也看不见脱离 `last.json` 的幽灵持锁进程。
- **直接按源卡在 `runtime/state/start/` 建顶层账本目录**：违背 [runtime.md](../../../docs/contracts/runtime.md) 封闭七槽与 `runtime-layout.spec.ts` 静态门禁，故改为复用 `<DSH_HOME>/tmp/`（自动纳入 `prune-runtime.mjs` B 档清扫）。
- **普通 `pnpm window` 无条件强杀同 home 所有 `dsh` 进程**：会误伤人工刻意并行打开的 `pnpm company` 演示实例，故改为默认 fail-fast 报错点名，仅在显式 `--fresh` / `--stop-home-holders` 时清理。

## 后果

- **买到**：`pnpm window` 与 `pnpm company` 共享同一份隔离账本与抗 PID 复用判活契约，受限沙箱下判活不失效，孤儿持锁导致 `session/writer-held` 的现场可事前阻断并一键清理；`vendor/dsh/` 保持零改动。
- **付出**：依赖 `lsof` 识别跨进程持锁；当运行环境禁掉 `lsof` 时，工具会显式输出降级提示而非静默当作无锁冲突。

## 验证

- 纯逻辑与回归夹具：`tests/tools/dev-instance.spec.ts` 钉住 `ps`/`lsof` 解析、沙箱 `EPERM` 回退拒无关进程、账本复用判定与 `lsof` 降级提示（若回退逻辑放宽端口/句柄条件，该 spec 立刻变红）。
- 真进程与沙箱 `EPERM` 实跑：`tests/checks/dev-instance-and-probe.test.mjs` 通过 `PATH` 注入 `ps` `Operation not permitted` shim 验证真持锁进程识别、拒绝 `process.pid`、拒绝 `~/.dsh` 与 `stopHomeDshHolders` 清理闭环（删掉 `realpathSync` 归一时 macOS `/var` 夹具即红）。
