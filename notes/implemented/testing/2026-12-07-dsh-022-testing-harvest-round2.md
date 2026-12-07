# Agent Note: DSH 0.2.2 二轮测试、探针、诊断与防逃逸底座深化

Status: implemented

> Owns: `tools/lib/probe/browser-audit.mjs`
> Pin: `tests/tools/browser-audit.spec.ts`
> Supersedes: 无

> （2026-12-07）

## 问题

在一轮收割（[0.2.2 原生收割](./2026-12-07-dsh-022-native-testing-and-observability-harvest.md) · [探索增强](./2026-12-07-dsh-022-testing-and-probe-ergonomics.md)）落地后，对照全量历史逃逸（`BUG-001..580`）与二轮 33 张 DSH `0.2.2-rc.5` 逃逸缺陷（`BUG-597..629`，见 [dsh-022-testing-harvest-round2](../../../_backlog/_archive/research/dsh-022-testing-harvest-round2/README.md)），暴露出 4 组盲区与 1 处现役并发缺陷：

1. **`dev-tab-diag` × `BUG-612` 标题双 Observer 死循环**：[index.ts](../../../packages/company-pack/src/client/index.ts) `registerTitle` 与 [dev-tab-diag/client.js](../../../tools/dev/dev-tab-diag/client.js) `ensureTitleTag` 双方互斥改写 `<title>`，在微任务队中无限 ping-pong。
2. **一轮遗留半成品债务**：`ui-scene --seeded` 尚未接入 CI 门面；5 处检查/车道仍调用外部 `zstd` CLI（`spawnSync`/`execFileSync`/`execSync`）；`explore-evidence-probe.mjs` 按 `.jsonl.zstd` 后缀拾取漏掉 0.2.2 无压缩 `.v4.jsonl`；`cdp-probe.mjs` 复制了两份共享正则；`diagnose --live` / `client-load.entry` 缺运行时 `pluginInventory/list` 与可见性提示，且 `dev-tab-diag` 缺少 RPC `{ error }` / `console.error` / WS 断连黑匣子拦截。
3. **浏览器交互、CSS 与静态规则盲区（`BUG-610..618/621/627/628`）**：缺纵向滚动陷阱（含 `BUG-611` `.wk-resource-pane`/`.wk-hub-body` 纵滚实测与内联负控）、矮/窄屏裁剪（`BUG-615`）、`/api/*` RPC 预算与时钟固定、`**/api/remote.mux` 断连自愈、`:hover` 触控粘连（16 处未包 `@media (hover: hover)`）与客户端 top-level `await` / 根 `/api/` / `crypto.randomUUID` AST 守卫。
4. **全装配空转、兄弟漂移与不可点击覆盖率**：`FULL_COMPANY_ROSTER` 缺全同行 boot、`TestClient.reload()` 未真调；`StaticRemoteAccess` / `contextMenuHook` / `mock.streams.fail()` / `dsh-llm-mock-server` 多故障仅烟雾空载；兄弟消费者同源矩阵缺失（实跑直接抓出 `huddle-ribbon.tsx` `reconcilePulseDelegations` 漏判 `origin: 'human'` 普通分叉 `BUG-621`）；覆盖率棘轮红灯缺未覆盖 `file:line:col` 坐标输出。

## 决定

严守 `vendor/dsh/` 零字节改动、零新增门禁（保 `72/72`）、零突破探针/Smoke 上限（`6/6`、`20/20`）与零新增重型外部 npm 包，按三波分层收口：

