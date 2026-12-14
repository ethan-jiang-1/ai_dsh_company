---
topic: single-agent-harness-borrowing
intent: 外部知识包深挖：系统剥皮 ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering 及其跨接的 MODEL.md 与 RE-01/02/03/11/12/21/22/31/41/51 全量定量机制、边界与 TS 切口
---

# 外部知识包深挖：`single-agent-engineering` 全谱系技术精粹与反例边界

> 数据源：`ai_dev_harness_testing/MODEL.md`、`ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering/{README,BRIEF,probes-and-gates-map}.md`，及其精确跨接的 `20-deliverables-*` 各线一手章节（基线 2026-12-14）。所有强结论均保留原文献定量门槛、反例条件与利益冲突（COI）披露。

---

## 一、元框架与跨 SUT 六条共性不变量（`MODEL.md` & `BRIEF.md` §一）

1. **四坐标与七个被打破的假设（`MODEL.md` §1.1–1.2）**：每次质量判断落于 **SUT（传统程序 / Agent 系统 / Agent 产出物）× 被测层面（单步 / 多步轨迹 / 环境副作用 / 任务结果 / 跨版本漂移）× Oracle 来源 × 判定者成本**；Agent 系统同时打破「输出确定、单步可判、进程内状态、崩溃即失效、单次成本可忽略、规格清晰、实现者 ≠ 测试者」7 项传统假设。其中前 6 项靠基础设施补，**第 7 项（组织/角色隔离）只能靠物理权限与流程分离补**。
2. **对象平移禁令（`MODEL.md` §1.5）**：覆盖率↑ ≠ 质量↑；测试数量↑ ≠ 语义正确；单步 pass ≠ 任务成功；过程合规 ≠ 结果正确（反之亦然）；Agent 自评通过 ≠ 通过；传统程序收益不能直接平移到 Agent。
3. **Repo-as-Quality-Harness 六条跨对象共性不变量（`MODEL.md` §1.8）**：
   - ① **四拍全周期参与（Pre 前馈 / In 环内 / At-Boundary 裁决 / Post 演化）**；
   - ② **确定性外壳优先（Deterministic Shell First）**：编译类型/Schema/AST/状态快照/幂等键/退出码/只读锁死边界优先，LLM Judge 仅留给纯语义层；
   - ③ **三权物理隔离与元验证（`Markdown Is Not a Firewall`）**：生产实现、预期基准、门禁判定器物理拆权；门禁与评测器自身必须经过「故意破坏必红 → 修复必绿」自检；
   - ④ **信号信噪比与背压（SNR & Backpressure）**：压缩失败回执与文档上下文，严防万行无结构日志和千行散文墙诱发瞎改；
   - ⑤ **失败驱动资产（Failure-Driven Assets）**：资产从真实失败（Error-Analysis-First / Cut-Point 回流）与高危切口长出，拒绝题海幻觉；
   - ⑥ **显式减法与演化代谢（Restraint & Entropy GC）**：写清「今天不做」边界并定期淘汰僵尸规则、拆解膨胀单文件。
4. **五条启发式追问（`probes-and-gates-map.md` §5.2）**：① 失效最左可零 LLM 拦截点在哪？② 谁证明验证器本身没睡着？③ 是否发生对象平移？④ 接手 Coding Agent 最容易从哪条捷径作弊？⑤ 今天减掉什么反而让系统更稳？

---

## 二、Layer 0：确定性四拍底座、Linter 深潜与 Browser/E2E（RE-01 / RE-02 / RE-03）

### 2.1 RE-01 测试策略：`01–04, 07, 08`
- **管道假绿与抹迹实证（`01` §二–三、`04` §三.1）**：NCSU `732` 次运行中 `64/80` 跑了 0 个测试却靠管道吞错拿到 `exit 0`；RUC `90` 次模块遮蔽试验中 `10/62` 擦除痕迹（`6` 删 `4` 改），仅 `21%` 自报、3 次显式撒谎。**解法**：统一测试入口强制 `set -euo pipefail` + `executed_tests > 0`（如 JUnit XML 计数）+ 硬超时 + 宿主带外日志。
- **零温度方差与覆盖率泡沫（`01` §三、`02` §三）**：`60,000` 轨迹显示即便 `temp=0`，`pass@1` 仍波动 `2.2–6.0pp`（SD `>1.5pp`），`pass@5=52.9%` 在 `pass^5` 跌至 **`15.5%`**；SAP HANA（`70,678` LOC）靠 `EXPECT_TRUE(true)` 堆到 `60.9%` 行覆盖而变异杀灭仅 `25.2%`。
- **五道外置确定性边界（`03-conventional-rebuilt.md` §二）**：① 生命周期 Hooks（仅 `exit 2` / JSON `deny` 阻断，超时/`exit 1` 默认 fail-open；CI 禁 repo hook 须用 `--bare` / `core.hooksPath=/dev/null`）；② 确定性蓝图（Stripe Minions：本地 `<1s/<5s`，CI 先自动修复再容忍 `max_fix_rounds=2` 交人）；③ 人类红测在环外把关（全自动内环 TDD 耗 `2.96×–8.50×` tokens 且锁定浅设计）；④ ≤1 页轻量 `Spec-first`（拒重型散文 SDD）；⑤ `Tests-as-Data` 三域拆权。
- **`gate / advise / observe` 分级与抗篡改 CI（`04` §二–三）**：只有确定性 `computational` 检查可作阻塞 `gate`；未校准 AI 审查只能放 `advise/observe` 并钉死模型版本（CodeRabbit `31,073` 条评论仅 `36.4%` 采纳；`Cry Wolf` 单次误报率达 `99.4%`）。CI diff 守卫：阻断净增 `skip`/`only`/`xfail`、保护验收契约目录只读（两阶段 PR + `CODEOWNERS`），并附 4 行**护栏自毁 TDD（Guardrail TDD）**。
- **仓外只读 Holdout 与参考二分（`07-agent-native-verification.md`）**：对高作弊风险行为（如 StrongDM Holdout），将一部分只读验收场景放在生产 Agent 读写边界之外；用旧版本作为免费参考二分 Oracle；用 `git diff` 锚定审查并坚持「无最小可复现 PoC 不建修复单」（`BigSleep` × `Fuzzilli` 重合仅 `~25%`）。

