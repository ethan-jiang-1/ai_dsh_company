---
status: 已结
opened: 2026-12-27
---

# 推敲：删除两页签汇流后遗留的五只旧页签（C2）

> 立卡：2026-12-27 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — 独立只读子代理盲审（c2-interrogate）BLOCKER=0；W1/N1 措辞类已修（24ec79a0）
>
> **结论/去向**：implementation — 提交 `4f3e07eb` / `604039e2` / `24ec79a0`（删除提交即载体，不建 Note）
> **来源研究**：[02-deep-modules-and-layout 消化](../research/deep-modules-and-layout-harvest/README.md) · [promotion 深查](../research/deep-modules-and-layout-harvest/2026-12-27-promotion-confidence-audit.md)
> **研究候选**：C2（[hotspot 扫描](../research/deep-modules-and-layout-harvest/2026-12-26-hotspot-architecture-scan.md)）

**问题与期望结果：** 两页签汇流（`OpsHubTab` / `ArchiveHubTab`）后，[company-tabs.tsx](../../../packages/company-pack/src/client/tabs/company-tabs.tsx) 里的 `BoardTab` / `DagTab` / `PresenceTab` / `BudgetTab` / `TasksTab` 已经没有生产 import，唯一消费者是 595 行的 `company-tabs-body.spec.ts`（已删）；它们还牵着只被它们使用的 `PresencePanel` / `BudgetPanel` / `TasksPanel` 与 `memberTone` / `delegationSnapshotInput` / `presenceBadgeRole` 等 helper。读代码或改 UI 时无法一眼分清哪份还活（历史上出现过把 `historyTruncated` 同时改到活面与死面）。期望结果：**删除五只旧页签 + 其内部 helper + 专属 spec**，让「两页签」成为唯一可读可测的当前态；行为零变化。

**当前情况：** 2026-12-27 已在真实工作树做过一次**可还原删除探针**：把 338 行的 `company-tabs.tsx` 缩到 13 行（只留 `boardRoleLabel` + 4 个 re-export）、删 595 行专属 spec，并按失败清单修机械面（重生成 `tests/BUG-COVERAGE.generated.md`、prune 静态审计基线、修 3 处活 note 死链）后，`pnpm typecheck` / `pnpm lint` / `pnpm verify` / 全量 `pnpm test`（459 文件 / 5,019 tests）**全绿**；净 diff 8 文件 +12/−953。探针后已用 `git checkout -- .` 还原到 `d6a29713`。逐项证据 = [深查 §1](../research/deep-modules-and-layout-harvest/2026-12-27-promotion-confidence-audit.md)。

2026-12-27 授权实施后发现探针证据边界漏了一门：**`pnpm coverage:ratchet` 7 项回退**（`roles.ts` branches 75 < 78.57；`DelegationFlowPanel.tsx` 94.87/89.15 < 100/91.56；`company-panels.tsx` 98.46/91.19 < 98.97/92.02；`TeamToolCard.tsx` 93.93/88.59 < 96.95/91.95）；clean HEAD 同命令 PASS，回退由删 spec 引起。按 [覆盖率棘轮 Note](../../../notes/implemented/testing/2026-12-22-preset-smoke-keepalive-econnreset-and-coverage-ratchet.md)「不以 `--update` 降基线」的护栏，补回被删 spec 曾覆盖、**仍在代码里**的分支（非新增行为；其中 DagPanel 的 `onInspectAssignee` 在删 DagTab 后已无生产调用方，`live-matter-desk` 未传该 prop，本次只补分支覆盖、不清理）：TeamToolCard 交互用例移入 `tests/client/ui/team-tool-card-interaction.spec.ts`；`dag-panel.spec.ts` 补 `inspectDelegationFlowNode` 与 DagPanel「无法开旁路」提示 2 例；`role-copy.spec.ts` 补 `roleTextForCanonical` 未知名 1 例。改后 `coverage:ratchet` PASS（384 文件），全量 **460 文件 / 5,023 tests**。

**未决问题：** 无。实施时若发现探针未覆盖的新调用方或新失败 → 停手回 `推敲中` 补证据，不扩围。

**下一步：** 2026-12-27 用户点名授权（「按这个 repo 的流程推动它落地」）；按 `## 验收标准` 实施并同变更归档。

## 范围与排除项

