# Agent Note: 测试资产整备 Wave 2 — `tests/client/` 全面迁入 DSH `SlotTestRuntime`、清零类名断言与碎片收口

Status: implemented

> （2026-11-29）

> 关联：承接 [端到端探索挖矿 → DSH 原生快资产下沉与慢探针瘦身](2026-11-29-exploratory-mining-dsh-native-sinking.md) 与 [Wave 1 实施 Note](../../archived/testing/2026-11-29-test-assets-wave1-probe-diet-and-speedup.md)，完成测试资产 4 波次整备的 Wave 2 客户端测试全面现代化。

## 决定

对 `tests/client/` 全树执行系统性 DSH 原生测试基础设施迁移、组件断言语义化改造与碎片文件收口，消除手写假 `slots` 壳、补全全部客户端注册模块的 HMR `dispose()` 断言、清零组件行为测试中的 `.wk-*` CSS 类名耦合，并将重复挂载的 `i18n/` 影子套件与碎片文件收口：

1. **清零全部手写假 `slots` 对象 + 100% 补齐 HMR `dispose()` 覆盖（Slice 2A）**：
   - 新增共享客户端 DSH 原生底座辅助 [tests/support/company-slot-runtime.ts](../../../tests/support/company-slot-runtime.ts)（接入 [tsconfig.test-client.json](../../../tsconfig.test-client.json)），封装 `@deepseek-ai/dsh-client-test-runtime`（`SlotTestRuntime.create()`）+ 真 `LocaleRuntime`（绑定 `COMPANY_NS` `zh/en` 字典并成对调用 `ctx.provide('locale', locale)` + `slots.installLocale(locale)`）+ 真 Cordis `ctx.provide(...)`；
   - 将全部 6 支含手写假 `slots` 的客户端 spec（[company-turn-tail.spec.ts](../../../tests/client/ux/company-turn-tail.spec.ts)、[contextual-actions.spec.ts](../../../tests/client/ux/contextual-actions.spec.ts)、[command-scope-hint.spec.ts](../../../tests/client/startup/command-scope-hint.spec.ts)、[company-resources.spec.ts](../../../tests/client/ux/company-resources.spec.ts)、[company-hq.spec.ts](../../../tests/client/ux/company-hq.spec.ts)、[company-client-composition.spec.ts](../../../tests/client/company-client-composition.spec.ts)）迁移至真 `SlotTestRuntime` / `SlotRegistry`，每支均验证 `await handle.dispose()` 后 slot/command/trigger/observer 零残留；同步清理 `company-client-composition.spec.ts` 中手写 `fakeCtx` / `fakeS3Ctx` 与 `90_000ms` 超时；
   - 新增直测 [register-s2-ux.spec.ts](../../../tests/client/ux/register-s2-ux.spec.ts)，用真 `SlotTestRuntime` 覆盖 `registerWaveS2Ux` 的 `@` 角色触发器、`Alt+Shift+1/2/3` 快捷键、页面切回主会话与 `handle.dispose()` 零残留（`company-triggers-shortcuts.ts` 覆盖率由 `93.02/91.93 → 98.83/95.16`）；
   - 顺手清理 [register-s3-ux.ts](../../../packages/company-pack/src/client/ux/register-s3-ux.ts) 中已无消费者的手写假 `ctx` `else` 兼容兜底分支（仅保留真 Cordis `scoped.effect` 路径），同步经 `node tools/dev/build-client.mjs` 重建客户端产物。
2. **收口 25 支碎片与 `i18n/` 影子挂载 spec（`tests/client/` `91 → 67` 文件，Slice 2B）**：
   - 将 `tests/client/i18n/` 下 6 支重复挂载各面板的影子文件（`attention-tab`、`cultivation-and-strategy`、`ledger`、`panels`、`presence-budget`、`tab-copy`）并入对应面板主 spec，经 [company-slot-runtime.ts](../../../tests/support/company-slot-runtime.ts) 的真 `LocaleRuntime`（`translateWithLocaleRuntime`）实测 `zh ↔ en`；`tests/client/i18n/` 仅留 3 支核心字典/运行时 spec（`default-locale-runtime.spec.ts`、`locales.spec.ts`、`role-copy.spec.ts`）；
   - 将 19 支过度切碎的面板/数据/夹具 spec 按组件与领域就近合并至主 spec（`ledger-tab`、`strategy-panel`、`deliverables-tab-states`、`panel-frame`、`company-panels`、`dag-panel`、`startup-handlers`、`role-badge`、`team-tool-card`、`cultivation-view`、`cultivation-data`、`workspace-text`），完整保留全部 `BUG-nnn` 守卫与 `// 负例留证` 注释，并同步重定向活文档与归档缺陷卡中的旧路径指针（`link-debt` 维持 `4/0/0` 零上调）。
