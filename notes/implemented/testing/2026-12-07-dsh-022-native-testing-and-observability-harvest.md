# Agent Note: 借鉴 DSH 0.2.2 原生测试、探针与观测能力收口本仓防线缺口

Status: implemented

> Owns: `tools/drivers/seed-session.mjs`
> Pin: `tests/host/contract/tool-pipeline-testkit.spec.ts`
> Supersedes: 无

> （2026-12-07）

## 问题

本仓 30 天逃逸账本（`escape-rate-audit.mjs`：560 张已修卡）与 DSH `0.2.2-rc.5` 升级后真浏览器探索暴露的 16 张 P1 缺陷（`BUG-581..596`，详见 [dsh-022-testing-and-observability-harvest](../../../_backlog/_archive/research/dsh-022-testing-and-observability-harvest/README.md)）暴露出 4 类结构性防线缺口：
1. **冷会话与满载世界盲区（Client UI 占 36.3%）**：`ui-scene.entry.mjs` 仅用手工 bucket 编码与裸 `zstdCompressSync` 写 2 条已完成 CEO 会话，从未用真持久化层冷灌「未打开冷会话 + 已中断子代理 + `external` 代理 + `standard` 混排 + 旧版中文 `company.md`」并做 `page.reload()` 与 ARIA 稳态复验；`company-slot-runtime` 也只写已水合 `projectionsBySession`，掩盖了 `byId[id].projectionValues` 冷读缺陷。
2. **工具管线与状态机随机交错盲区**：部分 Host 单测绕过真实 `ToolExecutionPipeline`；委派/在场状态机缺多轮随机交错属性测试；Vitest 进程未清除宿主机代理环境变量。
3. **运行态真源诊断缺口**：`preset.entry.mjs` 调用了 `pluginInventory/list` 却未校验 `failed` Loader fiber 与 `agentPresets` 压平健康度，也未跑 `--dump-config-schema`；`diagnose --live` 未收拢 DSH 0.2.2 CLI 启动失败落盘的 `<DSH_HOME>/logs/startup-*.log`；`cdp-probe.mjs` 控制台绊线漏掉 `web boot: warning`。
4. **底层解耦与统计/缓存防退化缺口**：`tools/drivers/zstd.mjs` 强依赖本机外部 `zstd` CLI；`session-diagnose` 缺少与 0.2.2 上游 `sessionStatsProjectionDefinition` 的字段级同源对拍；`debug.overlay.yml` 未挂 0.2.2 新增的 `client-ui-stats`；缺少系统提示词跨步 KV Cache 前缀确定性守卫。

## 决定

严守 `vendor/dsh/` 零字节改动、零新增门禁（72/72）与零新增第三方重包，落地 5 组最高杠杆的 DSH `0.2.2-rc.5` 原生能力：

1. **真持久化冷灌满载世界 + ARIA 稳态探针**：新建 [seed-session.mjs](../../../tools/drivers/seed-session.mjs) 走真 `Context` + `@deepseek-ai/dsh-session-persistence-jsonl` 落盘，替换 [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs) 手写 bucket/zstd 逻辑并新增 `--seeded` 满载世界（冷读预热 + `page.reload()` + Playwright `locator.ariaSnapshot()` 稳态收敛 + 显式右栏收起/展开态停表与顶栏角色标 + `390px` 窄屏几何 + Day 0 样例横幅与旧版中文底牌断言）；在首次实跑中即现场捕修 `reconcilePulseDelegations` 对异常终止父会话下未回执 `external` 席位残留暴走计时器的边界（同时保留正常 `completed` 交棒的异步保活）；[company-slot-runtime.ts](../../../tests/support/company-slot-runtime.ts) 补 `{ cold: true }` 冷投影模式（缺失会话 fail-loud 抛错）并导出 0.2.2 `contextMenuHook` / `StaticRemoteAccess`。
2. **0.2.2 `dsh-tool-testkit` 真管线 + 状态机属性测试 + 代理净化**：[vitest.config.ts](../../../vitest.config.ts) 接入 `@deepseek-ai/dsh-tool-testkit` alias 与 [test-proxy-env.ts](../../../tests/support/test-proxy-env.ts) 清除 9 个代理环境变量；新建 [tool-pipeline-testkit.spec.ts](../../../tests/host/contract/tool-pipeline-testkit.spec.ts)（`defineContentToolFixture` / `executeToolFixture` 挂载真实公司 `evaluateCompanyComplianceGuard` + `executeModelToolFixture` 驱动 `registerVerdictHashTool` + `unsupportedModel` + 两半 HMR 清理）与 [delegation-invariants.spec.ts](../../../tests/client/ux/delegation-invariants.spec.ts)（320 轮确定性 PRNG 随机交错不变量，含正常 `completed` 交棒异步保活正例）。
3. **运行态真源闭环**：[preset.entry.mjs](../../../checks/lanes/preset.entry.mjs) 补齐 `pluginInventory/list` 全量 fiber/`agentPresets`（`broken === undefined`、非空 `rows`、零失败）与 `--dump-config-schema`（`dsh-company-pack` + 11 预设存在、零 `error`/`unsupported`、`x-cordis.diagnostics` 零意外 error）校验；[dev-process.mjs](../../../tools/drivers/dev-process.mjs) 与 [dev-instance.mjs](../../../tools/lib/core/dev-instance.mjs) 补 `startupLogTail`（`<DSH_HOME>/logs/startup-*.log`）；[cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs) 绊线纳入 `web boot: warning`。
4. **Node 24 纯内置多帧 Zstd + `sessionStats` 同源对拍 + `client-ui-stats`**：新建 [zstd-frames.mjs](../../../tools/lib/session/zstd-frames.mjs) 实现 RFC 8878 多帧与 skippable 帧扫描 + Node 24 `node:zlib`（含单帧 `maxOutputLength` 上限）解码，[zstd.mjs](../../../tools/drivers/zstd.mjs) 撤除 `execFileSync('zstd')` 外部二进制依赖；[debug.overlay.yml](../../../tools/dev/overlays/debug.overlay.yml) 接入 `@deepseek-ai/dsh-experimental-client-ui-stats`；[dsh-producer-consumer-contract.spec.ts](../../../tests/host/contract/dsh-producer-consumer-contract.spec.ts) 追加 `sessionStatsProjectionDefinition` vs `summarizeSessionEvents()` 单轮及多步中断逐字段对拍。
5. **KV Cache 前缀确定性守卫**：[contracts.spec.ts](../../../tests/host/prompt/contracts.spec.ts) 对单会话挂全套 5 处真实公司 prompt 贡献者（`language`/`handbook`/`startup-settings`/`delegation-contracts`/`workflow-contract`）与真实 `packages/company-pack/content/`，推进虚拟时钟跨 4 步实时求值动态 section，断言系统提示词前缀逐字节恒定且零时间戳抖动。

