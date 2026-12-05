---
status: 已结
opened: 2026-12-05
---

# 推敲：借鉴开发态单实例沙箱判活与同 Home session.lock 幽灵持有者清理机制

> 立卡：2026-12-05 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审）— APPROVE，0 blocker
>
> **结论/去向**：note — [单实例与锁守卫 Note](../../../notes/implemented/process/2026-12-05-dev-single-instance-and-lock-guard.md)

**问题与期望结果：** 借鉴自兄弟仓库 `ai_dsh_assitant/_backlog/_archive/settled_issues/261205-dev-single-instance-and-lock-contention-mechanism.md`。在本地启动插件观察窗（`pnpm window` / `pnpm company`）时，若当前仓库隔离 `DSH_HOME`（`runtime/harness-home`）中已存在脱离状态账本的幽灵 `dsh` 进程并持有会话文件内核锁（`vendor/dsh` `sessions/**/session.lock` 非阻塞 `flock(2)`），新启动的实例虽然仍能打开页面，但用户切换到已有会话发送消息时会立即触发原生 `session/writer-held`（`error.sessionInUse`「当前会话已被占用…」）导致消息未落盘。期望借鉴源卡的**沙箱安全判活**与**同 Home 持锁幽灵识别/清理**机制，消除本仓开发启停流程中的 PID 复用误判与幽灵持锁盲区。
**当前情况：**
- **本仓已有能力（不重复造轮子）**：
  1. Host 级公司数据写锁 `company-pack.lock`（[lease.ts](../../../packages/company-pack/src/host/run-bundle/lease.ts)）：同一 `DSH_HOME` 下第二个 writer 会暂停写公司数据并打印 `另一个 writer 正在使用这个 home（pid …）`；
  2. `pnpm window`（[window.mjs](../../../tools/dev/window.mjs)）：通过 `<DSH_HOME>/tmp/window/last.json` 实现幂等复用与 `--stop`，启动自检会扫描 `落点不安全|公司数据已停写` 并在父进程透传 `SIGINT`/`SIGTERM`/`SIGHUP`（[company.mjs](../../../tools/dev/company.mjs)）；
  3. 浏览器同源多 Tab 提醒横幅 [instance-guard.ts](../../../packages/company-pack/src/client/wiring/instance-guard.ts)。
- **相对源卡识别出的真实缺口**：
  1. **`company-pack.lock` 不覆盖 `session.lock` 争抢**：`company-pack.lock` 被占只会暂停公司数据写入，**不会阻止**第二个 `dsh` 进程启动；且 `pnpm company` 直起、`pnpm dsh` 启动或旧 `window` 崩溃丢失 `last.json` 留下的幽灵进程，`window.mjs` 完全感知不到——新实例仍可正常开窗，直到用户在会话里发消息才撞 `session/writer-held`；
  2. **`window.mjs` 的 `pidAlive()` 缺命令行/句柄强校验与沙箱 `EPERM` 回退**：当前 `pidAlive` 仅调用 `process.kill(pid, 0)`，若 `last.json` 过期且 PID 被无关进程复用，复用判定或 `--stop` 存在误判/误杀风险；若直接加 `ps` 校验，在受限沙箱（如 macOS Seatbelt 禁止 `ps`）会因 `EPERM` 退化；
  3. **`pnpm company` 无实例登记也无启动前同 Home 持锁检查**：并行运行或异常残留时缺乏统一的状态账本与 `--stop-home-holders` 类安全清场入口。
**未决问题：**
- 启动前检测到当前 `DSH_HOME` 存在脱离账本的幽灵持锁 `dsh` 进程时，默认策略是「fail-loud 报错点名 PID 与锁路径 + 提供 `--restart` / `--stop-home-holders` 显式清理」，还是在 `pnpm window` 默认路径自动清理孤儿进程（需评估与 `--home <dir>` 并行探索及测试车道隔离的边界）；
- `pnpm company` 是否也要写/读同一份 `<DSH_HOME>/tmp/` 实例账本，还是保持 `window.mjs` 独享复用语义、由共享库统一提供锁与活进程查询。
**下一步：** 暂不实施；待后续排障需求明确或用户点名本卡时，确认清场默认策略并补齐可执行验收标准。

## 范围与排除项

- **拟借鉴范围**：
  1. 在 `tools/lib/` 提取**沙箱安全的单实例判活原语**：`process.kill(pid, 0)` → `ps -p <pid> -o command=` 校验确实为当前仓库 `vendor/dsh` / `company` 进程 → **仅当 `ps` 因沙箱 `EPERM` 失败时**回退到 `lsof -p <pid>`（确认打开当前 `DSH_HOME` / `vendor/dsh`）与本地 `url` HTTP 可达性校验，防 PID 复用误杀；
  2. 为 `tools/dev/`（[window.mjs](../../../tools/dev/window.mjs) / [company.mjs](../../../tools/dev/company.mjs)）补齐**严格限定于当前指定 `DSH_HOME` 的** `sessions/**/session.lock` 与 `company-pack.lock` 持锁幽灵扫描与安全清理能力（`--stop-home-holders` 或 `--restart` 联动）；
  3. 评估结论（`/company-diagnostics` 与上游反馈）：`/company-diagnostics` 运行在会话命令通道内，在 `session/writer-held` 锁死该会话时无法送达，故会话锁排查统一由会话外的 `pnpm diagnose --live` 与 `window.mjs` 启动前守卫承担，不向 `packages/company-pack/` 增设冗余探测；暂不单独提交上游反馈（待后续 `vendor/dsh` 升级再随上游对齐核对）；
  4. 与 [live-dev-tab-incident-probe](2026-12-05-live-dev-tab-incident-probe.md) 共享同一份实例账本结构与进程/锁校验函数。
