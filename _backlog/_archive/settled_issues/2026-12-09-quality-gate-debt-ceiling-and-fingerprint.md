---
status: 已结
opened: 2026-12-09
---

# 推敲：质量门禁债务天花板与入口指纹加固（FAQ 32 借鉴 · A1–A4）

> 立卡：2026-12-09 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审）— 两轮 CHANGES REQUESTED（4 Blocker / 4 Major → 2 Blocker / 2 Major）逐条修复并实跑反证；第三轮复核请求未返回，残余风险写入 Note
>
> **结论/去向**：note — [2026-12-09-quality-gate-debt-ceiling-and-fingerprint.md](../../../notes/implemented/process/2026-12-09-quality-gate-debt-ceiling-and-fingerprint.md)（决定的单一表述 = 「债务上限只降不升 + 配置/账本指纹」成为本仓债务治理的机械面）

**问题与期望结果：** 外部专题 FAQ 32 的四组判据（十类判定面、绕过经济学、抑制账本、准入与退役）对本仓做了一次逐条体检：机制水位已到或超过 DSH 原生，但存在一条主线缺口——**债务天花板钉在 JSON/配置里时可被一次改数静默上调**。实测：把 [static-audit-baselines.json](../../../checks/lib/static-audit-baselines.json) 里 `packages/company-pack/src/client/index.ts` 的 `srcAsUnknownAs` 从 2 改成 7，`pnpm exec tsx checks/audit/company-static-audit.ts --strict` 仍 exit 0；[.oxlintrc.json](../../.oxlintrc.json) 把 `typescript/no-explicit-any` 由 `error` 改 `off` 无任何门禁或 spec 会红。期望：把这四类"可静默上调"的口子变成**上升必红、下降无摩擦**的机械棘轮，并顺手补掉四处已实测的小漏，全程**不新增结构门禁、不改 `vendor/dsh/` 一字节**。
**当前情况：** 结论与证据来自已定性研究题 [质量门禁的证明力与绕过经济学](../research/quality-gate-decay-and-bypass-economics/README.md)，材料 = [FAQ 32 借鉴审计](../research/quality-gate-decay-and-bypass-economics/2026-12-09-dsh-faq32-borrow-audit.md)（含 §2 三张底数表、§4 四条缺口、§9 复算命令）。本轮实测底数：72 门 / 137 检查 / `pnpm verify` 11.5s；346 spec / 3608 例 / `pnpm test` 42s（落地后实测）；`typecheck` 7.1s、`lint` 18.7s；抑制指令 22 处；事故→具名守卫 84.0%（550/655）；债务面 = static-audit 各 metric 上限（`srcAsUnknownAs` 82/39、`testAsNever` 592/98 等）+ unknown-cast 234 处/94 文件 + 覆盖率地板 302 文件/4 豁免 + `EXPECTED_SKIPS` 3 条 + `.mjs` 闭集 5 项。FAQ 侧的 1,732 处抑制、82 个 `verify-*`、`skipped == failed` 已在钉住的 rc.5 树上复算，与本仓无冲突。
**已决边界：** ① 只做研究题 §7 的 A1–A4；A5（diff 级抑制审计）**不纳入**，仅登记触发条件（抑制指令 > 40 或出现一次「新增抑制掩盖回归」事故）。② 不新增 `checks/gates/` 文件、不动 `MAX_GATES = 72`；改动只落在既有门禁、`tests/repo/budget/`、生成器与文档。③ 天花板常量取落地当刻实测值、只降不升，**不**顺手上调任何基线去"先过再说"。④ 不借 DSH 的 19 modes / 逐文件 100% 覆盖率 / `report→block` 分级（理由见研究题 §5）。⑤ `vendor/dsh/` 零字节改动（[policy §P0](../../../docs/policy.md)）。
**下一步：** 用户已于 2026-12-09 点名落地（「继续推进落地，不要停下来」）；A1–A4 已落树并通过两轮独立盲审修复，本卡已结归档，次序 A2（小时级补漏）→ A1（主线 spec）→ A3（门禁留证机械面）→ A4（审计反查表），每片独立可验、独立提交；全部落地后按 [policy §P5](../../../docs/policy.md) 拉起无历史上下文的只读子代理盲审，Note 与本卡同 diff 收口。

## 范围与排除项

### 纳入本卡