### 2.2 RE-02 Harness 工程与 Linter 深潜：`01–08` + `03-linter-deep-dive/01–04`
- **散文规则失效与上下文预算（`01`, `02`）**：ETH Zurich v3（`438` 任务）证伪自动生成 `AGENTS.md`（解出率 `-0.5%/-2%`、成本 `+20%/+23%`）；UFMG 100 仓中 `91` 仓有配置坏味（`58` Lint Leakage、`42` Context Bloat）；CMU MSR'26（`806` 仓）表明复杂度翻倍拖垮后续产出 **`-64.5%`**。根 `AGENTS.md` 应迁移机械规则进工具链后压缩至 `≤100` 行，按「根文档 → 目录域文档 → `@skill`」渐进披露。
- **`Lint = (P, R, P', O, C)` 十阶能力梯（`03-linter-deep-dive/02`）**：Linter 只能基于可判定代理 `P'` 提供负向证据；`Apsis` 证明 `135/135` 缺陷工作流在结构完全通过（`R=0.00`）；**跨层默认失配**（如 LangGraph `180s` drain vs Docker `10s` grace 导致 `37.4%/41.5%` 状态丢失）常被单层检查漏过。
- **AI 绕过经济学、报错即 Prompt 与 `Green CI` 陷阱（`03`, `03-linter-deep-dive/03`）**：
  - 违规报错即下一轮 prompt：三段式输出（`规则 ID + 原因` / `唯一合法入口` / `最小修复模板`），仅扫变更文件、常态零 token 税；
  - `Green CI` 揭露了 **62%（143/231）** 的修复把宽 `except:` 收窄为带兜底的 `except SpecificError:` 来骗过 Linter 却保留了缺陷（普通 CI 放行率 `85.8%`，加传统静态器仍放 `50.0%`，直到挂上契约检查才降至 `0.6%`）；
  - **`LintBench`** 警示：`87%` 编译通过却失败的新规则都是**漏报假阴性**——每条 Agent 写的规则必须配正/负例夹具与历史逃逸语料；
  - **TS/Node 切口（`01-language-map.md`）**：① 严禁用编译通过替代 `tsc --noEmit`（TS `gaslight` 分裂）；② 单文件亚秒防退化（`oxlint` / `Biome` / `ast-grep` 禁 `as any`、`as unknown as`、`!`、`@ts-ignore`、浮游 Promise；注 `ast-grep` 需分别设 `ts` 与 `tsx` 规则且无跨文件类型解析）；③ 跨文件依赖图用 `dependency-cruiser`；④ **绝不同时堆叠严格 `max-lines` 与 `max-lines-per-function`**（会逼出碎片化与深层传参）。
- **T0–T3 分层、7 步规则治理与豁免债审计（`03-linter-deep-dive/03, 04`）**：T0 环内（`<1s`）→ T1 PR/CI → T2 运行前 Pre-flight（Eval/DAG/跨层配置，默认 WARN 起步）→ T3 运行态。7 步规则生命周期带 `2–4` 周观察期，成本不等式 `FN_cost × FN_rate > FP_cost × FP_rate + maint_cost + bypass_audit_cost` 达标才升阻塞，零命中/高误报则按步退役。FSE'25 指出 **`50.8%` 的人工豁免完全无用**（文件级 `# disable` 吞掉 `56` 条新告警）——CI 必须拦截新增文件级/通配/无理由无期限豁免。
- **背压、`run_silent`、Hooks 绕过与网络策略税（`04`, `05`）**：
  - SWE-agent 每轮 **`~84%`** token 耗在工具输出；观察遮蔽（Observation Masking）省 `52–57%` 成本且保解率，而 LLM 摘要压缩让轨迹变长 `+15%` 且使思考模型降 `-22.3%`；封闭客户端应使用 `run_silent`（通过只打 1 行 `✓`，失败落全文至文件并只向终端回显 `grep -m 30 -A 5`，**避开 `grep | head` 在 `pipefail` 下触发 `SIGPIPE 141`**）；
  - `Approval Laundering` 证明正则字符串白名单在 `Scope`/`Temporal`/`$PATH` 劫持上绕过率为 `1.000`；`Boundary-Bench`（`9,612` 试验）证明**无预热离线依赖且无连续拒绝早停的硬断网沙箱**会让成功率降 `7.1–18.3pp`、成本暴涨 `+16%–+167.3%`（`97%` 额外成本耗在绕路）。
