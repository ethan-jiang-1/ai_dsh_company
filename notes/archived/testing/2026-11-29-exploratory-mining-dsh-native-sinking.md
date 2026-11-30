# Agent Note: 端到端探索挖矿 → DSH 原生快资产下沉与慢探针瘦身

Status: implemented
Archived: 2026-11-30

> （2026-11-29）

> 关联：与 [探索测试的资产策略](2026-11-10-exploration-asset-strategy.md) 共存，补齐 DSH 原生测试底座下沉路径与慢探针瘦身闭环；后续分波落地见 [Wave 1 实施 Note](../../archived/testing/2026-11-29-test-assets-wave1-probe-diet-and-speedup.md) 与 [Wave 2 实施 Note](2026-11-29-test-assets-wave2-client-slot-runtime.md)。

## 决定

坚持「**在端到端发现问题 ≠ 把测试留在端到端**」原则，以一次性受控端到端探索（`runtime/tmp/`，用完即删）作发现雷达，优先复用 `vendor/dsh` 原生测试底座（`@deepseek-ai/dsh-client-test-runtime/assembly`、`SlotRegistry`、`@deepseek-ai/dsh-remote-mock`、`SessionStore` + `JsonlSessionPersistence` + `scanZstdFrames`）把历史逃逸与本轮新挖出的缺陷下沉为毫秒/秒级确定性快资产，并同步清理过期的慢视觉探针：

1. **修复探索与 DSH 防御模式审计挖出的 4 处真实 Cordis 子 fiber 生命周期泄漏**：
   - [packages/company-pack/src/client/index.ts](../../../packages/company-pack/src/client/index.ts)：`ctx.inject(['sessions', 'remote.commands'], ...)` 内改用 `scoped.effect` 并清理 `errorReporter.current`；`registerCompanyUserText`、`registerCompanyResources`、`registerSessionChrome` 与 `trackReturnToMain` 改为传 `scoped` 而非外层 `ctx`，根治依赖重载时重复注册抛错与残留泄漏；
   - [packages/company-pack/src/client/wiring/sidebar-right-guard.ts](../../../packages/company-pack/src/client/wiring/sidebar-right-guard.ts)：`trackReturnToMain` 通过 `scoped.effect` 在 `layout` 卸载时清空 `selectNull`，避免误调已卸载服务；
   - [packages/company-pack/src/client/ux/register-s3-ux.ts](../../../packages/company-pack/src/client/ux/register-s3-ux.ts)：将 `ctx as unknown as ...` 父级 dispose 监听收口为 `scoped.effect` 同时复位 `openPanelImpl`。
