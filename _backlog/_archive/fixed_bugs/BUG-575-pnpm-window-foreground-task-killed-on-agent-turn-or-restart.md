---
status: 已修
severity: P1
opened: 2026-12-06
---

# BUG-575：pnpm window 前台常驻依赖 agent 后台任务保活，任务回收/服务重启后观察窗立即死亡

> 严重级别：P1（重要）｜发现：2026-12-06｜状态：已修｜审查：agent（`fa7f0d1b-a282-445e-aea6-54434daab332` / `cd2266ad-a147-4871-bdfd-3bcbe2481373` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：note — [独立常驻观察窗 Note](../../../notes/implemented/process/2026-12-06-window-detach-daemon.md)（部分取代 [2026-11-30 Note](../../../notes/implemented/process/2026-11-30-window-one-command-start.md)）

## 症状

1. Agent 按 [web-window-ops SKILL](../../../.agents/skills/web-window-ops/SKILL.md) 第 2 步在后台任务中运行 `source tools/dev/env.sh && pnpm window`，拿到 `PASS roster 11/11`、`PASS 真页面` 与 `READY http://127.0.0.1:<port>/?token=<redacted>` 并交付用户。
2. 约数秒后（任务结束回收或 CLI server 重启），后台任务被取消（`Tool execution was canceled` / server restart），连带杀死 `window.mjs` 与 `dsh` 进程；用户打开交付 URL 时服务已不可访问。
3. 现场 `pnpm diagnose --live` 报告 `Ledger: pid=45015 dshPid=45289 (DEAD)`、`Company Lease: stale (pid 45289)`、`Live Home Holders (0)`。

## 运行面

`tooling`（`tools/dev/window.mjs` 启动模式与进程生命周期）+ 指令/技能面（`.agents/skills/web-window-ops/SKILL.md`、`docs/guides/demo-scenes.md`）。不涉及 `packages/company-pack/` 或 `vendor/dsh/`。

## 复现

```sh
# 1. 按当前 web-window-ops SKILL.md 在 agent 后台任务中运行前台常驻窗口
source tools/dev/env.sh && pnpm window
# 2. 等待输出 READY 后，模拟/触发后台任务取消或 CLI server 重启（向后台任务进程组发 SIGTERM/SIGHUP）
# 3. 检查实况：窗口已死、租约过期、端口无监听
source tools/dev/env.sh && pnpm diagnose --live
```

2026-12-05 实测对照证据（token 已脱敏）：
- 前台后台任务方式：15:11:53 启动成功（`boot 5.8s`、`PASS roster 11/11`、`PASS 真页面`、`ready 11.0s`），15:12:31 任务被取消后 `dshPid=45289 (DEAD)`、`Company Lease: stale`、`Live Home Holders (0)`。
- 对照实验（`detached: true` + `unref()` 启动）：15:15:59 启动成功（`dshPid=75603`，端口 `64397`），先后跨越启动命令退出与 15:22:32 CLI server 重启，`pnpm diagnose --live` 均报告 `Ledger: pid=75577 dshPid=75603 (ALIVE)`、`Company Lease: held (pid 75603)`、`HTTP_CODE=401`。

## 根因与证据

- **根因 1（架构假设失效）**：`tools/dev/window.mjs` 设计为前台常驻，依靠 agent 后台任务保活，并在 `window.mjs` 收到 `SIGINT`/`SIGTERM`/`SIGHUP` 时向 `company.mjs` → `dsh` 转发终止信号；然而 agent CLI 的后台任务在会话/任务回收或 server 重启时会被统一终止，无法充当跨轮次守护容器。
- **根因 2（历史 ADR 前提已过期）**：[2026-11-30-window-one-command-start.md](../../../notes/implemented/process/2026-11-30-window-one-command-start.md) 备选方案节曾因担心留下无人管理的孤儿 writer lease（BUG-284 同类）而否决 detached daemon；但 2026-12-05 的 [2026-12-05-dev-single-instance-and-lock-guard.md](../../../notes/implemented/process/2026-12-05-dev-single-instance-and-lock-guard.md) 已补齐 `tmp/window/last.json`（`0600`，含 `pid`/`dshPid`）、`verifyPidIsDshInstance`、`--stop`、`--fresh` 与 `pnpm diagnose --live`，孤儿持锁风险已被收口。
- **根因 3（指令层放大）**：`.agents/skills/web-window-ops/SKILL.md` 第 2 步与 [demo-scenes.md](../../../docs/guides/demo-scenes.md) 明确指引 agent 在后台任务跑 `pnpm window`，导致每次「启动一下这个插件」首轮必踩坑。

