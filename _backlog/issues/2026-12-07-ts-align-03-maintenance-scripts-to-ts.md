---
status: 待落地
opened: 2026-12-07
---

# 推敲：[3/3 · Phase 3] 249 份维护脚本全迁 TS + tsx、清零脚本克隆与核销临时 .mjs 例外（Tier A 终局闭环）

> 立卡：2026-12-07 ｜ 状态：待落地 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否
>
> **结论/去向**：note — `notes/implemented/process/<YYYY-MM-DD>-ts-align-phase3-scripts-convergence-and-tier-a-closure.md`（待授权实施，交付时同 diff 落盘）

**问题与期望结果：** 本仓维护脚本层（`checks/` 134 `.mjs`、`tools/` 104 `.mjs` + 2 `.js`、`probes/` 11 `.mjs`，合计 `46,303` 行）停留在 `0%` TS 状态，体量是兄弟仓的 `2.3` 倍，虽在卡 1 通过语言守卫冻结了零新增 `.mjs` 并接入 `tsconfig.scripts.json` 兜底，但存量 `248` 份过渡 `.mjs` 脚本仍游离在严格 `tsc` 与 `oxlint-tsgolint` 类型感知检查之外，且实测积压了 `30` 处 `jscpd 60/6` 克隆（`296L`）。期望在**硬前置依赖 [1/3 卡（已结）](../_archive/settled_issues/2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md) 与 [2/3 Client 卡（已结）](../_archive/settled_issues/2026-12-07-ts-align-02-client-css-modules-and-domain-graph.md)** 均已结归档的前提下，按 **Wave 3A（底座 `tools/lib` 68 + 控制面 `checks/` 134）→ Wave 3B（其余 `tools/` 35 + `probes/` 11 + 清 30 克隆 + 核销临时例外）**两波将全仓 `248` 份过渡脚本收敛为严格 `.ts` + `tsx`，仅锁定 5 项永久闭集例外，并输出 TS 瘦身后的 **Tier B（逐文件 100% 覆盖率）精确缺口报告**以闭环 Tier A。
**当前情况：** 本卡源自已定性调研 [typescript-alignment-with-vendor-dsh](../research/typescript-alignment-with-vendor-dsh/README.md)（[实盘审计](../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-language-and-engineering-audit.md) · [重构蓝图](../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-alignment-architecture-and-roadmap.md)）；**硬前置依赖 [1/3 卡](../_archive/settled_issues/2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md) 已结归档**。实盘盘点锁定 3 个关键耦合点：[hooks-install.mjs](../../tools/dev/hooks-install.mjs)（Class A 永久例外）当前导入了 [repository-layout.mjs](../../tools/lib/core/repository-layout.mjs)；[pack-source.mjs](../../tools/lib/core/pack-source.mjs) 的 `releasePipelineFiles` 硬编码只扫 `.mjs`；[coverage-baseline.json](../../checks/lib/coverage-baseline.json) 纳管了 `tools/lib`（66）、`checks/lib`（17）与 `probes/lib`（5）共 88 份脚本库。
**未决问题：** 待前置卡收口并由用户授权启动，以及确认 [重构蓝图 §6](../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-alignment-architecture-and-roadmap.md) D2（[tools/dev/dev-tab-diag/index.js](../../tools/dev/dev-tab-diag/index.js) 与 [client.js](../../tools/dev/dev-tab-diag/client.js) 留作 Class C 永久例外，抑或同步单加编译管线）。
**下一步：** 前置卡归档并获批后，按 Wave 3A（Step 1–Step 3）→ Wave 3B（Step 4–Step 7）推进，确保 Wave 3A 结束后控制面即全面以 `.ts` + `tsx` 自举运行，不留半吊子双标准状态。

---

## 范围与排除项

