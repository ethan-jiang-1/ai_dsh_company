---
status: 已结
opened: 2026-11-29
---

# 推敲：测试资产整备 Wave 1 — 僵尸探针瘦身、`pnpm test` 提速与车道活 Bug 修复

> 立卡：2026-11-29 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（0c6eaad6-c8b1-430c-8a92-54f3fa0366cc，三轮独立只读盲审 0 Blocker PASS）
>
> **结论/去向**：note — [Wave 1 实施 Note](../../../notes/implemented/testing/2026-11-29-test-assets-wave1-probe-diet-and-speedup.md)

**问题与期望结果：** 2026-11-29 全仓测试资产只读审计显示：`probes/` 积压 **63 支探针（10,031 LOC）**，全部标 `状态：常驻`，其中 **40 支（5,528 LOC）为 9–11 月一次性真模型探索僵尸**（零消费者、需 `DEEPSEEK_API_KEY`）、另有 **11–15 支过期视觉/节点探针**（对应 `snapshots/visual/<panel>/` 早已删除）；同时 `tests/tools/company-static-audit.spec.ts` 在 Vitest 内重复跑全仓 TS TypeChecker 扫描，独占 `pnpm test` 耗时 **13.6s（21%）**；`checks/lanes/revoke-recovery.entry.mjs:46` 仍轮询已删 v2 路径 `kb/deliverables-index.json` 每次白烧 60s 超时，`channel-matrix` 被误标 `kind: 'browser'`。期望以零产品行为风险完成第一波大减法与止血，显著降低维护面并提速秒级回归环。
**当前情况：** 前置宪章与底座（Wave 0，提交 `12de1183`：`docs/testing.md §3.10–11`、`tests/failure-classes.md` 武器梯队、`.agents/skills/test-asset-definition/SKILL.md`、`SlotTestRuntime` 源码面接入）已合入 `master`。本卡是测试资产整备 4 波次（Wave 1→4）的首波独立可执行工作包。
**未决问题：** 无（退役范围、保留 8 支核心工具清单、提速切分方式与活 Bug 修复判据均已明确）。
**下一步：** 用户以 `/goal` 触发本卡后，按下方「分切片执行顺序」与「防踩坑手册」逐片落地、独立盲审清零后归档。

## 范围与排除项

