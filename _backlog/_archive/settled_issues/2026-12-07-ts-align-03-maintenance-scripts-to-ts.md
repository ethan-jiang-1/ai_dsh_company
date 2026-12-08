---
status: 已结
opened: 2026-12-07
---

# 推敲：[3/3 · Phase 3] 249 份维护脚本全迁 TS + tsx、清零脚本克隆与核销临时 .mjs 例外（Tier A 终局闭环）

> 立卡：2026-12-07 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — P5 独立只读盲审 APPROVE（0 Blocker / 0 Major）
>
> **结论/去向**：note — [2026-12-08-ts-align-phase3-scripts-convergence-and-tier-a-closure.md](../../../notes/implemented/process/2026-12-08-ts-align-phase3-scripts-convergence-and-tier-a-closure.md)（`e428ee12` → `390c8e45` → `8690d17b` → `48b67f99`；Tier B 判决 = 不立卡，账单与理由见 Note）

**问题与期望结果：** 本仓维护脚本层（`checks/` 134 `.mjs`、`tools/` 104 `.mjs` + 2 `.js`、`probes/` 11 `.mjs`，合计 `46,303` 行）停留在 `0%` TS 状态，体量是兄弟仓的 `2.3` 倍，虽在卡 1 通过语言守卫冻结了零新增 `.mjs` 并接入 `tsconfig.scripts.json` 兜底，但存量 `248` 份过渡 `.mjs` 脚本仍游离在严格 `tsc` 与 `oxlint-tsgolint` 类型感知检查之外，且实测积压了 `30` 处 `jscpd 60/6` 克隆（`296L`）。期望在**硬前置依赖 [1/3 卡（已结）](./2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md) 与 [2/3 Client 卡（已结）](./2026-12-07-ts-align-02-client-css-modules-and-domain-graph.md)** 均已结归档的前提下，按 **Wave 3A（底座 `tools/lib` 68 + 控制面 `checks/` 134）→ Wave 3B（其余 `tools/` 35 + `probes/` 11 + 清 30 克隆 + 核销临时例外）**两波将全仓 `248` 份过渡脚本收敛为严格 `.ts` + `tsx`，仅锁定 5 项永久闭集例外，并输出 TS 瘦身后的 **Tier B（逐文件 100% 覆盖率）精确缺口报告**以闭环 Tier A。
**当前情况：** 本卡源自已定性调研 [typescript-alignment-with-vendor-dsh](../research/typescript-alignment-with-vendor-dsh/README.md)（[实盘审计](../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-language-and-engineering-audit.md) · [重构蓝图](../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-alignment-architecture-and-roadmap.md)）；前置依赖 [1/3 卡](./2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md)（`0fb44615`）与 [2/3 Client 卡](./2026-12-07-ts-align-02-client-css-modules-and-domain-graph.md)（`a2b971f6`）均已结归档，用户已授权自主全量落地。Wave 3A 已落盘提交（`e428ee12` + `390c8e45`），Wave 3B-1 全部 `45` 份过渡脚本与文档/测试/索引同步、覆盖率续表（304 文件零降格）、`VITEST_MAX_WORKERS=1 pnpm test` 338/338 (3551/3551)、`pnpm verify` 72/72 与 `smoke:fast` 4/4 均已绿，随本次提交收口。
**已决边界：** D2 确认 [tools/dev/dev-tab-diag/index.js](../../../tools/dev/dev-tab-diag/index.js) 与 [client.js](../../../tools/dev/dev-tab-diag/client.js) 保留在 5 项永久闭集例外内（零新增构建管线）；原 3 个耦合点（[hooks-install.mjs](../../../tools/dev/hooks-install.mjs) 剥离 [repository-layout.ts](../../../tools/lib/core/repository-layout.ts) 依赖、[pack-source.ts](../../../tools/lib/core/pack-source.ts) `releasePipelineFiles`、[coverage-baseline.json](../../../checks/lib/coverage-baseline.json) 迁移）均已落地打通。
**下一步：** 已结归档；Tier B 判决 = **不立卡**（227 件未满中 126 件仅差分支兜底，凑满是喂指标），仅 `session-log.ts` 与 `delegation-model.ts` 两个高扇出件登记为优先补测对象。

