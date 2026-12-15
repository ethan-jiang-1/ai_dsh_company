# Agent Note: 生产态与运行态 Harness 基建四波七切片升级

Status: implemented

> Owns: `checks/gates/cordis-health.ts`
> Pin: `cordis-health`
> Supersedes: 无

## 问题

结合本仓生产态与运行态两套 Harness 的既有结构、历史 704 张缺陷逃逸分布与 `vendor/dsh`（`dsh-v0.2.2-rc.5`）原生能力核查，此前存在五类结构性盲区：

1. **宿主工具边界依赖异步 I/O 与弱守卫**：工作区围栏与 PRD 门禁通过异步 `ensureReady` 挂接而非原生同步 `guard()`，`tool_diet` 缺少父链与定义继承兜底，路径及字符规范化散落多套副本，三份 `verdict-hash` 实现未收单源。
2. **运行态缺超时、剪枝与断路器**：`worker-researcher` 缺少自动压缩/剪枝与统一的工具输出脱敏，非人工审批工具缺显式超时，`present` / `id: tools` 在宿主与 preset 层存在冗余声明，长程提示词与无进展循环缺动态重注与隔离断路器。
3. **测试跑器与变异防线存在假绿洞**：`allowOnly`、`.spec.tsx` 与 `probe-kit` 跳测未收严，客户端高代价渲染/HMR 缺断流回归，历史快照切点回放与进程内核心函数变异缺快速与全量热区验证。
4. **72 门禁槽位见顶且 Cordis 组合缺静态健康门**：`checks/gates/` 顶满 `72`，而 `!!js` 标签合法性、宿主/preset ID 碰撞、`compaction`/`playwright` 配置、`SlotMap` 与静态/常量/循环槽位注册覆盖、宿主工具 `timeoutMs` 与基线冗余尚无单一健康门禁与收紧入口。
5. **逃逸热点台账归因混入校验命令**：`extractBugModules` 在全卡扫描路径时会误把 `- 红：`/`- 绿：` 验证命令当作改动模块，漏抓 `.css`/`.yml`/`.github/workflows`，且审计窗口与 merge commit 存在偏差。

## 决定

分 4 波 7 切片落地而不改动 `vendor/dsh/` 任何字节：

1. **Wave 1A（Slice 1）— 宿主同步守卫与纯核单源收敛**：`workspace-fence.ts` 与 `prd-gate.ts` 改为同步 `workingDirectory.get(session)` + 同步 `ctx.tools.guard()`（fail-closed 异常隔离），`tool-diet.ts` 引入 `scopeParentOf`、`tools.definitions` 与单调兜底；纯核提取 `sanitizeHostPath` 与 Unicode 规范化并统一三份 `verdict-hash`。
2. **Wave 1B（Slice 2）— 超时、取消、剪枝与输出脱敏**：为 `worker-researcher` 补齐 `compaction-basic` + `compaction-tool-result-pruner`，为 `playwright-mcp` 与非人工宿主工具补齐显式超时（仅 `signoff-tool.ts` 保留人工审批豁免），接入取消信号至 `workspace-doors.ts` 冷加载并增加 `ToolDefinition.finalizeContent` 与宿主输出脱敏合并。
3. **Wave 2（Slice 3）— 组合去重、动态治理重注与无进展断路器**：移除宿主层冗余 `tool-present` 与 `worker-researcher` 冲突 `id: tools`，将动态治理不变量经 `scope.systemPrompt.context({ required: true })` 挂载以抗长会话压缩，经 `injectEachAgent` 挂载按代理隔离的 `noProgressGate`。
4. **Wave 3（Slice 4–5）— 回归网加硬与快照/热点变异体系**：双 `vitest*.config.ts` 开启 `allowOnly: false`、`skip-budget` 扩至 `.spec.tsx` 与 `clientTest`、补全员 HMR unload/reload 面板回归、接入历史快照切点无 key 回放（`tests/host/contract/`）以及 `checks/lanes/generative.e2e.ts` 的进程内与热区变异测试集。
5. **Wave 4（Slice 6–7）— 门禁 72→57+1 收敛、Cordis 健康门与逃逸台账校准**：
   - 将 22 项高内聚门禁按职责合并为 7 项，净腾出 15 槽位，新增 [`cordis-health.ts`](../../../checks/gates/cordis-health.ts)（覆盖 `cordis-meta`、`cordis-plane`、`cordis-preset-config`、`cordis-slot-walk`、`cordis-tool-timeout`；2026-12-15 追加 `cordis-client-seams`，对 [`UPSTREAM_CLIENT_SEAMS`](../../../packages/company-pack/src/client/contract/dom-anchors.ts) 逐 token 校验 pinned vendor 客户端源，业主 Note = [vendor client gap](../bug-fix/2026-12-05-vendor-client-gap-degradations.md)），把 `MAX_GATES` 棘轮从 `72` 收紧至 `58`（[`gate-wiring.ts`](../../../checks/gates/gate-wiring.ts)）；
   - 在 [`tools/lib/core/repo-markdown.ts`](../../../tools/lib/core/repo-markdown.ts) 提供 `loadCordisYamlPreservingJs` 与 `CordisJsExpr`；在 [`checks/lib/company-static-audit.ts`](../../../checks/lib/company-static-audit.ts) 暴露 `baselineSurplus`、`--prune-baselines` 与 `--strict-surplus`，并在 [`tools/lib/core/asset-lanes.ts`](../../../tools/lib/core/asset-lanes.ts) 将基线 JSON 路由至 `debt-ceiling.spec.ts`；
   - 在 [`tools/lib/repo/escape-ledger.ts`](../../../tools/lib/repo/escape-ledger.ts) 用 `sectionBody` 仅从 `- 改动面：` 提取改动模块并支持 `.css`/`.yml`/`.github/workflows`，并在 [`checks/audit/escape-rate-audit.ts`](../../../checks/audit/escape-rate-audit.ts) 采用 `computeInclusiveSinceDate` 与 `--no-merges`。