- **在范围内**：
  1. **退役零消费者历史僵尸探针（`probes/` 63 → ≤ 16 甚至直达 8–10 支）**：
     - 直接 `git rm` 全部 **40 支一次性真模型探索僵尸探针**（原 team 20 支 + read-barrier 夹具、原 session-context 13 支真模型探针、原 fs-taskboard 6 支真模型探针、`dag-midflight-probe.mjs`）；
     - 直接 `git rm` 3 支已过时无消费者 keyless 探针（`collaboration-oracle-probe.mjs`、`cross-process-fs-probe.mjs`、`browser-behavior-probe.mjs`）及已在 `asset-lanes.mjs` 标 `replaceBy` 的 `cultivation-ux-walkthrough-probe.mjs`；
     - 核查其余 **7 支 `probes/browser-visual/` 旧面板探针**（`board-drift` / `budget-panel` / `dag-visual` / `deliverables-catalog` / `ledger-summary` / `sidebar-role-mark` / `tasks-panel`）与 **4 支 keyless 过程探针**（`cultivation-context` / `cultivation-method-layer` / `converge-e2e` / `observed-write-conflict`）：已由现有 `tests/` 覆盖的直接退役，若有未覆盖断言先在对应 `tests/` 或 `cdp-probe --audit-layout`（如 `sidebar-role-mark` 的 16px 溢出检查）补齐后再退役；
     - **保留 8 支核心运维/诊断工具**：`probes/analyze/` 全部 7 支（`orient`、`diagnose`、`notes-audit`、`explore-evidence`、`session-log-export`、`ask-latency`、`propose-sampler`）+ `probes/browser-visual/cdp-probe.mjs`；
     - 同步退登记 `tools/lib/core/asset-lanes.mjs`，下调 `tests/repo/budget/test-census.spec.ts` 的 `MAX_PROBES` 棘轮至实际剩余数，刷新 `checks/INDEX.generated.md` 与 `tests/CENSUS.generated.md`。
  2. **联动清理无消费者 `probes/lib/` 判定库**：
     - 仅当某个 `probes/lib/*-evidence.mjs` 或 `verdict.mjs` 在退役探针后**彻底无产品/活跃探针消费**，且确认其对应 `tests/evidence/` 里的 `BUG-nnn` 守卫未被削弱或已迁至现役单测时，同步清理并按 `coverage-ratchet --drop` 维护覆盖率基线（如 `question-stop.mjs` 若仍守 `BUG-022` 则保留或迁移）。
  3. **`pnpm test` 提速（去掉与 `pnpm lint` 重复的全仓静态扫描）**：
     - 改造 `tests/tools/company-static-audit.spec.ts`：保留 R1–R5 全部虚拟文件正反例与单文件真抽检（耗时 < 1s），把重复执行全仓 178 文件 TS TypeChecker 扫描的 13.6s 用例迁出 `pnpm test` 热路径（核实 `pnpm lint` 与 `pre-push` 已无条件覆盖 `node checks/audit/company-static-audit.mjs --strict`，不降任何防护强度）。
  4. **顺手修 2 处已实证车道活 Bug**：
     - 修复 `checks/lanes/revoke-recovery.entry.mjs:46` 轮询已删 v2 路径 `kb/deliverables-index.json` → `.dsh-company/kb/deliverables-index.json`（消除每次 3×20s 白等超时）；
     - 修正 `tools/lib/core/asset-lanes.mjs` 中 `channel-matrix` 的 `kind: 'browser'` → `'classic'`（其从未启动 Playwright）。
- **不在范围内**：
  - 严禁修改 `vendor/dsh/` 任何受版本控制字节；
  - 不在本卡重构 `tests/client/`（归 Wave 2）、不接入 Host `dsh-agent-loop-testkit` 与合并重安装车道（归 Wave 3）、不改 `snapshots/replay/`（归 Wave 4）；
  - 不调高 `checks/gates/lib/link-debt.json` 基线，不放宽 `coverage-ratchet` 或 `guard-red-record` 门禁。

## 已知与未决

- **已确认事实（2026-11-29 全仓审计）**：
  - `probes/` 当前 63 支探针（10,031 LOC）全部标 `状态：常驻`，47 支零消费者，40 支为一次性真模型探索脚本；
  - `tests/tools/company-static-audit.spec.ts` 实测 13,601ms，占 `pnpm test` 累计 64.1s 的 **21%**；
  - `checks/lanes/revoke-recovery.entry.mjs:46` 写死 `kb/deliverables-index.json`，现行公司态在 `.dsh-company/kb/deliverables-index.json`；
  - 退役 `probes/` 文件会联动触发 `md-links`、`notes-link`、`bare-path`、`link-debt`、`script-index` 与 `test-census` 六道门禁（上轮退役 3 支视觉探针已实踩并走通全流程）。

## 方案与取舍

- **直接 `git rm` 退役探针并下调 `MAX_PROBES`，而非原地标 `状态：已耗` 或迁入 `tools/archive/`**：`surface-exceptions.spec.ts` 与 `test-census.spec.ts` 禁止把已耗 `*-probe.mjs` 留在 `probes/`，且探针依赖 `probes/lib/` 不能跨面移入 `tools/archive/`；历史代码永久保留在 git，工作树只留真正在用的 8–10 支工具。
- **按三切片推进，禁止一把梭**：
  - **Slice 1A**：修 2 处车道 Bug + 提速 `company-static-audit.spec.ts`（单独跑通验证）；
  - **Slice 1B**：批量退役 40 支真模型僵尸探针 + 4 支确认退役 keyless 探针 + 清理全仓断链与生成物；
  - **Slice 1C**：逐一核对剩余 11 支 keyless 视觉/过程探针（补齐缺口断言如 `sidebar-role-mark` 16px 溢出到 `cdp-probe --audit-layout` 后退役）+ 联动清理彻底孤立的 `probes/lib/`，收紧 `MAX_PROBES`。

