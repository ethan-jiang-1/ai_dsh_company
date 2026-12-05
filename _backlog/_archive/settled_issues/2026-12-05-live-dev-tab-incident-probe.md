---
status: 已结
opened: 2026-12-05
---

# 推敲：借鉴跨仓「开发对话 ↔ 运行态插件 Tab」现场定位与 dev-only 黑匣子机制

> 立卡：2026-12-05 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审）— APPROVE，0 blocker
>
> **结论/去向**：note — [live 现场诊断 Note](../../../notes/implemented/process/2026-12-05-live-dev-tab-diagnostics.md)

**问题与期望结果：** 借鉴自兄弟仓库 `ai_dsh_assitant/_backlog/_archive/settled_issues/261205-generic-dev-tab-incident-probe.md`。在开发会话（左 Tab）与 `pnpm window` / `pnpm company` 启动的运行态插件 Web UI（右 Tab）之间切换调试时，当用户在浏览器端遇到报错弹窗（如 `vendor/dsh` 原生 `error.sessionInUse`「当前会话已被占用…」）、接口非 2xx 异常、JS 异常或页面无响应并询问「刚才那边发生了什么」时，期望能有一条**不改 `vendor/dsh/`、不污染生产 `packages/company-pack/`、跨插件仓通用思路**的现场诊断入口，一键看清「当前 `DSH_HOME` 下活着的 `dsh` 实例 vs 账本、幽灵进程、`session.lock` 持锁冲突、浏览器黑匣子事件与近期会话/宿主日志」。
**当前情况：**
- **本仓已有能力（不重复造轮子）**：
  1. 客户端错误环 [error-ring.ts](../../../packages/company-pack/src/client/wiring/error-ring.ts)（`window.__DSH_COMPANY_ERRORS__`）可经 `/company-diagnostics client-error` 写入 `<DSH_HOME>/logs/company-client-errors.log`（见 [client-diagnostics.ts](../../../packages/company-pack/src/host/commands/client-diagnostics.ts)）；
  2. 宿主日志环与轮转文件 `<DSH_HOME>/logs/company-host.log`（[host-observability.ts](../../../packages/company-pack/src/host/logging/host-observability.ts)）；
  3. 离线诊断入口 `pnpm diagnose` / `pnpm diagnose --tree`（[diagnose-probe.mjs](../../../probes/analyze/diagnose-probe.mjs)）可关联会话日志、`company-host.log` 与 `company-client-errors.log`；
  4. 开发态排障 overlay [debug.overlay.yml](../../../tools/dev/overlays/debug.overlay.yml) 与 `pnpm window`（[window.mjs](../../../tools/dev/window.mjs)）。
- **相对源卡识别出的真实缺口**：
  1. **缺少运行态实时视图（`diagnose --live`）**：`pnpm diagnose` 目前仅做离线会话与静态日志分析，无法一次性盘点当前 `DSH_HOME` 的活 `dsh` 进程、账本外幽灵进程，以及 `sessions/**/session.lock`（`flock`）持锁 PID 与 `LOCK CONTENTION` 冲突；
  2. **浏览器侧上报盲区**：`error-ring.ts` 只捕获 `error` / `unhandledrejection` / `console.error`，未捕获 `vendor/dsh` 原生 `role="alert"` Toast 弹窗文本与非 2xx HTTP/fetch 失败；且其上报通道依赖有活跃会话才能执行 `/company-diagnostics client-error`，在**无活跃会话**或**会话正被 `session/writer-held` 锁住**时，错误滞留内存队列无法落盘；
  3. **缺少 dev-only Tab 身份标签**：开发态运行多个 DSH 插件实例时，浏览器标题缺少端口/dev 标识（生产态仅显示角色徽标）。
**未决问题：**
- dev-only 黑匣子插件在 `pnpm window` / `pnpm company` 中是默认通过 `--patch` 挂载，还是作为可选开关（如 `--diag` 或并入 [debug.overlay.yml](../../../tools/dev/overlays/debug.overlay.yml)），以及如何在 [dev-product-parity.md](../../../docs/guides/dev-product-parity.md) 登记允许差异；
- 本卡与同源借鉴卡 [dev-single-instance-and-lock-contention](2026-12-05-dev-single-instance-and-lock-contention.md) 共用的「沙箱安全 PID 判活与 `session.lock` 扫描」纯函数边界如何收口到 `tools/lib/`。
**下一步：** 暂不实施；待后续需要加强运行态排障体验或用户点名本卡时，确认上述未决边界并补齐可执行验收标准。