---

## 实时推进状态与切片台账

> 总体进度：**已结**。**248 / 248** 份过渡 `.mjs` 脚本全部迁为 `.ts`（`e428ee12` + `390c8e45` + `8690d17b`）；**29 / 29** 处脚本克隆清零（`48b67f99`）；Tier B 账单 + P5 盲审 + Note + 双归档随归档提交收口。

| 切片 | 范围 | 状态 | 提交 SHA | 核心验收实况 |
|---|---|---|---|---|
| **Anchor 3A-1** | `hooks-install.mjs` 去依赖 + `tools/lib/`（68 文件）迁严格 `.ts` | ✅ 已提交 | `e428ee12` | `66` 个覆盖基线键 `--rename` 延续、`typecheck`/`lint`/`verify`/`test`/`smoke:fast` 全绿 |
| **Anchor 3A-2** | `checks/` 全域（135 文件）迁严格 `.ts` + `tsx` 控制面自举 | ✅ 已提交 | `390c8e45` | `17` 个覆盖基线键 `--rename` 延续、`MAX_GATES=72` 不变、`test` 338/338、`test:checks` 19/19、`verify` 72/72、`smoke:fast` 4/4 |
| **Anchor 3B-1** | 剩余 `tools/` 34 + `probes/` 11（含 `cdp-probe.ts`）迁 `.ts`、清空 `js-mjs-allowlist.json` `transitional: []`、全仓文档/测试/索引同步 | ✅ 已提交 | `8690d17b` | 248/248 过渡脚本清零（闭集仅余 5 文件）；`coverage-ratchet` **304** 文件零降格、`test` **338/338 (3551/3551)**、`test:checks` **19/19 (180/180)**、`verify` **72/72**、`typecheck` **6/6**、`lint` **0/0**（静态审计 `violations=0`）、`dup` **0**、`notes:audit --strict` exit 0、`smoke:fast` **4/4** |
| **Anchor 3B-2** | 扩展 `.jscpd.json` 覆盖 `src`/`checks`/`tools`/`probes` 并清零全部脚本克隆（`pnpm dup` 0 克隆） | ✅ 已提交 | `48b67f99` | 454 文件 **0 克隆**（原 29 处：审计/gate 共享助手下沉 `tools/drivers/{cli-args,tsx-runner,report-outputs,note-archive-git}.ts` + `checks/{gates,lanes}/lib/`，ci-security-gates 抽 `requireTargetDir` 并同步 MANIFEST 指纹）；`verify` **72/72**、`typecheck` **6/6**、`lint` **0/0**（841 文件）、`test:checks` **19/19 (180/180)**、`smoke:fast` **4/4** |
| **Anchor 3B-3** | 输出 Tier B 100% 覆盖率精确缺口账单 → P5 只读子代理盲审 → 写 `notes/implemented/process/` Note → 归档本卡与研究题 | ✅ 已随归档提交 | 归档提交 | Tier B 账单：**304** 文件中 **77** 件已达 100/100，**170** 件语句未满、**221** 件分支未满（账单落 Note）；P5 盲审 APPROVE；本卡与研究题同 diff 双归档 |