1. **A2 · 四处已实测小漏（先做）**
   - [md-utf8.ts](../../../checks/gates/md-utf8.ts)：walk 全仓 md 后逐份检查，无 `mdFiles.length === 0` 断言——语料为空时以 `×0` 静默全绿。
   - [client-halves.ts](../../../checks/gates/client-halves.ts)：按 `packages/*/package.json` 枚举，无零包守卫。
   - [ledger-participation.ts](../../../checks/gates/ledger-participation.ts)：台账缺席时调 `ok('… 跳过 …')`，把"没对象"印成 PASS，绕过 [run-gates.ts](../../../checks/run-gates.ts) 的 SKIP 通道与 `EXPECTED_SKIPS` 白名单。
   - [skip-budget.spec.ts](../../../tests/repo/budget/skip-budget.spec.ts)：词表只有 `describe|it|test.skipIf|skip`，`it.todo` 不纳管（现存 1 处，在 `tests/tools/refactor-drift.spec.ts`）。
2. **A1 · 债务天花板 spec（主线）**：在 `tests/repo/budget/` 新增一个"债务天花板 + 入口指纹"spec（不新增门禁模块），三件事：
   - JSON 账本聚合量 `当前 ≤ 常量`（static-audit 各 metric 总和、unknown-cast 总数、覆盖率豁免条数、`EXPECTED_SKIPS` 条数、`.mjs` 闭集条数）；下降不要求改 spec，上升必须改常量并写日期与理由；
   - [.oxlintrc.json](../../.oxlintrc.json) 规范化后取 SHA-256 钉死（剥注释、筛 `off`、严重度归一 0/1/2、键排序），并钉每个 override 的规则数；
   - 抑制格式：`disable` 必须带具体规则名 + `-- <≥10 字符理由>`，禁文件级裸禁用，四族计数各设上限；**不做 diff 级审计**（pre-push 无稳定 base ref，历史缺陷 `BUG-158`/`BUG-161` 已证）。
3. **A3 · 门禁留证机械面**：把"每门禁模块里必须有一行 `负例留证 YYYY-MM-DD：…`"并入**既有** [gate-wiring.ts](../../../checks/gates/gate-wiring.ts)（它已拥有接线 + 封顶两件事），并为当前缺该行的 4 门（`doc-taxonomy` / `fix-evidence` / `snapshot-index` / `tracked-token`）补真实红配方。
4. **A4 · 守卫→事故反查（审计，不进门禁）**：在 [bug-coverage.ts](../../tools/lib/repo/bug-coverage.ts) 的生成物里加"守卫资产 → BUG 数"反查表；在 [escape-rate-audit.ts](../../../checks/audit/escape-rate-audit.ts) 的窗口报表里加"本窗口零拦截的资产（候选退役/合并）"。只作证据，不作阻塞。

### 明确排除项

- **A5 diff 级抑制审计**：触发条件到场前不做（见 §已知与未决）。
- **不新增 `checks/gates/` 文件**：`MAX_GATES = 72` 不变；新规则只并入既有 owner 门禁或 `tests/repo/budget/`。
- **不改规则本身、只钉指纹**：`.oxlintrc.json` 的 103 条规则内容不在本卡调整；指纹只负责让"改动要显形"。
- **不动基线数值**：没有正当理由不上调任何基线；覆盖率地板只延续不降格。
- **`vendor/dsh/` 零改动**：门禁与反证都不得触碰或绕过 `vendor-pin`/`vendor-clean`/`vendor-charter`。

## 验收标准

> 判据 = 每条都可机械复跑；"只降不升"的正反两向都要跑（上升红、下降绿）。