## 备选方案

- **维持 `MAX_GATES = 72` 或继续上调封顶以塞入独立健康门**：否决。无合并约束会上调债务天花板并制造孤岛检查；合并职责重叠门禁后再收紧至 `58` 在保持零遗漏的前提下消除了槽位拥挤。
- **在 `cordis-slot-walk` 仅校验直接对象字面量，跳过常量引用与循环表格**：否决。盲跳过常量与数组循环会直接漏过真实客户端槽位注册；静态解析导出常量与循环数组成员并对其余动态表达式 fail-closed 更稳健。
- **引入外部测试/评估框架替代 DSH 原生能力**：否决。复用 `vendor/dsh` 原生 `guard()`、`context()`、`ToolDefinition.finalizeContent` 与 `session-snapshot` 更贴合真实加载链路且避免额外依赖负担。

## 后果

- 买到：宿主守卫、输出脱敏、动态不变量与断路器直接依托 DSH 原生生命周期；`cordis-health` 静态锁死 `!!js` 字段边界、跨层 `disabled: false` 平面冲突、`compaction`/`playwright` 配置、全量客户端 `SlotMap` 覆盖与非人工工具超时；客户端降级接缝有单一清单并在 pin 变更时逐 token 报红；门禁总数硬顶永久降至 `58`；逃逸台账消除测试命令误归因。
- 付出：`packages/company-pack/presets/` 新增能力声明依赖与热区变异测试耗时长跑已挂入手动 `MUTATION_FULL=1` 档；未来在 `src/client/` 新增非标准写法的动态槽位名需显式使用常量或对象字面量集合以通过静态解析。

## 验证

- Cordis 健康门与负例/变异回归：`tests/checks/cordis-health.test.ts`（含客户端接缝缺 token/缺包源 fixture）、`tests/tools/repo-markdown.spec.ts`、`tests/checks/gates-negative.test.ts`、`tests/checks/gate-mutation.test.ts`、`tests/client/contract/dom-anchors.spec.ts`（seam 清单覆盖）。
- 静态基线冗余与逃逸账本：`tests/tools/company-static-audit.spec.ts`、`tests/repo/budget/asset-lanes.spec.ts`、`tests/tools/escape-ledger.spec.ts`、`checks/audit/escape-rate-audit.ts --self-test`。
- 宿主/客户端契约与变异：`tests/host/contract/snapshot-cutpoint-replay.spec.ts`、`tests/tools/hotspot-mutants.spec.ts`、`checks/lanes/preset.entry.ts`、`checks/lanes/behavior-eval.entry.ts --mock`、`checks/lanes/generative.e2e.ts`。
- 全仓机械地板：`pnpm verify`（含 `gate-wiring`、`cordis-health`、`retired-path`、`doc-budget`、`vendor-pin`/`vendor-clean`）、`pnpm test`、`pnpm test:checks`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm notes:audit --strict`。