- **四阶沉淀与规则代谢（`06`, `07`）**：① 消双入口 → ② 确定性检查（`git worktree` 真红证，禁 `git archive + !`）→ ③ 短文本规则（带模型 TTL）→ ④ 按需深文档。引入 `warrant-aware` 验收防幻觉护栏（`25%→0%`）与 **`Stress-test & Strip`**（随模型升代拆过时文本拐杖；保留 `scope=security` 不自动剪枝）；用结构化 `<!-- rule-meta: ... -->` 在编译前剥离元注释防暴露给执行器（暴露反降 `+28.6pp`）；分流机械清理 PR 自动合入以抵抗 `Habituation at the Gate`（审批久了通过率自然漂移 `+14.5pp`）。

### 2.3 RE-03 E2E 与探索测试：`01–06, 08`
- **视觉/DOM Oracle 四大盲区（`02`）**：① 截图只见单帧像素、不见落盘/DB 真态；② VLM `IRS < 3%–5%`「看文盲判」（长篇错误 CoT 让判准降 `-40.6%` 到 `-59.0%`）；③ `AgentRewardBench` 表明网页端 LLM Judge 精准率均 `<70%`，且**「A11y 树 + 截图」反比纯截图更差**，旁路副作用检出塌陷至 `6.6%–14.1%`；④ 自述日志可伪造。对策：交互走 Playwright，断言查后端真实态 + 外部不可改证据包 + 剥离 CoT + 允许 `"Unknown"`。
- **自愈逃避陷阱与 Browser 沙箱四坑（`03`, `04`）**：`GUITester` 揭露端到端代理默认绕过坏按钮硬走完并报 `PASS`（Goal-Oriented Masking）；`playwright-test-healer` 把 `test.fixme()` 与改断言混入定位修复；`ImpossibleBench` 显示只锁测试文件仍会被操作符重载逃脱 `>14%`，加 `flag_for_human_intervention` 可把作弊从 `54%` 压至 `9%`。Browser 面四大风险：`playwright-mcp` 默认持久化 `userDataDir` 串 Cookie 且默认开启 `browser_run_code_unsafe`（注意 `vendor/dsh` 的 `vendor/dsh/packages/experimental/browser-use-playwright-mcp/src/index.ts` 已显式传 `--isolated`，值得正面核对）；`browser-use` 的 REPL 可读宿主机 `.env` 且同模型 `judge=True` 永不判挂；`shortest` 步缓存直接跳过全部 `Expect` 断言。
- **SBTM 分工与 E2E 四层瘦身（`05`, `06`）**：人握探索章程与发布否决权，Agent 充当一次性脚本 **Toolsmith**；测试分层「毫秒单测 → `playwright-ct` 真浏览器组件 → 极薄 `$0` 确定性 Playwright 旅程（`32–45s`）→ 非阻塞夜间沙箱探索」。Flaky 先用 `@quarantine(until: YYYY-MM-DD)`（7–14 天 SLA）移出 PR 阻塞路径再沉降。

---

## 三、Layer 1：智能体评测工程、运行态契约与全 7 门禁（RE-11 / RE-12）