- **A2-1（零语料）**：对 `md-utf8` 与 `client-halves` 各补一条 `tests/checks/` 负例——用临时空根目录调用门禁，必须报"语料为空/不在盘上"而**不崩、不绿**；`pnpm test:checks` 全绿，且删掉该守卫后同一负例红（变异反证）。
- **A2-2（跳过改道）**：`ledger-participation` 无台账时输出 `SKIP` 行；`pnpm verify` 汇总出现「1 门无对象（ledger-participation）」且 exit 0；`EXPECTED_SKIPS` 同步登记；台账存在时仍按原判据跑并输出分母。
- **A2-3（todo 纳管）**：`skip-budget` 词表纳入 `it.todo`；在任一 spec 临时新增一条 `it.todo('probe')` → `pnpm test tests/repo/budget/skip-budget.spec.ts` 红；还原 → 绿；现存那一条 todo 要么改成真测试、要么登记到白名单并写"预期 N 例"。
- **A1-1（上升必红）**：把任一 JSON 基线值 +5 → `pnpm test tests/repo/budget/` 红并点名账本/文件；还原 → 绿。
- **A1-2（下降无摩擦）**：把任一基线值下调 → 同一 spec 绿（不要求同步改常量），并在输出里显示 slack。
- **A1-3（规则集指纹）**：把 `.oxlintrc.json` 任一 `error` 规则改 `off` → 指纹断言红；新增一规则 → 红；恢复 → 绿；`pnpm lint` 本身保持 0 warnings / 0 errors。
- **A1-4（抑制格式）**：临时写一条文件级 `/* oxlint-disable */` 或一条无 `-- 理由` 的 `disable-next-line` → spec 红并点名文件:行；还原 → 绿。
- **A3（留证机械门）**：删掉任一门的 `负例留证 YYYY-MM-DD` 行 → `pnpm verify --only gate-wiring` 红并点名该文件；4 门补齐后 `pnpm verify` 全绿。
- **A4（反查表）**：生成物包含反查表且与 `pnpm exec tsx tools/repo/bug-coverage.ts --write` 逐字一致；用一张已知卡（如 `BUG-340`）抽查"守卫→事故"命中；`escape-rate-audit` 报表新增段落在空窗口时输出 0 而不是崩。
- **通用**：`pnpm verify && pnpm test && pnpm test:checks` 全绿；`pnpm typecheck`、`pnpm lint` 零错；`pnpm verify` 的 `vendor-clean`/`vendor-pin` 绿（零改 `vendor/dsh/`）；新增 spec 后按 [checks/AGENTS.md](../../../checks/AGENTS.md) 跑 `pnpm exec tsx tools/repo/test-census.ts --write` 同步 [CENSUS.generated.md](../../../tests/CENSUS.generated.md)；同 diff 落 `notes/implemented/process/` Note + 独立只读盲审记录（`审查：agent（独立盲审）— …`）。

## 已知与未决

- **Note 命名**：落地时按内容定名，落点目录 = `notes/implemented/process/`（本卡不预写未来路径，防 `bare-path` 假指针）。
- **A1 常量初值**：取落地当刻实测（static-audit 各 metric 总和、unknown-cast 234、抑制 8/4/9/3、`EXPECTED_SKIPS` 2、`.mjs` 5、lint 5 overrides/103 rules）；写进 spec 注释并注明实测日期。
- **A4 形状**：反查表放 `tests/BUG-COVERAGE.generated.md` 的新段落，还是放 `escape-rate-audit` 的文本报表，按生成器现有结构取舍（两者都可，不新增文件）。
- **A5 触发条件**：抑制指令 > 40 处，**或**出现一次"新增抑制掩盖回归"的事故；到场时新开卡引用本卡，不在此处续做。
- **不采纳的选择**：把天花板做成新门禁（撞 72 封顶且它判的是配置/账本不是仓库结构）；做 diff 级审计（pre-push 无稳定 base ref）；照搬 DSH 19 modes（见研究题 §5）。

## 落地证据

> 每片落地即追加：改了哪些系统面 + 实跑命令与红/绿原话。收口时补全链与盲审记录。

### A2 · 零语料 / 跳过 / todo 四处小漏（2026-12-09）

**系统面改动**
1. [md-utf8.ts](../../../checks/gates/md-utf8.ts)：walk 后新增 `mdFiles.length === 0` fail-closed。
2. [client-halves.ts](../../../checks/gates/client-halves.ts)：新增三条 fail-closed——`packages/` 缺失、零个带 `package.json` 的包、**零个 client 半**（包都在但没有任何包声明并导出 `./client`）。
3. [ledger-participation.ts](../../../checks/gates/ledger-participation.ts)：台账缺席或**台账存在但 0 数据行**都走正式 `skip()`（宿主缺 skip 通道时 fail-closed）；[run-gates.ts](../../../checks/run-gates.ts) 的 `EXPECTED_SKIPS` 登记 `ledger-participation`。
4. [skip-budget.spec.ts](../../../tests/repo/budget/skip-budget.spec.ts)：词表纳入 `describe|it|test.todo`，新增 `DECLARED_TODO` 血统表（夹具 1 处、ledger 0 处），往登记文件里再加真 todo 即红；[refactor-drift.spec.ts](../../../tests/tools/refactor-drift.spec.ts) 的夹具字符串登记为「预期 0 例」（原"现存 1 处 todo"是文本扫描误报，不是真用例）。
5. [gates-negative.test.ts](../../../tests/checks/gates-negative.test.ts)：新增「零语料守卫」负例（目录缺失 / 零包 / 零 client 半 / 原换行判据仍生效 / 合法 client 半转绿）。

