# Agent Note: 债务天花板、配置指纹与门禁留证——把「改一个数就绿」变成可审查的决定

Status: implemented

> Owns: `tests/repo/budget/debt-ceiling.spec.ts#LINT_CONFIG_PINS`
> Pin: `tests/repo/budget/debt-ceiling.spec.ts`
> Supersedes: 无

## 问题

2026-12-09 用 DSH FAQ 32（`_faq_on_digested/32_quality-gates-limits-and-bypass/`）的判据对本仓门禁做了一次体检，实测三处"绿灯不等于证据"的形状：

1. **债务天花板可被静默上调**。`checks/lib/static-audit-baselines.json` 里某个文件的 `srcAsUnknownAs` 从 2 改成 7，`pnpm exec tsx checks/audit/company-static-audit.ts --strict` 仍 exit 0；`checks/lib/no-unknown-casts-baseline.json` 改数即绿；`checks/lib/coverage-baseline.json` 手改地板即可降标。上限钉在**源码常量**里的（`R4_RATCHET_CAPS`、`MAX_GATES`、`EXPECTED_SKIPS`）都安全，钉在 **JSON** 里的都只是建议。
2. **规则集没有指纹**。`.oxlintrc.json`（5 overrides / 103 rules）把 `typescript/no-explicit-any` 从 `error` 改 `off`，没有任何门禁或 spec 会红——全仓只有 `oxlint-check.ts` 把它当 `--config` 传给 oxlint、`asset-lanes` 把它当改动面路由，**没有一处校验内容**。
3. **"见过红"没有机械面**。`checks/AGENTS.md` §2.4 与 `gate-change-definition` 都要求门禁真树造红留证，但 2026-12-09 实测有 4 门（`doc-taxonomy` / `fix-evidence` / `snapshot-index` / `tracked-token`）完全没有留证行；另外 3 处小漏——`md-utf8` 与 `client-halves` 在零语料时以 `×0` 静默全绿、`ledger-participation` 用 `ok()` 把"没台账"印成 PASS（绕过 SKIP 通道）、`it.todo` 不在 skip 预算词表。

机制水位本身不低（72 门 11.5s、空语料文化、prove-it-red、skip 预算、独立 `workspace.expected/`、生成物孪生与封顶都在），缺的是**把"上限"从建议变成棘轮、把"没红过"变成可发现**这一小块。

## 决定

1. **债务天花板进一个 spec（不新增门禁）**：`tests/repo/budget/debt-ceiling.spec.ts` 断言各 JSON 账本聚合量 `当前 ≤ 常量`——static-audit 的 7 个计数 metric 总和与 1 个清单 metric 的长度、unknown-cast 总数、覆盖率豁免条数、`EXPECTED_SKIPS` 条数、`.mjs` 永久闭集与 transitional、`link-debt`；并断言 metric 清单与每个 metric 的叶子形状（计数型必须是 number、清单型必须是 string），嵌套或非数值即红。**只降不升**：下降不需要改常量，上升必须改常量并写日期与理由。
2. **覆盖率地板额外加总和下限**：`coverage-baseline.json` 的 statements/branches 地板总和不得低于钉住的下限——单个文件地板被下调会让总和下降而红；删除/合并源文件带来的合法下降 = 一次性改下限并写理由。
3. **规则集指纹覆盖 override 全部键**：`.oxlintrc.json` 与 `.oxlintrc.staged.json` 经 `ts.readConfigFile`（JSONC）→ 语义规范化（剥 `$schema`、筛 `off`、严重度归 0/1/2、键排序、override 的**所有键**含 `excludeFiles` / `jsPlugins`）→ SHA-256；同时钉每个 override 的规则数。任何增删改规则、放宽 override 面或 `ignorePatterns` 都会红一次。
4. **抑制格式覆盖全部禁用形态**：`disable-line` / `disable-next-line` / 文件级 `disable` / 单行与多行块注释（块内其它 `jscpd`/`@ts` 文本不构成豁免）/ `@ts-ignore` / `@ts-nocheck` 一律扫描；只有「带具体规则名 + `-- ≥10 字符理由`的 disable-next-line」合法；四族计数设上限。**不做 diff 级审计**（pre-push 无稳定 base ref，历史缺陷 `BUG-158`/`BUG-161` 已证；总量只有 22 处，树级检查足够）。
5. **零语料与跳过走正式通道**：`md-utf8`（0 份 Markdown）、`client-halves`（`packages/` 缺失 / 0 个带 `package.json` 的包 / **0 个 client 半**）fail-closed；`ledger-participation` 台账缺席或**存在但 0 数据行**都改走 `skip()` 并登记进 `EXPECTED_SKIPS`（宿主无 skip 通道时 fail-closed）；`skip-budget` 词表纳入 `it.todo` 并加 `DECLARED_TODO` 血统表（夹具那处是解析器输入、不是真用例）。
6. **每门一条红配方并入既有 `gate-wiring`**：允许配方跨最多 4 行 `//` 续行；去掉日期与冒号后必须 ≥10 字且含 `→`/`红`/`FAIL`；只有日期、空配方与引用行不算；保留真实文件名（`.ts`/`.mjs`）。不要求全部 72 门做变异测试（成本与收益不匹配），`gate-mutation` 的分支级变异仍是更高一档。
7. **守卫→事故反查进生成物**：`tools/lib/repo/bug-coverage.ts` 增加 `byGuard` 并渲染反查表；`checks/audit/escape-rate-audit.ts` 在 `loadBugRecords` 结果上过滤掉 `status: 已结` 的撤回卡，再加带分母的窗口具名守卫率（报表首行 `fixed=` 与新增行分母同口径）。**只做账、不判红**——资产与事故不是一一对应，强算"零拦截资产"会制造假结论（原计划的这条改为上述窗口读数）。

