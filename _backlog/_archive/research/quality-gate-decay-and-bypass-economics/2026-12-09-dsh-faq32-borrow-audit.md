---
topic: DSH FAQ 32「质量门禁能证明什么」的本仓借鉴审计：证明力、绕过经济与效率账
intent: 用 FAQ 32 的十类判定面 / 绕过经济学 / 抑制账本 / 准入与退役四组判据，实测本仓 72 门与相关资产的水位、效率与剩余缺口，给出借或不借的判断与最小落地次序
---

# 质量门禁的证明力与绕过经济学：FAQ 32 借鉴审计

## 0. 结论

1. **本仓早已过了「要不要借 DSH 门禁」的阶段。** FAQ 32 可迁移的主张共 12 条：6 条已落地或比 DSH 更强（空语料文化、prove-it-red、skip 预算、分母文化、独立 `workspace.expected/` oracle、生成物孪生门禁 + 数量封顶），4 条只落一半（空语料机械面、门禁本体指纹、抑制账本、效力账本），2 条部分可借（准入的 `report`/`block` 观测期、退役三判据）；另有 5 条属于 DSH 大仓包袱，明确不借（19 modes/82 脚本、逐文件 100% 覆盖率、diff 级抑制审计、`allowFailure` 分级、抑制五规则全家桶）。
2. **真缺口只有一条主线：债务天花板可被静默上调。** 上限钉在源码里的都安全（`R4_RATCHET_CAPS`、`LIB_CJK_RATCHET`、`MAX_GATES`、`EXPECTED_SKIPS`）；钉在 JSON 里的都可用一次改数抹平（static-audit 基线、unknown-cast 棘轮、覆盖率地板）。`.oxlintrc.json` 无指纹，103 条规则里任意一条从 `error` 降成 `off` 不触发任何红。**实测**：把 static-audit 一个文件的 `asUnknownAs` 上限 2 → 7，`--strict` 仍 exit 0（§4 G1）。
3. **次要缺口四处**（低危但都是"绿得没有分母"的形状）：`md-utf8` 与 `client-halves` 在零语料时仍绿；`ledger-participation` 用 `ok()` 打印"跳过"，绕过 SKIP 通道；`it.todo` 不在 skip 预算词表（现存 1 处）。
4. **效率判断：对。** 72 门 11.5s、345 spec/3601 例 46s、typecheck 7.1s、lint 18.7s、docs-only push 11.5s；单门边际成本 0.1–0.2s。**封顶的真实约束不是 CPU，是注意力与 diff 可审性**——所以不需要并行化、不需要 modes 拆分。
5. **建议只做一波「把 DSH 的入口指纹思想套到我们自己的账本上」**：1 个新 spec（债务天花板 + 规则集指纹 + 抑制格式）+ 4 处小补丁 + 1 张审计反查表；**不新增结构门禁**（不撞 72 封顶），成本约半天。

## 1. 口径与外部读数

- 外部材料 = `_faq_on_digested/32_quality-gates-limits-and-bypass/`（question / answer / 01–04 / reference / research 六件）。按 [external.md](../../../docs/reference/external.md) 的规矩，外部树只写代码跨度，不写仓库相对链接。
- **我复算过的两条**（钉住的 rc.5 树上，不是转述）：
  - 四族抑制标记 = `oxlint-disable` 373 + `v8 ignore` 1,070 + `jscpd:ignore-start` 98 + `@ts-expect-error` 191 = **1,732**（口径 = `git grep -c -E` 的逐文件行数和，范围 `packages scripts`）；`scripts/verify-*.ts` = **82**；`scripts/lint-rule-fingerprint.spec.ts` 在场；`run-gates.ts` 第 142 行 `allowFailure !== true && (failed || skipped)` 在场。FAQ 的规模数字与这一 pin 一致。
  - 未审计面也复算过：`scripts/` 里没有任何脚本解析这四族标记（`grep` 只命中生成器写入 jscpd 标记与 contract spec 里的探针），即 FAQ 的「出口敞开」在这一 pin 上成立。