## 失败类与同类排查

- 失败类：#8 子进程 / 沙箱 / 并发写（见 [failure-classes.md](../../../tests/failure-classes.md)）及 #12 文档 / 指针契约（`SKILL.md` 启动指引与实际运行生命周期失配）。
- 同类排查：
  - `tools/dev/window.mjs`：目前无 `--detach` 开关，始终前台驻留并挂接父进程信号；
  - `tools/dev/company.mjs`：定位是薄启动/同形安装器，保持前台 `exec` 语义合理，不迁入自检或守护逻辑；
  - `.agents/skills/web-window-ops/SKILL.md`、`docs/guides/demo-scenes.md`、`docs/reference/commands.md`：均写「后台任务里跑 `pnpm window`」，需随 `--detach` 同 diff 更新。

## 修复方案与范围

- **根因修法**：在 `tools/dev/window.mjs` 增加 `--detach` 选项（保留无参数默认前台常驻，供人类终端 Ctrl-C 使用）：
  - `--detach` 下以 `detached: true` 拉起隔离观察窗并重定向日志至 `0600` 的 `$DSH_HOME/tmp/window/`（gitignored），等同一实例完成 `boot → roster 11/11 → cdp-probe → 写 last.json` 并输出 `READY <token URL>` 后父进程退出 0；服务继续独立常驻，且完全兼容幂等复用、`pnpm window --stop`、`--fresh` 与 `pnpm diagnose --live`。
- **改动面**：`tools/dev/window.mjs`、`.agents/skills/web-window-ops/SKILL.md`、`docs/guides/demo-scenes.md`、`docs/reference/commands.md`、`AGENTS.md`、`notes/implemented/process/2026-12-06-window-detach-daemon.md`、`notes/implemented/process/2026-11-30-window-one-command-start.md`、`tests/checks/dev-instance-and-probe.test.mjs`。
- **不改面**：`vendor/dsh/` 零改动；`packages/company-pack/` 不改动；`tools/dev/company.mjs` 保持前台同形安装语义。
- **材料性与留痕建议**：属**材料性**（触及既有 `notes/implemented/` 决定与常设 Skill/文档），已按用户授权落地为独立 Note [2026-12-06-window-detach-daemon.md](../../../notes/implemented/process/2026-12-06-window-detach-daemon.md) 并部分取代 [2026-11-30-window-one-command-start.md](../../../notes/implemented/process/2026-11-30-window-one-command-start.md)。

## 已修判定

- 跑 `source tools/dev/env.sh && pnpm window --detach` 完成同形安装、`roster 11/11` 与真页面探针后打印 `READY` 并以 exit 0 返回；
- 父进程退出后另起独立命令执行 `source tools/dev/env.sh && pnpm diagnose --live`，确认 `Ledger` 为 `ALIVE`、`Company Lease: held`、端口 HTTP 可达；
- 再次执行 `pnpm window --detach`（或 `pnpm window`）秒级幂等复用同一 URL；执行 `pnpm window --stop` 干净停掉进程并清空 `last.json`；
- `tests/checks/dev-instance-and-probe.test.mjs` 新增含 `BUG-575` 标题的具名回归守卫红→绿，且 `pnpm verify` 全绿。

## 修复证据

- 改动面：`tools/dev/window.mjs`、`tests/checks/dev-instance-and-probe.test.mjs`、`.agents/skills/web-window-ops/SKILL.md`、`docs/guides/demo-scenes.md`、`docs/reference/commands.md`、`AGENTS.md`
- 红：改前实跑 `node --test tests/checks/dev-instance-and-probe.test.mjs` → `BUG-575` 失败（`expected --detach exit 0 ... 1 !== 0`）
- 绿：改后复跑 `node --test tests/checks/dev-instance-and-probe.test.mjs` → 6/6 PASS（另有真机 `pnpm window --detach` → 独立 Shell `pnpm diagnose --live` ALIVE → 二次复用 → `pnpm window --stop` 清理全绿）
- 提交：commit 21b71132