3. **组件行为断言语义化清零 `.wk-*` 类名耦合 + 升级 `TestRemote` / `RemoteError`（Slice 2C）**：
   - 将 `tests/client/`（排除纯 CSS 合同档 `client-css.spec.ts` / `motion-css.spec.ts` / `client-face.spec.ts`）中全部验收正则命中的 `.wk-*` 类名行为查询/断言（`92 → 0` 命中，另清理 `cultivation-board-actions.spec.ts` 的 `.closest('.wk-activity-block')`）改写为 ARIA role、可见文本、标题或稳定语义 `data-*` 属性（`cultivation-board-actions.spec.ts` 中 3 处专项 CSS 布局缺陷回归钉 `BUG-413` / `BUG-414` 有意保留），并在 [company-tabs-body.spec.ts](../../../tests/client/tabs/company-tabs-body.spec.ts) 修复原先 `.wk-dag-node` 失配空转的 DAG 节点点击循环（改为真实 `[data-task-id]` 3 节点断言）；
   - 将 [startup-handlers.spec.ts](../../../tests/client/startup/startup-handlers.spec.ts)、[attention-observers.spec.ts](../../../tests/client/wiring/attention-observers.spec.ts)、[company-context-wiring.spec.ts](../../../tests/client/wiring/company-context-wiring.spec.ts)、[cultivation-data.spec.ts](../../../tests/client/cultivation/cultivation-data.spec.ts) 的手写假远端升级为 DSH 原生 `TestRemote` 与 `RemoteError('gateway/internal', ...)`，并补齐 [sidebar-right-guard.ts](../../../packages/company-pack/src/client/wiring/sidebar-right-guard.ts) 与 [register-s3-ux.ts](../../../packages/company-pack/src/client/ux/register-s3-ux.ts) 分支覆盖（`register-s3-ux.ts` 保持 `100/100`，`sidebar-right-guard.ts` 由 `72.22%` 升至 `83.33%`）；
   - 将 [asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs) 的 `tsconfig*.json → lint` 窄化到仅匹配 `tsconfig*.json`（不误伤 `package.json` / `vitest.config.ts` 的窄步合约）并在 [lane-match.spec.ts](../../../tests/tools/lane-match.spec.ts) 补齐直测；同步将 [typecheck-coverage-claim.spec.ts](../../../tests/repo/docs/typecheck-coverage-claim.spec.ts) 的下界 sanity check 由 `> 300` 调整为 `> 200` 以反映合法减法（`309 → 285`）。

## 备选方案

- **在 `tests/support/i18n-assertions.ts` 内直接导入 `@deepseek-ai/dsh-client-locale/client`**：`i18n-assertions.ts` 被 `tests/host/*`（走 `tsconfig.test-company.json` Node 侧）共用，直接引入客户端 locale 包会破坏 host/client 类型隔离；拆成纯辅助 `i18n-assertions.ts` + 客户端专属 `company-slot-runtime.ts#translateWithLocaleRuntime` 兼顾真 `LocaleRuntime` 与双面类型干净。
- **保留 `register-s3-ux.ts` 中的手写假 `ctx` 兜底 `else` 分支**：所有调用方均已迁移至真 Cordis `Context` / `SlotTestRuntime`，保留只为假测试服务的死分支既拉低分支覆盖又掩盖生命周期语义；删除该分支后 `register-s3-ux.ts` 回到 100%/100%。
- **上调 `link-debt.json` 基线绕过合并 25 支 spec 产生的旧路径链接**：按硬红线逐一重定向活文档与归档缺陷卡中的指针至合并后目标 spec，保持 `link-debt` `4/0/0` 零放松且所有归档缺陷卡的红/绿复跑命令均可直接执行。
- **将 `company-hq.spec.ts` 拆分为两支文件**：保留与 `src/client/ux/company-hq.tsx` 一一镜像的单文件结构以收敛 `tests/client/` 文件数（`91 → 67`），同时在文件内完成 `SlotTestRuntime`、HMR `dispose()` 与零 `.wk-*` 全量迁移。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| 客户端 `SlotTestRuntime` + `LocaleRuntime` 共享底座 | [tests/support/company-slot-runtime.ts](../../../tests/support/company-slot-runtime.ts) | 仅客户端测试面（`tsconfig.test-client.json`）；零假 `SlotRegistry` |
| 全客户端注册模块 HMR `dispose()` 覆核 | [company-client-lifecycle-and-surface.spec.ts](../../../tests/client/company-client-lifecycle-and-surface.spec.ts) + `tests/client/ux/*.spec.ts` + [command-scope-hint.spec.ts](../../../tests/client/startup/command-scope-hint.spec.ts) | 含 `register-s1..s4-ux`、`company-resources`、`company-turn-tail`、`contextual-actions`、`command-scope-hint`、`attention-observers` |
| `tests/client/` 收口基数与零 `.wk-*` / 零假 `slots` | `tests/client/**/*.spec.ts`（67 支，其中 `i18n/` 3 支） | CSS 源码合同仍归 `client-css.spec.ts` / `motion-css.spec.ts` / `client-face.spec.ts` |
| 历史缺陷与测试清单生成物 | [tests/BUG-COVERAGE.generated.md](../../../tests/BUG-COVERAGE.generated.md) / [tests/CENSUS.generated.md](../../../tests/CENSUS.generated.md) | 零 `BUG-nnn` 守卫丢失；285 支 spec 全数由 4 套 `tsconfig.test-*.json` 100% 覆盖 |