### 纳入本卡（Phase 3 · Wave 3A 控制面自举 + Wave 3B 全仓脚本收口与核销例外）
1. **Wave 3A**：
   - 将永久例外 [hooks-install.mjs](../../tools/dev/hooks-install.mjs) 剥离内部导入改为零依赖自举脚本；
   - 自底向上将 `tools/lib/`（68 文件，14,612L）全部迁为严格可擦除 `.ts`（同步更新 `pack-source.mjs` `releasePipelineFiles`、`tests/repo/structure/`、全仓消费方与 `coverage-ratchet --rename`）；
   - 分组将 `checks/`（`checks/lib/` 24、`checks/gates/` 73、`checks/audit/` 11、`checks/lanes/` 24、[checks/run-gates.mjs](../../checks/run-gates.mjs)、[checks/pre-push-surfaces.mjs](../../checks/pre-push-surfaces.mjs)，共 134 文件 / 20,909L）迁为 `.ts` 并统一通过 `tsx` / `node --import tsx/esm` 调用（更新 `package.json`、`.githooks/pre-push`、`.github/workflows/*`、`asset-lanes`、延续 `checks/lib/` 17 个覆盖率基线键并严守 `MAX_GATES = 72`）。
2. **Wave 3B**：
   - 迁移剩余 `tools/{dev,repo,release,drivers,archive}/`（35 `.mjs`）与 `probes/{lib,analyze,browser-visual}/`（11 `.mjs`，含 [cdp-probe.mjs](../../probes/browser-visual/cdp-probe.mjs) 1,873L，同步延续 `probes/lib/` 5 个覆盖率基线键）；
   - 扩展 `.jscpd.json` `path` 覆盖 `packages/company-pack/src`、`checks`、`tools`、`probes`（`60tok/6L`），清零实测的全部 **30 处脚本克隆**（全仓克隆归零）；
   - 核销语言守卫与常驻文档中的「存量维护脚本 `.mjs`」过渡例外，**全仓永久闭集收紧至仅 5 项合法例外**，以负例证明任何越界 `.mjs` 必红；
   - 全链验收后输出 **Tier B（逐文件 100% 覆盖率）剩余精确未覆盖行账单**供 Owner 定夺是否另立 Tier B 卡。

### 明确排除项
- **严禁改动 `vendor/dsh/` 受控文件一字节**（[policy.md §P0](../../docs/policy.md)）；
- 保留 5 项 Class A/B/C 永久闭集例外（`prepack-check.mjs`、`hooks-install.mjs`、`verdict-hash.mjs`、`dev-tab-diag/{index,client}.js`（如 D2 确认）、`.sh`/Git hooks），不强迫零依赖自举钩子或 shell 环境注入脚手架硬改 `.ts`；
- 不在本卡强制执行 Tier B 逐文件 100% 覆盖率门槛（仅输出精准剩余缺口审计账单）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同与指南：[docs/testing.md](../../docs/testing.md)、[docs/policy.md](../../docs/policy.md)、[docs/reference/commands.md](../../docs/reference/commands.md)、[checks/README.md](../../checks/README.md)、[tools/README.md](../../tools/README.md)；
  - `notes/rejected/` 全树（5 篇）：无冲突禁区（且全面兑现与 `vendor/dsh/scripts/` 94.8% TS 化对齐的跨仓宪法 R4）；
  - 本仓一手工况与暗坑：[实盘审计 §6–§7](../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-language-and-engineering-audit.md)。

---

## 详细重构步骤与实施细则

> 硬前置条件：确认 [1/3 卡（已结）](../_archive/settled_issues/2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md) 与 [2/3 卡（已结）](../_archive/settled_issues/2026-12-07-ts-align-02-client-css-modules-and-domain-graph.md) 均已结归档。分 Wave 3A（Step 1–3）与 Wave 3B（Step 4–7）两阶段原子推进。

### Step 1（Wave 3A）· `hooks-install.mjs` 剥离内部依赖 + `tools/lib/`（68 文件）迁严格 `.ts`
1. **先改造 [tools/dev/hooks-install.mjs](../../tools/dev/hooks-install.mjs)（永久例外 #2 · Class A `prepare`）**：
   - 删除 `import { repositoryRoot } from '../lib/core/repository-layout.mjs'`；
   - 改为直接使用 `resolve(dirname(fileURLToPath(import.meta.url)), '../..')` 计算仓库根，确保 `pnpm install` 阶段在零 `tsx`/零 `tools/lib` 编译依赖下独立运行，保持 `<45` 行且通过 `cli-entry-smoke` / `hooks-wiring` 测试。