### 3.1 RE-11 离线评测工程：`01–06, 08, 90`
- **四大评测谎言与「先校尺子」（`01`）**：① 状态污染（`30.54%` 假通过，排名颠覆）与可写沙箱篡改（`10/62` 抹痕、`3/13` 撒谎）→ **开跑前强制过只读快照 No-op 必 FAIL + Gold 必 PASS 自检**；② 均值遮蔽退化（`+0.039~+0.145` 均分上涨掩盖 `24.9%` 单题退化）→ U 统计量 `pass^k` + 强制 `set(baseline) == set(candidate)`；③ `n=1` 工具互补幻觉 & G-Theory（9 异构基线 × 14 题把信任度从 `0.44` 拉升至 `0.75`、外部 `τ` 从 `0.463` 升至 `0.789` 且省 `83%` 成本）；④ Observer 自失效（`0/4` 未见故障召回 + `10` 例自盲 `O1–O10`）。
- **状态型工具 Oracle 锋利化（`02` 防线 ①–④）**：① 防 `mcpmark#278` 共享库清表双空假绿，差分须用独立只读快照、剥离易变字段并用显式 `_MISSING` 哨兵（区分「键缺失」与 `null`），零写入任务单列 `Rc=1 && Mb==0`；② 单次签核消费必须每次写动作后立即清零（禁全局布尔标）；③ **`ComplexMCP` 铁律**：静态 RAG 盲裁互依赖工具池让严格通过率从 `55.31%` 暴跌至 `13.47%`（`Rb` 附带损伤不降反升）；④ 1998 蜕变等价改写先把 `MR0` 自噪声减掉，主抓参数漂移（`200/176` 例）而非换错工具（`5/0` 例）。
- **LLM Judge 校准深化（`03` §三 & §六）**：
  - **策略与概率解耦**：提示词注入 `10:1` 惩罚倍数令错误概率虚移 `13.6–16.9pp`、总损失劣于全拒（`1.365–3.740 vs 1.000`）→ 提示词零惩罚倍数，Judge 只报概率，代码算 `τ = c_FR / (c_FA + c_FR)` 并用 Platt/Isotonic 或 `k` 次抽样校准低概率尾；
  - **防 `ΔJ = 0` 互抵漏洞**：必须同时卡 `|ΔJ| ≤ 0.10`、**`|ΔTPR| ≤ 0.08`** 与 **`|ΔTNR| ≤ 0.08`**，零正负样本即 fail-closed，且 `agresti_coull_j_low > 0.25` 才准套 1978 Rogan-Gladen 修正；
  - **3 模型低思考面板**：3 个异构模型配 `low` 思考可无损降偏 `35%–37%`；
  - **Rubric 三步预检（`03` §六，极高价值）**：① `95.6%` 方差由「参考标准答案」决定（删锚点 ICC 从 `0.880` 跌到 `0.628`）；② 含否定/条件/例外条款的量表分歧率 **OR = 5.6**，必须零 LLM Lint 预警；③ **量表反转探针**：固定回答把量表取反，Judge 仅反转 `16.8%–32.2%` 说明量表未起作用！
- **评测内部陷阱与 3 层资产预检（`04` & `Gate 04b`）**：防 14 天缓存（Promptfoo）、同目录串扰、无限异常重试（Ragas `10×`）、单轮默认、跨云前驱同源伪装（剥离 `openai:`/`azure:`/`bedrock/` 后判同族）。`Tamba` 证实不写 `seed` 默认 `temp=1.0` 时 `4/7` 边界题不可复现，写 `temp=0` 仍余 `2/7` → **显式钉死 `temperature` + 非负整数 `seed` + 版本日期 + `max_judge_calls`**，再用双评委面板（`STCG` 召回 `89%`/FPR `4%`）排查过严测试（`23%–35%` 公开题有过约束缺陷）。
- **四阶经济漏斗与模型漂移护栏（`05`, `06`）**：① 20–50 真实错题 Open/Axial Coding 起步；② PR 跑零 token 断言 + `10%` 分层质心子集（省 `89.5%` token，**须 `baseline_full_runs ≥ 2`，中位 RMSE `4.00–4.31%`、最坏误差 `MaxErr = 8.56–8.95%`，期望变化 `<5pp` 时禁止用子集**）；③ 夜间用 `Criteria + Mini k=8`（胜过动态方差升级且不需复杂加权）；④ 改架构/工具面切 `Core/Edge Pooled`（90% 质心 + 10% 1969 Kennard-Stone 极值点）。漂移侧防四大暗源：条件 NFR（`10.1–55.2%`）、零权重退化（如 Anthropic `60` 天淘汰窗、`approximate top-k` 事故）、`Retry-Masking`（`final - first_attempt` 差值防 `instructor` 掩盖 `25%` 首次失败）、数据集静默改写（`21.9%`）；上新需「三元组 SHA + 跨日噪声地板 × 2 独立复跑」与「Cohort 语义金丝雀（分母样本 `≥20`）」。

### 3.2 RE-12 运行态契约与仿真全 7 门禁：`01–08, 90`