### 细粒度步骤检查表
- [x] **Step 1（Wave 3A）**：`hooks-install.mjs` 剥离内部依赖 + `tools/lib/` 68 份迁 `.ts`（`e428ee12`）
- [x] **Step 2（Wave 3A）**：`checks/` 135 份全迁 `.ts` + `tsx` 控制面切换（`390c8e45`）
- [x] **Step 3（Wave 3A 检查点）**：控制面 `.ts` + `tsx` 自举全绿验收（`390c8e45`）
- [x] **Step 4（Wave 3B-1 代码/测试/门禁）**：剩余 `tools/` 34 + `probes/` 11（含 `cdp-probe.ts`）迁 `.ts`，配置/CI/hooks/测试/文档/4 份索引同步，`verify` 72/72、`typecheck` 6/6、`lint` 0/0、`dup` 0、`test:checks` 19/19 全绿
- [x] **Step 6（Wave 3B-1 闭集锁定）**：`js-mjs-allowlist.json` `transitional: []` 清零并锁 5 项永久例外 + 负例单测
- [x] **Anchor 3B-1 覆盖率续表与全链验收**：单 worker `coverage-ratchet --force --maxWorkers 1 --update --rename ...`（304 文件零降格）+ `VITEST_MAX_WORKERS=1 pnpm test` 338/338 + `verify` 72/72 + `smoke:fast` 4/4（随 3B-1 提交并复跑提交后 `pnpm verify`）
- [x] **Step 5（Anchor 3B-2）**：扩展 `.jscpd.json` 并清零全仓脚本克隆（454 文件 0 克隆；`verify` 72/72、`test:checks` 19/19、`smoke:fast` 4/4）
- [x] **Step 7（Anchor 3B-3）**：Tier B 逐文件 100% 覆盖率缺口账单 + P5 独立盲审 + 落 Note + 双归档

---

## 范围与排除项

### 纳入本卡（Phase 3 · Wave 3A 控制面自举 + Wave 3B 全仓脚本收口与核销例外）
1. **Wave 3A**：
   - 将永久例外 [hooks-install.mjs](../../../tools/dev/hooks-install.mjs) 剥离内部导入改为零依赖自举脚本；
   - 自底向上将 `tools/lib/`（68 文件，14,612L）全部迁为严格可擦除 `.ts`（同步更新 `pack-source.mjs` `releasePipelineFiles`、`tests/repo/structure/`、全仓消费方与 `coverage-ratchet --rename`）；
   - 分组将 `checks/`（`checks/lib/` 24、`checks/gates/` 73、`checks/audit/` 11、`checks/lanes/` 24、[checks/run-gates.ts](../../../checks/run-gates.ts)、[checks/pre-push-surfaces.ts](../../../checks/pre-push-surfaces.ts)，共 134 文件 / 20,909L）迁为 `.ts` 并统一通过 `tsx` / `node --import tsx/esm` 调用（更新 `package.json`、`.githooks/pre-push`、`.github/workflows/*`、`asset-lanes`、延续 `checks/lib/` 17 个覆盖率基线键并严守 `MAX_GATES = 72`）。
2. **Wave 3B**：
   - 迁移剩余 `tools/{dev,repo,release,drivers,archive}/`（35 `.mjs`）与 `probes/{lib,analyze,browser-visual}/`（11 `.mjs`，含 [cdp-probe.ts](../../../probes/browser-visual/cdp-probe.ts) 1,873L，同步延续 `probes/lib/` 5 个覆盖率基线键）；
   - 扩展 `.jscpd.json` `path` 覆盖 `packages/company-pack/src`、`checks`、`tools`、`probes`（`60tok/6L`），清零实测的全部 **30 处脚本克隆**（全仓克隆归零）；
   - 核销语言守卫与常驻文档中的「存量维护脚本 `.mjs`」过渡例外，**全仓永久闭集收紧至仅 5 项合法例外**，以负例证明任何越界 `.mjs` 必红；
   - 全链验收后输出 **Tier B（逐文件 100% 覆盖率）剩余精确未覆盖行账单**；Owner 已判决不另立 Tier B 卡（见 Note「Tier B 账单与判决」）。