- **未在本仓核验、只当机制借用的外部读数**（口径与分母在 FAQ 的 `research.md`，引用时必须连口径）：85.8% → 加常规 lint 后 50.0% → 契约派生检查器 0.6%；46 仓 7,357 条抑制（其中 10 仓快照的 1,873 条里 50.8% 完全无用）；22 起事故 4,286 单测全绿、事前预防 0/15、事后拦截 13/15。它们支撑机制推理，**不是本仓证据**。
- 本仓数字 = 2026-12-09 在本会话实测（`git status` 干净，HEAD `23d9dfc7`；`pnpm verify` exit 0，仅 1 条 `dist-freshness` WARN）。复算命令见 §9。

## 2. 本仓底数

### 2.1 规模

| 项 | 数 | 出处 / 口径 |
|---|---|---|
| 结构门禁 | 72（封顶 72） | `PASS gate-wiring ×72/72` |
| 检查项 | 137 | `pnpm verify` 的 PASS 行数（一门可发多项） |
| 冒烟车道 | 20（封顶 20） | [CENSUS.generated.md](../../../tests/CENSUS.generated.md) |
| 探针 | 6（封顶 6） | 同上 |
| keyless spec / 用例 | 345 / 3601 | `pnpm test` |
| 门禁自测 | 20 文件 | 同上；其中 [gate-mutation.test.ts](../../../tests/checks/gate-mutation.test.ts) 对 10 门做分支级变异 |
| 抑制指令 | 22（8 `oxlint-disable-next-line` + 4 `eslint-disable-next-line` + 7 `@ts-expect-error` + 3 对 `jscpd:ignore`） | 严格 directive 计数；另有若干注释里的文字提及不计 |
| 已修 BUG 具名守卫 | 550 / 655 = 84.0% | [BUG-COVERAGE.generated.md](../../../tests/BUG-COVERAGE.generated.md) |

### 2.2 时间（本机 macOS，wall）

| 命令 | 时间 | 备注 |
|---|---|---|
| `pnpm verify` | **11.5s** | 72 门串行；最重 `md-links` 2.8s、`security-scan` 2.3s、`tracked-portability` 1.8s、`link-debt` 1.7s、`retired-path` 1.3s；单门跑法含 tsx 启动约 0.55s |
| `pnpm test` | 46.3s | vitest 44.2s |
| `pnpm typecheck` | 7.1s | 6 套 tsconfig |
| `pnpm lint` | 18.7s | type-aware oxlint（7 面）+ static audit（220 文件） |
| `pnpm smoke:fast` | ~2.2s | 文档口径，4 条 |
| docs-only pre-push | = verify 11.5s | [pre-push-surfaces.ts](../../../checks/pre-push-surfaces.ts) 分派 |

### 2.3 债务面：上限钉在哪，决定它能不能被静默上调

