---
topic: 提交时质量——三轮找 bug 的逃逸解剖与把质量前移的四个机械动作
intent: 回答「三轮之后如何让代码提交时刻就上高质量而不是老是事后抓 bug」：本仓数据解剖、外部研究、可落地杠杆、度量与停止条件
---

# 提交时质量：三轮找 bug 之后，怎么把质量前移（2026-12-21）

> 只读分析，不构成实施授权。数据来自本仓 HEAD `97cb6c49` 的 `escape-rate-audit`、`tests/CENSUS.generated.md`、`tests/BUG-COVERAGE.generated.md` 与三轮研究题；外部来源在文内给链接。

## 0. 一句话

三轮 81 张卡之后，**bug 数没有递减（24 → 28 → 29）**，而测试已 4430 条、门禁 58/58 封顶、guard-coverage 1.00、覆盖率中位 98%。边际问题不是「找得不够多」，而是 **每次修复只换来一条 example 守卫，失败类没有关闭**。要让提交时就高质量，得把三件事换掉：**从「发现」换「证明」、从「例子」换「类」、从「事后扫」换「改动的行就要有能杀它的测试」**。

## 1. 三轮的数字（事实）

| | 第一轮 | 第二轮 | 第三轮 | 合计 |
|---|---:|---:|---:|---:|
| 缺陷卡 | 24（21 P1 + 3 P2） | 28（2 P0 + 26 P1） | 29（20 P1 + 9 P2） | **81**（69 P0/P1 + 12 P2） |

- 三轮不递减（24 → 28 → 29）。
- `escape-rate-audit`（30 天窗，HEAD）：**589 已修 / 956 commits = 61.61 bugs/100 commits**（totalPool 875）；`recurrence-hotspots` **171** 个模块（≥3 卡/30 天，目标 0）；失败类 9 Client UI 43.8%、1 纯逻辑 17.7%、13 Agent 行为 11.4%。
- 同一时刻：`pnpm test` **415 files / 4430 tests**；`pnpm verify` **58 gates**（policy §P2 上限 58，已封顶）；coverage baseline 211 个 src 文件、**中位 98%**（最低 75%，176 个 ≥90%）；`guard-coverage` 1.00；`hotspot-mutants` 只有 **10** 个手写变异体。
- `tests/CENSUS.generated.md` 里 26 个登记资产的 shape：**24 example / 1 generator / 1 model**；4430 条 spec 没有 shape 分类（默认 example）。第三轮 29 张卡新增的守卫**全是 example**：**class-closure rate = 0/29**。
- 同形状反复出现：`BUG-881 → BUG-920`（同一凭据泄漏的第三个调用点）、`BUG-873 → BUG-925`（同一 fix-evidence 黑名单再漏）、`BUG-887 → BUG-897`（同一 ledger archive 分支）、`BUG-892 → BUG-905`、`BUG-844 → BUG-906`。
- **回退必红实验（本轮实跑）**：把 7 个修复批次的 src 回退到修复前、保留测试，跑该批的测试 → **7/7 变红**。即「守卫会咬」不是问题；问题是**它们只咬自己那一条例子**。

## 2. 为什么现有门禁没拦住（四个结构性缺口）

1. **覆盖率量「执行」不量「断言」**。覆盖率 88–100% 仍出 29 张；`guard-coverage 1.00` 量的是「标题带 BUG-nnn 的守卫存在」——`guard-red-record` 只查 `// 负例留证` 那一行的形状，不量「没有这个修复它会不会红」。
2. **复发棘轮是纸面规则**。`tests/failure-classes.md:49-52` 写着「同一失败类连续两轮 exploratory 出现、资产形状只有 example → 下一轮必须补 generator/model/meta」。没有机械判据：CENSUS 的 shape 只覆盖 26 个 lane 资产，4430 条 spec 默认 example；这条规则这轮 29 张里没有人问过。
3. **双投影没有合同测试**。三轮最高频的根因是「同一事实两个消费者、两套口径」：900/901（两个 parser 的分词/引号不一）、898（live 与 summary 没 merge）、899（hasMore 在 adapter 丢掉）、921（两个 timeout）、924（workspaceId vs path）、920（同一泄漏第三个调用点）。每层都有测试，但**没有「同一输入喂两层，断言相等」的测试**。
4. **自审 + 批量修**。29 张是同一上下文里写码+写测+自判；独立盲审只对问题卡 / 门禁 / 共享原语要求（policy §P5）。批量「全修完」的激励是逐症状补，不是关类。

