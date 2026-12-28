---
topic: R2-W1 修订设计合同 rev2（G4）：doc-budget 只删 SLACK_FLOOR、What 锁接线、BUG 毕业账本、notes:for 与 escape-ledger 修复
intent: 按 G2/G3 与 G5 双轴盲审（Spec BLOCKER=4 / Standards BLOCKER=5）修订 R2-W1：显式范围决定、保留 HEADROOM_FLOOR、机械可判毕业账本、补全 G3/G4 与 gate-change-definition 完成面
---

# R2-W1 修订设计合同 rev2（G4）

> 前置：[confidence gate 自查](2026-12-28-confidence-gate-and-falsifier-audit.md) G1–G3 + G5 首轮盲审发现（§9）。
> rev2 已逐条响应 G5 双轴 BLOCKER；**待重跑 G5 复审**。

## 0. 范围决定（回应 G5 Spec #1）

R2-W1 本批只含 W1-A / W1-B / W1-C / W1-D 四片。原蓝图 R2-W1 中另外 4 项**显式拆出**（不列入本批验收，不再自称已完成）：

| 拆出项 | 去向 | 理由 |
|---|---|---|
| `_dist/安装手册.md` 与本地 `.tgz` sha256 / 墙钟日期解耦 | W1-F（待设计） | 需改 `install-manual.ts` 模板、`dist-manual.ts`、`readiness.ts` 三处；G2 已证 sha 是收件人唯一字节凭证，不能裸删 |
| `coverage-baseline` 域/公开 Seam 级地板 | W1-G（待设计） | 395 键逐文件地板有防回归收益；改域级需新判据与防绕过 |
| 门禁总数 `< 58` | W1-H（待设计） | G2 已证 `link-debt` 不可裸删；净减候选（`ledger-participation` 等）需单独理由考古 |
| 漂移 Note 清扫（净 −30%） | W1-I（待设计） | 需内容判断（哪些 Note 已死），不是机械操作 |

**因此 R2-W1 本批验收不含 `gate count < 58` 与 Note 净 −30%。** 蓝图的 R2-W1 验收随之改口径（见 §G4 状态）。

## W1-A · `doc-budget` 只删 `SLACK_FLOOR`（保留 `HEADROOM_FLOOR` FAIL）

- **Current → Desired**：只删 `bytes < ceil(cap*(1-0.2))` 这条 FAIL（`SLACK_FLOOR` 不再判红）；**保留** `HEADROOM_FLOOR`（docs 非 reference `bytes > floor(cap*0.95)` 仍 FAIL——G2 已确认其收益「DSH 目标内留 5% headroom，顶格=饱和信号」）。`DOC_BYTE_BUDGETS` 循环的其余 FAIL（缺文件、超 cap、单行墙）与 skills / active-index 的 FAIL 全部不变。
- **失败路径 User Stories**：① 把 `docs/policy.md` 裁到 75% 不再 FAIL；② 内容超 cap 仍 FAIL；③ 单行 350+ 字仍 FAIL；④ 受管文件缺失仍 FAIL；⑤ docs 超 95% cap 仍 FAIL；⑥ `.agents/skills` 超 `SKILL_BYTE_CAP`、active index 超 `ACTIVE_INDEX_BYTE_CAP` 仍 FAIL；⑦ 空集仍 fail-closed。
- **Schema / 硬不变量**：`DOC_BYTE_BUDGETS` 数值本片不变；`HEADROOM_FLOOR` 仍为 FAIL 阈值；`SLACK_FLOOR` 导出常量移除。
- **预约定公开 Seam**：`doc-budget.run({root, budgets, ok, fail})`（纯逻辑；抓规则回归、不证文档质量；毫秒级）。权衡：抓不到「cap 长期悬空」——接受该信号退场（G2 已论证）。
- **Out of Scope**：不改 cap 数值；**不做 39 份紧绷文档的「放宽留白」**（拆到 W1-A2 待设计，需 cap 提额论证）；不新增门禁。
- **验收**（按 `gate-change-definition` 完成面）：
  - `pnpm verify && pnpm test:checks && pnpm test tests/repo/` 全绿；
  - `tests/checks/gates-negative.test.ts` 的 `反向棘轮空置 >20% → 红` 改为「不再红」，补「超 cap 仍红」「单行墙仍红」「docs >95% 仍红」「缺文件仍红」；
  - 真树造红→还原→绿（记录精确输出）；`doc-budget.ts` 头注同步；同 diff 加 `notes/implemented/` Note（`Owns`/`Pin` 齐全）；并行双轴盲审 `BLOCKER=0`。