## /goal 执行防踩坑手册（流程顺畅保障）

1. **开工必读 Skill**：先读 `.agents/skills/test-asset-definition/SKILL.md` 与 `.agents/skills/close-out-definition/SKILL.md`。
2. **删探针前先全局扫引用（防 `md-links` / `bare-path` / `link-debt` 连环红）**：
   - 执行 `rg -n "<probe-basename>" docs/ notes/ _backlog/ checks/ tools/ tests/ .agents/ README.md`；
   - 活跃文档（`docs/`、`checks/README.md`、`notes/implemented/`）与归档文档（`notes/archived/`、`_backlog/_archive/`）中指向已删探针的 Markdown 链接或反引号完整路径，全部改写为无链接纯文本说明（例：`` `foo-probe.mjs`（已于 2026-11-29 退役删除） ``）；**严禁调高 `link-debt.json`**。
3. **保护 `BUG-nnn` 守卫（防 `guard-red-record` / `bug-coverage` 报红）**：
   - 若清理 `probes/lib/` 关联的 `tests/evidence/*.spec.ts`，务必先查 `rg -n "BUG-[0-9]+" tests/evidence/` 并核对 `tests/support/bug-coverage-baseline.json`；任何仍在役的 `BUG-nnn` 守卫不得无故丢失，必要时保留该 `probes/lib/` 或将守卫迁至对应主模块。
4. **生成物与覆盖率基线同步**：
   - 每完成一片删除后必跑 `node tools/repo/checks-index.mjs --write && node tools/repo/test-census.mjs --write`；
   - 若删除了 `checks/lib/coverage-baseline.json` 在册的 `probes/lib/*.mjs`，使用 `node checks/audit/coverage-ratchet.mjs --drop <path>` 显式退册（不要手动破坏 JSON 格式）。
5. **提速 `company-static-audit.spec.ts` 时的双重保险**：
   - 确认 `tools/lib/core/asset-lanes.mjs` 中 `lint` 步骤覆盖 `packages/company-pack/src/**` 与 `tests/**`；
   - 跑 `pnpm coverage:ratchet` 确认 `checks/lib/company-static-audit.mjs` 覆盖率未跌破基线（`≥ 90.94 / 87.78`）。
6. **严禁中途自判完成**：必须由无历史上下文的独立只读 `research` 子代理完成 Policy §P5 盲审（0 Blocker）并跑完 `set -o pipefail` 全量验证链后，再归档本卡。

## 事实与读者