## 范围与排除项

- **拟借鉴范围**：
  1. 为 `pnpm diagnose` 增加 `--live [--json]` 实时运行态探针：对照 `<DSH_HOME>` 实例账本与实际活 `dsh` 进程（标出幽灵进程）、扫描 `sessions/**/session.lock` 与 `company-pack.lock` 持锁归属（`lsof` 不可用时显式标注降级而非谎报「无锁冲突」）、读取 dev 黑匣子快照/日志并与近期会话摘要同屏输出；保持通用核与本仓语义解耦，可选挂载仓内适配器把 `sessionId` 翻译成公司角色/动议名；
  2. 参考源卡「零依赖 dev-only 侧挂插件 + dev overlay」模式，在 `tools/dev/` 与 `tools/dev/overlays/` 下增加仅开发态挂载的轻量黑匣子（捕获 `role="alert"`、`fetch` 非 2xx、`window.error`/`unhandledrejection`、可选 `[<plugin> :<port>]` 标题后缀，并通过轻量 HTTP 端点写入 `<DSH_HOME>/logs/dev-blackbox.jsonl`——token/密钥脱敏、Host 端点未启用时前端静默降级且不依赖活跃会话）；
  3. 同步更新运行态排障文档（[run-ops.md](../../../docs/guides/run-ops.md)）与观察窗技能指引（如 [web-window-ops](../../../.agents/skills/web-window-ops/SKILL.md)）。
- **明确排除**：
  - 不修改 `vendor/dsh/` 任何受控文件（遵守 `docs/policy.md` §P0）；
  - 不把实验/调试黑匣子插件写入 `packages/company-pack/cordis.patch.yml` 或生产客户端 bundle（`packages/company-pack/src/client/`）；
  - 不新增顶层 `runtime/` 槽位或 `probes/` 顶层探针文件（遵守 [runtime.md](../../../docs/contracts/runtime.md) 封闭七槽与 `docs/policy.md` §P2 资产封顶）。

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - [docs/contracts/runtime.md](../../../docs/contracts/runtime.md) & [2026-12-03 runtime 布局 Note](../../../notes/implemented/process/2026-12-03-runtime-layout-and-prune-contract.md)：`runtime/` 严格封闭为七槽，**不得**照搬源卡的 `runtime/state/start/instance-*.json`；实例记录必须住 `<DSH_HOME>/tmp/`（属于 `harness-home` 槽位），黑匣子日志住 `<DSH_HOME>/logs/`；
  - [docs/contracts/profile.md](../../../docs/contracts/profile.md) & [2026-11-28 原生可观测 Note](../../../notes/implemented/process/2026-11-28-native-runtime-observability-and-diagnostics.md)：调试性组合扩展只能走 `tools/dev/overlays/` + `--patch`（已先例化为 [debug.overlay.yml](../../../tools/dev/overlays/debug.overlay.yml)），严禁污染核心 `cordis.patch.yml`；
  - [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md) & [2026-11-13 错误环 Note](../../../notes/implemented/bug-fix/2026-11-13-client-error-ring-benign-notices.md)：生产客户端错误环 `error-ring.ts` 保留生产面，dev-only 黑匣子不得挤占生产代码行数与运行时依赖；
  - [docs/guides/run-ops.md](../../../docs/guides/run-ops.md) & [tools/lib/core/runtime-home.mjs](../../../tools/lib/core/runtime-home.mjs)：严格遵守双 home 铁律，探针默认只看本仓隔离 `DSH_HOME`，绝不隐式探测 `~/.dsh`；
  - `probes/README.md` & `docs/policy.md` §P2：`probes/` 实行数量封顶（当前 `MAX_PROBES = 8`），故实时探针应复用并扩展既有 `pnpm diagnose`（[diagnose-probe.mjs](../../../probes/analyze/diagnose-probe.mjs)）而非新建第 9 支探针文件；
  - `notes/rejected/` 已核：无冲突否决项（`2026-09-29-redis-writing-collab-locks.md` 涉及远端写锁，`2026-10-04-parallel-adr-dir-and-generated-note-index.md` 涉及 Note 索引）。