## W1-B · Left-End What 锁进真模板 + W0A 文件接线

- **改动**：`_backlog/issues/README.md` 模板新增 `## What 契约` 必填节（Current → Desired / 失败路径 User Stories / Schema 与硬不变量 / 预约定公开 Seam + 1 行权衡 / Out of Scope）；`notes/README.md` §正文骨架（唯一家，`notes/proposed/AGENTS.md` 指向它）同步；`docs/policy.md` §P1 加一句（**不得链 `_backlog/`**）；`docs/guides/dev-loop.md` 链到 `GLOSSARY.md` 与 `CODING_STANDARDS.md`；`_backlog/methods/requirements-elicitation.md` 第 39 行删掉与根 `GLOSSARY.md` 冲突的句子；`.agents/skills/close-out-definition/SKILL.md` 补 `CODING_STANDARDS.md` 指针。
- **失败路径**：① 新 issue 卡缺 `## What 契约` 在 review 可被点名（不做机械门）；② `GLOSSARY.md` 不再被方法文档反驳；③ `docs/policy.md` 不出现 `_backlog/` 链接（`doc-taxonomy` 门）。
- **Schema / 硬不变量**：不动字节预算上限；`docs/policy.md` 仅余 396 B 到 headroom 红线、`docs/AGENTS.md` 仅余 61 B → 改前核字节，必要时先压同文件或等 W1-A 落地后再改；`notes/README.md` 是 Note 骨架唯一家。
- **预约定公开 Seam**：`pnpm verify` 的 docs gates（`md-links` / `bare-path` / `doc-budget` / `doc-taxonomy`）+ `pnpm test tests/repo/`。
- **Out of Scope**：不新增门禁文件；不做机械 gate 强制 What 字段。
- **验收**：`pnpm verify`、`pnpm test tests/repo/` 全绿；模板含 5 个字段；policy §P1 句在场；requirements-elicitation 第 39 行矛盾句已删；dev-loop 含两处链接；close-out skill 含 `CODING_STANDARDS.md` 指针；同 diff Note；双轴盲审 `BLOCKER=0`。

## W1-C · BUG 毕业账本（机械可判的等价承接）

- **Current**：`tests/repo/budget/bug-coverage.spec.ts` 只认测试标题含 `BUG-nnn` 的守卫（`bugGuards`，`tools/lib/repo/bug-coverage.ts:207-240`）；`guard-red-record` 要求同文件 `// 负例留证`。改为允许 tests/support/ 下 `bug-graduation.json` 的显式记录作为等价承接。
- **Schema（rev2）**：
  ```
  {"schemaVersion":1,"entries":[{"bug":"BUG-1217","test":"tests/client/contract/attention-parity.property.spec.ts","testTitle":"<该文件内 it/test/describe 的精确标题>","kind":"property|deep-seam|architecture","proof":"≤ 一句可判定的承接理由"}]}
  ```
  （`redRecord` 字段取消——红配方继续由文件内 `// 负例留证 YYYY-MM-DD：… BUG-nnn …` 提供。）
- **机械判据（全部必须同时成立）**：
  1. `test` 是 `tests/` 下真实存在的测试文件；`testTitle` 与该文件某个 `it/test/describe` 标题逐字相等（复用 `bugGuards` 的括号配平解析器抽 title 列表）。
  2. 该文件含匹配 `guard-red-record` 同款正则的 `// 负例留证 YYYY-MM-DD：…BUG-nnn…`（`checks/gates/guard-red-record.ts:51-57`）。
  3. `bug` 能解析到已修卡或 ledger（同 guard-red-record 的悬空检查）。
  4. `kind` ∈ 封闭枚举；`proof` 非空；同一 BUG 不得同时出现在标题守卫与 graduation（双通道 → 红）。