**实跑证据**
- `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gates-negative.test.ts -t "零语料守卫"` → `Tests 1 passed`；分别删掉三条守卫，同一负例分别红在 `Markdown 语料为空` / `没有任何带 package.json 的包` / `零 client 半`；还原 → 绿。
- 未登记跳过红：临时把 `ledger-participation` 移出 `EXPECTED_SKIPS` → `SKIP ledger-participation: …` + `verify: 1 FAILURE(S)；1 门无对象（ledger-participation）`；登记后 → `verify: ALL PASS；1 门无对象（ledger-participation）`，exit 0。
- 加一条真 `it.todo` 到 refactor-drift → `AssertionError: … todo 出现次数从声明值 1 变为 2`；还原 → 绿。
- 台账只有表头（0 数据行）→ `SKIP ledger-participation: 台账存在但 0 数据行（新 bundle 首场动议之前）`。

### A1 · 债务天花板 + lint 规则集指纹 + 抑制格式（2026-12-09）

**系统面改动**：新增 [debt-ceiling.spec.ts](../../../tests/repo/budget/debt-ceiling.spec.ts)（住 `tests/repo/budget/`，不新增门禁）：
- JSON 账本聚合量 ≤ 常量：static-audit 7 个计数 metric（82/76/592/186/13/34/3）+ 1 个清单 metric `hostDirectFsAllowlist`（≤31 条）+ unknown-cast ≤234 + 覆盖率豁免 ≤4 + **覆盖率地板总和下限**（statements 28568.36 / branches 27095.28，单文件下调即红）+ `EXPECTED_SKIPS` ≤3 + `.mjs` 闭集 5/0 + `link-debt` 0/0；metric 清单与每 metric 的叶子形状都被钉住（嵌套/非数值即红）。
- 配置指纹：`.oxlintrc.json` 与 `.oxlintrc.staged.json` 的**全部语义**（override 全键，含 `excludeFiles` / `jsPlugins`、`files`/`plugins`/`rules`、`ignorePatterns`/`options`）经 JSONC 解析 → 规范化 → SHA-256（`10b380da…` / `17a38070…`）+ 每 override 规则数 `[69,9,7,8,10]`。
- 抑制格式：覆盖 `disable-line` / `disable-next-line` / 文件级 `disable` / 块注释（含多行块，且不因块内同时出现 `jscpd`/`@ts` 而豁免）/ `@ts-ignore` / `@ts-nocheck`；仅允许「带规则名 + `-- ≥10 字符理由`的 disable-next-line」；四族计数上限 8/4/7/3。

**实跑证据**
- 基线 +5 → `AssertionError: srcAsUnknownAs 债务从天花板 82 升到 87`；下调一处 → 绿（只降不升）。
- `typescript/no-explicit-any` 改 `off` → 指纹红；给 override 加 `"excludeFiles": ["**/zz-probe.ts"]` → 指纹红（首轮盲审抓到的漏键，已并入规范化）；还原 → 绿。
- `// oxlint-disable-line no-var` → `禁 oxlint-disable-line`；`/* oxlint-disable */` → `禁 oxlint-disable`；无理由 `disable-next-line` → `必须写成「规则名 + -- 理由」`。
- 覆盖率某文件 statements −1 → `覆盖率地板总和从下限 28568.36 降到 28567.36`；还原 → 绿。
- 多行块注释 `/* … oxlint-disable … jscpd:ignore-start … */` → `禁块注释形式的 oxlint-disable`（盲审第二轮抓到的块内跳过绕过，已删掉豁免）；还原 → 绿。

### A3 · 门禁留证机械面（2026-12-09）

