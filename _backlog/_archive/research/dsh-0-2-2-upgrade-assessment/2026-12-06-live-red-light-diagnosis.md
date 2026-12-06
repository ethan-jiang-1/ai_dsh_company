---
topic: dsh-0-2-2-upgrade-assessment
intent: 记录在 feat/dsh-0.2.2-upgrade 分支将 vendor/dsh 切至 0.2.2-rc.5 并完成重建后，零改业务代码下的真实 typecheck / verify / test 红灯全量实测结果与根因归类。
---

# `0.2.2-rc.5` 实机切版后的真实红灯诊断报告（方式 A 基线）

> **实测时间与分支态**：2026-12-06 · 分支 `feat/dsh-0.2.2-upgrade`（`master` 未动）
> - **`vendor/dsh` 态**：已切至上游官方 tag `0.2.2-rc.5`（`9c2670d3bce5275e0d1610272958121af87787bb`），`git -C vendor/dsh status --porcelain` **零脏文件**；已用上游原生 `pnpm run build`（`tsx scripts/build.ts`）10/10 全绿构建（122.32s）。
> - **本仓改动面（仅方式 A 解阻塞，零改业务源码/preset/测试）**：根 [package.json](../../../../package.json) 与 [packages/company-pack/package.json](../../../../packages/company-pack/package.json) 仅改 3 个 `dsh-experimental-*agent-team*` → `dsh-*agent-team*` 依赖名；[pnpm-workspace.yaml](../../../../pnpm-workspace.yaml) 镜像上游 `0.2.2` 的 `overrides` / `patchedDependencies` / `minimumReleaseAgeExclude`；`pnpm-lock.yaml` 同步重锁。
> - **原始诊断日志**：落于 `runtime/tmp/scratch/dsh-0-2-2-diag/`（`tsc-*.log`、`verify.log`、`vitest.log`）。

---

## 一、实测总盘：远比纸面预期干净！

在**一行业务代码、一行 preset YAML、一行单测都没动**的前提下，实跑全套基线的结果：

| 诊断项 | 实测结果 | 通过率 | 核心解读 |
|---|---|---:|---|
| **`vendor/dsh` 构建** | `10 passed / 0 failed`（122s） | **100%** | 需改调上游原生 `tsx scripts/build.ts`（抓到 [tools/dev/setup.mjs](../../../../tools/dev/setup.mjs) 旧顺序坑） |
| **`pnpm typecheck`（5 路 tsc）** | `pack`: 13 · `test-client`: 15 · `test-company`: 1 · `test-harness`: **0** · `test-vendor-bridge`: 45 | — | `packages/company-pack/src/` 真正的代码错误**只有 1 处**（`zod` 4.4.3 vs 4.6.6），其余 12 条全是 2 行改名包导入的级联！ |
| **`pnpm verify`（72 道门禁）** | **66 PASS / 6 FAIL** | **91.7%** | 全部 6 条 FAIL 都是方式 A 刻意未动 `vendor-pin` / `cordis.patch.yml` / 2 行 import 导致的预期项，**0 意外门禁崩溃** |
| **`pnpm test`（Vitest 全量）** | **310 PASS / 20 FAIL 文件**（**3,348 / 3,385 用例通过**） | **98.9%** | 20 个失败文件归并后只有 **7 类明确根因**，其中 6 个前端单测是一行 `vitest.config.ts` `react-dom` alias 导致的 |

> **关键提醒（诚实边界）**：`pnpm test` 98.9% 绿是因为绝大多数单测使用 mock/纯函数夹具，**尚未覆盖真实运行时行为变化**（`spawn_teammate` 删除、`cordis.patch.yml` 冲突与旧键抛错、`TeamProjection.members` 删除、`preset.entry` / `delegation.entry` / `client-load.entry` / `replay` 真挂载与真启动）——那些才是接下来真正需要按切片改造的主战场。

---

## 二、实机抓到的 5 个“纸面审计没看到”的新发现