| 账本 | 位置 | 形态 | 上调是否可见 |
|---|---|---|---|
| static-audit 上限 | [static-audit-baselines.json](../../../checks/lib/static-audit-baselines.json) | JSON 每文件计数（`srcAsUnknownAs` 82/39、`srcRecordUnknown` 76/32、`testAsNever` 592/98、`testAsUnknownAs` 186/60 …） | **不可见**（实测 +5 仍绿） |
| unknown-cast 棘轮 | [no-unknown-casts-baseline.json](../../../checks/lib/no-unknown-casts-baseline.json) | file → AST 指纹 → count，234 处 / 94 文件 | **不可见**（改数即绿） |
| 覆盖率地板 | [coverage-baseline.json](../../../checks/lib/coverage-baseline.json) | 302 文件 floor + 4 条豁免 | **半可见**（`--update` 只升不降，手改 JSON 可降） |
| 死链天花板 | [link-debt.json](../../../checks/gates/lib/link-debt.json) | `moved`/`live`，`live` 必须 0 | 可见 |
| `.mjs` 闭集 | [js-mjs-allowlist.json](../../../checks/gates/lib/js-mjs-allowlist.json) | permanent 5 + transitional 0 | 可见（双向相等） |
| 硬上限 | [company-static-audit.ts](../../../checks/audit/company-static-audit.ts) 的 `R4_RATCHET_CAPS`（silentCatch 0 / silentPromiseCatch 0 / failOpenUndefined 52）与 `LIB_CJK_RATCHET`；[gate-wiring.ts](../../../checks/gates/gate-wiring.ts) 的 `MAX_GATES`；[test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts) 的 `MAX_SMOKES`/`MAX_PROBES` | 源码常量 | 可见（改代码 + 注释；`MAX_GATES` 还在两处交叉） |
| skip 白名单 | [run-gates.ts](../../../checks/run-gates.ts) 的 `EXPECTED_SKIPS`（2 条） | 源码常量 | 可见 |
| lint 规则集 | [.oxlintrc.json](../../../.oxlintrc.json)（5 overrides / 103 rules） | 配置，**无指纹** | **不可见** |

一句话：**上限钉在源码里 = 真棘轮；上限钉在 JSON / 配置里 = 建议。**

## 3. 逐条对照：FAQ 32 的 12 条主张

| # | FAQ 主张 | 本仓现状 | 证据 | 判断 |
|---|---|---|---|---|
| 1 | 十类判定面 + 每层"不证明什么" | **已落地** | [testing.md](../../../docs/testing.md) 九层证明边界；[tests/README](../../../tests/README.md) 每区"不证明什么" | 不借，措辞已齐 |
| 2 | 空语料必须 fail-closed | **半** | [checks/AGENTS.md](../../../checks/AGENTS.md) §2.3 是规范；启发式扫描 38 门读盘、35 门有"零/缺失"守卫 | 补 2 处 |
| 3 | prove-it-red：破坏真东西看红、还原看绿 | **已落地且更强** | 68/72 个门禁模块内有「负例留证」；`gate-mutation` 10 门分支级变异；[gates-negative.test.ts](../../../tests/checks/gates-negative.test.ts) | 只补机械门（4 门缺留证） |
| 4 | 抑制账本：禁文件级、规则名 + 理由、只盯增量 | **半** | 未使用抑制在本仓已判红（实测：塞一条无触发的 `// oxlint-disable-next-line no-var` → `--deny-warnings` 下 exit 1；DSH 的 `oxlint-contract.spec.ts` 明确钉 `status === 0`）；缺"文件级禁令 / 理由格式"机械面 | 补格式检查，不建 diff 审计器 |
| 5 | 入口指纹：规则集 SHA、AST 指纹棘轮 | **半** | AST 指纹棘轮已有（`no-unknown-casts`）；lint 规则集无指纹 | **借** |
| 6 | `skipped` 等于失败 | **等价** | SKIP 通道 + `EXPECTED_SKIPS` 精确白名单（新增跳过即红）；`skip-budget.spec.ts` 要求"预期 N 例" | 不借，补 1 处绕过 |
| 7 | 日志没分母的绿灯一律可疑 | **已落地** | 137 行 PASS 里 53 行是 doc-budget 逐文件字节比，其余多为 `×N` / `scanned=84` / `50 份` | 不借 |
| 8 | 独立 oracle：`expected/` 只读、不信自报 | **已落地** | [snapshots/README.md](../../../snapshots/README.md)「`--refresh` 永不重写 oracle」；testing.md §3.1 | 不借 |
| 9 | 生成器 + `--check` 孪生 | **已落地** | CENSUS / INDEX / BUG-COVERAGE 三份生成物 + 一致性 spec | 不借 |
| 10 | 准入六问 + `report`→`block` 观测期 | **部分** | [gate-change-definition](../../../.agents/skills/gate-change-definition/SKILL.md) 有次序与判据；封顶代替观测期；无合并策略层可挂 `report` | 不借（无该层） |
| 11 | 退役三判据（DSH 退役 Knip） | **部分** | 封顶迫使"先并后加"，但没有"被更窄检查覆盖 / 豁免清单成负债 / 重装前提"三问落纸 | 借一句进 skill |
| 12 | 效力账本：哪条门禁真拦过什么 | **半** | 事故 → 具名守卫 84%（新 BUG 强制）；[escape-rate-audit.ts](../../../checks/audit/escape-rate-audit.ts) 有分母与周期 | 做审计反查表，不进门禁 |