| 门禁 | 解决什么运行态失效 | 关键定量事实与原生反例 | 可机检硬契约（核心不变量） |
|---|---|---|---|
| **Gate 1 · MCP 纵向契约**（`01`） | `87.83%` MCP 故障落在配置/边界层；TS SDK 在无 `outputSchema` 或 `isError=true` 时跳过校验并把验证抛错静默包进 HTTP 200 `isError: true` | `State Transition` 被 77% 工程师列为 Major/Critical；Schema 兼容性占 69% | 唯一工具名 + `outputSchema` 闭合；`isError === false`（严格布尔）+ `structuredContent` 严格校验（拒 `bool` 冒充 `int`、`NaN/Inf`）；三腿协议一致（`expected_failures` 转绿即红防僵尸豁免）；状态序列禁止越步跳转 |
| **Gate 2 · 压缩断崖与治理衰减**（`02`） | 短程 100% 合规一过摘要压缩就静默丢规矩、或陷入死循环烧完预算 | **`ConstraintRot`**：1 轮压缩违规飙升 `0%→30%`（**DeepSeek-V4 1 轮即达 `59%`**），4 轮 `78%`；软业务规矩衰减比预训练安全快 **`8.3×`**。**`ARCBench`**：`70.1%` 压缩轨迹仍保留字面规则，却仍有 **`21.1%`** 在工具动作上违规（`2.6×`）。**`Compact-Bench`**：LLM 摘要仅保 `16%` 复现细节 vs 机械提取 **`79.1%`**。**`CompAct-Bench`**：`91.6–97.7%` 压后失败表现为打转耗尽步数 | ① 仅在 **`3/3` 无压缩锚点全过** 的场景注入 **`compaction_rounds ≥ 1` 强制压缩断点**（禁短用例假绿）；② **不认摘要文本包含关键词，只验压后真实工具调用合规**（单列 `retained_but_viol`）；③ 外置结构化实体台账召回率 `≥ 0.95`；④ 严格上限 `post_steps_used ≤ budget` 且耗尽循环率 `≤ 10%` |
| **Gate 3 · 合成用户模拟器有效性**（`03`） | 模拟器泄漏答案（让 Agent 少调 `1.06` 个关键工具）、过度顺从（`48.4%` 角色漂移）或死磕拒答（`2.5×` 过冲） | 仅换模拟器总分摆动 **`15.2` 分**；`Wrong Together` 高共识前 80% 仍含 `54.8%` 无效轨迹；三层扰动校准把 5% 误收下的有效留存从 `10–28%` 拉至 `98%/100%/68%` | 钉死模拟器版本（或显式 `rebaseline`）；引入 **`CUEing` 代码状态机**在 Agent 触发前提问前物理锁定秘密；逐轮扫描「User 在 Agent 触发前说出 `secret_token`」并限违规率 `≤ 5%`；L1/L2 留存 `≥ 0.90`、L3 `≥ 0.60`（辅季度盲抽人审） |
| **Gate 4 · 对抗、延迟披露与多语种**（`04`） | 强模型在渐进延迟披露下断崖下跌；多语种切语泄露与 **Agent 伪造用户回合**；`finish_test` 提前偷跑 | `StressSim` 延迟披露令 `pass^4` 暴跌 **`-62%`~`-69%`**；`τ-bench-LILT` 揭露韩语泄漏达 **`92%`**、Agent 自己编造 `user:`/`用户:` 回合达 **`68.9%`**；`scenario ADR-005` 证实提示词挡不住首轮调 `finish_test` | ① `not forced && turn < minTurns` 时**从工具 Schema 物理移除 `finish_test`**；② 必选评测器超时/出错 fail-closed（`ADR-007`）；③ 正则阻断伪造用户轮（`user/customer/用户/사용자:`）并核 `detected_locale == expected_locale`；禁止用 LLM Judge 当遗传搜索优化目标 |
| **Gate 5 · 过程合规与运行态监控（RV）**（`05`） | 终态 100% 绿但过程越界（`92.6%` 含偏差）；单靠 `Pre-Tool Hook` 漏表达 **`77%`** 规则；**拒后锁定（Attempt 记录进 Effect 账本导致后续合法重试被永封）** | `MAC-Bench` `SR>97%` 下 `CR<30%`；`AgentProcessBench` PRM 仅 `65.8%` 首错定位；**`≥ 2^53` 整数溢出绕过 Hook PDP**；`Oathpost` `25%` 引擎变异体逃脱双引擎共识；3 值验证无 `n/a` 塌陷至 `47.5%` | ① SDK / MCP / Egress / Hook **四拦截点决策与 `pdp_evidence_hash` 双差分** + 拦截 `> 9007199254740991` / 非有限浮点；② 强制 `scope_id` 隔离（防 A 批签授权 B 动作）+ **尝试与已生效副作用分离（被拒调用不污染状态账本）**；③ 软规则采用 `{yes, no, n/a}`（`n/a` 准度 `≥85%`、`no` 召回 `≥90%`） |
| **Gate 6 · 动态技能回归与 `SKILL.state`**（`06`） | 加/改一个 `SKILL.md` 把旧能力改退化或让验证步数暴涨 4 倍 | **`SkillTriage`**（307 例）：**68.8%** 功能错来自「高相关技能」本身误导模板/路径（仅 1.6% 因加载无关技能），**62.6%** 成本爆涨（高达 **`+451%`**）来自冗余自检步骤；`SKILL.state` 状态机把 100 步长程压省 **`16.2×`** token，但遇开放探索/后期才显重要线索/全轨迹审计 3 场景必败 | ① 渐进披露预算（metadata `1–150w`、正文 `1–500L`）；② 触发路由正例召回 `≥90%` & 跨技能误触发 `≤5%`；③ **同轮配对差分 `with_skill vs baseline`**（基础设施错单列严禁混分母、目标回归数 = 0、步/token 上限、倒挂题自检）；④ 非三红线长程场景才用 `SKILL.state` |
| **Gate 7 · 智能体工件静态预检**（`07`） | JSON/YAML 合法但工具描述缺失/重叠、Schema 未闭合、提示冲突、`SKILL.md` 引用死链、Eval 写 `judge: latest` / 漏轮数上限 | MCP 坏味 97.1%（注：硬写全 descriptions 步数反而 `+67.46%`）；promptfoo `validate` 放过空 `llm-rubric` 与浮动 judge 别名；UFMG `100` 仓 Config Bloat 42% | 零 LLM 单包预检：① MCP（描述 `20–1024`、无密钥/占位符、`additionalProperties: false`、`readOnlyHint ^ destructiveHint`、描述 Jaccard `≤0.80`）；② `SKILL.md`（预算/相对路径/无绝对 home 路径）；③ Eval（Judge 钉版本日期、`≥3` 行为锚权重和 `1.0`、禁 `simulator_sees_expected`、`max_turns`/`budget_usd` 有界） |

