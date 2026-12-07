---
status: 已结
opened: 2026-12-07
closed: 2026-12-07
---

# 推敲：借鉴 DSH 0.2.2 原生测试、探针与观测能力补齐本仓防线缺口

> 立卡：2026-12-07 ｜ 状态：已结 ｜ 类型：Testing/Infra ｜ 毕业：做 ｜ 审查：agent — 独立只读盲审子代理 17531f0a 两轮审核 APPROVE（0 Blocker） ｜ 可关闭：是
>
> **结论/去向**：note — [DSH 0.2.2 原生测试与观测借鉴 Note](../../../notes/implemented/testing/2026-12-07-dsh-022-native-testing-and-observability-harvest.md)
>
> **研究源**：[`dsh-022-testing-and-observability-harvest`](../research/dsh-022-testing-and-observability-harvest/README.md)（一轮全景盘点 + 二轮侦探 QA 562 例逃逸复盘与 `BUG-581..596` 反事实回测）

**问题与期望结果：** 仓内最近 30 天逃逸账本（`escape-rate-audit.mjs`：560 张已修卡）与 DSH `0.2.2-rc.5` 升级后真浏览器探索刚暴露的 16 张 P1 缺陷（`BUG-581..596`）集中指向 4 个防线盲区：① Client UI 占逃逸总量的 36.3%（203 例），但 `ui-scene --isolated` 只有零会话空壳或手拼裸 zstd 帧，从未用真实持久化层冷灌「未打开冷会话 + 已中断子代理 + `standard` 混排 + 旧版中文 `company.md`」并做 `page.reload()` 语义几何与 ARIA 稳态验证，且 `company-slot-runtime` 只写已水合 `projectionsBySession`；② 工具/围栏类逃逸（102 例）长期由手写假 `TestToolsService` 覆盖，绕过真实 `ToolExecutionPipeline`，且事件流状态机（`attention`/`presence`/`delegation-tree`/`company-session-pulse`）缺少随机交错属性测试；③ 运行态组合缺少 0.2.2 原生 `pluginInventory/list`、`--dump-config-schema`、`logs/startup-*.log` 与 `web boot: warning` 绊线；④ `tools/drivers/zstd.mjs` 仍强依赖外部 `zstd` CLI、`session-diagnose` 缺少与上游 `sessionStatsProjectionDefinition` 的同源对拍、`debug.overlay.yml` 缺 0.2.2 `client-ui-stats`、且缺少多步 KV Cache 前缀确定性守卫。期望严守 `vendor/dsh/` 零字节改动、零新增门禁与零新增重包原则，将 DSH `0.2.2-rc.5` 最通畅的 5 组原生能力直接落地到 `tools/`、`probes/`、`checks/` 与 `tests/`。
**当前情况：** 已结归档。前置研究 [dsh-022-testing-and-observability-harvest](../research/dsh-022-testing-and-observability-harvest/README.md) 随末张活跃消费者同步整目录归档。
**未决问题：** 无。
**下一步：** 已结归档。

---

## 范围与排除项

### 纳入本卡（5 组高杠杆 DSH 0.2.2 原生能力落地）

1. **Pillar 1 · 真持久化冷灌满载世界 + 语义几何/ARIA 稳态探针**：
   - 新建 [`tools/drivers/seed-session.mjs`](../../../tools/drivers/seed-session.mjs)：直接通过真 `Context` + `@deepseek-ai/dsh-session-persistence-jsonl` 持久化会话与子会话（替代 `ui-scene.entry.mjs` 手算 bucket 编码与裸 `zstdCompressSync` 帧拼接）；
   - 升级 [`checks/lanes/ui-scene.entry.mjs`](../../../checks/lanes/ui-scene.entry.mjs)：新增 `--seeded` 模式（冷灌未打开 VP 单聊、含本地+`external` 子代理的 CEO 会话、已中断历史会话+中断子代理、`standard` 非公司会话与旧版中文 `company.md`），执行真浏览器 `page.reload()` 冷读 + Playwright 原生 `locator.ariaSnapshot()` 稳态收敛 + 通用语义几何断言（冷态徽标、停表防暴走、分栏零泄漏、窄容器防左裁/竖排）；
   - 升级 [`tests/support/company-slot-runtime.ts`](../../../tests/support/company-slot-runtime.ts)：支持 `setSessionProjection(id, values, { cold: true })` 写入冷态 `byId[id].projectionValues`，并导出 DSH 0.2.2 `contextMenuHook` / `StaticRemoteAccess` 供 client spec 使用。
