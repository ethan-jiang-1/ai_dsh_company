# Agent Note: `pnpm window --detach` 独立常驻观察窗（解决 Agent 后台任务回收杀窗）

Status: implemented

> Owns: `tools/dev/window.mjs#syncDetachedOutput`
> Pin: `tests/checks/dev-instance-and-probe.test.mjs`
> Supersedes: 部分 notes/implemented/process/2026-11-30-window-one-command-start.md

> （2026-12-06）；关联已修缺陷卡 = [`BUG-575`](../../../_backlog/_archive/fixed_bugs/BUG-575-pnpm-window-foreground-task-killed-on-agent-turn-or-restart.md)；两轮独立只读盲审 `APPROVE`（0 blocker）；触发与运行规则 = [`.agents/skills/web-window-ops/SKILL.md`](../../../.agents/skills/web-window-ops/SKILL.md) · [`docs/guides/demo-scenes.md`](../../../docs/guides/demo-scenes.md)。

## 问题

[2026-11-30-window-one-command-start.md](./2026-11-30-window-one-command-start.md) 曾把 `pnpm window` 设计为前台常驻并依赖 Agent CLI 的后台任务保活，在当时未具备独立进程核验与清理能力的前提下暂拒了 detached daemon；但真实运行中 Agent 会话/任务回收或 CLI server 重启会统一杀死后台任务进程组，导致观察窗与 `dsh` 在交付数秒后立即死亡（BUG-575）。与此同时，[单实例与锁守卫](./2026-12-05-dev-single-instance-and-lock-guard.md) 已补齐 `tmp/window/last.json`（含 `dshPid`）、`verifyPidIsDshInstance`、`--stop`、`--fresh` 与 `pnpm diagnose --live`，孤儿持锁前提已解除。

## 决定

在 [`tools/dev/window.mjs`](../../../tools/dev/window.mjs) 增加 `--detach` 模式并作为 Agent / SKILL 默认交付路径（不加 `--detach` 时保留无参前台 Ctrl-C 模式给人类终端）：

1. **无管道 `detached: true` + `0o600` 文件重定向**：`--detach` 下先以 `0o600` 打开 `<DSH_HOME>/tmp/window/detached.log`，使用 `detached: true` 与 `stdio: ['ignore', logFd, logFd]` 启动子进程并立即在父进程 `closeSync(logFd)`，彻底避免父进程退出后因管道破裂触发 `SIGPIPE`/`EPIPE`。
2. **UTF-8 流式边界安全读取**：`syncDetachedOutput` 与前台 `forward` 统一使用 `StringDecoder('utf8')` 增量读取启动输出并同步至 `bootOutput` / `stdout`，避免多字节中文停写信号或横幅跨块切分时解码损坏。
3. **启动失败清理与安全脱手**：`boot → roster → cdp-probe → stop-write` 自检阶段如遇异常退出、`bootMs` 超时或父进程收到 `SIGINT`/`SIGTERM`/`SIGHUP`，`stopChild` 清理子进程及经 `startedAt` 鲜度校验归属本次启动的 `company.json` `dshPid`；全绿写入 `last.json` 后移除启动期信号监听器、停止转发、`child.unref()`、输出 `READY <token URL>` 并 `process.exit(0)`。`stopExisting()` 同步清理 `last.json` 与 `detached.log`。

## 备选方案

- **仍靠 `stdio: 'pipe'` 在父进程 `detached: true` 退出前改无视**：父进程退出关闭读端后，子进程后续向 `stdout`/`stderr` 写任意一行都会因 `EPIPE`/`SIGPIPE` 退出，必须改重定向到 `0o600` 日志文件句柄。
- **直接把所有 `pnpm window` 无条件改成 detach**：人类直接在终端前运行往往希望实时看日志并随手 `Ctrl-C` 停窗，保留无参前台语义并在 `SKILL.md` / `demo-scenes.md` / `AGENTS.md` 默认传 `--detach` 更兼顾两边。
- **仅靠 `--fresh` 在每次重起前强杀重建**：解决不了刚刚交付给用户的 URL 在数秒后失效的问题。

## 后果

- **收益**：`pnpm window --detach` 输出 `READY <token URL>` 后父进程干净退出 `0`，`company.mjs` → `dsh` 独立存活跨越回合回收与 CLI server 重启；完全兼容幂等复用、`pnpm window --stop`、`--fresh` 与 `pnpm diagnose --live`。
- **已知边界**：`detached.log` 在单次长驻会话生命周期内只追加不按体积轮转（到下次 `--stop` / `--restart` / `--detach` 时覆盖或清理）；在 `ps`/`lsof` 均无法核验的极端受限环境中，仍依赖 `last.json` `0600` 与 `startedAt` 鲜度边界控制信号范围。

## 验证

- [`tests/checks/dev-instance-and-probe.test.mjs`](../../../tests/checks/dev-instance-and-probe.test.mjs)（`BUG-575` 回归用例）：隔离 temp home 下以独立子进程验证 `--detach` 后父进程退出、子进程持续写 stdout 无 `EPIPE`/`SIGPIPE`、`0o600` `detached.log`、`diagnose-probe --live --json` 报告 `ALIVE` 与零孤儿、二次 `--detach` 幂等复用及 `--stop` 停止进程并清状态/日志；未实现 `--detach` 时该用例因超期/未拦截参数直接 `exit 1` 报红。
- `node tools/dev/window.mjs --detach` 配合独立后续 Shell 执行 `pnpm diagnose --live`、`pnpm window --detach` 与 `pnpm window --stop`：实测真 `company-pack` 实例跨越进程边界存活、持锁归属当前实例且可完整停窗。
