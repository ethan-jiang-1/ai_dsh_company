---
status: 已结
opened: 2026-12-13
---

# 治理：生成式测试台账行号耦合导致 40.7% 提交被迫同步（BUG-COVERAGE / CENSUS 尾税治理）

> 立卡：2026-12-13 ｜ 结案：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 c43579af-44bb-4781-b048-bb253f47cd0a）— blocker=0
>
> **结论/去向**：note — [关闭成本、CI 缓存与并行 Flake 治理 Note](../../../notes/implemented/process/2026-12-13-closing-cost-ci-cache-and-flake-governance.md)

**问题与期望结果：** 借鉴兄弟仓（`ai_dsh_bsimulation`）对高频改写元数据文件的排查方法，实测本仓近 300 次与全量提交的文件改动频次发现：本仓真正制造合并冲突与收尾同步税的并非覆盖率/静态审计 JSON 基线，而是受控生成文档 `tests/BUG-COVERAGE.generated.md` 与 `tests/CENSUS.generated.md`。其中 `tests/BUG-COVERAGE.generated.md` 因把精确代码行号写进受控 Markdown 并做全串强断言，导致近 300 次提交中 **40.7%（122 次）被迫同步修改**，并因 58 次落入代码路径之外拖累 CI `docs_only` 快速路径。期望结果：保留全部真实质量棘轮（具名守卫只升不降、新修 BUG 必有守卫、门禁/冒烟/探针封顶与零未分类），消除毫无判断价值的精确行号与高频瞬时计数同步税。

**当前情况：** 2026-12-13 `git log` 全历史（2,188 次提交）与近 300 次提交实测文件改写频次对比：

| 文件 | 全历史改写 | 近 300 次改写（占比） | 性质 |
|---|---|---|---|
| `tests/BUG-COVERAGE.generated.md` | **279** | **122 (40.7%)** | 生成式 BUG 覆盖台账（含 `:line` 行号） |
| `tests/CENSUS.generated.md` | **141** | **55 (18.3%)** | 生成式盘面计数台账（含 spec 文件数） |
| `checks/INDEX.generated.md` | 68 | 5 (1.7%) | 生成式检查脚本索引 |
| `_dist/安装手册.md` | 101 | 8 (2.7%) | 生成式安装手册 |
| `docs/reference/package-catalog.generated.md` | 19 | 11 (3.7%) | 生成式包清单 |
| `checks/lib/coverage-baseline.json` | 27 | 9 (3.0%) | 真实棘轮基线（按需升档） |
| `checks/lib/static-audit-baselines.json` | 8 | 8 (2.7%) | 真实棘轮基线 |
| `checks/lib/no-unknown-casts-baseline.json` | 5 | 5 (1.7%) | 真实棘轮基线 |

具体根因已核实：
1. **精确行号强绑定**：`tools/lib/repo/bug-coverage.ts`（L97）将每个 `BUG-nnn` 的行号录为 `${rel}:${line}` 并渲染进 `tests/BUG-COVERAGE.generated.md`，而 `tests/repo/budget/bug-coverage.spec.ts`（L13–17）做全字符串精确相等断言。只要在任意已有守卫上方增删哪怕 1 行无关代码或注释（如提交 `df238fd1` 仅修改 `tests/repo/budget/asset-lanes.spec.ts`，即造成 `asset-lanes.spec.ts:120→121`、`142→143`、`213→214` 飘红），就必须重跑 `pnpm exec tsx tools/repo/bug-coverage.ts --write` 并把无关 diff 带入提交。
2. **拖累 CI 判定与全测超时**：近 300 次提交中 `tests/BUG-COVERAGE.generated.md` 58 次、`tests/CENSUS.generated.md` 4 次触发了 `.github/workflows/ci.yml` 的非 `docs_only` 分支；此外 `tests/repo/budget/bug-coverage.spec.ts`（L12, L17）因 `fixedBugs(root)` 每次冷启 mdast 解析 669 张已修卡而需设 `120_000` ms 超时。
3. **与本仓已否决路线同病**：[否决集中式 Note 索引 Note](../../../notes/rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md) 早已引用上游教义指出生成式索引会成为「合并冲突磁铁且逼迫维护者每次同步」，本仓只在 `notes/` 消除了集中索引，却在 `tests/` 保留了会按行号抖动的生成物。
4. **真正的棘轮并不吵**：对比可见 `coverage-baseline.json`（近 300 次仅 9 次）与 `static-audit-baselines.json`（8 次）已通过合理策略保持低频变动，无需触碰任何真棘轮。