2. **沉淀 5 项快、稳、能抓真问题的 DSH 原生测试资产**：
   - **资产 1（P0，~1.5–2.1s）**：[company-client-lifecycle-and-surface.spec.ts](../../../tests/client/company-client-lifecycle-and-surface.spec.ts) — 经 DSH `bundleRoster` + `createClientTest` 在运行时证明 5 项收口上游 UI（含 `ui-plugin-manager` / `ui-schedule` / `entry-customization`）真实禁用；验证全量 HMR 卸载零残留与重载一致；用真实 `SlotRegistry` 与独立子 fiber 证明 `sidebarRight` / `sessions`（含 `errorRelay` 与 `WaveS3` main-watcher）/ `layout` 部分依赖重载无重复注册或泄漏；
   - **资产 2（P0，~2.3s）**：[company-slot-interactions.spec.ts](../../../tests/client/company-slot-interactions.spec.ts) — 基于 DSH `createClientTest` + `RemoteMock` 验证跨消费面归档会话过滤不变量（`SessionRowPulseHover` + 已注册 `CompanyHqPage`）、`CompanyHqPage` 与 `SignoffComposerCard` 切语 `zh ↔ en` 零 CJK 泄漏、`SignoffComposerCard` 真实 `document.activeElement` 焦点守卫 / 键盘 `Enter`/`Escape` / `matched.key` 提交态隔离 / `!answerable` 只读守卫，以及 `registerAttentionObservers` 畸形载荷不阻塞 `next()` 与结算销账；
   - **资产 3（P0，~0.16s）**：[host-observability-real-persistence.spec.ts](../../../tests/host/logging/host-observability-real-persistence.spec.ts) — 进程内挂载真实 `SessionStore` + 真实 `JsonlSessionPersistence`（zstd v4 多帧）+ 真实 `gateToolCall` + 真实 `registerTeamSeatGuard` + `recordCompanySessionTrace` + `installCompanyHostLogger`，用 DSH `scanZstdFrames` 零子进程解包真盘文件，验证 `Producer ↔ v4 zstd 盘格式 ↔ session-diagnose --tree` 三方一致、4 类 `plugin:company/*` 无损持久化，以及宿主日志脱敏/降噪/有界环/安全序列化/幂等释放；
   - **资产 4（P1，静态门 ~0.3s 并入 `pnpm lint`）**：[company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) 新增阻断规则 `R5:scoped-inject-escape`（零新门禁文件，守 `MAX_GATES = 75`），在编译/lint 阶段静态拦截 `ctx.inject(..., (scoped) => ...)` 回调（含简写箭头表达式体）内逃逸到外层 `ctx.effect` / `ctx.on('dispose', ...)` 或向 `register*(ctx)` / `install*(ctx)` / `trackReturnToMain(ctx)` 传外层 `ctx`；负例由 [company-static-audit.spec.ts](../../../tests/tools/company-static-audit.spec.ts) 钉死；
   - **资产 5（P1，薄第 3 层升级 ~25s + 慢探针减法）**：在 [cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs) `--audit-layout` 中补齐 `390×844` 移动端 HQ 几何（light/dark）与 `8d0c5600` 禁用上游 UI 零泄漏断言，在 [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs) `--isolated` 补齐真实宿主 `logs/company-host.log` 世界状态核验（在场、零 error、零未脱敏 `token=`/`Bearer`/`sk-`）；同时直接退役删除 3 支已过期且零消费者的慢视觉探针（`attention-panel-probe` / `presence-panel-probe` / `cultivation-ux-scenarios-probe`，历史归 git），活跃探针棘轮 `MAX_PROBES` 由 `66 → 63`（[test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts)）。
3. **固化下沉规则、武器梯队与可执行宪章**：
   - [docs/testing.md](../../../docs/testing.md) `§3.10–11` 补立 DSH 原生底座优先、Client 插件双红线（可见行为 + HMR `dispose()`）与薄浏览器确定性红线（`pageerror` + SSE 断连/重同步拦截 + 禁 `networkidle`/裸 sleep + 宿主双证）；
   - [tests/failure-classes.md](../../../tests/failure-classes.md) 更新失败类 #2/#6/#9/#10 并建立「DSH 原生测试武器梯队（1→7 优先级表）」；
   - 新增自动触发的完成定义技能 [test-asset-definition](../../../.agents/skills/test-asset-definition/SKILL.md) 并在 [tests/AGENTS.md](../../../tests/AGENTS.md) 与 [close-out-definition](../../../.agents/skills/close-out-definition/SKILL.md) 接线；
   - 配套底座实装：在 [vitest.config.ts](../../../vitest.config.ts) 与 [tsconfig.test-client.json](../../../tsconfig.test-client.json) 接通顶层 `@deepseek-ai/dsh-client-test-runtime`（`SlotTestRuntime.create()`），并在 [company-slot-interactions.spec.ts](../../../tests/client/company-slot-interactions.spec.ts) 用真实 `SlotRenderer` 实跑 live 切语 + HMR `dispose()`；在 [cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs) 按上游 `vendor/dsh/apps/web/tests/scaffold.ts` 补齐 SSE 断连/补洞告警绊线（`connection lost|gap repair|discontinuous`），同步清理 [docs/guides/cdp-probe.md](../../../docs/guides/cdp-probe.md) 过时裸 sleep 措辞。

## 备选方案