### 明确排除项
- **严禁改动 `vendor/dsh/` 受控文件一字节**（[policy.md §P0](../../../docs/policy.md)）；
- 保留 5 项 Class A/B/C 永久闭集例外（`prepack-check.mjs`、`hooks-install.mjs`、`verdict-hash.mjs`、`dev-tab-diag/{index,client}.js`（如 D2 确认）、`.sh`/Git hooks），不强迫零依赖自举钩子或 shell 环境注入脚手架硬改 `.ts`；
- 不在本卡强制执行 Tier B 逐文件 100% 覆盖率门槛（仅输出精准剩余缺口审计账单）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同与指南：[docs/testing.md](../../../docs/testing.md)、[docs/policy.md](../../../docs/policy.md)、[docs/reference/commands.md](../../../docs/reference/commands.md)、[checks/README.md](../../../checks/README.md)、[tools/README.md](../../../tools/README.md)；
  - `notes/rejected/` 全树（5 篇）：无冲突禁区（且全面兑现与 `vendor/dsh/scripts/` 94.8% TS 化对齐的跨仓宪法 R4）；
  - 本仓一手工况与暗坑：[实盘审计 §6–§7](../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-language-and-engineering-audit.md)。

---

## 详细重构步骤与实施细则

> 硬前置条件：确认 [1/3 卡（已结）](./2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md) 与 [2/3 卡（已结）](./2026-12-07-ts-align-02-client-css-modules-and-domain-graph.md) 均已结归档。分 Wave 3A（Step 1–3）与 Wave 3B（Step 4–7）两阶段原子推进。

### Step 1（Wave 3A · ✅ 已完成 `e428ee12`）· `hooks-install.mjs` 剥离内部依赖 + `tools/lib/`（68 文件）迁严格 `.ts`
- [x] **改造 [tools/dev/hooks-install.mjs](../../../tools/dev/hooks-install.mjs)（永久例外 #2 · Class A `prepare`）**：删除 `repository-layout` 导入，改用 `resolve(dirname(fileURLToPath(import.meta.url)), '../..')` 零依赖自举，已过 `cli-entry-smoke` / `hooks-wiring`。
- [x] **自底向上迁移 `tools/lib/` 全 7 个子目录（68 文件，14,612L）为严格可擦除 `.ts`**：
  - [x] `core/` → `session/`、`company/`、`repo/` → `probe/`、`eval/`、`release/` 全量迁移，纯类型 `import type`、显式 `.ts` 扩展名、保留 JSDoc 与头注；
  - [x] 更新 [`tools/lib/core/pack-source.ts`](../../../tools/lib/core/pack-source.ts) `releasePipelineFiles`、[`tests/repo/structure/layering.spec.ts`](../../../tests/repo/structure/layering.spec.ts) 与 [`tests/repo/structure/face-boundaries.spec.ts`](../../../tests/repo/structure/face-boundaries.spec.ts)；
  - [x] 纳入 `tsconfig.scripts.json` 与 `.oxlintrc.json`，从过渡白名单摘除 `tools/lib/` 68 条，`coverage-ratchet` 带 66 项 `--rename` 延续地板。

### Step 2（Wave 3A · ✅ 已完成 `390c8e45`）· `checks/` 全域（134 文件，20,909L）迁 `.ts` + `tsx` 调度
- [x] **分目录顺序迁移 `checks/` 全域为严格 `.ts`**：`checks/lib/` → `checks/gates/lib/` → `checks/gates/`（严守 `MAX_GATES = 72`）→ `checks/audit/` → `checks/lanes/` → [checks/run-gates.ts](../../../checks/run-gates.ts) & [checks/pre-push-surfaces.ts](../../../checks/pre-push-surfaces.ts)；保留 `checks/lib/ci-security-gates/*.sh` 永久 Class B。
- [x] **统一切换 `tsx` 执行调度与路径引用**：更新根 [package.json](../../../package.json)、[`.githooks/pre-push`](../../../.githooks/pre-push)、`.github/workflows/*`、[tools/lib/core/asset-lanes.ts](../../../tools/lib/core/asset-lanes.ts) 与核心门禁；从过渡白名单摘除 `checks/` 全量条目并完成 `checks/lib/` 17 个基线键 `--rename`。