2. **Pillar 2 · `@deepseek-ai/dsh-tool-testkit` 真工具管线 + 状态机属性不变量 + Vitest 代理净化**：
   - [`vitest.config.ts`](../../../vitest.config.ts) 接入 `@deepseek-ai/dsh-tool-testkit` 源码面 alias 与 `setupFiles: ['tests/support/test-proxy-env.ts']`（清除 9 个宿主机代理环境变量）；
   - 新建 [`tests/host/contract/tool-pipeline-testkit.spec.ts`](../../../tests/host/contract/tool-pipeline-testkit.spec.ts)（纳入 `tsconfig.test-vendor-bridge.json`），使用 `defineContentToolFixture` / `executeToolFixture` / `executeModelToolFixture` + `unsupportedModel` 把公司工具与 `ctx.tools.guard()` 围栏打穿真实 `ToolExecutionPipeline`；
   - 新建 [`tests/client/ux/delegation-invariants.spec.ts`](../../../tests/client/ux/delegation-invariants.spec.ts)，用确定性 PRNG 生成 320 轮随机交错状态序列验证 `reconcilePulseDelegations` / `buildDelegationTree` / `mergeExecutiveSeats` 核心不变量（本地终态与父异常停表 + 正常 `completed` 交棒保活正例、子角色不落 `ceo`、`external` 永不出本地推门）。
3. **Pillar 3 · 运行态真源诊断闭环**：
   - [`checks/lanes/preset.entry.mjs`](../../../checks/lanes/preset.entry.mjs) 启动前/后跑 `dsh --profile <PROFILE> --dump-config-schema` 校验 `dsh-company-pack` 及 11 个公司预设存在、0 个 `error`/`unsupported` 条目且 `x-cordis.diagnostics` 零意外 `error` 诊断；调用 `rpc('pluginInventory/list', {})` 断言 0 个 `failed` Loader fiber 且全部角色/support 预设 `broken === undefined`、非空 `rows` 且压平健康；
   - [`probes/analyze/diagnose-probe.mjs`](../../../probes/analyze/diagnose-probe.mjs)（`--live`）经 `dev-process.mjs`/`dev-instance.mjs` 自动读取最新 `<DSH_HOME>/logs/startup-*.log` 摘要到 `startupLogTail`；
   - [`probes/browser-visual/cdp-probe.mjs`](../../../probes/browser-visual/cdp-probe.mjs) 将 `web boot: warning` 纳入 `WIRE_RESYNC_TRIPWIRE` 控制台绊线。
4. **Pillar 4 · Node 24 纯内置多帧 Zstd + `sessionStats` 同源对拍 + `client-ui-stats` 调试视图**：
   - 新建 [`tools/lib/session/zstd-frames.mjs`](../../../tools/lib/session/zstd-frames.mjs) 实现标准 Zstd 多帧边界扫描 + Node 24 `node:zlib` `zstdDecompressSync` 解码（零外部 `zstd` CLI 依赖，遵守 `layering.spec.ts` keyless 约束），由 [`tools/drivers/zstd.mjs`](../../../tools/drivers/zstd.mjs) 薄调用，并补 [`tests/tools/zstd-frames.spec.ts`](../../../tests/tools/zstd-frames.spec.ts)；
   - [`tools/dev/overlays/debug.overlay.yml`](../../../tools/dev/overlays/debug.overlay.yml) 接入 0.2.2 `@deepseek-ai/dsh-experimental-client-ui-stats`；
   - [`tests/host/contract/dsh-producer-consumer-contract.spec.ts`](../../../tests/host/contract/dsh-producer-consumer-contract.spec.ts) 追加 `sessionStatsProjectionDefinition` vs `summarizeSessionEvents()` 字段级同源对拍。
5. **Pillar 5 · KV Cache 前缀确定性守卫 + Note 与双归档**：
   - [`tests/host/prompt/contracts.spec.ts`](../../../tests/host/prompt/contracts.spec.ts) 追加同会话跨步系统提示词前缀确定性守卫（防时间戳/随机数/抖动顺序打穿 KV Cache）；
   - 更新 [`docs/testing.md`](../../../docs/testing.md) 与实施 Note，经独立只读盲审 APPROVE 后同步归档本卡与 [`dsh-022-testing-and-observability-harvest`](../research/dsh-022-testing-and-observability-harvest/README.md)。