- **自建脱离 DSH 壳层的独立 Vite / `?fixture` 真浏览器组件测试底座**：违背 DSH [postmortem 0003](../../../vendor/dsh/docs/postmortem/0003-web-agent-gui-feedback-loop.md) 与 [web-gui-browser-e2e-lane Note](../../../vendor/dsh/.agents/notes/implemented/testing/2026-07-24-web-gui-browser-e2e-lane.md) 明确否决 `?fixture` 假页面的教训（绕开 `window.__DSH_BOOT__` 与真实 Slot/wire 组合）；改为优先下沉到 DSH 原生 `createClientTest`/`SlotRegistry`/`RemoteMock`（秒级），真几何只保留一条薄 `ui-scene --audit-layout` 车道。
- **为探索发现新增常驻慢 E2E 脚本或新门禁文件**：违背 `re-03`「探索发掘 ≠ 留在 E2E」与本仓 [policy §P2](../../../docs/policy.md) 门禁/探针只降不升棘轮；一次性探索脚本跑完即清理，静态规则并入既有 owner `company-static-audit.mjs`。
- **原地保留旧视觉探针只标「已耗」**：`surface-exceptions.spec.ts` 与 `test-census.spec.ts` 联合要求 `probes/**/*-probe.mjs` 不能同时既算非面已耗又留在活跃探针表，且 3 支探针依赖 `probes/lib/` 不能跨面移入 `tools/archive/`；直接删除并收紧 `MAX_PROBES`（`66 → 63`）才是真减法，历史保留在 git。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| 客户端 bundle 禁用态 + HMR / 依赖重载安全 | [company-client-lifecycle-and-surface.spec.ts](../../../tests/client/company-client-lifecycle-and-surface.spec.ts) | 零浏览器；不证 Chromium CSS 布局 |
| 跨消费面归档过滤 + 实时切语 + Slot 交互 | [company-slot-interactions.spec.ts](../../../tests/client/company-slot-interactions.spec.ts) | 零浏览器；不证真实视口裁切与对比度 |
| 真 DSH v4 zstd 持久化 ↔ 宿主留痕 ↔ 诊断树 | [host-observability-real-persistence.spec.ts](../../../tests/host/logging/host-observability-real-persistence.spec.ts) | 进程内 keyless；不证真模型决策行为 |
| Cordis `scoped` 逃逸静态门 `R5:scoped-inject-escape` | [company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) | AST 级规则；接入 `pnpm lint` |
| 薄真浏览器几何（含 390 与禁用 UI）+ 宿主日志世界核验 | [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs) / [cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs) | 隔离 keyless，~24.7s；不进 `pnpm test` / `pre-push` |

## 验证

| 层 | 失败类 | 命令与负控（见过红） |
|---|---|---|
| keyless 单测（资产 1） | 注册生命周期 / 配置组合 | `pnpm exec vitest run tests/client/company-client-lifecycle-and-surface.spec.ts`：修复前 `srFiber1.dispose()` 真实报红 `userText rules must dispose when sidebarRight unloads: expected 2 to be 0`（9ms）；修复 `client/index.ts` / `sidebar-right-guard.ts` / `register-s3-ux.ts` 后 3/3 绿（tests 2.13s） |
| keyless 单测（资产 2） | client UI | `pnpm exec vitest run tests/client/company-slot-interactions.spec.ts`：未注册 `session/page` 时 `RemoteMock.assertNoUnmatched` 实红；新增 `SlotTestRuntime.create()` 用例在未写入 `list.projectionsBySession` 时实红（`expected '' to contain 'CEO'`），经 `runtime.sessions.list.update` 写入后真实 `SlotRenderer` 自动响应 `locale.setLocale('en')` 与 `provider.dispose()` 清空，4/4 绿（tests 2.44s，其中 SlotTestRuntime 用例 ~16ms） |
| keyless 真持久化（资产 3） | 会话持久化 | `pnpm exec vitest run tests/host/logging/host-observability-real-persistence.spec.ts`：仅单帧解压时 `commands` 报红 `expected [] to match object`；接通 DSH `scanZstdFrames` 多帧解压、真实 `registerTeamSeatGuard` 与日志脱敏/降噪/环边界用例后 3/3 绿（tests 164ms） |
| 静态门（资产 4） | 注册生命周期 | `pnpm exec vitest run tests/tools/company-static-audit.spec.ts`（17/17 绿，含 `R5:scoped-inject-escape` 块体与简写箭头体负例拦截 `ctx.effect` / `ctx.on('dispose')` / `registerDemo(ctx)` / `trackReturnToMain(ctx)`）+ `node checks/audit/company-static-audit.mjs --strict`（scanned=178 violations=0） |
| 薄真浏览器（资产 5） | client UI / 会话持久化 | `node tools/dev/build-client.mjs && source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout`：ALL PASS（`disabled-upstream-ui leakedCount=0`，`hq-mobile 390x844 light/dark docOverflow=false`，SSE `WIRE_RESYNC_TRIPWIRE` `wireWarnings=[]`，宿主 `logs/company-host.log` 世界状态与 `token=`/`Bearer`/`sk-` 脱敏断言全绿） |
| 全量门禁 | 全部 | `pnpm verify` 75/75 ALL PASS（含 `docs/testing.md` 10362/11136B 留白 6.95%）、`pnpm typecheck` 5 套 tsconfig 0 errors（含顶层 `@deepseek-ai/dsh-client-test-runtime`）、`pnpm lint` 0 warnings/0 errors（静态审计 178 文件 0 违例）、`pnpm dup` 0 clones、`pnpm test:checks` 12/12 PASS、`pnpm notes:audit` 全 0、`pnpm test` 315/315 文件 3036/3036 用例全绿、`pnpm coverage:ratchet` PASS（249 文件）、`vendor/dsh/` 0 字节改动；独立盲审见下 |