- **明确排除**：
  - 不修改 `vendor/dsh/` 内的 `session.lock`（`flock(2)`）或 `session/writer-held` 弹窗逻辑（遵守 `docs/policy.md` §P0）；
  - 绝不探测、列举或清理 `~/.dsh`（用户日用实例）或其他仓库目录的进程（遵守双 home 铁律与 [multi-human-runbook.md](../../../docs/guides/multi-human-runbook.md)）；
  - 不更改 `runtime/` 封闭七槽（账本继续住 `<DSH_HOME>/tmp/`，不新建 `runtime/state/`）。

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - [2026-11-30 观察窗 Note](../../../notes/implemented/process/2026-11-30-window-one-command-start.md)：确立了 `<DSH_HOME>/tmp/window/last.json` 幂等复用与「`--stop` 只认自己写的状态文件、不乱杀别人实例」边界——借鉴 `--stop-home-holders` 时必须严格做「PID 确属当前 repo + 当前隔离 `DSH_HOME`」双校验，并保留默认不越界杀无关进程的原则；
  - [2026-12-03 runtime 布局 Note](../../../notes/implemented/process/2026-12-03-runtime-layout-and-prune-contract.md) & [runtime.md](../../../docs/contracts/runtime.md)：实例账本留在 `<DSH_HOME>/tmp/`，测试夹具需在 `finally` 清理临时账本；
  - [dev-product-parity.mjs](../../../checks/gates/dev-product-parity.mjs)：对 `tools/dev/company.mjs` 的改动必须保持 `spawn(process.execPath, [cli, '--profile', 'company', ...])` 启动次序与 `tarball` 默认安装路径不变；
  - [run-ops.md](../../../docs/guides/run-ops.md) §1 & [tools/lib/core/runtime-home.mjs](../../../tools/lib/core/runtime-home.mjs)：禁止探测或操作 `~/.dsh`；
  - `notes/rejected/` 已核：无冲突否决项（`2026-09-29-redis-writing-collab-locks.md` 讨论的是协作文档远端写锁，与本地开发进程单实例治理无关）。
- **来源参考**：兄弟仓 `ai_dsh_assitant` 已结卡 `261205-dev-single-instance-and-lock-contention-mechanism.md`（实际落地时再结合本仓 `window.mjs` / `company.mjs` 现状精简实现）。

## 方案与取舍

1. **判活强化：`process.kill(0)` + `ps` + 沙箱 `EPERM` `lsof`/HTTP 双重回退**
   - 拒绝退化成纯 `process.kill(pid, 0)`：会引入 PID 复用误判与误杀风险；通过共享纯函数/驱动模块同时服务 `window.mjs` 复用校验、`--stop-home-holders` 与 `diagnose --live`。
2. **幽灵持锁治理范围：严格按 `DSH_HOME` 物理路径隔离**
   - 仅扫描当前目标 `DSH_HOME`（经 `requireDevHome` 或显式隔离 `--home` 校验，拒绝 OS home 与 `~/.dsh`）下的 `sessions/**/session.lock` 与 `company-pack.lock`，并对候选 PID 执行 `verifyPidIsDshInstance` 后再提示或清理。
3. **测试隔离要求**
   - 任何单测/集成测对账本与锁的模拟均须使用临时 `mkdtemp` 目录并在 `finally` 清理，不污染 `runtime/harness-home/tmp/`。

## 验收标准

| 行为（Behavior） | 命令 | 断言 / 红形态 |
|---|---|---|
| 沙箱 `ps` 报 `EPERM` 时回退 `lsof` 判活并防 PID 复用误杀 | `npx vitest run tests/tools/dev-instance.spec.ts` | `evaluateDshOpenNames` 匹配端口/home 句柄为真，无关进程或错误端口为假；放宽守卫即红 |
| 真进程 `EPERM` 模拟与同 Home `session.lock` 孤儿清理（禁碰 `~/.dsh`） | `node --test tests/checks/dev-instance-and-probe.test.mjs` | `PATH` 注入 `ps` `EPERM` shim 下识别真持锁进程、拒绝 `process.pid`、拒绝 `~/.dsh`、`stopHomeDshHolders` 清场退出 |
| `company.mjs` / `window.mjs` 启动次序与全仓门禁 | `pnpm verify && pnpm typecheck && pnpm lint && pnpm dup` | `dev-product-parity`、`runtime-layout`、`vendor-clean` 等全绿 |

## 落地证据

- 改了哪些系统面（路径）：`tools/lib/core/dev-instance.mjs`、`tools/drivers/dev-process.mjs`、`tools/dev/window.mjs`、`tools/dev/company.mjs`、`docs/guides/run-ops.md`、`.agents/skills/web-window-ops/SKILL.md`
- 实跑命令与结果：`npx vitest run tests/tools/dev-instance.spec.ts && node --test tests/checks/dev-instance-and-probe.test.mjs && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup`

## 关闭条件

- 完成上述未决问题拍板并确定是否落地，按 `_backlog/README.md` 五道门完成验收或离场归档。