**未决问题：**
1. **`tests/BUG-COVERAGE.generated.md` 处置选型**：
   - **方案 A（去行号保文件）**：保留 `tests/BUG-COVERAGE.generated.md` 供人读，但在 `tools/lib/repo/bug-coverage.ts` 中去掉 `:line`（仅保留去重排序后的守卫文件路径），同步频次可从 40.7% 压至仅「新增/删除 BUG 守卫文件映射」时变化；
   - **方案 B（退役受控生成物，保留 CLI + 棘轮单测）**：退役 `tests/BUG-COVERAGE.generated.md` 随提交跟踪（改为按需 CLI 报表），`tests/repo/budget/bug-coverage.spec.ts` 保留全部实质断言（`covered >= baseline`、新修 BUG 必有守卫、反查表一致性）。
2. **`tests/CENSUS.generated.md` 是否同口径收窄或退役**：`tests/repo/budget/test-census.spec.ts` 真正有门禁价值的是 `MAX_GATES` / `MAX_SMOKES` / `MAX_PROBES` 硬顶、探针双向对齐、以及 `未分类 === 0`，而仅因新增 1 份 `.spec.ts` 就逼改 `CENSUS.generated.md` 的同步（近 300 次 55 次）同样属过程噪声；需定夺是移除易变计数字段、还是退役文件仅保留 `test-census.spec.ts` 棘轮断言。
3. **引用清理与预算联动**：如采用方案 B，需核对 `docs/`、`tests/README.md`、`tools/lib/core/asset-lanes.ts`、`checks/gates/nav-count-claims.ts` 等活指针与 `bug-coverage.spec.ts` 的 669 卡全量 mdast 解析耗时优化。

**下一步：** 合入方案 A（去 `:line` 与去易变 spec/消费者精确计数），并随 S4/S5 推送收口。

## 验收标准

- `pnpm exec tsx tools/repo/bug-coverage.ts --write` 生成的 [BUG-COVERAGE.generated.md](../../../tests/BUG-COVERAGE.generated.md) 不再输出 `:line` 行号（仅保留去重排序后的守卫文件路径），且 `tests/repo/budget/bug-coverage.spec.ts` 全量棘轮（已修覆盖数只升不降、新缺陷必有守卫、`byGuard` 反查）全绿；
- `pnpm exec tsx tools/repo/test-census.ts --write` 生成的 [CENSUS.generated.md](../../../tests/CENSUS.generated.md) 去掉易变 `keyless spec 文件` / `门禁自测（tests/checks）` 行并将精确消费者计数归一为存活态（`有` / `0（无消费者）`），同时 `tests/repo/budget/test-census.spec.ts` 继续强锁 `MAX_GATES = 72` / `MAX_SMOKES = 20` / `MAX_PROBES = 6` / `未分类 === 0` / `noConsumer === 0`；
- `pnpm exec vitest run tests/tools/bug-coverage-fixed-bugs.spec.ts tests/repo/budget/bug-coverage.spec.ts tests/repo/budget/test-census.spec.ts` 验证增删注释行号位移与长头部均不造成生成物抖动。

## 落地证据

- Slice 3 已落地：[bug-coverage.ts](../../../tools/lib/repo/bug-coverage.ts)（去 `:line` + `readBugHead` 前 2KB 头扫描）、[test-census.ts](../../../tools/lib/repo/test-census.ts)（去易变行数与消费者精确计数）、[checks/AGENTS.md](../../../checks/AGENTS.md)、[BUG-COVERAGE.generated.md](../../../tests/BUG-COVERAGE.generated.md)、[CENSUS.generated.md](../../../tests/CENSUS.generated.md)；
- 测试资产：[bug-coverage-fixed-bugs.spec.ts](../../../tests/tools/bug-coverage-fixed-bugs.spec.ts)（行号位移零 diff 与 >2KB 头部回落）、[test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts)（`noConsumer === 0` 与 `有`/`0（无消费者）` 渲染）；
- 本机实证：`pnpm exec tsx tools/repo/bug-coverage.ts --write` 与 `pnpm exec tsx tools/repo/test-census.ts --write` 后，`bug-coverage.ts` scoped coverage 100%/95%、`test-census.ts` 100%/97.05%，`pnpm typecheck && pnpm lint && pnpm dup && pnpm verify` 全绿；提交 `e5278dc7` 随 S4 通过 `pre-push` 推送远端，且 S4 改动测试后两份 `.generated.md` 均零额外改写。

