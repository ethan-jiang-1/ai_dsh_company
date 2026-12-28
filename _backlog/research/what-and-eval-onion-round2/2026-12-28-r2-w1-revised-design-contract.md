---
topic: R2-W1 修订设计合同（G4）：doc-budget 单向化、What 锁接线、BUG 毕业账本、notes:for 与 escape-ledger 修复
intent: 按 G2 理由考古与 G3 原型结果把 R2-W1 改写为可按片实施的设计合同：每片给出公开 Seam、失败路径、Schema/硬不变量、Out of Scope 与二元验收
---

# R2-W1 修订设计合同（G3/G4）

> 前置：[confidence gate 自查](2026-12-28-confidence-gate-and-falsifier-audit.md) G1–G3。
> 结论：原蓝图「取消 SLACK_FLOOR / 退役零收益门禁 / 放宽覆盖率棘轮」不能按字面执行；以下是修正后的 R2-W1 分片设计（**G4 草稿，尚未过 G5 盲审**）。

## W1-A · `doc-budget` 单向硬上限 + 聚合 WARN

- **Current → Desired**：当前 `bytes < ceil(cap*(1-0.2))` 判 FAIL，`docs/` 非 reference 且 `bytes > floor(cap*0.95)` 判 FAIL。改为只保留三个 FAIL：`bytes > cap`、受管文件缺失、单行 >350 字；空置/留白改成**聚合 WARN**（每轮一行，如 `N docs <5% headroom; M docs >20% slack`）。
- **失败路径 User Stories**：① 把 `docs/policy.md` 裁到 75% 不再 FAIL；② 内容超过 cap 仍 FAIL；③ 单行 350+ 字仍 FAIL；④ 受管文件缺失仍 FAIL；⑤ WARN 通道缺席时不得把警示吞成绿（fail-closed）。
- **Schema / 硬不变量**：`DOC_BYTE_BUDGETS` 数值本片不变；`SLACK_FLOOR` / `HEADROOM_FLOOR` 仅作 WARN 阈值；`GateContext.warn` 是可选回调。
- **预约定 Seam**：`doc-budget.run({root, budgets, ok, fail, warn})`（纯逻辑；抓规则回归、不证文档质量；毫秒级）。
- **Out of Scope**：不改任何 cap 数值；不新增门禁文件。
- **验收**：`pnpm test:checks tests/checks/gates-negative.test.ts` 与 `pnpm verify` 全绿；gates-negative 补「slack → WARN 不红」「超 cap 仍红」「单行墙仍红」三条；同步 `docs/AGENTS.md` 第 33 行的棘轮语义句。

## W1-B · Left-End What 锁进真模板 + W0A 文件接线

- **改动**：`_backlog/issues/README.md` 模板新增 `## What 契约` 必填节（Current → Desired / 失败路径 User Stories / Schema 与硬不变量 / 预约定 Seam + 1 行权衡 / Out of Scope）；`notes/proposed/AGENTS.md` 同步；`docs/policy.md` §P1 加一句；`docs/guides/dev-loop.md` 链到 `GLOSSARY.md` 与 `CODING_STANDARDS.md`；`_backlog/methods/requirements-elicitation.md` 第 39 行删掉与根 `GLOSSARY.md` 冲突的句子；`.agents/skills/close-out-definition/SKILL.md` 补 `CODING_STANDARDS.md` 指针。
- **失败路径**：① 新 issue 卡缺 `## What 契约` 在审查被点名（不设第 59 道机械门）；② `GLOSSARY.md` 不再被方法文档反驳。
- **Schema / 硬不变量**：不动字节预算上限；`docs/policy.md` 仅余 396 B 到 headroom 红线，改前先核字节。
- **预约定 Seam**：`pnpm verify` 的 docs gates（`md-links` / `bare-path` / `doc-budget` / `doc-taxonomy`）+ `pnpm test tests/repo/`。
- **Out of Scope**：不新增门禁文件；不做机械 gate 强制 What 字段。
- **验收**：`pnpm verify`、`pnpm test tests/repo/` 全绿；模板 grep 含 5 个字段。

## W1-C · BUG 毕业账本（替代「新修 BUG 必须标题带 BUG-nnn」的唯一通道）

- **Current**：`tests/repo/budget/bug-coverage.spec.ts` 只认测试标题含 `BUG-nnn` 的守卫；`guard-red-record` 要求同文件 `// 负例留证`。改为允许 tests/support/ 下未来新增的 bug-graduation.json 的显式记录作为等价承接。
- **Schema（草案）**：`{"schemaVersion":1,"entries":[{"bug":"BUG-1217","test":"tests/client/contract/attention-history.property.spec.ts","kind":"property|deep-seam|architecture","proof":"≤ 一句可判定的承接理由","redRecord":"// 负例留证 YYYY-MM-DD：… BUG-1217 …"}]}`
- **硬不变量**：每条 entry 的 `test` 必须存在且含该 `BUG-nnn` 锚点；`kind` 枚举封闭；`redRecord` 必填；同一 BUG 不得同时用标题守卫与 graduation（双通道 → 红）。
- **预约定 Seam**：`tools/lib/repo/bug-coverage.ts`（`coverageReport` 读 graduation）+ `checks/gates/guard-red-record.ts`；单测直接调函数、毫秒级。
- **失败路径**：① 1 条属性测试承接 10 个旧 BUG → 旧微测可删且账本仍算 covered；② graduation 指向不存在文件 → 红；③ 没写 redRecord → 红；④ 双通道 → 红。
- **Out of Scope**：本片不改 `checks/lib/coverage-baseline.json`（另片）；不删 `src/` 的 `BUG-nnn` 注释。
- **验收**：tests/repo/budget/ 下未来新增 bug-graduation.spec.ts 正负例 + `pnpm test tests/repo/` 全绿；现有 1,099 covered 不回退。

## W1-D · `notes:for` 排序 + `escape-ledger` FixBites 持久化

- **notes:for**：`probes/analyze/notes-audit-probe.ts` 档内按最近活跃（日期/mtime）降序再 `slice(0,12)`；失败路径：查 `src/host` 能看到最新 Note。
- **escape-ledger**：`tools/lib/repo/backlog-ledger.ts` 冷记录保留 `priorBugRefs`（或 `fixBite` 标记）进入 `escape-stats.json`，GC 后 `FixBites` 不归零。
- **预约定 Seam**：`probes/analyze/notes-audit-probe.ts` CLI（`pnpm notes:for src/host` 前 12 条）；`pnpm audit:escape --window-days 30` 的 `CIRCUIT_BREAKER` 表。
- **验收**：单测 + 实跑对照；`pnpm test tests/tools/ tests/repo/` 全绿。

## W1-E · 门禁净减（< 58）——待定，不写死

- G2 已证 `link-debt` 不可裸删（`md-links` 故意跳过证据路径）。候选净减需下一轮理由考古：例如 `ledger-participation` 只扫 gitignored live 数据（CI 恒 SKIP，可降为 probe）；或把 `link-debt` 的 moved 规则并入 `md-links` 并证等价。**未定，不得开工。**

## G4 状态

- W1-A / W1-B / W1-C / W1-D 的 Seam、失败路径、Schema/硬不变量、Out of Scope 已写出（草稿）。
- R2-W2–W5 的 G4、以及 `init_motion` 契约、`coverage-baseline` 域级地板、`dist-manual` 解耦设计尚未补；G5 独立双轴盲审未做。