- 事实（新增/修改）：`probes/` 活跃探针清单与 `MAX_PROBES` 棘轮、`checks/INDEX.generated.md`、`tests/CENSUS.generated.md`、`tools/lib/core/asset-lanes.mjs`、`company-static-audit.spec.ts` 范围、`revoke-recovery.entry.mjs` 轮询路径。
- 唯一入口：`tools/lib/core/asset-lanes.mjs`（资产/失败类/车道）与 `tests/repo/budget/test-census.spec.ts`（`MAX_PROBES`）。
- 读载体 / 写载体：`checks-index.mjs --write`、`test-census.mjs --write`、`coverage-ratchet.mjs`。
- 环境坏法：历史归档文档死链触发 `link-debt`；未删干净 `asset-lanes.mjs` 触发 `test-census.spec`；删掉仍在册 `probes/lib/` 触发 `coverage-ratchet`。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `node -e "const fs=require('fs'); ..."` 统计 `probes/**/*-probe.mjs` 与 `tests/repo/budget/test-census.spec.ts` | 活跃探针总数从 63 降至 **≤ 12**（目标 8–10，保留 7 支 `analyze` + `cdp-probe`），`MAX_PROBES` 棘轮同步收紧至实际值；`tests/CENSUS.generated.md` 中零消费者探针大幅归零 | 仍残留一次性真模型僵尸探针或 `MAX_PROBES` 未同步下调 |
| `pnpm exec vitest run tests/tools/company-static-audit.spec.ts` | 全部 R1–R5 虚拟负例与抽检通过，且单文件 `tests` 耗时 **< 2s**（原 13.6s）；同时 `pnpm lint` 全仓扫描 `scanned=178 violations=0` | `company-static-audit.spec.ts` 仍超 5s，或删掉全仓测试后 `company-static-audit.mjs` 覆盖率跌破棘轮 |
| `rg -n "kb/deliverables-index\.json" checks/lanes/revoke-recovery.entry.mjs` + 审阅 `tools/lib/core/asset-lanes.mjs` | `revoke-recovery.entry.mjs` 已改为 `.dsh-company/kb/deliverables-index.json`（零裸 `kb/` 残留）；`channel-matrix` `kind` 为 `'classic'` | 仍轮询已删 v2 路径或误标 `'browser'` |
| `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit && pnpm test && pnpm coverage:ratchet` | 全链 exit 0：`verify` 75/75 PASS（`link-debt` 基线未上调、`md-links` / `bare-path` 全绿）、`test` 全绿且总耗时显著下降、`coverage:ratchet` PASS、`vendor/dsh/` 0 字节改动 | 任一门禁红、死链逃逸、覆写 `link-debt` 基线或改动 `vendor/dsh/` |
| 独立只读 `research` 子代理盲审（Policy §P5） | 0 Blocker（含验证未被删除的有效 BUG 守卫、无新增死链、Note 红→绿证据真实） | 存在未清零 Blocker |

## 落地证据

- **终态改动面**：`probes/` 退役 55 支历史探针 + 2 份 `read-barrier` 夹具 + 7 个零消费者 `probes/lib/*.mjs` + 6 个死探针 `tests/evidence/*.spec.ts`（`63 → 8`，`MAX_PROBES` 收紧至 `8`）；`probes/browser-visual/cdp-probe.mjs` 吸收活跃会话 `sidebar-role-mark` G0–G3 守卫（可见 `checked >= 1` + 锚点缺失 fail-loud）；`tests/tools/company-static-audit.spec.ts` 提速（`13.60s → 0.71s–1.96s`）且 `checks/lib/company-static-audit.mjs` 覆盖率升至 `93.53/88.54`；修复 `checks/lanes/revoke-recovery.entry.mjs:46` v3 路径与 `tools/lib/core/asset-lanes.mjs` `channel-matrix` `kind: 'classic'` 及 `tsconfig.*.json → lint` 联动；更新 `checks/INDEX.generated.md`、`tests/CENSUS.generated.md`、`tests/BUG-COVERAGE.generated.md`、`checks/lib/coverage-baseline.json`（`--drop` 7 文件至 242 文件）及活文档/归档文档指针（`link-debt` 基线维持 `4/0/0` 零上调）。
- **实跑命令与结果**：`set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit && pnpm test && pnpm coverage:ratchet` 全绿（`verify` 75/75 ALL PASS、`typecheck` 5 套 0 errors、`lint` 0/0 全仓 `scanned=178 violations=0`、`dup` 0、`test:checks` 12/12、`notes:audit` 全 0、`test` 309/309 文件 2,975/2,975 用例、`coverage:ratchet` 242 文件 PASS、`vendor/dsh/` 0 字节改动）；`source run/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout` ALL PASS（`sidebar-role-mark checked=1 issues=[]`）；独立只读盲审 `0c6eaad6-c8b1-430c-8a92-54f3fa0366cc` 三轮裁决 `PASS (0 Blocker)`。

## 关闭条件

- 完成 Slice 1A–1C 全部落地与上述 `## 验收标准` 全绿，且独立只读子代理盲审 0 Blocker；
- 在 `notes/implemented/` 产出 `2026-11-29-test-assets-wave1-probe-diet-and-speedup.md`（记录退役清单、实测提速前后对比、红→绿验证与盲审结论）；
- 填实卡顶 `结论/去向` 真实 Note 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档至 `_backlog/_archive/settled_issues/`（同步更新两端 README）。