## 语义审阅

- **首批 5 资产独立盲审（`2cfaef70-1b8c-45ba-9295-9424020ce4ef`）**：首轮指出 4 项阻断（历史断链、脱敏正则绕过、简写箭头漏扫、spec 头注过宣），全修后二轮 **PASS（0 Blocker）**。
- **宪章与 `SlotTestRuntime`/SSE 底座批独立盲审（`2b89a3e2-e498-4b0f-bed4-938b39f216d7`）**：确认 `SlotTestRuntime` 源码面接入、真实 `SlotRenderer` 切语/HMR 销毁与 `cdp-probe` SSE 绊线全部成立，指出 3 项文档/Note 阻断与 2 项建议（① 本 Note 验证表未刷新至 4/4 与 3036 用例；② `test-asset-definition/SKILL.md` 复述了 `failure-classes.md` 梯队表违背单家原则；③ `failure-classes.md` 把 `agent-loop-testkit` 误标为 `tests/` 已接且将 `SlotRenderer` 写作 `UiRenderer`；另建议 `hasFatalConsole` 去顺序依赖与 `cdp-probe.md` 措辞对齐）——已逐项全部修复清零。

## 未覆盖轴

- [covered] 客户端 5 项禁用 UI 运行时组合、全量 HMR 与部分依赖重载、跨消费面归档过滤与实时切语、真 DSH v4 zstd 持久化↔诊断三方对账、`R5:scoped-inject-escape` 静态阻断、以及 1440/1280/960/390 真浏览器几何与宿主日志核验 → [company-client-lifecycle-and-surface.spec.ts](../../../tests/client/company-client-lifecycle-and-surface.spec.ts) / [company-slot-interactions.spec.ts](../../../tests/client/company-slot-interactions.spec.ts) / [host-observability-real-persistence.spec.ts](../../../tests/host/logging/host-observability-real-persistence.spec.ts) / [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs)
- [environment-gap] 真实 `DEEPSEEK_API_KEY` 多角色立项下的实时模型委派与 `diagnose --tree` 真会话复跑本轮未触发（遵循 `policy §P3` 轻任务纪律，待下次真模型验收轮复用） → [behavior-eval.entry.mjs](../../../checks/lanes/behavior-eval.entry.mjs)
- [covered] 其余 55 支历史慢探针（含 `cultivation-ux-walkthrough-probe` 与被吸收 G0–G3 守卫的 `sidebar-role-mark-probe`）已于 Wave 1 彻底退役删除，`MAX_PROBES` 收紧至 8 → [Wave 1 实施 Note](../../archived/testing/2026-11-29-test-assets-wave1-probe-diet-and-speedup.md)