## 3. 外部研究（2026 年可借的点）

- **diff 级变异是现成工具面**：[mutago](https://pkg.go.dev/github.com/quality-gates/mutago/v2) 的 `--git-diff-lines` 按 merge-base 只变异 PR 改到的行；[irradiate](https://pypi.org/project/irradiate/) 的 `--diff main`、go-mutesting 的 `--diff` 同理。成本是「改动的行」量级，不是全仓。
- **变更级靶向测试**：Meta 的 [Ship Fast, Break Nothing](https://atscaleconference.com/videos/ship-fast-break-nothing-how-ai-tests-what-ai-builds/)（2026-11）把「改了什么 / 哪里风险高」变成 targeted property / mutation 测试，而不是跑全量测试。
- **oracle 合成正在工程化**：[OracleForge](https://ieeexplore.ieee.org/document/11794698)（2026-11）用 mutation analysis + metamorphic relations + counterexample 搜更强的 oracle——「生成能杀的断言」是可自动化的。
- **别把分数当 KPI**：LLM 生成测试套件的 coverage / mutation 分数与「真的发现 bug」相关很弱（[ACM 可复现研究](https://dl.acm.org/doi/10.1145/3832093)）；[MCR-Bench](https://aclanthology.org/2026.emnlp-industry.156/) 显示 LLM code review 在很多缺陷类上命中率低 → review 只配当「找反例的提示」，不能当判决。
- **PBT 打 example 到不了的类**：[Rex Black 2026 白皮书](https://rexblack.com/resources/writing/property-based-and-random-input-testing) 把 property-based / random-input 定位成 example 测试到不了的 defect class 的低成本补充。
- **缺陷预防复盘**：用「同一根因复发数 / 逃逸率 / 重复缺陷率」做度量并**先写停止条件**（[复盘](https://qiita.com/graspy-hare-6776/items/54356820d319594cc9b9)）；不要用「测了多少」当成绩。
- 反向证据：TDD 与 agent 的研究结果[是混合的](https://arxiv.org/html/2607.22488v1)（有的试点复杂度降了、质量却更多问题）→ 不把「强制 TDD」当答案；本仓的「先红后绿」已够。

## 4. 四个机械动作（按 ROI 排序）

### 4.1 改动行证明：diff 变异 + 回退必红（最优先）

- 做法：对本次 diff 的改动行机械生成语义变异（条件取反、比较符换向、删一个 guard、边界 ±1），只跑 `planPrePush` 已能选出的受影响 spec；**变异存活 = 这条改动没被测试证明**。
- 同时把「回退必红」机械化：对每张已修卡，把 src 回退到修复前、保留测试 → 必须红。本轮人工跑 7/7 红（§1），说明现状可做。
- 接在 **pre-push（warn 起步）** 而不是 pre-commit；全量留 weekly。受影响 spec 的选择可直接复用 `tools/lib/core/asset-lanes.ts` 的 `planPrePush`；`checks/lib/hotspot-mutants.ts` 的 10 个手写变异体是语法基础，可以长出「按 diff 生成」。
- 验收指标：**changed-line mutation kill rate**、waiver 数。
- 这是补上「覆盖率量执行不量断言」缺口的唯一机械办法。

### 4.2 失败类闭环（把复发棘轮变成机械的）

- 每张已修卡加一个字段：`失败类闭环`（`generator` / `model` / `differential` / `meta` / `waiver <理由>`）。归档前判据：本批是否给该 failure class 增了 shape ≠ example 的资产（或 waiver）。
- 第一次遇到一类可以 example；**同一失败类第二次**只收非 example（`tests/failure-classes.md:49-52` 已写，缺机械面）。
- 现成落点：`tests/CENSUS.generated.md` 的 shape 列 + `tools/lib/core/asset-lanes.ts` 是唯一家；把 4430 条 spec 也纳入 shape 分类（哪怕默认 example），才能量「类级覆盖率」。
- 度量：**class-closure rate**（本轮 = 0/29）、按类的 example vs 非 example 资产数。

### 4.3 双投影对拍 + 单一源

- 规则：同一事实只允许一个 parser；如果必须两个（vendor 边界 / 不同层），**必须有一条 differential test**：同一 fixture 喂两层 → 断言一致。
- 现成形状：`tests/host/contract/`、`company-panel-contract-generator`、deliverables catalog 的 TS↔JS 同口径差分都是先例。
- 落地：给三轮的高发「双投影」面各补 1 条 parity 测试（doc parsers、projection merge、timeout 常量、workspaceId↔path）。
- 可做一个 lint：同名 normalize / split 出现两处 → 提示；或「一个字段出现两个 parser」的检测。

### 4.4 热点即债务

- `escape-rate-audit` 已给出 171 个 recurrence hotspot（`company-hq.tsx` 63 张、`locales.ts` 55、`client/index.ts` 51、`styles.ts` 44、`cultivation.ts` 39…）。
- 规则：diff 命中 hotspot 文件 → 同 diff 必须带一个非 example 测试（或 waiver）；并在 PR 里自动打印「这个文件过去 N 张卡」的简报。
- **58 门禁已封顶**（`docs/policy.md` §P2）：**不要新增 gate**。这四项都走「已有门的判据升级 / pre-push lane / 测试资产」，不动 gate 数。

### 4.5 独立复核（红队，不是判决）

- policy §P5 的盲审只在问题卡 / 门禁 / 共享原语上要求；可以扩到「热点 diff / 无测试变更的 diff」。
- 用法：只给 diff + 合同，让它**找反例、提测试**，不给出「通过/不通过」。LLM review 召回不足（§3），不能当裁决。
- 「让 reviewer 跑测试」的 [2026-11 研究](https://zenodo.org/records/23874137)也支持：别信声明，信运行。

## 5. 度量与停止条件

- 采纳的度量（少而硬）：
  - **changed-line mutation kill rate**（新）
  - **class-closure rate**（新；本轮 0/29）
  - **回退必红率**（新；本轮 7/7）
  - escape-rate by class（已有）、recurrence-hotspots（已有，目标 0）
- 停止条件：
  - 同一失败类第二次出现 → 不再收 example-only 守卫；
  - 不改 gate 数（58 封顶）；要加必须先删；
  - 不设「覆盖率 / 变异分 100%」KPI；
  - 每个新机制必须能指出「删了哪份人工义务」；不能就 no-go；
  - 周预算：diff-mutation 只跑受影响 spec；超时就降到 nightly。

## 6. 90 天路线

- **本周**：把 `回退必红` 做成脚本（本轮已手工 7/7）；在 1 个历史修复 commit 上试 diff-mutation，看 kill rate；给 `_backlog/bugs/` 卡模板加「失败类闭环」一栏。
- **2–4 周**：pre-push 的 diff-mutation 先 warn；hotspot-touched 提醒；把 census 的 shape 扩到全 spec。
- **之后**：按类的非 example 资产补齐（先补 900/901/903 这种 parser / property 面）；视手写变异成本决定要不要上 fast-check / StrykerJS（只 weekly，不进 pre-push）。

## 7. 不要做的（反例）

- 不要再以「再找一轮 / 再加 200 条 example spec」当解法。
- 不把 coverage / mutation score 100% 当 KPI（相关性与有效性弱）。
- 不把 LLM review 当判决；它只产生「测试候选」。
- 不做全仓重构；不因为「统一」去改 4430 条 spec。
- 不为每个 bug 写 Note（已有先例）。

## 8. 现在就能做的第一步

如果只做一件事：**把「回退必红」与「失败类闭环」做成归档前的两道机械判据** —— 已修卡必须能证明「回退会红」，且同一失败类第二次必须交非 example。它们不需要新 gate（58 封顶），只需要在现有 `fix-evidence` / `guard-red-record` 判据上补一句、在卡模板上加一栏。