- **范围内（纯删除 + 机械同步，一条提交）**：
  1. `packages/company-pack/src/client/tabs/company-tabs.tsx`：删 5 个 tab 导出与其内部 helper；保留 `boardRoleLabel` 与 `PanelFrame` / `isFloatingPaneInfo` / `type PanelFrameProps` / `type PresenceMemberActionProps` 4 个既有 re-export（测试仍从这里有 import，顺手改测试 import 也可但非必需）；
  2. 删 `company-tabs-body.spec.ts`（595 行，全部是旧页签的）；
  3. 机械面：`pnpm exec tsx tools/repo/bug-coverage.ts --write` 重生成 `tests/BUG-COVERAGE.generated.md`；`pnpm exec tsx checks/audit/company-static-audit.ts --prune` 与 `--prune-baselines` 后手删 `checks/lib/static-audit-baselines.json` 的 `unknownCastExemptionMeta` 中 company-tabs 的键；`checks/lib/no-unknown-casts-baseline.json` 的 1 条 hash 条目随之消失；
  4. 活文档死链：`notes/implemented/testing/2026-11-29-test-assets-wave2-client-slot-runtime.md`（2 处链接）、`notes/implemented/architecture/2026-11-26-dsh-native-ux-upgrade.md`（1 处反引号）、本轮 [hotspot 扫描](../research/deep-modules-and-layout-harvest/2026-12-26-hotspot-architecture-scan.md) 中的旧 spec 引用，改成「已随旧五页签删除」或去掉链接。
  - **实施回填（探针外新失败）**：`coverage:ratchet` 7 项回退 → 补回仍存分支的覆盖 4 例（见「当前情况」），不改生产行为、不降 `checks/lib/coverage-baseline.json`；另清 4 处指向已删页签的陈旧注释（`DelegationFlowPanel.tsx` / `.module.css`、`TasksPanel.tsx`、`hub-types.ts`），令验收 `rg` 真为 0 命中。
- **排除项**：
  - 不删 `PresencePanel` / `BudgetPanel` / `TasksPanel`（含 `TasksAction` / `TasksTableView`）——它们仍是测试消费者，删它们要切 `tests/client/tabs/company-panels.spec.ts` 多个 describe，另立卡；
  - 不动 `tabs.*` locale 键、不动 tab 注册面（`company-tab-registration.ts` 仍只注册 ops/archive 两个聚合页签）；
  - 不改公开导出 / 包 `exports`（只有 `.` 与 `./client`，旧页签不是公开 API）；不改 `docs/`（0 命中）、`snapshots/`（0 命中）；不动 `vendor/dsh/`。
  - 不清理 `DagPanel` 的 `onInspectAssignee`（删 DagTab 后无生产调用方，仅测试在用）——另卡；本次只补其分支覆盖保持棘轮不降。

## 已知与未决

- **ADR 与合同核对**：`pnpm notes:for packages/company-pack/src/client/tabs/company-tabs.tsx` → 3 篇 implemented 皆为 ref（无 Owns 冲突）；`notes/rejected/` 无页签相关；`docs/contracts/client-ui.md` 无旧页签文字。2026-11-09 的「九页签」旧决定已被 2026-12 两页签汇流取代，本卡不重开该决定。
- **兼容边界**：无公开 API 变化；生产侧无 import（只有 `live-matter-desk.tsx:37` 取 `boardRoleLabel`）；全量测试证明；一步 revert 即恢复。
- **未解释项**：无。探针唯一非纯删除的动作是收紧基线/重生成物/修死链，属机械可复查。

## 方案与取舍

- **删，不是标 deprecated**：没有生产调用方，deletion test = 复杂度直接消失；保留导出只会继续把死面当「可用面」被测试钉住。
- **保留 4 个 re-export**：它们仍被 `dag-panel.spec.ts` / `panel-frame.spec.ts` 使用；顺手改它们到 `contract/PanelFrame.tsx` 属额外 churn，不是本卡必须。
- **不顺手删死面板**：`PresencePanel` / `BudgetPanel` / `TasksPanel` 只有测试消费，但删它们要大面积切 `company-panels.spec.ts` 与 BUG 守卫，爆炸半径大，另卡做。
- **去向 `implementation`**：纯删除、无新可复用规则 → 不建 Note；提交即载体。

## 事实与读者

- 事实（新增/修改）：删 5 个旧 tab 导出 + helper，删 595 行专属 spec，重生成 BUG-COVERAGE、折叠静态审计基线、修 3 处活 note/研究引用。
- 唯一入口：`packages/company-pack/src/client/tabs/company-tabs.tsx`（`boardRoleLabel` 仍被 `live-matter-desk.tsx` 用）。
- 读载体 / 写载体：`src/client/tabs` 与 `tests/client/tabs`；`pnpm verify` 的 link/path/基线门禁。
- 环境坏法：漏掉生成物/基线/note 链接 → verify 或 lint 红（探针已逐条证实并修绿）；漏改一个测试 import → typecheck 红。