## 4. 缺口与修法

### G1（P1，主线）债务天花板可被静默上调

**现象（实测）**：把 `static-audit-baselines.json` 里 `packages/company-pack/src/client/index.ts` 的 `srcAsUnknownAs` 从 2 改成 7，再跑 `pnpm exec tsx checks/audit/company-static-audit.ts --strict`，**exit 0**；还原后仍 exit 0。同一形状适用于 `no-unknown-casts-baseline.json`（改数即绿）与 `coverage-baseline.json`（手改地板即可降标）。`.oxlintrc.json` 更直接：把 `typescript/no-explicit-any` 从 `error` 改成 `off`，没有任何门禁或 spec 会红——全仓只有 `oxlint-check.ts` 把它当 `--config` 传给 oxlint、`asset-lanes` 把它当「改动面」路由，**没有一处校验它的内容**。

**为什么这是真缺口**：按 FAQ 的绕过经济学，`规则约束力 ≈ 修根因成本 ÷ 灭灯成本`。在这里"灭灯"= 改一个 JSON 数字或一个 `off`，成本 ≈ 0，且**不留任何可审查痕迹**（diff 里是一个数字，读的人不知道它是债务上调还是笔误）。这正是 DSH 用 `lint-rule-fingerprint.spec.ts` 堵的那条口子，而我们只在源码常量上做了这件事。

**修法（不新增门禁）**：在 [tests/repo/budget/](../../../tests/repo/budget/) 增一个"债务天花板" spec（建议名 `debt-ledger`），三件事：
1. **上限断言**：每个 JSON 账本的聚合量（static-audit 各 metric 总和、unknown-cast 总数、覆盖率豁免条数、`EXPECTED_SKIPS` 条数、`.mjs` 闭集条数）断言 `当前 ≤ 常量`。**只降不升**：下降不需要改 spec，上升必须改一行常量并在注释里写日期与理由。这与 `link-debt` 的 slack 语义、`R4_RATCHET_CAPS` 的代码常量同构，不违反"一处事实一个家"——它钉的是**允许的最大值**，不镜像当前值。
2. **规则集指纹**：把 `.oxlintrc.json` 规范化（剥注释、筛掉 `off`、严重度归一成 0/1/2、键排序）后取 SHA-256 钉进 spec；同时钉每个 override 的规则数（照 DSH 的 89/88/84 做法）。任何增删改规则都红一次，逼作者在 spec 注释里写明"为什么"。
3. **抑制格式**：每个 `oxlint-disable` / `eslint-disable` 必须带**具体规则名** + `-- <≥10 字符理由>`；禁文件级 `/* oxlint-disable */`；四族计数各设上限。**不做 diff 级审计**——我们的 pre-push 没有稳定 base ref（历史缺陷 `BUG-158` 零 sha、`BUG-161` merge-commit 面跳过就是证据），而且总量只有 22 处，树级检查足够。

**反证**：把基线 +5 → spec 红；还原 → 绿；把一条规则改 `off` → spec 红（指纹不符）；把 `// oxlint-disable-next-line no-var` 写成无理由或无规则名 → spec 红。**同 diff 义务**：新增 spec 后跑 `tsx tools/repo/test-census.ts --write` 同步 census，否则 `test-census` 红（这是预期摩擦，不是缺陷）。