## 备选方案

- **新增一道 `debt-ceiling` 结构门禁**：撞 `MAX_GATES = 72` 硬棘轮，且它判的是**配置与账本**不是仓库结构；`tests/repo/budget/` 已经是制度负债棘轮的家（`test-census`、`skip-budget`、`bug-coverage`、`scale-budget`）。否决 = 破坏封顶且面归属错。
- **把天花板钉成等值或逐文件镜像**：等值对"还债"这一步收税；逐文件镜像整份 JSON 是第二事实源，且逐文件判据已归 `static-audit` / `coverage-ratchet`。保留聚合上限，并把"同 metric 一升一降"的残余风险写进 spec 头注与后果。
- **给整份基线做整体指纹**：正常还债（下降）也会红，制造反摩擦；只对**配置**做整体指纹，对**债务**做上限 + 地板下限。
- **只钉规则数量不钉指纹**：删一条 `error` 再加一条无关规则，数量不变、漏洞已在。
- **diff 级抑制审计器（照抄 FAQ 实战①）**：需要稳定的 `origin/main...HEAD`，而本仓 pre-push 在零 sha / merge commit 上有历史缺陷；改为「JSON 上限 + 树级格式检查」更稳。
- **让历史门禁补日期**：等于伪造"某日红过"；只要求 4 门补真缺的，其余沿用既有写法。

## 后果

- **买到的保证**：JSON 上限的上升从"一次改数"变成"一次显眼的常量变更 + 理由"；覆盖率地板不能被单文件下调；lint 规则集与 staged 快检面不能被静默松绑（含 `excludeFiles` / `jsPlugins` 这类生效面键）；四族抑制的计数与全部禁用形态可机械复核；零语料、零 client 半、无名跳过、`it.todo` 不再能混成绿；"没红过的门"在 `pnpm verify` 里点名；守卫→事故首次有反查账与窗口读数。
- **付出**：规则调整要同时改指纹（低频、有意）；新增债务族要改 spec 常量；删除/合并源文件要同步覆盖率地板下限。
- **显式未覆盖与残余风险**：① 天花板是**聚合量**——同 metric 内一处 +5、另一处 −5 仍可保持总和不变，要消掉得逐文件镜像（第二事实源）或整份基线指纹（正常还债也会红），这是刻意保留的取舍；② 抑制扫描是行首/行内锚定的文本检查，行内字符串若写出指令形状会被计入（已知一例用登记处理）；③ 9 个历史门禁的留证行没有日期，本轮不为它们伪造日期；④ 不做 diff 级抑制审计（触发条件 = 抑制指令 > 40 或出现一次"新增抑制掩盖回归"事故）；⑤ `client-halves` 的"零 client 半"对本仓恒成立，若未来产品形态真的不发货 client 半，需要改判据而不是绕过。

## 验证

- 债务天花板与指纹：`pnpm exec vitest run tests/repo/budget/debt-ceiling.spec.ts`——上调任一 JSON 基数、下调覆盖率地板、把 lint 规则改 `off`、给 override 加 `excludeFiles`、写无理由 / 行内 / 文件级抑制，各自打红；还原转绿；下调不红。
- 零语料与跳过：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gates-negative.test.ts -t "零语料守卫"`——空根 / 零包 / 零 client 半 / 缺换行四向红，合法 client 半转绿；`pnpm verify` 在未登记的跳过开门时把 SKIP 计入失败。
- todo 血统：`pnpm exec vitest run tests/repo/budget/skip-budget.spec.ts`——往登记文件里加真 todo 即红。
- 门禁留证：`pnpm verify --only gate-wiring`——删任一门留证行或把配方写成空行即红并点名该文件。
- 反查账：`pnpm exec tsx tools/repo/bug-coverage.ts --write` 与 `pnpm exec tsx checks/audit/escape-rate-audit.ts`——反查表并集等于有守卫卡集合；审计行给出窗口内具名守卫率（带分母），并与报表首行 `fixed=` 同口径。
- 台账空盘：`pnpm verify --only ledger-participation` 在只有表头的空台账上走 SKIP，而不是以零对象通过。
- 全链：`pnpm verify && pnpm test && pnpm test:checks && pnpm typecheck && pnpm lint && pnpm dup && pnpm notes:audit --strict && pnpm coverage:ratchet`；输出与计数归归档卡的「落地证据」与提交，不在本节点名。