### Step 3（Wave 3A 检查点 · ✅ 已完成 `390c8e45`）· 控制面自举全绿验收
- [x] 实跑通过控制面与测试面全量自举：`pnpm typecheck && pnpm lint && pnpm dup && pnpm test && pnpm test:checks && pnpm verify && pnpm coverage:ratchet && source tools/dev/env.sh && pnpm smoke:fast`。

### Step 4（Wave 3B-1 · ✅ 已完成，随 Anchor 3B-1 提交）· 迁移剩余 `tools/`（34 文件）与 `probes/`（11 文件）
- [x] **迁移剩余 `tools/` 34 份 `.mjs` → `.ts`**：`tools/drivers/`（9 份）、`tools/dev/`（8 份，保留 `hooks-install.mjs`、`env.sh`、`dev-tab-diag/{index,client}.js`）、`tools/repo/`（12 份）、`tools/release/`（4 份）、`tools/archive/`（1 份），同步消除 `sdk-eval-driver.ts` 克隆。
- [x] **迁移 `probes/` 11 份 `.mjs` → `.ts`**：`probes/lib/`（5 份）→ `probes/analyze/`（5 份）→ [probes/browser-visual/cdp-probe.ts](../../../probes/browser-visual/cdp-probe.ts)（1,873L），同步更新 `package.json`、CI、`.githooks/pre-commit`、测试/文档/活跃 Note 与 4 份生成索引（`verify` 72/72、`typecheck` 6/6、`lint` 0/0、`dup` 0、`test:checks` 19/19 全绿）。
- [x] **Anchor 3B-1 覆盖率续表与全链验收**：单 worker 跑通 `coverage-ratchet --force --maxWorkers 1 --update --rename probes/lib/*.mjs=probes/lib/*.ts`（304 文件零降格）→ `VITEST_MAX_WORKERS=1 pnpm test` 338/338 (3551/3551) + `verify` 72/72 + `smoke:fast` 4/4（随本提交落盘并复跑提交后 `pnpm verify`）。

### Step 5（Wave 3B-2 · ✅ 已完成，随 Anchor 3B-2 提交）· `.jscpd.json` 扩展到全仓维护脚本并清零脚本克隆
- [x] 将 [`.jscpd.json`](../../../.jscpd.json) 升级为覆盖 `packages/company-pack/src`、`checks`、`tools`、`probes`（`minTokens: 60, minLines: 6, mode: "mild"`，精确排除 `packages/company-pack/lib/**`、`**/tests/**`、`tools/dev/dev-tab-diag/**`、`**/node_modules/**`）。
- [x] 消冗收口全仓扩展范围后的全部脚本克隆 → `pnpm dup` 全仓 `0` 克隆并跑通全量验证、落 Anchor 3B-2 提交。口径校准：研究题审计值 30 为迁移前 `.mjs` 实测；迁 `.ts` 后（`48b67f99~1` 隔离 worktree 以现行 60/6 口径复跑）权威值 = **29**，29 → 0 全清，其中 1 处（`sdk-eval-driver` 复用 `parseSessionRecords`）在 3B-1 迁移时已消。

### Step 6（Wave 3B-1 · ✅ 闭集与文档已落地，随 3B-1 提交）· 核销过渡例外、收紧 5 项永久闭集并更新文档
- [x] 清空语言纪律守卫过渡白名单 `checks/gates/lib/js-mjs-allowlist.json` `transitional: []`，全仓仅留 §3 登记的 5 项永久闭集例外（`find` 实测精确 5 文件）。
- [x] 补齐并跑通 [`tests/checks/naming-contract.test.ts`](../../../tests/checks/naming-contract.test.ts) `transitional: []` 越界 `.mjs/.js` 拦截负例测试（含 `pnpm test:checks` 19/19 PASS）。
- [x] 更新 [`docs/testing.md`](../../../docs/testing.md)、[`docs/policy.md`](../../../docs/policy.md)、[`docs/reference/commands.md`](../../../docs/reference/commands.md)、[`checks/README.md`](../../../checks/README.md)、[`tools/README.md`](../../../tools/README.md)、56 篇活跃 `implemented/` Note 及 4 份生成索引，`pnpm verify` 72/72 全绿。