2. **自底向上迁移 `tools/lib/` 全 7 个子目录（68 文件，14,612L）为严格可擦除 `.ts`**：
   - 顺序：`tools/lib/core/` → `tools/lib/session/`、`tools/lib/company/`、`tools/lib/repo/` → `tools/lib/probe/`、`tools/lib/eval/`、`tools/lib/release/`；
   - 严格遵守可擦除 TS 语法（纯类型用 `import type`、显式 `.ts` 相对扩展名、保留所有 `JSDoc` 注释与既有头注）；
   - 更新 [`tools/lib/core/pack-source.mjs`](../../tools/lib/core/pack-source.mjs)（迁为 `pack-source.ts`）第 81/94 行中的 `releasePipelineFiles` 路径（`.mjs` → `.ts`）；
   - 更新 [`tests/repo/structure/layering.spec.ts`](../../tests/repo/structure/layering.spec.ts)（`tools/lib` 文件遍历由 `.endsWith('.mjs')` 切 `.endsWith('.ts')`）与 [`tests/repo/structure/face-boundaries.spec.ts`](../../tests/repo/structure/face-boundaries.spec.ts) 等全仓 `import` 路径（347+19 份测试与尚未迁移的 Wave 3B 脚本通过 `tsx` 或 Node 24 原生 strip 兼容可擦除 `.ts`）；
   - 纳入 `tsconfig.scripts.json` 与 `.oxlintrc.json`（先 `style:` 独立格式提交，再拆雷消除隐式 `any`/`no-unsafe-*`），**同步从语言守卫过渡白名单删除 `tools/lib/` 全部 68 条**；
   - 执行 `pnpm coverage:ratchet` 带上全部 66 个 `--rename tools/lib/...mjs=tools/lib/...ts --update` 完整延续地板。

### Step 2（Wave 3A）· `checks/` 全域（134 文件，20,909L）迁 `.ts` + `tsx` 调度
1. **分目录顺序迁移 `checks/` 134 份 `.mjs` 为严格 `.ts`**：
   - `checks/lib/`（24 文件，含 `backlog-liveness`、`company-static-audit`、`coverage-baseline`、`surface-matrix`、`retired-paths` 等）→ `checks/gates/lib/` → `checks/gates/`（**73 文件，严格守 `MAX_GATES = 72` 封顶不变**）→ `checks/audit/`（11 文件）→ `checks/lanes/`（24 文件）→ [checks/run-gates.mjs](../../checks/run-gates.mjs) & [checks/pre-push-surfaces.mjs](../../checks/pre-push-surfaces.mjs) 迁为 `run-gates.ts` & `pre-push-surfaces.ts`；
   - 注意保留 `checks/lib/ci-security-gates/` 下的 4 份 `.sh` 夹具（永久 Class B）并对其余 `.mjs` 迁 `.ts`（同步更新内部 `run-gates.sh` / `negative-tests.sh` 调用为 `tsx` / Node 24 strip）。
2. **统一切换 `tsx` 执行调度与路径引用**：
   - 更新根 [package.json](../../package.json) 中的 `verify`、`smoke:*`、`coverage:ratchet`、`typecheck`、`lint`、`release:*` 等命令以 `tsx` / `node --import tsx/esm` 调用新 `.ts`；
   - 更新 [`.githooks/pre-push`](../../.githooks/pre-push) 与 `.github/workflows/{ci,fresh-clone,drift-eval}.yml`（如改为 `pnpm verify` 或 `pnpm exec tsx ...`）；
   - 更新 [tools/lib/core/asset-lanes.mjs](../../tools/lib/core/asset-lanes.mjs)（Wave 3A Step 1 迁后 `asset-lanes.ts` 中 `ASSETS`/`PROBES` 支持 `.ts` 入口与 `tsx` 执行）、`checks/gates/{gate-wiring,naming-contract,script-index,script-status,script-triggers,retired-path}.ts` 改用 `.ts` 后缀；
   - **同步从语言守卫过渡白名单删除 `checks/` 全部 134 条**，并用 `pnpm coverage:ratchet --rename ... --update` 延续 `checks/lib/` 17 个基线键。