### G2（P1，四处小漏）

1. [md-utf8.ts](../../../checks/gates/md-utf8.ts)：walk 全仓 md 后逐份检查，**没有 `mdFiles.length === 0` 断言**——路径或忽略规则一改，这道门会以 `×0` 静默全绿。
2. [client-halves.ts](../../../checks/gates/client-halves.ts)：按 `packages/*/package.json` 枚举，**没有零包守卫**。
3. [ledger-participation.ts](../../../checks/gates/ledger-participation.ts)：台账缺席时调 `ok('… 跳过 …')`，把"没对象"印成 PASS，**绕过 SKIP 通道与 `EXPECTED_SKIPS` 白名单**；`verify` 的"1 门跳过"汇总永远看不到它。
4. [skip-budget.spec.ts](../../../tests/repo/budget/skip-budget.spec.ts) 的词表只有 `describe|it|test.skipIf|skip`，**`it.todo` 不纳管**（现存 1 处：`tests/tools/refactor-drift.spec.ts` 的 `it.todo('later')`）。`todo` 与 `skip` 一样是"没跑但看起来绿"。

**修法**：两处补 `length === 0 ⇒ fail('…', '… 不在盘上/语料为空——路径改名后门禁跑空就是假绿')`；`ledger-participation` 改调 `skip()` 并把 `ledger-participation` 加进 `EXPECTED_SKIPS`（fresh clone/CI 无 bundle 时如实显示"1 门无对象"）；`skip-budget` 词表加 `\b(?:describe|it|test)\.(?:todo)\(`，把那一处 todo 改成真测试或登记。

### G3（P2）门禁证据还差一格机械门

4 门没有「负例留证」：`doc-taxonomy`、`fix-evidence`、`snapshot-index`、`tracked-token`（其中 `fix-evidence` 有 `gate-mutation` 的更强证据，另外三门没有）。建议把"每门禁模块里必须有一行 `负例留证 YYYY-MM-DD：…`"并入**既有** [gate-wiring.ts](../../../checks/gates/gate-wiring.ts)（它已经拥有"接线 + 封顶"两件事，是这条规则唯一自然的 owner），并对 4 门补真实红配方。**不**要求 72 门都做变异测试——DSH 也没做到，且成本与本仓收益不匹配。

### G4（P2）效力账本只有一半

现在有"事故 → 具名守卫"（550/655，且新 BUG 强制），没有"守卫 → 拦过什么"。建议在 [bug-coverage.ts](../../../tools/lib/repo/bug-coverage.ts) 的生成物里加一张"守卫资产 → BUG 数"反查表，并在 `escape-rate-audit` 的窗口报表里加"本窗口零拦截的资产（候选退役/合并）"。**做成审计，不进门禁**——"零拦截"不等于没价值（防的是回归），只作为退役讨论的证据。

## 5. 不该借的（DSH 的大仓包袱）

1. **19 modes / 82 个 `verify-*` 散件 / lefthook 三张网**：我们是"一门一文件 + 单一装配表 + `--only` + 按面 pre-push"。在 11.5s 的规模上，DSH 的多 Mode 是为 82 个脚本的耗时差做的补丁；照搬只会多出一层需要被守的清单。`--only` + 失败行直接给复跑命令，已覆盖它的使用面。
2. **逐文件 100% 覆盖率**：DSH 自己都写着"覆盖率必要不充分"，变异测试提案至今未落地。我们的 302 文件地板 + 增量覆盖 + 高风险门禁变异，是同一目标下更便宜的组合。
3. **Diff 级抑制审计器**：需要稳定的 `origin/main...HEAD`，而我们的 pre-push 在零 sha、merge commit 上已经有两次历史缺陷；把"增量"改成"JSON 上限 + 格式检查"更稳（见 G1）。
4. **`report` → `block` 三档与 `allowFailure`**：我们没有合并策略层，verify 就是唯一闸；引入分级要先有"谁在什么时候读 report"的消费者，否则只是把红变黄。
5. **大规模抑制治理**：我们总量 22 处、12 条 disable 全部带 `-- 理由`、7 条 `@ts-expect-error` 带描述（无 `--`）、3 对 `jscpd` 带理由；投入"五条账本规则"的 ROI 为负，只留上限与格式两条。

