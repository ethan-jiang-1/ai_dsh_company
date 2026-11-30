# Agent Note: 测试资产整备 Wave 1 — 僵尸探针瘦身、`pnpm test` 提速与车道活 Bug 修复

Status: implemented
Archived: 2026-11-30

> （2026-11-29）

> 关联：承接 [端到端探索挖矿 → DSH 原生快资产下沉与慢探针瘦身](2026-11-29-exploratory-mining-dsh-native-sinking.md)，完成测试资产 4 波次整备（Wave 1→4）的首波大减法与止血。

## 决定

对 `probes/`、`tests/tools/company-static-audit.spec.ts` 与两处已实证车道活 Bug 执行零产品风险的减法与止血，把探针树收口到真正在用的 8 支运维/诊断工具，并消除 `pnpm test` 热路径上与 `pnpm lint` 重复的 13.6s 全仓 TypeChecker 扫描：

1. **退役 55 支历史僵尸与过时视觉/过程探针（`probes/` `63 → 8`，−87%）**：
   - `git rm` 全部 40 支一次性真模型探索僵尸探针（原 team 组 20 支 + read-barrier 2 份夹具、session-context 组 13 支真模型探针、fs-taskboard 组 6 支真模型探针、`dag-midflight-probe.mjs`）；
   - `git rm` 15 支已被现役 `tests/` 或 `ui-scene --audit-layout` 替代的视觉/过程探针（含 7 支旧面板视觉探针、4 支 keyless 过程探针、3 支过时 keyless 探针及已标替代的 `cultivation-ux-walkthrough-probe.mjs`），在退役 `sidebar-role-mark-probe.mjs` 前将其 G0–G3 16px 座位几何守卫（非空 `checked >= 1`、宽 ≤ 16.05px、左不出行框、右不撞标题盒）合入 [cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs) `--audit-layout` 活跃会话阶段；
   - 联动清理 7 个彻底零消费者的 `probes/lib/*-evidence.mjs` / `*-verdict.mjs` 判定库及 6 个对应的 `tests/evidence/*.spec.ts` 死探针自测，保留仍在守 `BUG-022` / `BUG-052` 与现役流程的 [probes/lib/question-stop.mjs](../../../probes/lib/question-stop.mjs)、[tests/tools/question-stop.spec.ts](../../../tests/tools/question-stop.spec.ts)、[tests/evidence/surface-matrix.spec.ts](../../../tests/evidence/surface-matrix.spec.ts) 与 [tests/evidence/v6-dry-run.spec.ts](../../../tests/evidence/v6-dry-run.spec.ts)（零 `BUG-nnn` 守卫丢失）；
   - 仅保留 8 支常驻工具：`probes/analyze/` 全部 7 支运维/诊断探针 + [probes/browser-visual/cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs)；同步退登记 [asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs)，将 [test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts) 的 `MAX_PROBES` 棘轮由 `63 → 8`，并刷新生成物（`checks/INDEX.generated.md`、`tests/CENSUS.generated.md`、`tests/BUG-COVERAGE.generated.md`）与 `coverage-ratchet --drop` 基线（249 → 242 文件）；全仓 74 处历史归档死链与活文档引用同步脱链或指向现行载体，**`link-debt` 基线维持 `4/0/0` 零上调**。
2. **`pnpm test` 热路径提速（剔除与 `pnpm lint` 重复的 13.6s 全仓扫描）**：
   - 改造 [company-static-audit.spec.ts](../../../tests/tools/company-static-audit.spec.ts)：移除在 Vitest 内重复跑全仓 178 文件 TS TypeChecker 的慢用例（`pnpm lint` 无条件执行 `node checks/audit/company-static-audit.mjs --strict`，`.githooks/pre-push` 通过 `planPrePush` 对 `packages/company-pack/src/**`、`packages/company-pack/tsconfig.*.json`、`tests/**`、`checks/**`、`tools/**`、`probes/**` 与 `.oxlintrc.json` 改动面自动触发 `lint`），保留全部 R1–R5 虚拟正反例、临时目录真实 `tsconfig.json` 加载与 `tests/host/index/*.spec.ts` 磁盘发现路径验证、标准库缓存键验证，并补 1 支快分支用例覆盖 `styles.ts` CSS 注释、`useMemo` 块返回、转发形态与 `remoteRead.value` 解构；
   - 单文件耗时由 **13,601ms → 0.72s–1.96s**（加速 7×–19×），同时 [company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) 覆盖率不降反升（`90.52% / 87.11% → 93.53% / 88.54%`）。
3. **修复 2 处已实证车道活 Bug**：
   - [revoke-journal.spec.ts](../../../tests/host/cultivation/revoke-journal.spec.ts)（原 `revoke-recovery.entry.mjs`）：将轮询路径由已删 v2 路径 `kb/deliverables-index.json` 修正为现行 v3 `.dsh-company/kb/deliverables-index.json`，消除每次 3×20s 无效等待（后于 Wave 3 下沉为 `apply()` 单测）；
   - [asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs)：将 `channel-matrix` 的 `kind` 由 `'browser'` 修正为 `'classic'`（该车道从不启动 Playwright）。

## 备选方案