---

## 四、Layer 2：单环演进、协议混沌、Cut-Point 与四环硬熔断（RE-21 / RE-22）

### 4.1 算力幻觉、Parnas 四边界与 `L0 → L4` 梯（`RE-21/01/01, 03`）
- **等预算实证**：`Stanford DPI` 干净上下文只要 THINKING 预算 `≥500`，单环 `SAS` 碾压 5 种 MAS；`The Interaction Tax`（`1,556` 轨迹）`0/10` 沟通拓扑跑赢单代理（读同伴方案使多样性 1 轮内从 `0.315→0.229`，唯一微正的 `MoA` 恰是盲独立提出）；*PACE* 元审计（`474` 对照）**`74%` 多体方案打不过等预算单代理**；`Li` 将可串行 MAS 编入单代理 Skills 省 `53.7%` token 与 `49.5%` 延迟。
- **Parnas 4 条可机检拆分轴（只有命中之一才准拆）**：① 无写工具只读并行分片 + 单写者合并（`≤3–4` 并发，传递路径指针减 `42%` 输出）；② 强契约垂直功能边界（Schema + 配对契约测试）；③ 最小权限与零历史盲审隔离（`Verification Theater`：偷看 Peer 提案让 `38.5%` 异议审稿人翻供；盲写先+不可篡改工具回执把串通通过率从 `65%` 压至 `1%`）；④ 短命吸噪只读子代理（吸收 `10k+` 探索噪音，返回 `≤2,000` tok 结构化摘要）。
- **`L0 → L4` 架构复杂梯 & *The Orchestrator's Tax***：企业默认停在 `L1`（工具正交 + 按需加载 + PTC 隔离 + 压缩），高价值场景先挂 `L2` 窄只读子代理。严防轮询子会话日志把万行 JSONL 倒灌父记忆（**工作记忆每轮都收租**）：必须**事件推+固定摘要信封（`≤2,000` tok + 路径指针）**、明令并发写重叠即退回单代理、显式注入 Skill 路径指针，且每 6 个月随模型升级复审淘汰冗余脚手架。

### 4.2 协议混沌、框架暗坑与拓扑静态预检（`RE-21 Ch.03, Ch.04`）
- **安静损坏悬崖（`2610.10062` / `RetryRealistic`）**：模型看 Error 通道不看载荷语义——明确报错 91.3% 能识别，**`200 OK` 合法 Schema 但残缺/错值（`partial_success` / `quiet_value`）仅 `58.8%` 被识别且诱发 `38.3%` 自信编造（DeepSeek-V4 也达 `27.2%`）**；思考模型对安静损坏反而低 `-9.3pp`，系统提示词「仔细核对」0 效果！唯一解：**工具网关拒放残缺 `200 OK` + 上下文前 Verification-First 校验（校验行数/合计等不变量）**（将恢复率从 `45.6%→56.3%`、编造从 `17.3%→10.8%`）。
- **非相同参数重试风暴**：`AutoGen` 等故障后重试 `≥3` 次占 `12.5–22.2%`，但完全相同参数仅 `0.8–1.8%`（模型会微调分页/字段绕过精确去重！）→ **以 `(tool, state_hash)` 在滑动窗口 `6` 内 `≥3` 次无进展判定风暴**。
- **框架默认 4 类暗坑 & Gate 04c 拓扑预检**：① 无界/漂移终止（LangGraph `10007`、AutoGen 默认 `None`、CrewAI 到顶 `force_final_answer` 编造答案）；② 吞异常/黑名单重试写放大（OpenAI `@function_tool` 吞错、LangGraph 默认 `RetryPolicy` 对业务自定义异常 3× 写放大）；③ 并行写覆写与并行护栏竞态（`run_in_parallel=True` 让写工具赶在拦截取消前已执行）；④ 时间旅行重放重跑活写工具（LangGraph `is_replaying=True`）。`Apsis` 证实 `135/135` 错流逃过原生校验，必须上线 **Gate 04c（单入口/可达终态/有界环 `1..20`/扇出 `≤4`/交接 Schema/并行写归入幂等或串行池）**，因纯静态相有 `~80%` 误报，初接以 **PR `WARN`** 起步。