### 明确排除项

- **严禁改动 `vendor/dsh/` 任何字节**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
- 不新增门禁模块（守住 72/72 门禁封顶），不引入 `fast-check` / `oxlint-tsgolint` / OTel 等重型外部依赖；
- 不强耦合 `vendor/dsh/apps/web/tests/scaffold.ts` 内部未导出模块，只借其原生持久化种盘与 Playwright `ariaSnapshot` 模式。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同：[`docs/testing.md`](../../../docs/testing.md)、[`tests/failure-classes.md`](../../../tests/failure-classes.md)、[`checks/README.md`](../../../checks/README.md)；
  - `notes/rejected/` 全目录（5 篇）：无冲突禁区；
  - 上游实证：`vendor/dsh/packages/test-support/tool-testkit/src/index.ts`、`vendor/dsh/packages/host/plugin-inventory/src/index.ts`、`vendor/dsh/packages/session/session-persistence-jsonl/src/zstd.ts`、`vendor/dsh/packages/session/session-stats/src/projection.ts`、`vendor/dsh/packages/boot/app-boot/src/config-schema/index.ts`、`vendor/dsh/apps/web/tests/scaffold.ts`。

---

## 方案与取舍

- **零新依赖的纯内置实现**：多帧 Zstd 用 Node 24 原生 `node:zlib` + 帧扫描器（消灭本机缺 `zstd` CLI 故障点）；状态机属性测试用轻量确定性 PRNG 生成 200+ 序列（零新依赖且 100% 可复现）。
- **分层守卫零违例**：多帧解码纯函数放 `tools/lib/session/zstd-frames.mjs`（keyless 可单测），`tools/drivers/zstd.mjs` 与 `tools/drivers/seed-session.mjs` 留在驱动层，严格满足 `tests/repo/structure/layering.spec.ts`。
- **同源事实不留影子契约**：真浏览器种盘走真 `JsonlSessionPersistence`，工具测试走真 `ToolExecutionPipeline`，诊断指标与真 `sessionStatsProjectionDefinition` 对拍，预设配置与真 `--dump-config-schema` + `pluginInventory/list` 对账。

---

## 事实与读者

- **事实（新增/修改）**：真持久化种盘驱动与 `ui-scene --seeded`、`dsh-tool-testkit` 真管线测试底座、`delegation-invariants` 属性守卫、`preset.entry` 的 `--dump-config-schema` + `pluginInventory/list`、`diagnose --live` 的 `startup-*.log`、`cdp-probe` `web boot: warning` 绊线、Node 24 纯内置多帧 Zstd、`sessionStats` 同源对拍、`debug.overlay.yml` 的 `client-ui-stats`、以及 KV Cache 前缀稳定性守卫。
- **唯一入口**：`tools/drivers/seed-session.mjs`、`tools/lib/session/zstd-frames.mjs`、`tests/support/test-proxy-env.ts`、`tests/host/contract/tool-pipeline-testkit.spec.ts`、`tests/client/ux/delegation-invariants.spec.ts`、`checks/lanes/ui-scene.entry.mjs`、`checks/lanes/preset.entry.mjs`。
- **环境坏法**：① 若新 spec 未纳入 `tsconfig.test-*.json` 并集，`typecheck-coverage-claim.spec.ts` 必红；② 若 `tools/lib/` 出现 `node:child_process` 或越界导入，`layering.spec.ts` 必红；③ 若新增驱动/入口未更新 `checks/INDEX.generated.md` 或 `tests/CENSUS.generated.md` / `asset-lanes.mjs`，`script-index` / `surface-coverage` 必红。

---

## 抽象度

- **换公司要改吗？** → 不会（全为通用 DSH 0.2.2 机制与测试/诊断底座）。
- **换产品类型要改吗？** → 不会。
- **换做法要改吗？** → 不会。
- **只有机制本身变才改吗？** → 是（仅随 DSH 持久化、工具管道、PluginInventory 与客户端 Slot 机制演进）。
- **第二消费者**：`zstd-frames.mjs` 被全部 10 处审计/探针/驱动经 `zstd.mjs` 消费；`seed-session.mjs` 同时服务 `ui-scene --audit-layout`、`--slash-check` 与 `--seeded`；`company-slot-runtime.ts` 冷投影与 `test-proxy-env.ts` 服务全量 `tests/`。
- **搬家成本**：低（清晰落于 `tools/drivers/`、`tools/lib/session/`、`tests/support/` 与现有车道脚本）。

