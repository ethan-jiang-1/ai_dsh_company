# Agent Note: 开发态实时现场探针（`diagnose --live`）与 dev-only 黑匣子 overlay

Status: implemented

> Owns: `tools/dev/dev-tab-diag/index.js`
> Pin: `tests/checks/dev-instance-and-probe.test.mjs`
> Supersedes: 无

> （2026-12-05）
> 上游卡：[2026-12-05-live-dev-tab-incident-probe](../../../_backlog/_archive/settled_issues/2026-12-05-live-dev-tab-incident-probe.md)

## 问题

[error-ring.ts](../../../packages/company-pack/src/client/wiring/error-ring.ts) 仅捕获 `error`/`unhandledrejection`/`console.error` 且经活跃会话执行 `/company-diagnostics client-error` 落盘，无法捕获 `vendor/dsh` 原生 `role="alert"` Toast（如「当前会话已被占用」`error.sessionInUse`）或非 2xx `fetch` 失败，且在无活跃会话或会话被锁（`session/writer-held`）时无法回传；同时 `pnpm diagnose` 仅做离线日志复盘，缺乏一命令看清活实例、幽灵持锁与实时黑匣子的手段。

## 决定

1. **独立零依赖 dev-only 黑匣子侧挂包**：在 `tools/dev/dev-tab-diag/`（[index.js](../../../tools/dev/dev-tab-diag/index.js) + [client.js](../../../tools/dev/dev-tab-diag/client.js)）与 [dev-diag.overlay.yml](../../../tools/dev/overlays/dev-diag.overlay.yml) 实现仅开发态经 `--patch` 挂载的观测插件：浏览器侧捕获 `role="alert"` 弹窗（含 `characterData` 文本填充）、非 2xx `fetch`（固定回退 `window` 上下文避免解构 `Illegal invocation`）、`window.error`/`unhandledrejection` 并前缀 `[dev:<port>]`（卸载时剥离前缀并清理全局挂载键与 dedupe 缓冲）；Host 侧通过全子系统 Cordis `levels: { default: 2 }` exporter 捕获 WARN/ERROR，经受 DSH token/cookie 鉴权保护的 `/api/dev-diag/{event,snapshot}` 收发事件并对 token URL、Bearer、`sk-` 及 JSON 引号键值脱敏轮转落盘至 `<DSH_HOME>/logs/dev-blackbox.jsonl`（256 KiB 上限，`.1` 备份）。
2. **复用现有入口挂载与探针**：[window.mjs](../../../tools/dev/window.mjs) 默认传 `--diag` 挂载（`--no-diag` 可关），[company.mjs](../../../tools/dev/company.mjs) 在 `plugin add` 后幂等软链 `@dsh-dev/tab-diag` 到 dev profile `node_modules`，保持 `packages/company-pack/` 与核心 `cordis.patch.yml` 零改动；实时探测收进 `pnpm diagnose --live [--json] [--strict]`（[diagnose-probe.mjs](../../../probes/analyze/diagnose-probe.mjs)），支持 `.1` 轮转尾部衔接与 >2 MiB 明文日志头尾扫描，参数缺值/冲突即 fail-loud，`--live --strict` 在 `lsof` 降级时亦退出 `1`。

## 备选方案

- **把 Toast 捕获与 `fetch` 拦截直接塞进生产 `error-ring.ts`**：会挤占生产客户端包体积与静态审计数预算，且仍受限于无活跃会话/锁死时 `/company-diagnostics` 命令发不出去的固有边界。
- **在 `probes/analyze/` 新建独立探针文件**：会触发 `probes/` 资产数量封顶约束，且割裂了开发态运行前/中/后统一使用 `pnpm diagnose` 的心智入口。

## 后果

- **买到**：开发对话与运行窗双 Tab 调试时，一条 `pnpm diagnose --live` 即可同屏对照实例账本（含 `dshPid`）、幽灵持锁 `LOCK CONTENTION`、浏览器 Toast/HTTP 黑匣子事件与 `company-*` 日志；生产发布包与 `vendor/dsh/` 保持零污染。
- **付出**：`pnpm window` 开发窗的 profile `node_modules` 多一条对 `@dsh-dev/tab-diag` 的本地软链（已在 [dev-product-parity.md](../../../docs/guides/dev-product-parity.md) 登记为允许差异，可用 `--no-diag` 关闭）。

## 验证

- Host 与 Client 黑匣子实证：`tests/checks/dev-instance-and-probe.test.mjs` 验证 Cordis WARN/ERROR 捕获、`/api/dev-diag/{event,snapshot}` 脱敏落盘、`role="alert"` 与非 2xx `fetch` 捕获及卸载还原（若移除脱敏或断开钩子则断言立即变红）。
- 实时探针与降级实证：`tests/checks/dev-instance-and-probe.test.mjs` 与 `tests/tools/dev-instance.spec.ts` 钉住 `diagnose-probe.mjs --live --json` 对幽灵持锁 vs `dshPid` 正常实例的区分、`fetchLiveBlackbox` cookie 交换与缺省挂载（HTTP 404）及正常响应（HTTP 200）分支、以及 `lsof` 权限失败时显式降级为 `lsofAvailable: false`（若把非空 `stderr` 的 `lsof` 失败误判为无锁冲突则断言立即变红）。