- **来源参考**：兄弟仓 `ai_dsh_assitant` 已结卡 `261205-generic-dev-tab-incident-probe.md`（具体落地时再对照其实际脚本实现做裁剪）。

## 方案与取舍

1. **探针入口选择：扩展 `pnpm diagnose --live` vs 新建 `probes/analyze/` 脚本**
   - 拟选：**扩展 `pnpm diagnose --live [--json]`**，纯逻辑收进 `tools/lib/`。既不突破 `probes/` 资产封顶，也让开发者/Agent 在「跑前/跑中/跑后」统一只记 `pnpm diagnose` 一个入口。
2. **账本与日志落点：适配本仓封闭七槽**
   - 放弃源卡 `runtime/state/start/` 目录；实例账本复用/扩展 `<DSH_HOME>/tmp/`（如兼容现有 `<DSH_HOME>/tmp/window/last.json`），黑匣子日志落 `<DSH_HOME>/logs/dev-blackbox.jsonl`，天然纳入 [prune-runtime.mjs](../../../tools/repo/prune-runtime.mjs) B 档滚动清扫。
3. **浏览器黑匣子承载位置：dev-only 独立侧挂模块 vs 扩写 `error-ring.ts`**
   - 拟选：**dev-only 独立侧挂模块（经 dev overlay 挂载）**。`role="alert"` MutationObserver、`fetch` 包装与未鉴权本地只读/上报端点属于开发期观测行为，不应进生产 `dsh-company-pack` 包体，也不应依赖已有活跃会话才能上报。

## 验收标准

| 行为（Behavior） | 命令 | 断言 / 红形态 |
|---|---|---|
| 实时现场扫描与幽灵持锁标注（隔离 home，不碰 `~/.dsh`） | `node --test tests/checks/dev-instance-and-probe.test.mjs` | `diagnose-probe.mjs --live --json` 准确标出幽灵持锁与 `contentionRisk: true`，且 `dshPid` 正常实例不误报孤儿；`lsof` 不可用时显式报降级 |
| `@dsh-dev/tab-diag` 黑匣子捕获与脱敏落盘 | `node --test tests/checks/dev-instance-and-probe.test.mjs` | Host WARN/ERROR 与 Client `role="alert"` / 非 2xx `fetch` 均脱敏落盘 `dev-blackbox.jsonl`；未脱敏或未恢复 `window.fetch` 即红 |
| 纯逻辑格式化与脱敏（keyless） | `npx vitest run tests/tools/dev-instance.spec.ts` | `redactDiagText`、`formatLiveProbeText`（含 `lsof` 降级分支）全绿 |
| 真观察窗挂载与全仓门禁 | `source tools/dev/env.sh && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup` | `packages/company-pack/` 与 `vendor/dsh/` 零实验挂载/零改动，门禁全绿 |

## 落地证据

- 改了哪些系统面（路径）：`tools/lib/core/dev-instance.mjs`、`tools/drivers/dev-process.mjs`、`tools/dev/dev-tab-diag/package.json`、`tools/dev/dev-tab-diag/index.js`、`tools/dev/dev-tab-diag/client.js`、`tools/dev/overlays/dev-diag.overlay.yml`、`probes/analyze/diagnose-probe.mjs`、`tools/dev/window.mjs`、`tools/dev/company.mjs`、`docs/guides/run-ops.md`、`docs/guides/dev-product-parity.md`、`.agents/skills/web-window-ops/SKILL.md`
- 实跑命令与结果：`npx vitest run tests/tools/dev-instance.spec.ts && node --test tests/checks/dev-instance-and-probe.test.mjs && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup`

## 关闭条件

- 完成上述未决问题拍板并确定是否落地（或合并/消化为既有能力增强），按 `_backlog/README.md` 五道门完成验收或离场归档。