## 6. 效率判断（"对不对"）

**结论：对，而且是本仓的相对强项。**

- **绝对账**：最窄结构面 11.5s、最窄类型面 7.1s、最窄行为面 2.2s；单次代码改动 push 约 60–90s（verify + 面检查 + 一次去重 vitest），在"Agent 秒级改-测环"里可接受。单门边际成本 0.1–0.2s ⇒ **再加 10 道门的 CPU 代价 < 2s**，所以 `MAX_GATES` 的真实用途不是保护机器，是保护"人能读完 137 行 PASS 并发现异常"。
- **分层账**：docs-only push 只跑 verify；代码面按 `asset-lanes` 精准分派；真浏览器/真模型档不拦 push，由 `smoke:surface`、CI、`release --verify` 兜底。这比 DSH 的"本地钩子求快、穷举全留远端"更适合本仓（我们没有 82 个脚本的远端矩阵）。
- **封顶的结构偏差**：`MAX_GATES` 管文件数、不管检查数（现 137 项 / 72 文件，均值 1.9）。所以"规则总量"仍可增长——**这是有意的**（并入既有 owner 门禁是首选路径），但读者会误以为"封顶 = 规则不增"。建议在 verify 汇总行写出「72 门 / 137 检查」并保留各门 PASS 的 `×N`；**不建议**在每行加耗时（注意力会被拉回性能而非值），也不建议加"检查数封顶"（那会逼人拆门禁而不是砍规则）。
- **两处噪声地板**（真正该修的效率问题，不是速度问题）：
  1. `pnpm test` 的 stderr 里有两行 preset mount 警告（`vp-eng: row config invalid` / `cfo: unknown plugin name`）。它们来自 `tests/host/startup/preset-health.spec.ts` 的**预期负例**，但和真故障同形同字；3601 例全绿时"看起来像坏了"，等于把信号埋进噪声。
  2. `ledger-participation` 的 PASS-skip（G2.3）同理：它让"ALL PASS"里混进一道没跑的门。
- **不建议**：并行化 verify（11.5s 收益 < 并发引出的日志串序与 flake 风险）；拆分 Mode（见 §5.1）。

## 7. 候选动作（待用户裁决；本页不授权实施）

| # | 动作 | 落点 | 成本 | 反证 |
|---|---|---|---|---|
| A1 | 债务天花板 spec：JSON 上限 + lint 规则集指纹 + 抑制格式（G1） | `tests/repo/budget/` 新 spec（不新增门禁） | 1 文件 ~120 行 + census 重生成 | 基线 +5 → 红；规则 `off` → 红；无理由抑制 → 红；还原 → 绿 |
| A2 | 四处小漏（G2） | `md-utf8` / `client-halves` / `ledger-participation` / `skip-budget` + `EXPECTED_SKIPS` | 4 小 patch | 各造一次真红（空目录、删台账、写 todo）→ 还原 → 绿 |
| A3 | 每门一行红配方，并入 `gate-wiring`（G3） | `checks/gates/gate-wiring.ts` + 4 门注释 | 1 门 20 行 + 4 行注释 | 删掉一门的留证行 → 红 |
| A4 | 守卫 → 事故反查表（G4） | `tools/lib/repo/bug-coverage.ts` 生成物 + `escape-rate-audit` 报表 | 1 工具 + 1 spec 断言 | 用已知 BUG（如 `BUG-340`）核对反查命中 |
| A5（条件触发） | diff 级抑制审计 | — | 触发条件：抑制指令 > 40 **或**出现一次"新增抑制掩盖回归"事故 | — |