1. **止血、清零 `zstd` CLI 与 Live 诊断闭环**：`registerTitle` 与 `dev-tab-diag/client.js` 双向兼容 `[dev:<port>] ` 前缀与 20/200ms 防环熔断；`dev-tab-diag` 补齐 `console.error`/JSON `{ error }`/`ws-close` 与 Cordis `FiberState` `loaderSummary`；[window-contract.mjs](../../../tools/lib/core/window-contract.mjs) / [dev-instance.mjs](../../../tools/lib/core/dev-instance.mjs) / [window.mjs](../../../tools/dev/window.mjs) / [client-load.entry.mjs](../../../checks/lanes/client-load.entry.mjs) 统一接入 `pluginInventory/list`、`scopeVisibilityHints`、`canvas[data-home-whale] === 0` 与 `--debug`；[zstd-frames.mjs](../../../tools/lib/session/zstd-frames.mjs) 与 [zstd.mjs](../../../tools/drivers/zstd.mjs) 支持 `maxFrames` 并撤除全部 5 处外部 `zstd` 子进程；`explore-evidence-probe.mjs` 改用 `pickSessionLog`；`ci.yml` / `fresh-clone.yml` 接入 `ui-scene --isolated --seeded`（zh/en）。
2. **浏览器纵滚/裁剪/时钟/RPC/WS 与 CSS/AST 守卫**：[browser-audit.mjs](../../../tools/lib/probe/browser-audit.mjs) 与 [explore-session.mjs](../../../tools/drivers/explore-session.mjs) 沉淀 `scanVerticalScrollTraps`、`scanContainerClipping`、`pinBrowserClock`、`attachRpcBudgetTracker`、`slot entry crashed` 绊线、`[data-tone].wk-*` 严格对比度及条件化 `dismissOnboardingOverlays`；[seed-session.mjs](../../../tools/drivers/seed-session.mjs) 与 [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs) 覆盖 70 行 `reconciliation-stress`（Archive → Motion `.wk-resource-pane` 真 `scrollTop` + `withPageStyle` 内联负控）、`wip-draft-only`、28 行政策红线、`ordinaryFork`、`standard` 超时/隔离、`1024x500`/`390x844` 裁剪、pointer hover 防粘与 `/api/remote.mux` WS 1012 零导航自愈；[global.css](../../../packages/company-pack/src/client/ui/global.css) 与各域 `*.module.css`（原 `styles.ts`）全量 16 处 `:hover` 包入 `@media (hover: hover)` 配 [client-css.spec.ts](../../../tests/client/ui/client-css.spec.ts) 四项 CSS 不变量；[company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) 增补 3 条 R5 客户端 AST 规则（3 组红/绿虚拟单测）。
3. **全装配、同源矩阵修复、流故障注入与可点覆盖率**：[company-client-lifecycle-and-surface.spec.ts](../../../tests/client/company-client-lifecycle-and-surface.spec.ts) 接入真 `TestClient.reload()`/`unload()`、`FULL_COMPANY_ROSTER` 全同行激活与行为化 `StaticRemoteAccess`/`contextMenuHook`；[company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts) 增 `mock.streams.fail('session/follow')` 断流恢复；[company-hq.spec.ts](../../../tests/client/ux/company-hq.spec.ts) 收紧 `retain()` 引用释放后 `.binding` 抛错；[delegation-invariants.spec.ts](../../../tests/client/ux/delegation-invariants.spec.ts) 与 `signoff`/`strategy-panel`/`startup-workspace`/`cultivation-actions` 补齐兄弟矩阵与对抗往返（先红后修 [huddle-ribbon.tsx](../../../packages/company-pack/src/client/ux/huddle-ribbon.tsx) `reconcilePulseDelegations` 接入 `isSubagentEntry`）；[host-loader-and-testkit.spec.ts](../../../tests/host/index/host-loader-and-testkit.spec.ts) 扩 `dsh-llm-mock-server` 多故障序列；[coverage-baseline.mjs](../../../checks/lib/coverage-baseline.mjs) 与 [coverage-ratchet.mjs](../../../checks/audit/coverage-ratchet.mjs) 零依赖解析 `coverage-final.json` 输出违例文件 `path:line:col` 坐标。

## 备选方案

1. **引入 `istanbul-lib-report` / `oxlint-tsgolint` / `publint` 或扩大 `oxlint` 扫描 `tools/`、`checks/`、`probes/`**：被否。`istanbul-lib-report` 未在根 `node_modules` 提升；引入外部重包违背零重包原则；`tools/`/`checks/` 含存量 `oxlint` 告警。改用 Vitest 原生 `--coverage.reporter=json` + 纯函数 `extractUncoveredLocations`、在干净 `company-static-audit.mjs`（0 违例）与 `client-css.spec.ts` 扩展 AST/CSS 守卫，实现零依赖同等效果。
2. **让 `tests/client/startup/strategy-panel.spec.ts` 直接导入 `host/startup/startup-store.ts`**：被否。该 Host 模块传递导入依赖 Node `process.pid` 的 `company-root.ts`，在 `tsconfig.test-client.json`（`client-build-environment`）下会破坏浏览器类型边界。拆分由 `tests/host/startup/startup-workspace.spec.ts` 直测 `enumerateStartupOptions(contentDir)` 枚举同源，客户端 `strategy-panel.spec.ts` 保留 `readdirSync` + `'productized'` 验证双语人话标签。

## 后果

- **买到**：补齐一轮遗漏的浏览器纵滚/裁剪/时钟/RPC/WS/CSS 触控防御面，实时拦截并发 `title` 死循环与 `huddle-ribbon.tsx` 普通分叉泄漏两处生产缺陷，且零外部 `zstd` 二进制、零新门禁与零第三方重包；覆盖率棘轮失败可直接定位到行列。
- **付出**：`coverage:ratchet` 在 `json-summary` 外并行输出 Native `coverage-final.json`（仅落 gitignored `runtime/cache/coverage-ratchet/`）；`ui-scene --seeded` 增加 390/1024 多视口与 WS 1012 恢复验证耗时（单轮仍控制在 ~25s 内）。

## 验证

- **全量与静态检查**：[browser-audit.spec.ts](../../../tests/tools/browser-audit.spec.ts)、[company-static-audit.spec.ts](../../../tests/tools/company-static-audit.spec.ts)、[client-css.spec.ts](../../../tests/client/ui/client-css.spec.ts)、[company-client-lifecycle-and-surface.spec.ts](../../../tests/client/company-client-lifecycle-and-surface.spec.ts)、[delegation-invariants.spec.ts](../../../tests/client/ux/delegation-invariants.spec.ts)、[host-loader-and-testkit.spec.ts](../../../tests/host/index/host-loader-and-testkit.spec.ts)、[coverage-baseline.spec.ts](../../../tests/tools/coverage-baseline.spec.ts)、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test`、`pnpm test:checks`、`pnpm verify`、`pnpm notes:audit --strict`、`pnpm coverage:ratchet`。
- **真入口与真浏览器**：`checks/lanes/preset.entry.mjs`、`checks/lanes/client-load.entry.mjs`、`checks/lanes/replay.e2e.mjs`、`checks/lanes/ui-scene.entry.mjs`（`--isolated --seeded`、`--isolated --seeded --lang en`、`--isolated --audit-layout --slash-check`）与 `probes/analyze/diagnose-probe.mjs --live --no-fetch --json`。