### Step 3（Wave 3A 检查点）· 控制面自举全绿验收
- 在进入 Wave 3B 前，实跑验证整个控制面与测试面已完全以 `.ts` + `tsx` 自举：`pnpm typecheck && pnpm lint && pnpm test && pnpm test:checks && pnpm verify && pnpm coverage:ratchet && source tools/dev/env.sh && pnpm smoke:fast`。

### Step 4（Wave 3B）· 迁移剩余 `tools/`（35 文件）与 `probes/`（11 文件）
1. **迁移剩余 `tools/` 35 份 `.mjs`**：
   - 覆盖 `tools/dev/`（8 份，保留 `hooks-install.mjs`、`env.sh` 与 `dev-tab-diag/{index,client}.js`）、`tools/repo/`（13 份，更新 `gen:catalog`、`notes:seal` 等脚本入口）、`tools/release/`（4 份，同步 `release:*`、`market:hosted` 与 `pack-source.ts`）、`tools/drivers/`（9 份，如 `seed-session`、`explore-session`、`cdp-driver`、`sdk-eval-*`）、`tools/archive/`（1 份）。
2. **迁移 `probes/` 11 份 `.mjs`**：
   - `probes/lib/`（5 份，同步 `--rename` 延续 5 个覆盖率基线键）→ `probes/analyze/`（5 份）→ [probes/browser-visual/cdp-probe.mjs](../../probes/browser-visual/cdp-probe.mjs) 迁为 `cdp-probe.ts`（1,873L，仅按架构内聚度清理明显结构坏味道并保持既有 G0–G6 / layout 审计契约零回归）；
   - 更新 `package.json`（`orient`/`diagnose`/`notes:*`）、`checks/INDEX.generated.md`、[checks/gates/retired-path.mjs](../../checks/gates/retired-path.mjs)（迁后 `retired-path.ts`）与所有文档/测试中的脚本文件名引用（确保 `command-refs` / `bare-path` / `script-index` 全部绿灯）。

### Step 5（Wave 3B）· `.jscpd.json` 扩展到全仓维护脚本并清零 `30` 处克隆
1. 将 [`.jscpd.json`](../../.jscpd.json) 升级为覆盖 `packages/company-pack/src`、`checks`、`tools`、`probes`（`minTokens: 60, minLines: 6, mode: "mild"`，精确排除 `packages/company-pack/lib/**`、`**/tests/**`、`tools/dev/dev-tab-diag/**`、`**/node_modules/**`）；
2. 消冗收口全部 **30 处脚本克隆**（如 `company-static-audit` 内部重复 AST 检查、`delegation-model` 重复定义、`ci-security-gates` 共用校验壳、`attention-e2e`/`human-loop-e2e` 与 `client-load`/`preset` 共用启动样板、`dev-process`/`seed-session` 重复助手等）→ **`pnpm dup` 全仓 0 克隆**；
3. 按需把批量 `--fix` 格式调整独立落 `style:` 提交进 `.git-blame-ignore-revs`。

### Step 6（Wave 3B）· 核销过渡例外、收紧 5 项永久闭集并更新文档
1. 清空语言纪律守卫过渡白名单中全部 `248` 条临时 `.mjs` 脚本条目，仅留 §3 登记的 **5 项永久闭集例外**；
2. 跑负例单测验证：全仓除 5 项永久例外外，向 `checks/` / `tools/` / `probes/` / `tests/` / `packages/` 放入任何新旧 `.mjs` 或未登记 `.js` 时，`pnpm verify` 立即判红；
3. 更新 [`docs/testing.md`](../../docs/testing.md)、[`docs/policy.md`](../../docs/policy.md)、[`docs/reference/commands.md`](../../docs/reference/commands.md)、[`checks/README.md`](../../checks/README.md)、[`tools/README.md`](../../tools/README.md) 及刷新 `checks/INDEX.generated.md`（守 [`doc-budget.mjs`](../../checks/gates/doc-budget.mjs) 与 `command-refs` 门禁）。