次序建议：A2（小时级、纯补漏）→ A1（半天、主线）→ A3 → A4；A5 只登记触发条件。四件都不新增结构门禁，不碰 `vendor/dsh/`，不撞 `MAX_GATES`。

## 8. 未核验与反方

- **未核验**：我没有用真模型/真浏览器档验证"漏检"（那属于行为评估，不在本轮）；没有逐条 diff 验证 `no-unknown-casts` 的 94 个文件历史；抑制计数是工作树快照，不含历史提交里的抑制投放率（FAQ 的外部读数也说明这一项无野外数据）。
- **反方 1：A1 的常量是"第二处数字"，违反一处事实一个家。** 回应：它钉的是**天花板**不是**当前值**，只在上升时红、下降不打扰；且与本仓既有的 `R4_RATCHET_CAPS`、`MAX_GATES` 完全同构。真正的第二事实源风险是"镜像当前值"，那种我们不做。
- **反方 2：规则集指纹会让每次调规则都红一次，制造摩擦。** 回应：这正是目的——DSH 用同一条摩擦换到了"没人能顺手把规则降级"；我们 103 条规则的调整频率远低于代码改动。
- **反方 3：G3 的红配方是注释，可以被写成假话。** 回应：是。所以它只算**最低档**证据，和 `gate-mutation` 的分支级变异分层并存；我们不做"每门必变异"，但"连假话都不写"应当被机械拦下。

## 9. 复算命令

```sh
# 时间账（本机 macOS）
time pnpm verify          # 11.5s / 72 门 / 137 PASS / 1 WARN / 0 SKIP
time pnpm test            # 46s / 345 文件 / 3601 例
time pnpm typecheck       # 7.1s
time pnpm lint            # 18.7s
pnpm verify | grep -c '^  PASS'
pnpm verify --list        # 门禁 id 全表

# G1 实测：债务上限 +5 仍然绿
cp checks/lib/static-audit-baselines.json /tmp/sab.bak
node -e 'const fs=require("fs");const p="checks/lib/static-audit-baselines.json";const j=JSON.parse(fs.readFileSync(p,"utf8"));const k=Object.keys(j.srcAsUnknownAs)[0];j.srcAsUnknownAs[k]+=5;fs.writeFileSync(p,JSON.stringify(j,null,2)+"\n")'
pnpm exec tsx checks/audit/company-static-audit.ts --strict; echo "exit=$?"   # 0 = 没有棘轮
cp /tmp/sab.bak checks/lib/static-audit-baselines.json

# 外部读数复算（钉住的 vendor/dsh）
(cd vendor/dsh && git grep -c -E 'oxlint-disable|v8 ignore|jscpd:ignore-start|@ts-expect-error' -- packages scripts | awk -F: '{s+=$2} END {print s}')   # 1732
ls vendor/dsh/scripts/verify-*.ts | wc -l      # 82
grep -n 'allowFailure !== true' vendor/dsh/scripts/run-gates.ts

# 本仓抑制指令与门禁留证
grep -rhoE '(oxlint|eslint)-disable(-next-line)?|@ts-expect-error|jscpd:ignore-start' packages checks tools probes tests | sort | uniq -c
for f in checks/gates/*.ts; do grep -q '负例留证' "$f" || echo "NO-RED-RECORD $f"; done
```

## 10. 沿革

本页是 [test-asset-spiral](../../_archive/research/test-asset-spiral/2026-11-14-leverage-postmortem-and-institutional-ratchet.md)「宪章 × 流程 × 元门禁」那轮的第二代复查：那一轮提出的封顶、生成物孪生、裸解析器禁令、skip 预算、独立 oracle 都已落地（多数在 2026-11 下旬至 12 月上旬）。本轮不再重复提这些，只审"落地之后还剩什么"——剩下的正是被 DSH 的入口指纹与效力账本照出来的那一小块。