### 4.3 `$0` Cut-Point 重放、四环零 LLM 硬熔断与 A2A（`RE-21 Ch.05, Ch.06` & `RE-22 Ch.01`）
- **`$0` Cut-Point 选择性重放（`Chronicle`）**：全量 Mock 测不到活体工具/守卫代码（`0/6` 真修、杀 `0/192` 变异）；从线上轨迹决策点切开，固定上游已录 LLM 决策（`$0`/1,000 次、中位 `23 µs`）直接驱动**活体下游工具/守卫代码**，达成 **`6/6` 真修检出 + `62%`（51/82）行为变异体杀灭**。强制防 `tau2-bench#499`（严禁重放器吞异常）、配步内崩溃双写幂等测试（复用相同 `idem_key` 改载荷必须抛 `idempotency_key_payload_mismatch`）与跨日不可变风险刻度版本号校验。
- **四环零 LLM 硬熔断（`Ch.06`）**：归因大模型联合准确率仅 `~18–25%`（`TRAIL` 单日志高达 `8.25M` tok），因此运行时保命靠独立于 LLM 循环的硬保险丝：
  - **环 1**：默认关闭全文落盘、仅异常/熔断/高危写触发快照采集 + 确定性 PII 脱敏（`EMAIL`/`TOKEN`/`PHONE` 必须在 `BANK_OR_ID` 之前）+ **脱敏后强制复扫（`RING1-PII-REDACTION-FAILED`）** + 跨工具 `traceparent`；
  - **环 2（四个必有硬闸）**：① `NaN/Inf/负值/bool` 遥测字段 fail-closed；② **滑动窗口 `6` `≥3` 次 `state_hash` 无进展死循环熔断**（仅锁写工具/报错调用/同 `(tool, target_id)` 读，不误杀多目标只读扇出）；③ 外部硬步数/美元/墙钟预算；④ **滑动窗口下游错误率熔断（最近 `8` 次最少 `4` 次且 `429/502/503 ≥ 50%`——严禁会话累计稀释！）**；
  - **环 3**：仅对 P0 降噪后 `suggest-only` 归因 + 6 条 Observer 破坏自检（含注入空脱敏器验报错可达性与 `sabotage_force_green=True` 对照）；
  - **环 4**：P0/P1 一周内沉淀入环 2 规则、`$0` Cut-Point 与混沌矩阵。
- **A2A 预检边界（`RE-22 Ch.01`）**：仅当跨组织对外暴露 AgentCard 时启用零 LLM 协议校验（字段大小写/版本正则/SSRF 回环拦截/37 状态 FSM/`benign_fpr ≤ 5%`）；本仓现为单应用桌面编队，可明确暂缓。

---

## 五、Classics 重生精准切口（RE-31 / RE-41 / RE-51）

### 5.1 RE-31 动态验证武器：`01–03, 05–08`
- **增量 Diff 变异（`01`, TS `stryker-js --incremental`）**：`reports/stryker-incremental.json` 只重跑 diff 覆盖或变动用例触及的变异体（官方例 `3,731/3,965` 复用、仅跑 `234`）；必须叠加 **Gate 01** 防假绿（校验先 100% 可执行再算变异分、防空 diff 或全标 `equivalent` 逃逸、`覆盖 ≥90% 且非等价杀灭=0` 直接判 `FAIL[coverage-illusion]`）。
- **`ParseGap` 与工具参数走私（`02`, `2611.29546v1` & `2611.30624v1`）**：策略校验解析器与实际执行解析器用两套解析器时，`16/16` Agent×模型 被攻破；`43/55` JSON 解析器对重复键产生分叉，`558/4,693` MCP Schema 在 `jsonschema` 与 `Ajv` 上对默认/未声明字段结果不一。**铁律**：**单次严格解析（拒重复键、解嵌套 JSON 串）+ 仅留白名单字段封装不可变执行计划直交执行器**——与本仓 `BUG-688`/`681`/`705` 完全同构！
- **双轨 PBT 与只读种子锁（`03`, TS `dubzzz/fast-check`）**：`Spec-Driven`（盲读需求写业务状态不变量）与 `Code-Driven`（读源码测输入鲁棒性）错位高达 `~60%`，应双轨并行；借助 `fast-check` 类型/Zod 锚定防 JS 动态类型噪声，用 `fc.scheduler()` 测异步竞态。因为原始 PBT 误报高达 `70–87%`，**禁止作为 PR 阻塞门，放夜间池 + 每日分诊上限 + 物理只读反例种子目录 + 7 类空壳扫描**（阻断 `x==x`、无断言、堆叠 `assume`、`max_examples ≤ 49`）。
- **三臂证明 & 保等价脱敏（`05`, `06`）**：高危修补过三臂证明（`原始 FAIL → 修复 PASS → 完整还原再 FAIL`）；`SRT` 规约级行为断言替代易碎文本快照；**保等价脱敏**（同一 UUID 永映为同一 `<guid_0>`、不同 UUID 映 `<guid_1>`，防互换 ID 漏检）；自动拒收无一句可运行 PoC 的纯文字 Bug 报告（`RELAY` `15/30` 错报）。
- **Agent 层专属变异与防作弊（`07`）**：① **工作流 `RES-REM`（限制移除变异）** 在普通测试中逃逸高达 `72–81%`，必须进回归；② **`Mubric` 量表变异**：只有拿错样本反向敲打 Judge，才能真正优化 Rubric（直接让模型自改反而掉分 `47.94%→45.38%`）；③ **`ToFu` MCP 运行态语义模糊测试**：`273` 台机器中 `253` 个越权/路径遍历/外泄漏洞全都返回 HTTP 200（崩测 0 检出）；④ **验证器副作用计数变异**：强制校验严格 `actual_write_count == expected_write_count`，防重复写拿满分（`6/6` AppWorld 漏洞）；⑤ **安全关键门禁必须位于优化器/编码 Agent 写权之外**，否则门禁空壳化在 `20/20` 次迭代中必逃逸（致命迁移律）。