**系统面改动**：[gate-wiring.ts](../../../checks/gates/gate-wiring.ts) 新增「每门禁模块必须有**可复现的**负例留证配方」：允许配方跨最多 4 行 `//` 续行；去掉日期与冒号后必须 ≥10 字且含 `→`/`红`/`FAIL` 之一——只有日期、只有「x」、或只提四个字的引用行都不算；保留真实文件名（`.ts`/`.mjs` 不再混写）；为 `doc-taxonomy` / `fix-evidence` / `snapshot-index` / `tracked-token` 补真跑过的配方行。

**实跑证据**
- 删 `tracked-token` 留证行 → `FAIL gate-wiring: … checks/gates/tracked-token.ts`；把配方换成空的 `// 负例留证：` 或只有日期的 `// 负例留证 2026-01-01` → 同样红；还原 → `PASS gate-wiring ×72/72（…留证 72/72）`。
- 4 门逐一造红→还原→绿：`doc-taxonomy`（docs 里加 `_backlog` 链 → `禁止 docs/ 链接 _backlog/`）、`fix-evidence`（放一张无 `## 修复证据` 的已修卡 → `缺「## 修复证据」`）、`snapshot-index`（删 `visual/company-shell` 行 → `未登记的 snapshots 场景`）、`tracked-token`（写一份含 `?token=` URL 的未提交文件 → `working-tree 文件含 token URL`）。

### A4 · 守卫→事故反查（2026-12-09）

**系统面改动**：[bug-coverage.ts](../../tools/lib/repo/bug-coverage.ts) 增加 `byGuard`（spec 资产 → 承接 BUG 集合，去重、按事故数倒序）并在生成物渲染反查表；[escape-rate-audit.ts](../../../checks/audit/escape-rate-audit.ts) 增加带分母的窗口具名守卫率，并把 `loadBugRecords` 结果过滤为 `status: 已修`（排除撤回卡，报告首行 `fixed=` 与新行分母现在同为真已修；`--json` 同步 `guardCoverage`）。只做账、不判红。

**实跑证据**
- `pnpm exec tsx tools/repo/bug-coverage.ts --write` → 生成物含反查表；`tests/repo/budget/bug-coverage.spec.ts` 断言反查并集 = 有守卫卡集合、排序稳定 → `Tests 4 passed`。
- `pnpm exec tsx checks/audit/escape-rate-audit.ts --window-days 30` → 首行 `fixed=617`，新行 `guard-coverage: 窗口 30 天内按开卡日期计的真已修 617 张，具名守卫 536 张（0.87）；承接窗口事故的守卫资产 189 个`（盲审指出旧口径含 4 张 `status: 已结` 撤回卡，已在 `loadBugRecords` 结果上过滤，两处数字一致）。

### 全链收口（2026-12-09）

- `pnpm verify` → `ALL PASS`（72/72；`1 门无对象` = `ledger-participation`；1 条 `dist-freshness` WARN 为既有发布面提示）。
- `pnpm test` → `346 passed (346)` / `3608 passed`；`pnpm test:checks` → `20 passed` / `193 passed`。
- `pnpm typecheck` → 0 error；`pnpm lint` → 0 error / 0 warning（`company-static-audit scanned=220 violations=0`）；`pnpm dup` → `0 clones`；`pnpm notes:audit --strict` → exit 0；`pnpm coverage:ratchet` → `PASS（305 文件；豁免 4 条）`；`pnpm smoke:fast` → 4/4。

### 盲审（独立只读子代理，2026-12-09）

共三轮（同一无历史上下文只读子代理，逐轮复核）：
- 首轮 **CHANGES REQUESTED**：4 Blocker（override 指纹漏 `excludeFiles`/`jsPlugins`、抑制只认 `disable-next-line`、`hostDirectFsAllowlist` 清单被聚合口径当 0、覆盖率地板可下调）+ 4 Major（聚合量可一升一降、todo 白名单可按文件绕过、留证可为空、零 client 半仍绿）。
- 第二轮：确认 6 条关闭；新增 1 Blocker（多行块注释夹带 `jscpd`/`@ts` 时被整块豁免）+ 1 Major（只写日期即可满足留证）。
- 第三轮修复：块扫描不再因块内其它标记豁免、留证要求「≥10 字 + `→/红/FAIL`」且支持跨行配方；逐条实跑反证（见上）。
- 残余（已写入 Note「后果」）：覆盖率地板只钉总和（两文件一升一降仍可抵消）、`hostDirectFsAllowlist` 只钉长度、留证本质仍是可伪造声明。