1. **[tools/dev/setup.mjs](../../../../tools/dev/setup.mjs#L95-L97) 构建顺序失效**：`0.2.1` 是先 `tsc -b tsconfig.host.json` 再 `generate-typert.ts`；`0.2.2` 中 `packages/api/remotes` 等依赖 6 个新 `/remote` typert 产物先行生成，直接跑旧 `setup.mjs --types` 会报 9 个 TS 错，需改为委托 `vendor/dsh` 原生 `pnpm run build`（`tsx scripts/build.ts`）。
2. **`zod` 4.4.3 vs 4.6.6 真实编译报错**：[packages/company-pack/src/host/ledger/presented-domain.ts](../../../../packages/company-pack/src/host/ledger/presented-domain.ts#L58) 报 `TS2379`（`packages/company-pack/package.json` 精确钉死 `"zod": "4.4.3"` 与上游 `4.6.6` 类型冲突，缺 `validate`/`validateAsync`）。
3. **[vitest.config.ts](../../../../vitest.config.ts#L20-L22) 双份 `react-dom` 单例**：`dedupe: ['react', 'react-dom']` 未拦住 `vendor/dsh` 侧的 `react-dom@18.3.1` 与根 `node_modules` 侧的 `react@18.3.1` 混装，导致 6 个 `SlotTestRuntime` 测试全报 `Invalid hook call` / `useContext null`——加显式 `react-dom` alias 即可一键修复。
4. **Host 测试里 `ToolRuntime.execute()` 签名与执行器拆包**：`0.2.2` 将执行器拆到 `@deepseek-ai/dsh-tool-executor-native` 且 `execute()` 改为 `ToolBatchInput` / `ToolBatchResult`，直接触发 `tsc[test-vendor-bridge]` 45 条错中的大部分，以及 4 份 Host/Session 桥接单测失败（`ToolExecutorUnavailableError` / `ToolBatchExecutionError`）。
5. **两处细小接口变更**：
   - `SidebarRightTabInfo['panel']` 新增必填字段 `isFloating: boolean`（命中 [tests/client/company-ui-journeys.spec.ts](../../../../tests/client/company-ui-journeys.spec.ts#L90)）；
   - `tests/client/presence/attention-history.spec.ts` L45/L53 `number | undefined` 窄化；
   - Cordis `0.2.2` 默认 logger buffer 不再吞 `warn`（命中 [tests/host/logging/host-observability.spec.ts](../../../../tests/host/logging/host-observability.spec.ts#L49)）。

---

## 三、全部红灯按 7 类根因归档（逐项可认领）

### A. `tsc` 5 路汇总（共 74 条，去重后仅 6 个根因）
1. **改名包级联（12 条 `pack` + 12 条 `test-client`）**：`src/client/{index.ts,data/use-company-data.ts}` 仍写 `@deepseek-ai/dsh-experimental-agent-team/client`，导致 `agentTeam` 投影类型缺失并级联到 `company-tabs.tsx` / `live-matter-desk.tsx` / `TasksPanel.tsx` / `contextual-actions.tsx` / `session-chrome.tsx`。
2. **`zod` 4.4.3 → 4.6.6（1 条 `pack` + 1 条 `test-company` + 1 条 `test-vendor-bridge`）**：`presented-domain.ts:58`（全 `company-pack/src/` 唯一非改名导致的 TS 错！）。
3. **`ToolRuntime.execute()` 变 `ToolBatchInput/Result`（~38 条 `test-vendor-bridge`）**：`host-world-matrix.spec.ts`（18）、`compliance-guards.spec.ts`（13）、`host-loader-and-testkit.spec.ts`（7）、`motion-trajectory-vendor-bridge.spec.ts`（3）。
4. **`Agent` 接口新增成员（3 条 `test-vendor-bridge`）**：`host-loader-composition.spec.ts:155` 的 `LoaderTestAgent`。
5. **`SidebarRightTabInfo['panel'].isFloating` 与 `attention-history` 类型窄化（3 条 `test-client`）**：`company-ui-journeys.spec.ts:90`、`attention-history.spec.ts:45,53`。
6. **`test-harness`**：**0 错误**。

### B. `pnpm test` 20 个失败文件（37 个失败用例）全量归类

| 根因类别 | 失败文件数 | 具体文件 | 修复难度 |
|---|---:|---|---|
| **1. `cordis.patch.yml` 仍写旧实验包名（`bundleRoster` 加载即拒）** | 5 | `tests/client/{company-client-composition,company-client-lifecycle-and-surface,company-panel-contract-generator,company-slot-interactions,company-ui-journeys}.spec.ts` | 极低（改 `cordis.patch.yml` 即解） |
| **2. `vitest.config.ts` 双 `react-dom` 实例** | 6 | `tests/client/preset-picker/curated-preset-picker.spec.ts`、`tests/client/startup/command-scope-hint.spec.ts`、`tests/client/ux/{board-decision-card,huddle-ribbon,inline-coaching-overlay,surface-purification}.spec.ts` | 极低（`vitest.config.ts` 补 2 行 alias） |
| **3. 4 份真 `ToolRuntime` 桥接单测缺 `tool-executor-native` + `ToolBatchInput`** | 4 | `tests/host/contract/host-world-matrix.spec.ts`、`tests/host/delegation/compliance-guards.spec.ts`、`tests/host/index/host-loader-and-testkit.spec.ts`、`tests/session/motion-trajectory-vendor-bridge.spec.ts` | 中低（统一适配新批处理执行 API） |
| **4. 2 份源码路径守卫读旧目录 `packages/experimental/tool-agent-team`** | 2 | `tests/client/ui/team-tool-card.spec.ts`、`tests/contract/delegation-channel-parity.spec.ts` | 低（改读 `packages/team/tool-agent-team` 并同步工具表） |
| **5. `host-loader-composition` 缺 `sessionProjections`（二轮精准命中！）** | 1 | `tests/host/index/host-loader-composition.spec.ts`（9 用例） | 极低（白名单补挂 `sessionProjections`） |
| **6. `fs-record-sandbox` 旧 `sessionProjections.register` 返回 `undefined`（二轮精准命中！）** | 1 | `tests/host/cultivation/fs-record-sandbox.spec.ts` | 极低（mock 返回 `ProjectionHandle`） |
| **7. Cordis `0.2.2` logger buffer 不再吞 `warn`** | 1 | `tests/host/logging/host-observability.spec.ts` | 极低（更新断言） |

### C. `pnpm verify` 6 条失败（全部在预期内）
- `vendor-pin`（1 条）：尚未更新 `pin.mjs` / `AGENTS.md` / `compat-tags.json`（待最终收口与人审 JSON 同提交）。
- `patch-dep`（3 条）+ `root-row-dep`（1 条）+ `src-dep-mirror`（1 条）：因方式 A 刻意未改 `cordis.patch.yml` 与 2 处 `src/client` 旧包名导入。

---

## 四、基于实测结果的重新评估：下一步怎么走最稳？

实跑证明：**底座兼容性比纸面推演还要好**（`company-pack/src/` 真正非改名的 TS 报错只有 `zod` 这一处，Vitest 98.9% 直接过，72 道门禁零意外崩）。
因此下一步可以把工程拆成**非常清晰的 2 大阶段（先用 ~1 小时把编译和现有测试清零绿灯，再专心攻克业务层的委派模型重构与真挂载验收）**：

1. **阶段 1 · 清零机械编译与底座红灯（快、低风险，约 1～1.5 小时）**：
   - 修 `tools/dev/setup.mjs`（切调 `vendor/dsh` 原生 `build`）、`vitest.config.ts`（`react-dom` alias）、`packages/company-pack/package.json`（`zod: "^4.6.6"`、`engines.node: ">=24.9.0"`、`engines.dsh: ">=0.2.2-rc.5 <0.3.0"`）、CI 3 份 workflow 升 Node 24；
   - 先拍板 [二轮审计 §五](2026-12-06-deep-source-audit-and-decision-matrix.md) 的 **D1–D4**；
   - 更新 `cordis.patch.yml`（改 3 行撞 ID 与 5 个已拒配置键）、6 preset（删 `/list-agents`、改 `modelSelection`）、2 处 `src/client` 导入、`subagent-retry.ts` 铺平 `startActivation`、两处 `sessionProjections.register()` 异步化、以及上面 7 类测试底座问题 → 立刻把 `pnpm typecheck` 和现有 `pnpm test` 推回全绿！
2. **阶段 2 · 核心业务语义合流与真入口验收（按 D1–D4 推进，约 1.5～2.5 天）**：
   - Host 委派合流（`seat.ts` / `compliance-guards.ts` / `company-session-pulse.ts` / 按 6 高管 `setEnabled(true)` / 按 D1 退役 `delegation-control.ts`）+ 重写团队 Skill 与契约；
   - Client 数据面从 `agentTeam.members` 切 `subagentCatalog` v3 + `TeamToolCard` 适配 `args.agent` + 按 D2/D3 收口 `ui-agent-team` & `surface-purification` + 过账 `0.2.2 web-app` 新增的 11 个出厂行；
   - 跑通真入口冒烟（`preset.entry`、`delegation.entry`、`client-load.entry`、`ui-scene.entry`）、重录并审核 5 组 `snapshots/replay/`、补齐人审 JSON 与四处簿记、跑 `release-smoke` + `channel-matrix-smoke --channel all`（已具备全局 `0.2.2-rc.5` 环境！）并在观察窗实机跑一场 CEO 组队验收。