- **在 `probes/` 原地标 `状态：已耗` 或搬入 `tools/archive/`**：`surface-exceptions.spec.ts` 与 `test-census.spec.ts` 联合禁止把已耗 `*-probe.mjs` 留在 `probes/` 树内，且探针脚本依赖 `probes/lib/` 不能跨面移入 `tools/archive/`；直接 `git rm` 并同步把 `MAX_PROBES` 从 `63` 收紧至 `8` 是唯一不可逆真减法，历史源码永久留存在 git。
- **为了保 `company-static-audit.mjs` 覆盖率把全仓 178 文件扫描留在 `pnpm test`**：全仓静态扫描由 `pnpm lint` 强制执行，在 Vitest 中重复跑一遍既无增量防护又拖慢每次测试 13.6s；改为快虚拟分支用例后不仅提速一个数量级，覆盖率反而高于原基线。
- **调高 `checks/gates/lib/link-debt.json` 基线绕过归档文档死链**：历史归档层允许将已退役脚本链接降级为纯文本退役说明，逐一清理 27 份归档文件与 12 份活文档引用，保持 `link-debt` 基线 `4/0/0` 零放松。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| 活跃探针清单（8 支）与失败类归属 | [asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs) / [test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts) | `MAX_PROBES = 8`；零一次性真模型探索脚本 |
| 侧栏 16px 角色徽标真实渲染盒守卫（G0–G3） | [cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs)（`ui-scene --isolated --audit-layout`） | 活跃会话 1440×900 必测可见 `checked >= 1` + 锚点非空 fail-loud；12px CSS 宽度与六角色夹具由 [client-css.spec.ts](../../../tests/client/ui/client-css.spec.ts) / [role-mark-fixture.spec.ts](../../../tests/client/ui/role-badge.spec.ts) 守卫 |
| 静态审计规则 R1–R5 秒级单测 + 全仓强制门 | [company-static-audit.spec.ts](../../../tests/tools/company-static-audit.spec.ts) + `pnpm lint` | 单测 < 2s 测规则正确性；全仓 178 文件扫描归 `pnpm lint` |
| 覆盖率棘轮基线（242 文件） | [coverage-baseline.json](../../../checks/lib/coverage-baseline.json) | 7 个孤立 `probes/lib/*.mjs` 经 `--drop` 退册；其余只升不降 |

## 验证

| 层 | 失败类 | 命令与负控（见过红） |
|---|---|---|
| 静态审计单测 + 全仓门 | 静态不变量 / 覆盖率 | `pnpm exec vitest run tests/tools/company-static-audit.spec.ts`：初版删除全仓扫描后实见 `coverage-ratchet` 真红（`90.52/87.11 → 86.85/80.91`）；补全分支快用例后 18/18 绿（0.72s–1.96s，原 13.60s），`company-static-audit.mjs` 覆盖率升至 `93.53/88.54`；`pnpm lint` 全仓 `scanned=178 violations=0` |
| 隔离真浏览器（含吸收的 G0–G3） | client UI | `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout`：初版放 Hero 阶段实见 `sidebar-role-mark` `checked=0`（空转缺陷）；迁至活跃会话阶段并改 `[data-row-key] .wk-role-badge` + G0 非空断言后实测 `checked=1, issues=[]`，全项 ALL PASS |
| 全量结构与回归链 | 全部 | `set -o pipefail && pnpm verify`（75/75 PASS，`link-debt` 4/0/0 未上调，`guard-red-record` 411 条全绿，`vendor-pin`/`vendor-clean` 0 字节改动）、`pnpm typecheck`（5 套 tsconfig 0 errors）、`pnpm lint`（0/0）、`pnpm dup`（0 clones）、`pnpm test:checks`（12/12 PASS）、`pnpm notes:audit`（全 0）、`pnpm test`（309/309 文件，2,975/2,975 用例全绿）、`pnpm coverage:ratchet`（242 文件 PASS） |

## 语义审阅

- **Wave 1 独立只读盲审（`0c6eaad6-c8b1-430c-8a92-54f3fa0366cc`）**：
  - 首轮指出 3 项 Blocker + 3 项 Suggestion：① `cdp-probe.mjs` 吸收的 `sidebar-role-mark` 需仅对可见非零 badge 计 `checked` 且锚点缺失须 fail-loud；② 本 Note 中 `pre-push` 触发范围与 `company-static-audit.spec.ts` 临时目录测试表述需与实代码精确一致；③ `AGENTS.md:34`、`probes/README.md:5`、`packages/company-pack/src/client/ui/styles.ts:27`（及 `lib/client.js`）与 `2026-10-30-converge-evidence-home.md:55` 存在未收口的旧目录/旧探针指针；另建议清理 6 份 `tests/client/` spec 头注与 `2026-11-10-exploration-asset-strategy.md:39`、列明 `1440×900` G0–G3 边界、并为 `tsconfig.*.json` 补齐 `planPrePush` `lint` 联动；
  - 二轮确认首轮全清，新检出 1 项 Blocker（改完 6 份 spec 头注后未刷新 `tests/CENSUS.generated.md` 致 `test-census.spec.ts` 失败）；
  - 刷新 `tests/CENSUS.generated.md` 并复跑 `test-census` / `bug-coverage` / `verify` 后三轮正式裁决 **PASS（0 Blocker）**。

## 未覆盖轴

- [covered] 55 支历史探针与 7 个孤立 `probes/lib` 退役、8 支常驻探针棘轮、`sidebar-role-mark` G0–G3 真浏览器吸收、`company-static-audit.spec.ts` 提速保覆、`revoke-recovery` 路径修复与 `channel-matrix` 类型修正 → [test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts) / [cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs) / [company-static-audit.spec.ts](../../../tests/tools/company-static-audit.spec.ts) / [revoke-journal.spec.ts](../../../tests/host/cultivation/revoke-journal.spec.ts)
- [policy] `tests/client/` `SlotTestRuntime` 迁移与类名断言清理、Host testkit 接入与重车道合并、`snapshots/replay/` 多角色组装回放分别归 Wave 2–4 独立波次连续推进 → [_backlog/issues/README.md](../../../_backlog/issues/README.md) / [tests/failure-classes.md](../../../tests/failure-classes.md)