## 范围与排除项

- **纳入**：`tools/lib/repo/{bug-coverage,test-census}.ts`、`tools/repo/{bug-coverage,test-census}.ts`、`tests/repo/budget/{bug-coverage,test-census}.spec.ts`、`tests/BUG-COVERAGE.generated.md`、`tests/CENSUS.generated.md` 及指向它们的规则/文档指针。
- **排除**：**绝不放松** `tests/support/bug-coverage-baseline.json` 覆盖数下限、`newBugSince` 新缺陷必有守卫要求、`MAX_GATES = 72` / `MAX_SMOKES = 20` / `MAX_PROBES = 6` 硬顶与 `未分类 === 0` 断言；不触碰 `coverage-baseline.json`、`static-audit-baselines.json`、`no-unknown-casts-baseline.json` 与 `vendor/dsh/`。

## 已知与未决

- 历史 ADR 与否决边界核对（已实跑 `pnpm notes:for tests/repo/budget/bug-coverage.spec.ts` 并核对 `notes/rejected/`）：
  - [否决集中式 Note 索引 Note](../../../notes/rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md)（明确点名生成式索引会成为合并冲突磁铁与同步税）；
  - [测试资产自校正系统 Note](../../../notes/implemented/testing/2026-11-13-test-asset-loop.md)（确立盘子清点与棘轮初衷）；
  - [质量门禁债务天花板 Note](../../../notes/implemented/process/2026-12-09-quality-gate-debt-ceiling-and-fingerprint.md)（增加 `byGuard` 反查字段，明确注解「只做账，不阻塞」——说明受控生成物自身并非硬阻断原因，核心诉求在于断言与报表数据）。
- 需同步核查哪些门禁/测试强绑定了这两份 `.generated.md` 文件的存在（`tools/lib/core/asset-lanes.ts`、`tests/repo/docs/`、文档导航引用等）。

## 方案与取舍

- **去行号（方案 A）** 改动极小、保留 GitHub 仓库内直接浏览 `BUG-nnn -> spec` 映射的便利，仅消除随文件内部行偏移抖动的 90%+ 误同步；
- **退役受控文件（方案 B）** 从根本上消除所有与代码同步提交的派生报表文件（对齐 `notes/rejected/` 零生成式索引立场），维护者想看反查表可随时运行 `pnpm exec tsx tools/repo/bug-coverage.ts`，真正不可放过的棘轮全部留在 `bug-coverage.spec.ts` 与 `test-census.spec.ts` 中。

## 事实与读者

- 事实（本轮实测）：近 300 次与全量 git 提交历史改写频次统计、`df238fd1` diff 行号漂移实证、`tools/lib/repo/bug-coverage.ts` 与 `tests/repo/budget/{bug-coverage,test-census}.spec.ts` 源码核对。
- 唯一入口：本卡（生成式测试台账行号/计数耦合尾税）。
- 读载体 / 写载体：读 = `git log`、`tools/lib/repo/{bug-coverage,test-census}.ts`、`tests/repo/budget/{bug-coverage,test-census}.spec.ts`；写 = 本轮无代码写入。
- 环境坏法：派生台账记录了过细粒度的源码行号或瞬时计数，与仓库全串相等 spec 绑定，使无关修改被迫改写派生文件并引发多分支并行冲突。

## 关闭条件

- 确定 `BUG-COVERAGE.generated.md` 与 `CENSUS.generated.md` 采用方案 A（去行号/去计数）还是方案 B（退役受控生成物）；
- 决定做 → 写明可执行 `## 验收标准` 与 `去向` 并翻 `待落地`；决定不做 → 写清保留全部生成物的理由并归档。

## 抽象度

- 换公司要改吗？→ 不会：测试资产台账生成与产品内容无关。
- 换产品类型要改吗？→ 不会：同上。
- 换做法要改吗？→ 会：依赖 `tests/` 内 `BUG-nnn` 标题命名约定与资产注册表。
- 只有机制本身变才改吗？→ 是。
- 第二消费者：同一批受控 `.generated.md` 清单还含 `checks/INDEX.generated.md` 与 `docs/reference/package-catalog.generated.md`（但后两者近 300 次仅变更 5 / 11 次，当前仅保留观测不急于同改）。
- 搬家成本：低——仅调整生成器、budget spec 与少数规则引用。
