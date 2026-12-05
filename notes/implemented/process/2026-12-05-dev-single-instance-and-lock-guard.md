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

1. **抽离纯逻辑层与进程驱动层**：在 [dev-instance.mjs](../../../tools/lib/core/dev-instance.mjs) 统一实例账本结构（`<DSH_HOME>/tmp/window/last.json` 含 `dshPid` 与 `<DSH_HOME>/tmp/dev-instances/instance-*.json`，严守 [runtime.md](../../../docs/contracts/runtime.md) 封闭七槽）、`ps`/`lsof` 解析、实例复用判据 `instanceReusable` 与沙箱回退纯判据 `evaluateDshOpenNames`（对 `home` 与打开路径同时 `realpathSync` 归一，消除 macOS `/var` ↔ `/private/var` 符号链接失配）；由 [dev-process.mjs](../../../tools/drivers/dev-process.mjs) 承接 `ps`/`lsof`/`kill` 驱动（`terminatePid` 仅定向发单进程信号，不再盲目按 `-pid` 杀进程组）。
2. **沙箱 `EPERM` 与跨 Home 双向防误杀**：`verifyPidIsDshInstance` 先 `kill(0)` 再跑 `ps -p <pid> -o command=`；正常分支传入 `url` 时严格核对监听端口（`lsof` 正常执行且无监听端口时不再跳过直接放行），未传 `url` 时结合 `--home` 参数、打开句柄、本 home 活账本与启动时间校验归属，拒绝把其它 home（如 `~/.dsh`）的进程误判为本实例；仅当 `ps` 抛 `EPERM`/`EACCES` 时回退至 `lsof -p <pid>` 核对监听端口与目标 `DSH_HOME` / `vendor/dsh` 句柄。
3. **严格隔离同 Home 持锁扫描与清场**：`findLiveHomeHolders` 扫描当前隔离 `DSH_HOME` 下 `lsof` 打开句柄与 `session.lock`，并结合盘面 `company-pack.lock`（`readCompanyLeaseFile` + `120s` 心跳窗口）补齐 `lease.ts` 写盘后关闭 fd 时的锁持有人感知（`lsof` 不可用时显式置 `available: false`）；`readCompanyLeaseFile` 对「pid 活着但无法证明 DSH 身份」（如沙箱 `ps` EPERM）返回 `held-unverified`，`findLiveHomeHolders` 仍报告 `hasCompanyLease: true` / `isDsh: false`，`stopHomeDshHolders` 只对 `isDsh: true` 发信号；`window --stop` 对自己 0600 状态文件记录的 `dshPid` 在 pid 活着时发 `SIGTERM`（未验证不 SIGKILL；只有身份核验通过才 SIGKILL），并先判 pid 活、再做身份核验，避免僵尸/受限沙箱白等。`stopHomeDshHolders` 默认排除自身 `pid`/`ppid` 并经 [runtime-home.mjs](../../../tools/lib/core/runtime-home.mjs) `devHomeStatus` 拒绝 `~/.dsh`；[window.mjs](../../../tools/dev/window.mjs) 复用 `instanceReusable` 判定健康复用、启动前检出孤儿持锁即 fail-fast；[company.mjs](../../../tools/dev/company.mjs) 补充 `--stop-home-holders` 与实例账本生命周期清理。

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
- 无 fd 的 lease-only 持有者：`tests/checks/dev-instance-and-probe.test.mjs` 的 `findLiveHomeHolders` 与 `window --stop` 优雅停止用例；把 `held-unverified` 分支移除、或 `stopHomeDshHolders` 不再按 `isDsh` 过滤即红。