## 验收标准

| 面 | 命令 | 断言（本卡完成 = 真） | 红形态 |
|---|---|---|---|
| 旧页签真删 | `rg -n "\b(BoardTab|DagTab|PresenceTab|BudgetTab|TasksTab)\b" packages/company-pack/src tests` | **0 命中**；`company-tabs.tsx` 只留 `boardRoleLabel` + 4 个 re-export；`company-tabs-body.spec.ts` 不存在 | 仍有旧 tab 导出/import/helper，或 spec 还在 → 红 |
| 行为与类型 | `pnpm test tests/client/tabs && pnpm typecheck` | 8 文件 / 127 tests 全绿；typecheck exit 0 | 任一红 → 红 |
| 生成物与基线 | `pnpm test tests/repo/budget/bug-coverage.spec.ts && pnpm lint` | generated 一致 4/4 通过；lint 0 违规；static-audit 0 violation | 旧 spec 覆盖行残留 / baseline surplus → 红 |
| 全仓 | `pnpm verify && pnpm test` | `verify: ALL PASS`（仅既有 `dist-freshness` 警告）；`pnpm test` 460 文件 / 5,023 tests 全绿 | notes-link/bare-path/link-debt 或任测红 → 红 |
| 覆盖率棘轮 | `pnpm coverage:ratchet` | PASS（384 文件，基线不动） | 任一文件 statements/branches 跌破基线 → 红 |

> 本表是建卡前已实跑的探针（[深查 §1.2–1.4](../research/deep-modules-and-layout-harvest/2026-12-27-promotion-confidence-audit.md)）：同命令、同断言在探针态真绿，不是纸面推算。2026-12-27 实施回填：删 spec 后 `coverage:ratchet` 7 项红（原表未含此面）；补回仍存分支覆盖后 PASS，测试计数 125→127 / 459→460 文件 / 5,019→5,023 tests。

## 落地证据

- 建卡前可还原探针（已 `git checkout -- .` 还原）：在 8 个路径上完整删除并实跑 `pnpm typecheck && pnpm lint && pnpm verify && pnpm test` → 全绿（459 文件 / 5,019 tests）；净 diff 8 文件 +12/−953。
- 拟改动面：`packages/company-pack/src/client/tabs/company-tabs.tsx` · 已删的 `company-tabs-body.spec.ts` · `tests/BUG-COVERAGE.generated.md` · `checks/lib/static-audit-baselines.json` · `checks/lib/no-unknown-casts-baseline.json` · 2 个活 note 的 3 处引用 · 本轮 hotspot 扫描的 1 处引用。
- **落地提交**：`4f3e07eb`（主体：删五页签 + 专属 spec + 机械面 + 覆盖率补测）→ `604039e2`（补 typecheck：TeamToolCard 交互 spec 的 props 类型）。
- **实跑（2026-12-27，最终树）**：
  - `rg -n "\b(BoardTab|DagTab|PresenceTab|BudgetTab|TasksTab)\b" packages/company-pack/src tests` → 0 命中；`company-tabs.tsx` 13 行（`boardRoleLabel` + 4 个 re-export）。
  - `pnpm test tests/client/tabs` → 8 文件 / 127 tests 全绿；`pnpm typecheck` → exit 0。
  - `pnpm test tests/repo/budget/bug-coverage.spec.ts` → 4/4；`pnpm lint` → 0 违规（static-audit `scanned=274 violations=0`）。
  - `pnpm verify` → `verify: ALL PASS`（仅既有 `dist-freshness` 警告）；`pnpm test` → 460 文件 / 5,023 tests 全绿。
  - `pnpm coverage:ratchet` → `PASS（384 文件；基线 2026-12-08；豁免 4 条）`。
  - `pnpm dup` → 0 clones；`pnpm notes:audit --strict` → exit 0；`client-load` 车道 → ALL PASS；`pnpm smoke:surface` → ALL PASS（3 条，85.64s）。
- **未验证/环境缺口**：`pnpm test:checks` → 344/345，1 个既存失败（`tests/checks/dev-instance-and-probe.test.ts` 的 `expected dshPid to receive SIGTERM…`）在 clean HEAD（`git stash` 后）同命令也失败，非本 diff 引入；本卡不扩进去修。