### Step 7（Wave 3B-3 Tier A 终局闭环 · ✅ 已完成，随归档提交）· 全链回归 + Tier B 审计报告 + 归档研究题
- [x] 运行终局全链验收（`typecheck` / `lint` / `dup` / `verify` / `test` / `test:checks` / `coverage:ratchet` / `notes:audit --strict` / `release:check` / `smoke:fast`）。
- [x] 输出 TS 消冗后 `checks/lib/coverage-baseline.json` 中距 `vendor/dsh` **Tier B（逐文件 100% 覆盖率）的精确剩余未覆盖行账单**（更新后的文件数、语句/分支缺口及建议立卡范围）。
- [x] 拉起无历史上下文独立只读 `research` 子代理 P5 盲审 0 Blocker → 落 `notes/implemented/process/` Note → 归档本卡并随最后一张活跃消费者将研究题 `_backlog/research/typescript-alignment-with-vendor-dsh/` 整目录归档。

---

## 方案与取舍

- **为什么按 Wave 3A（`tools/lib` + `checks/`）→ Wave 3B（其余 `tools/` + `probes/`）拆批**：控制面 `checks/` 和共享地基 `tools/lib/` 先迁 `.ts` 并自举跑通后，下半场 46 份工具/探针从第一天就受 TS 编译与类型感知 Lint 保护，且两批之间可安全合并或换人交接。
- **为什么用 `tsx` 跑维护脚本而不是编译 `checks/`/`tools/`**：对齐 [`vendor/dsh/scripts/`](../../../vendor/dsh/AGENTS.md)（385 份 `.ts` 全部通过 `tsx` 免编译运行）；而发布进 `node_modules` 的产品包 [`packages/company-pack`](../../../packages/company-pack/AGENTS.md) 仍走 `tsc -b` + `tsdown`（严守 Node 24 `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` 物理边界）。

---

## 事实与读者

