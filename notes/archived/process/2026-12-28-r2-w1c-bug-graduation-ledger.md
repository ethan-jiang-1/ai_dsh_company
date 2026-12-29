# Agent Note: BUG 毕业账本——深 Seam / 属性测试承接旧 BUG-nnn 的机械等价通道

Status: implemented
Archived: 2026-12-29

> Owns: `tools/lib/repo/bug-coverage.ts#readGraduation`
> Pin: `tests/checks/bug-graduation-guard.test.ts`
> Supersedes: 无

## 问题

`tests/repo/budget/bug-coverage.spec.ts` 只认测试标题里含 `BUG-nnn` 的守卫，`guard-red-record` 也只数标题声称的守卫；一条属性/深 Seam 测试承接 10 个旧 BUG 时，只能把 10 个编号硬塞进标题或补 10 条浅测（`Replace, don't layer` 被物理阻挡）。基线还停在 `covered: 76 / total: 181`，与实测 `covered 1099 / total 1204` 严重脱节。

## 决定

1. 新增 `checks/lib/bug-graduation.json`（`{schemaVersion:1, entries:[{bug, test, testTitle, kind, proof}]}`）作为毕业账本。
2. `tools/lib/repo/bug-coverage.ts` 新增 `readGraduation` / `testTitleIndex` / `validateGraduation` / `redRecordPattern`（单一读家与单一谓词）；`coverageReport` 只用 `validateGraduation(root).valid` 的 entry 并入 `covered`（`guards` 合并 test 路径）；`renderCoverage` 口径句更新。
3. `checks/gates/guard-red-record.ts` 读账本并对每条按机械判据校验：`test` 是 `tests/` 下真实测试文件、`testTitle` 与文件内 `it/test/describe` 标题逐字相等、同文件含同款 `// 负例留证 YYYY-MM-DD：… BUG-nnn …`、BUG 能解析到已修卡/ledger、`kind ∈ {property, deep-seam, architecture}`、`proof` 非空、双通道（标题守卫 + graduation）→ 红。`claims` 计数改为标题守卫 ∪ 有效 graduation（graduation-only 不因 `claims===0` 误红）。
4. `tests/support/bug-coverage-baseline.json` 的 `covered` 基线同 diff 改为实测值（`1099`），`total` 改 `1204`，`reason` 文案同步；`tests/BUG-COVERAGE.generated.md` 用 `--write` 刷新；`tests/failure-classes.md` 与 `.agents/skills/test-asset-definition/SKILL.md` 的旧表述同步。
5. 账本住 `checks/lib/` 而非原拟 `tests/support/`：`face-boundaries` 禁止非 tests 源引用 `tests/support/` 字面量。

## 备选方案

- **只放宽 bug-coverage 的标题正则（允许标题内多编号/任意锚点）**：仍要求每条 BUG 在标题里出现，深 Seam 属性测试无法用 1 条承接 10 个旧 BUG。
- **把账本放 `tests/support/`**：`face-boundaries` 的「test-only 只许 tests/** 引用」会红（非 tests 源不得含该路径字面量）。
- **让 `coverageReport` 自己读并校验 graduation**：单一机械 owner 会分散在两处；改为 `guard-red-record` 负责校验并红，`coverageReport` 只读同一读家。

## 后果

- **买到**：一条深 Seam/属性测试 + 一条 graduation 记录即可承接旧 BUG 而不丢可追溯锚点；`covered` 基线追平实测；guard 的 `claims` 不再漏 graduation-only。
- **付出**：新增一份 `checks/lib/bug-graduation.json` 数据资产；`coverageReport` 全量仍慢（>30s），不称毫秒级；账本条目仍需 `testTitle` 精确维护。
- **未覆盖**：不改 `checks/lib/coverage-baseline.json`（W1-G）；不删 `src/` 的 `BUG-nnn` 注释；本批未迁移任何存量 BUG 到 graduation（entries 为空）。

## 验证

- `tests/repo/budget/bug-graduation.spec.ts`：graduation 正向覆盖、`readGraduation` 缺文件/非法 JSON、`testTitleIndex`。
- `tests/checks/bug-graduation-guard.test.ts`：graduation-only 正向 guard 绿；缺负例留证 / 错 testTitle / 双通道 / 非法 kind / 空 proof 红。
- `tests/checks/gate-mutation.test.ts`：删 graduation kind 校验 → 非法 kind 夹具漏过。
- 真树红→绿：临时在 `checks/lib/bug-graduation.json` 加一条 testTitle 不存在的 entry（BUG-007）→ `pnpm verify --only guard-red-record` FAIL `bug-graduation.json：BUG-007 testTitle 不存在于 tests/client/ux/company-hq.spec.ts`；还原 → PASS（见 `checks/gates/guard-red-record.ts` 头注 2026-12-28 负例留证）。
- `tests/repo/budget/bug-coverage.spec.ts`：`tests/BUG-COVERAGE.generated.md` 与盘面一致、baseline 不回退。

相关：W1-D [notes:for 排序](2026-12-28-r2-w1d-notes-for-recency.md) · [FixBites 持久化](2026-12-28-r2-w1d-fixbites-persistence.md)。