### Step 7（Tier A 终局闭环）· 全链回归 + Tier B 审计报告 + 归档研究题
1. 运行终局全链验收（含 `pnpm release:check` 与隔离 `smoke:fast`）；
2. 运行覆盖率统计，输出 TS 消冗后 `checks/lib/coverage-baseline.json` 中距 `vendor/dsh` **Tier B（逐文件 100% 覆盖率）的精确剩余未覆盖行清单**（更新后的文件数、语句/分支缺口及建议立卡范围）供人类决策；
3. 拉起无历史上下文独立只读 `research` 子代理盲审 0 Blocker → 落 `notes/implemented/process/` Note → 归档本卡并随最后一张活跃消费者将研究题 `_backlog/research/typescript-alignment-with-vendor-dsh/` 整目录归档。

---

## 方案与取舍

- **为什么按 Wave 3A（`tools/lib` + `checks/`）→ Wave 3B（其余 `tools/` + `probes/`）拆批**：控制面 `checks/` 和共享地基 `tools/lib/` 先迁 `.ts` 并自举跑通后，下半场 46 份工具/探针从第一天就受 TS 编译与类型感知 Lint 保护，且两批之间可安全合并或换人交接。
- **为什么用 `tsx` 跑维护脚本而不是编译 `checks/`/`tools/`**：对齐 [`vendor/dsh/scripts/`](../../vendor/dsh/AGENTS.md)（385 份 `.ts` 全部通过 `tsx` 免编译运行）；而发布进 `node_modules` 的产品包 [`packages/company-pack`](../../packages/company-pack/AGENTS.md) 仍走 `tsc -b` + `tsdown`（严守 Node 24 `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` 物理边界）。

---

## 事实与读者

- **事实（新增/修改）**：`tools/dev/hooks-install.mjs` 去内部依赖、`tools/`(103 `.mjs`→`.ts`)、`checks/`(134 `.mjs`→`.ts`)、`probes/`(11 `.mjs`→`.ts`)、`package.json` scripts、`.githooks/pre-push`、`.github/workflows/*`、`.jscpd.json`、语言守卫清空过渡清单、`coverage-baseline.json`、`docs/` 与 `checks/INDEX.generated.md`、Tier B 缺口审计报告与 Note。
- **唯一入口**：[checks/run-gates.mjs](../../checks/run-gates.mjs)（迁后 `run-gates.ts`）、`tools/lib/core/`（共享地基）、语言守卫唯一永久闭集（5 项）。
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

卡 1（及推荐卡 2）已结项归档；本卡全部验收标准绿灯、过渡例外已彻底核销、已输出 TS 瘦身后的 Tier B（逐文件 100% 覆盖率）精准缺口账单、经 [policy.md §P5](../../docs/policy.md) 独立只读子代理盲审 0 Blocker 并落 `notes/implemented/process/` Note 后，同变更归档本卡并同步将研究题 `_backlog/research/typescript-alignment-with-vendor-dsh/` 整目录迁入 `_backlog/_archive/research/`。

## 落地证据

> 待授权实施（`status: 待落地` ≠ 授权），以下为预期改动面与交付时实跑落盘命令清单：

- 计划改动面（路径）：`tools/dev/hooks-install.mjs`（去内部依赖）、`tools/`、`checks/`、`probes/`（`248` `.mjs` → `.ts`）、`package.json`、`.githooks/pre-push`、`.github/workflows/*`、`.jscpd.json`、`checks/lib/coverage-baseline.json`、`checks/gates/lib/`（语言守卫过渡列表清零）、`checks/INDEX.generated.md`、`docs/`、`checks/README.md`、`tools/README.md`、目标 `notes/implemented/process/` Note 与研究题整目录归档。
- 计划实跑与收口命令：`pnpm typecheck && pnpm lint && pnpm dup && pnpm test && pnpm test:checks && pnpm verify && pnpm coverage:ratchet && pnpm release:check`、`source tools/dev/env.sh && pnpm smoke:fast`、`git -C vendor/dsh status --porcelain`。