## 备选方案

1. **直接 import `vendor/dsh/apps/web/tests/scaffold.ts` 或引入 `fast-check` / `oxlint-tsgolint` / OTel**：被否。`scaffold.ts` 是上游仓内未导出脚本，强耦合会在下次升 pin 碎裂；引入重包违背本仓零重包原则。我们只借其真持久化种盘与 Playwright `ariaSnapshot` 思路，并用零依赖确定性 PRNG 实现属性测试。
2. **在 `checks/gates/preset-required-config.mjs` 里直接跑 `--dump-config-schema` 替代静态门**：被否。`pnpm verify` 需支持未构建 `vendor/dsh` 时的秒级冷检；把 `--dump-config-schema` 与 `pluginInventory/list` 放进真挂载车道 `preset.entry.mjs` 兼顾速度与真源。

## 后果

- **买到**：免 Key 真浏览器 `--seeded` 在 ~18s 内即可覆盖冷会话/中断子代理/`external`/`standard`/旧版中文底牌（且首跑即拦截一处真实暴走计时器边界）；全仓 Zstd 读盘脱离外部 `zstd` 二进制；工具管线、统计口径、预设组合与提示词前缀均有 DSH 0.2.2 原生真源钉死。
- **付出**：`ui-scene --seeded` 依赖 `vendor/dsh` 构建产物（与现有 `ui-scene` 前置一致）；`tools/drivers/seed-session.mjs` 随上游 `format v4` 校验演进时同步维护。
- **显式未覆盖缺口**：`tsdown` 打包后 `./client` classic-script 的 jsdom 秒级装配层（`assembled-boot`）与带 Key 真 API `cacheReadTokens > 0` 认证档暂不纳入本批，按需在后续迭代单列。

## 验证

- **新资产单测**：[tool-pipeline-testkit.spec.ts](../../../tests/host/contract/tool-pipeline-testkit.spec.ts)、[delegation-invariants.spec.ts](../../../tests/client/ux/delegation-invariants.spec.ts)、[zstd-frames.spec.ts](../../../tests/tools/zstd-frames.spec.ts)、[dsh-producer-consumer-contract.spec.ts](../../../tests/host/contract/dsh-producer-consumer-contract.spec.ts) 与 [contracts.spec.ts](../../../tests/host/prompt/contracts.spec.ts)。
- **真入口车道**：`source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --seeded`、`--isolated --audit-layout --slash-check`、`--isolated --lang en`、`node checks/lanes/preset.entry.mjs` 与 `node probes/analyze/diagnose-probe.mjs --live --no-fetch --json`。
- **全量地板与语义审**：`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test`、`pnpm test:checks`、`pnpm notes:audit --strict`、`pnpm verify`；经独立只读盲审子代理两轮复核 APPROVE（0 Blocker）后同批归档。