- **单一机械覆盖谓词**：`covered(bug) := bugGuards 标题命中 OR 通过上述全部判据的 graduation entry`；`coverageReport` 输出新增 `graduation` 来源，`byGuard` 归并同一 test 文件；`renderCoverage` 口径句更新。同步更新 `tests/failure-classes.md:54` 与 `.agents/skills/test-asset-definition/SKILL.md:22` 里「标题带 BUG-nnn」的旧表述。
- **失败路径**：① 1 条属性测试 + 1 条 graduation 记录承接 10 个旧 BUG → 旧微测可删且 covered 不回退；② graduation 指向不存在文件 → 红；③ 文件无负例留证 → 红；④ 悬空 BUG → 红；⑤ 双通道 → 红。
- **预约定公开 Seam**：`tools/lib/repo/bug-coverage.ts`（`coverageReport`）+ `checks/gates/guard-red-record.ts`；单测直接调函数。**注意** `coverageReport` 全量运行很慢（`tests/repo/budget/bug-coverage.spec.ts:12` 记 >30s），不称毫秒级。
- **Out of Scope**：不改 `checks/lib/coverage-baseline.json`；不删 `src/` 的 `BUG-nnn` 注释；不改 `tests/support/bug-coverage-baseline.json` 的 covered 基线除非同 diff 一并上调。
- **验收**：新增 tests/repo/budget/ 下的 bug-graduation.spec.ts（正负例）；`tests/support/bug-coverage-baseline.json` 的 `covered` 基线同 diff 上调（现 76 → 实际 1,099 或含 graduation 后的值），并 `pnpm exec tsx tools/repo/bug-coverage.ts --write` 刷新 `tests/BUG-COVERAGE.generated.md`；`pnpm test tests/repo/` 全绿；按 `gate-change-definition` 补真树红→绿、双轴盲审、Note。

## W1-D · `notes:for` 排序 + `escape-ledger` FixBites 持久化（rev2）

- **notes:for**：`probes/analyze/notes-audit-probe.ts` 档内按「最近活跃」降序（复用现有 `gitCommitTime`（`probes/analyze/notes-audit-probe.ts:102`）取最近 commit 时间，**不用 mtime**；同时间按 file 名升序 tie-break），再 `slice(0,12)`；`--json` 也按同一排序（保持全量）。
  - 失败路径：`pnpm notes:for src/host` 前 12 条包含最新 Note。实测：当前 17 篇只显示前 12 篇，**2026-12-27 的 Note 被隐藏**。
- **escape-ledger**：`tools/lib/repo/backlog-ledger.ts` 的 cold 记录从 `escape-stats.json` 保留 `priorBugRefs`（或 `fixBite` 标记）；`tools/lib/repo/escape-ledger.ts` 的 `isFixBite` 继续用 `priorBugRefs.length>0`。实测：L0 42 张卡有 priorBugRefs；1,146 条 cold 记录 0 条有。
- **Schema / 硬不变量**：`escape-stats.json` 的日桶结构变化须兼容 `backlog-liveness` 的 `backlogEscapeStatsProblems`；无 priorBugRefs 的旧数据不假绿。
- **预约定公开 Seam**：`pnpm notes:for src/host` CLI；`pnpm audit:escape --window-days 30` 的 `CIRCUIT_BREAKER` 表（FixBites 列）。
- **Out of Scope**：不改 `notes:for` 的 tier 语义；不做 Note 清扫。
- **验收**：单测（排序、tie-break、JSON 同序）；`pnpm test tests/tools/ tests/repo/` 全绿；`pnpm notes:for src/host` 首条最新；GC 模拟后 FixBites 仍可读；同 diff Note；双轴盲审 `BLOCKER=0`。

## G4 状态

- W1-A/B/C/D 的公开 Seam、失败路径、Schema/硬不变量、Out of Scope 已补齐（rev2）。
- W1-E..I 已显式拆出待设计（见 §0）。
- G5 复核：首轮 Spec BLOCKER=4 / Standards BLOCKER=5；rev2 修复后需**重跑**双轴盲审。