- **事实（新增/修改）**：`tools/dev/hooks-install.mjs` 去内部依赖、`tools/`(103 `.mjs`→`.ts`)、`checks/`(134 `.mjs`→`.ts`)、`probes/`(11 `.mjs`→`.ts`)、`package.json` scripts、`.githooks/pre-push`、`.github/workflows/*`、`.jscpd.json`、语言守卫清空过渡清单、`coverage-baseline.json`、`docs/` 与 `checks/INDEX.generated.md`、Tier B 缺口审计报告与 Note。
- **唯一入口**：[checks/run-gates.ts](../../../checks/run-gates.ts)、`tools/lib/core/`（共享地基）、语言守卫唯一永久闭集（5 项）。
- **读载体 / 写载体**：所有门禁/工具/探针均由 `tsx` / `node --import tsx/esm` 执行，静态由 `tsconfig.scripts.json` 与 `.oxlintrc.json` 校验。
- **环境坏法**：`hooks-install.mjs` 若未剥离内部依赖会在 `pnpm install` 阶段崩；`.mjs -> .ts` 若漏传 `--rename` 会触发 `coverage-ratchet` 红灯；`MAX_GATES = 72` 不可突破。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm typecheck` | 包双编译面 + 四路 `tsconfig.test-*` + 覆盖全量 `checks/`/`tools/`/`probes/` 的 `tsconfig.scripts.json` 0 错误 | 任一脚本存在隐式 `any` 或类型错误时 `tsc` 红灯 |
| `pnpm lint && pnpm dup` | `oxlint`（`typeAware: true` + `sonarjs` + `@stylistic/max-len: 140`）覆盖全仓 `src/`、`tests/`、`checks/`、`tools/`、`probes/` 0 warnings/0 errors；`jscpd`（`60tok/6L`）全仓 `0` 克隆 | 任一脚本留有 floating-promise、重复代码（`>=6L`）或超 140 字符行时红灯 |
| `pnpm verify && pnpm test && pnpm test:checks` | 72/72 门禁全绿（语言守卫过渡名单已归零，仅余 5 项永久闭集）；全仓单元测试与门禁自测全绿；`git -C vendor/dsh status --porcelain` 为空 | 向 `checks/`/`tools/`/`probes/` 注入新或遗留 `.mjs` 时 `naming-contract` 立即失败 |
| `pnpm coverage:ratchet && pnpm release:check` | 全仓覆盖率棘轮（含 `tools/lib`、`checks/lib`、`probes/lib`）经 `--rename` 全量 PASS，无倒退；发布就绪检查绿灯 | 漏传 `--rename` 或覆盖率低于基线时报错拦截 |
| `source tools/dev/env.sh && pnpm smoke:fast` | 切换 `.ts` + `tsx` 后的快速真实入口冒烟链路全绿 | `asset-lanes` 仍拼旧 `.mjs` 路径或缺 `--import tsx/esm` 时冒烟失败 |

---

## 关闭条件

卡 1（及推荐卡 2）已结项归档；本卡全部验收标准绿灯、过渡例外已彻底核销、已输出 TS 瘦身后的 Tier B（逐文件 100% 覆盖率）精准缺口账单、经 [policy.md §P5](../../../docs/policy.md) 独立只读子代理盲审 0 Blocker 并落 `notes/implemented/process/` Note 后，同变更归档本卡并同步将研究题 `_backlog/research/typescript-alignment-with-vendor-dsh/` 整目录迁入 `_backlog/_archive/research/`。

## 落地证据

> 四锚全部落盘；验收命令实跑全绿后归档：

- 已落提交：`e428ee12`（Anchor 3A-1：`tools/lib/` 68 份 + `hooks-install.mjs` 去依赖）、`390c8e45`（Anchor 3A-2：`checks/` 135 份全迁 `.ts`）、`8690d17b`（Anchor 3B-1：剩余 `tools/` 34 + `probes/` 11 迁 `.ts`、`transitional: []` 清零）、`48b67f99`（Anchor 3B-2：`.jscpd.json` 扩全仓、29 克隆清零）；归档提交承载 Tier B 账单 Note、P5 盲审结论与本卡/研究题双归档。
- 验收实跑（2026-12-08）：`typecheck` 6/6、`lint` 0/0（841 文件）、`dup` 0 克隆（454 文件）、`verify` 72/72、`test` 338/338 (3552/3552)、`test:checks` 19/19 (180/180)、`coverage-ratchet` 304 文件零降格、`smoke:fast` 4/4、`notes:audit --strict` 死路径 0、`vendor/dsh` 零改动、闭集 `find` 精确 5 文件。
- 实际改动面（路径）：`tools/dev/hooks-install.mjs`（去内部依赖）、`tools/`、`checks/`、`probes/`（`248` `.mjs` → `.ts`）、`package.json`、`.githooks/pre-push`、`.github/workflows/*`、`.jscpd.json`、`checks/lib/coverage-baseline.json`、`checks/gates/lib/`（语言守卫过渡列表清零）、`checks/INDEX.generated.md`、`docs/`、`checks/README.md`、`tools/README.md`、目标 `notes/implemented/process/` Note 与研究题整目录归档。
- 收口命令：`pnpm typecheck && pnpm lint && pnpm dup && pnpm test && pnpm test:checks && pnpm verify && pnpm coverage:ratchet && pnpm release:check`、`source tools/dev/env.sh && pnpm smoke:fast`、`git -C vendor/dsh status --porcelain`。