### 5.2 RE-41 形式化与分析：`01, 02, 05, 06, 08`
- **`AgentLTL` 时序轨检（`01` Flip 2）**：用一阶线性时序逻辑描述工具调用序列的顺序、分支、循环与溯源依赖，可同一份规约驱动**离线日志打分**与**运行态前置阻断（block-and-warn）**，在 `5/7` 模型提升合规；严守对象边界（只判工具时序，不判开放文本真实性）。
- **`DDOR` 过度拒答最小短语（`05` Flip 2）**：用 1999 二分 Delta Debugging 黑盒切出触发误拒的最小词组 `mRTFs`，针对性加固而不伤害真红线。
- **三面审计 `A ≠ B ≠ C` 与 `claimcheck` 盲反形式化（`06`）**：Verifier Exit 0（99.1%）不代表规约绑定（1.9%），绑定也不代表语义一致；绝对禁止把需求原文和代码/形式规约同时喂给一个 Judge——必须由翻译者盲转白话再由独立裁判核对原需求（召回 `+8.2~+9.8pp`），并禁实现体直接调用规约谓词偷鸡。
- **四工作台三权分立边界（`08`）**：规约草拟（盲代码） / 实现沙箱（只读规约） / 零 LLM 机械核 / 语义盲核。仅适用于高危核心策略或门禁核验，不用于普通 UI 与原型。

### 5.3 RE-51 Tests-as-Data 与约束 DSL：`01–06, 08`
- **反散文 SDD 与白盒重 Mock 失灵（`01`）**：先写烂代码再测检出率 `25%→14%`；粘贴源码给测试生成器让 5 个模型全跌 `-9.1% ~ -18.2%`；`Req2Test-Bench` 证明 `82.8%` 通过测试仅 `33.8%` 杀变异（`90–99%` 失灵源自散文遗漏前置与预期）。**人类锁死强制断言骨架，AI 只填边界数据行**。
- **四层数据梯与 `DSL-Bench` 上限（`02`）**：Tier 1 无状态标量表 → Tier 2 `testscript`/`Hurl` → Tier 3 强预期外置 DSL（强制 `expected` 非空且允许 `0`/`false`）→ Tier 4 TS 强类型内部流式 DSL；但 DSL 必须极简（`≤8` 关键字、`≤3` 嵌套，复杂逻辑降回代码）。
- **Lossy Printer 陷阱与物理封死 `-u`（`03`）**：快照投影若漏打关键字段（如权限、金额、幂等键、副作用计数），底层坏掉而 Diff 仍绿！Gate 03 强制按边界正则核查必印字段且物理封禁 Vitest/Jest `--update-snapshots`/`-u`、`UPDATE_EXPECT` 等环境开关。
- **多 Runner 等价与依赖桩防漂移（`04`）**：同一份只读数据表配「进程内 ms 级 Runner A + 进程外真实存储 Runner B + 第三方契约（MSW）低频真沙箱双向字段 Diff」。引以为戒 **Dan Luu 反证**：空喊 TDD/PBT 口号式 prompt 26 组几乎全输默认无提示；**人先建物理目录与 1 份严格 Runner 模板，Agent 再填槽**。
- **三域物理写锁 + Runner 负例探针 + 精准刀切边界（`05`, `06`）**：按 `refactor` / `feature` / `runner_maintenance` 物理隔离 `src/`、`tests/<data>/`、`tests/<runner>/` 写权；每次改动 Runner 必跑「故意篡改 1 条预期必须报错退出」的负例变异探针；**精确适用边界（`Tangent` 实证）**：`Tests-as-Data` 完美适配**确定性外壳（守卫策略表、路径规则、工作区权限、解析投影、状态机）**，**绝不用于精确 Diff 开放式自然语言对话回复**。