---

## 验收标准

1. `tools/drivers/seed-session.mjs` 经真 `JsonlSessionPersistence` 种盘并替换 `ui-scene.entry.mjs` 手写 zstd/bucket 逻辑；`source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --seeded` 实跑真 Chromium 含 `page.reload()`、`ariaSnapshot` 稳态收敛与冷态/中断/分栏/旧底牌断言全绿；原 `--isolated --audit-layout --slash-check` 与 `--isolated --lang en` 保持全绿；
2. `tests/host/contract/tool-pipeline-testkit.spec.ts`、`tests/client/ux/delegation-invariants.spec.ts`、`tests/tools/zstd-frames.spec.ts`、`sessionStats` 对拍与 KV Cache 前缀守卫均完成先红后绿实证，且 `tools/drivers/zstd.mjs` 零外部 `zstd` 子进程调用；
3. `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs` 实跑通过 `--dump-config-schema` 与 `pluginInventory/list` 校验；`probes/analyze/diagnose-probe.mjs --live --no-fetch --json` 输出 `startupLogTail` 字段；`tools/dev/overlays/debug.overlay.yml` 挂上 `@deepseek-ai/dsh-experimental-client-ui-stats`；
4. `pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test`、`pnpm test:checks`、`pnpm verify`（72/72）全绿，`vendor/dsh/` 零字节改动；
5. 经独立只读子代理（`research`）盲审 APPROVE（0 blocker）后，产出实施 Note 并同步归档本 Issue 卡与 `_backlog/research/dsh-022-testing-and-observability-harvest/`。

---

## 落地证据

- **改动系统面**：
  - `tools/drivers/seed-session.mjs`、`checks/lanes/ui-scene.entry.mjs`、`packages/company-pack/src/client/ux/huddle-ribbon.tsx`、`tests/support/company-slot-runtime.ts`
  - `vitest.config.ts`、`tests/support/test-proxy-env.ts`、`tests/host/contract/tool-pipeline-testkit.spec.ts`、`tests/client/ux/delegation-invariants.spec.ts`、`tsconfig.test-company.json`、`tsconfig.test-vendor-bridge.json`
  - `checks/lanes/preset.entry.mjs`、`tools/drivers/dev-process.mjs`、`tools/lib/core/dev-instance.mjs`、`probes/browser-visual/cdp-probe.mjs`
  - `tools/lib/session/zstd-frames.mjs`、`tools/drivers/zstd.mjs`、`tests/tools/zstd-frames.spec.ts`、`tools/dev/overlays/debug.overlay.yml`、`tests/host/contract/dsh-producer-consumer-contract.spec.ts`、`tests/host/prompt/contracts.spec.ts`
  - `docs/testing.md`、`notes/implemented/testing/2026-12-07-dsh-022-native-testing-and-observability-harvest.md`、`tests/BUG-COVERAGE.generated.md`、`tests/CENSUS.generated.md`
- **实跑命令**：
  - `pnpm typecheck`（5 份 tsconfig 全绿）
  - `pnpm lint`（`oxlint` + `company-static-audit --strict` 0 违例）
  - `pnpm dup`（0.00% 重复）
  - `pnpm test`（333 文件 / 3,442 用例全绿）与 `pnpm test:checks`（19/19 全绿）
  - `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --seeded`（真 Chromium + `page.reload()` + `ariaSnapshot` + 右栏收起停表/展开顶栏 + `390px` 几何 + Day 0 旧版底牌全绿）
  - `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check` 与 `--isolated --lang en` 全绿
  - `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs`（`--dump-config-schema` + `pluginInventory/list` 全绿）
  - `node probes/analyze/diagnose-probe.mjs --live --no-fetch --json`（输出 `startupLogTail`）
  - `pnpm notes:audit --strict`（零硬项）与 `source tools/dev/env.sh && pnpm verify`（72/72 全绿，`vendor/dsh/` 零字节改动）
  - 独立只读盲审子代理 `17531f0a` 两轮复核 APPROVE（0 Blocker）