## 验证

| 层 | 失败类 | 命令与负控（见过红） |
|---|---|---|
| 量化验收扫描 | client UI / 注册生命周期 | `rg -n "slots:\s*\{\s*(register\|inject)" tests/client/` → **0 命中**；`rg -n "querySelector(All)?\(['\"][^'\"]*\.wk-\|toContain\(['\"]wk-" tests/client/ --glob '!tests/client/ui/{client-css,motion-css}.spec.ts' --glob '!tests/client/wiring/client-face.spec.ts'` → **0 命中**；`find tests/client -name '*.spec.ts' \| wc -l` → **67**（基线 91，目标 ≤ 68）；`tests/client/i18n/` 仅留 3 支核心 spec |
| 真 `SlotTestRuntime` / `RemoteError` 负控 | 注册生命周期 / client UI | 迁移期间实见真红：① `RemoteError('INTERNAL', 'boom')` 触发 `tsc` 与运行态参序失败，改用真实 DSH Typert 三参 `new RemoteError('gateway/internal', 'boom', {})` 后全绿；② `register-s3-ux.ts` 与 `sidebar-right-guard.ts` 删掉旧假壳后 `coverage-ratchet` 实见真红（`84% < 100%` / `66.66% < 72.22%`），在真 `SlotTestRuntime` 中补齐 `COMPANY_HQ_CULTIVATION_SLOT` / `openRoleProfile` / `openOnSessionSurface` 异步等待与 `trackReturnToMain` 卸载后升至 `100%/100%` 与 `97.91%/83.33%` |
| 全量结构与回归链 | 全部 | `set -o pipefail && pnpm verify`（75/75 PASS，`link-debt` 4/0/0 未上调，`guard-red-record` 407 条全绿，`fix-evidence` 263 张已修卡全绿，`vendor-pin`/`vendor-clean` 0 字节改动）、`pnpm typecheck`（5 套 tsconfig 0 errors）、`pnpm lint`（0/0，静态审计 `scanned=178 violations=0`）、`pnpm dup`（0 clones）、`pnpm test:checks`（12/12 PASS）、`pnpm notes:audit`（全 0）、`pnpm test`（285/285 文件，2,893/2,893 用例全绿）、`pnpm coverage:ratchet`（242 文件 PASS，且 `company-triggers-shortcuts.ts` `93.02/91.93 → 98.83/95.16`、`sidebar-right-guard.ts` `89.58/72.22 → 97.91/83.33`、`asset-lanes.mjs` `100/99.39 → 100/99.4` 三处提升） |

## 语义审阅

- **Wave 2 独立只读盲审（`7aa3b396-fe25-40ef-981e-54adcac314a5`）**：
  - 首轮指出 2 项 Blocker + 3 项 Suggestion：① `strategy-panel.spec.ts` 与 `company-tab-registration.spec.ts`（及 `dag-panel.spec.ts`）仍留手写正则/lambda 翻译 stub，未接入真 `LocaleRuntime`；② `company-client-composition.spec.ts:169` 仍残留 `, 90_000` 超时；另建议清理 `cultivation-board-actions.spec.ts:489` `.closest('.wk-activity-block')`、校准 Note 中 `.wk-*` 基线口径（`92 → 0` + 3 处 `BUG-413`/`BUG-414` 布局回归钉）并补记保留 `company-hq.spec.ts` 单文件的取舍、去重 `BUG-329` 中重复的 `team-tool-card.spec.ts` 路径；
  - 逐项全部修复并复跑 `typecheck` / `lint` / `verify` 与改动 spec（89/89，含 `company-client-composition` 2.96s 默认超时通过）后，二轮正式裁决 **PASS（0 Blocker）**。

## 未覆盖轴

- [covered] 全部 6 支假 `slots` 迁入真 `SlotTestRuntime` + HMR `dispose()`、`register-s2-ux.ts` 直测、精确验收正则 `.wk-*` 类名断言清零（`92 → 0`）、25 支碎片与 `i18n/` 影子文件收口（`91 → 67`）及 4 支 `TestRemote`/`RemoteError` 升级 → [company-slot-runtime.ts](../../../tests/support/company-slot-runtime.ts) / [register-s2-ux.spec.ts](../../../tests/client/ux/register-s2-ux.spec.ts) / [company-hq.spec.ts](../../../tests/client/ux/company-hq.spec.ts) / [company-tabs-body.spec.ts](../../../tests/client/tabs/company-tabs-body.spec.ts)
- [policy] Host 侧 `dsh-agent-loop-testkit` / `dsh-loader-smoke` 迁移与 `checks/lanes/` 收口、以及 `snapshots/replay/` 多角色组装回放分别归 Wave 3 与 Wave 4 独立波次推进 → [_backlog/issues/README.md](../../../_backlog/issues/README.md) / [tests/failure-classes.md](../../../tests/failure-classes.md)
