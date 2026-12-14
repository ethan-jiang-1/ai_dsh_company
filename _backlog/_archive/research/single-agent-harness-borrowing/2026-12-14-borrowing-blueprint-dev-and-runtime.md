---
topic: single-agent-harness-borrowing
intent: 双向借鉴蓝图：按「A 档 DSH 原生接线 → B 档防线去假绿与清债 → C 档真空白补充 → D 档显式减法」拆出生产态（DEV）与运行态（RUN）可执行方案、上游 Seam 缺口台账与分波候选卡
---

# 双向借鉴蓝图：生产态与运行态四档落地方案

> 承接 [逃逸取证与 DSH 原生盘点](2026-12-14-escape-forensics-and-dsh-native-audit.md) 与 [外部知识包深挖](2026-12-14-single-agent-engineering-deep-digest.md)，给出面向**生产态（开发态 Repo Harness）**与**运行态（`packages/company-pack` 插件 Harness）**的决策级借鉴路线图。
>
> **二轮定稿路由提示**：本文中关于 `BasicCompactionEngine`、`'session-telemetry/record'`、`ctx.tools.view()` 与 `'tools/post-execute'` `{ kind: 'accept' }` 等机制假设，以及本仓已建成 `verifier-calibration` / `behavior-eval` / `skip-budget` / `cdp-probe` / `TestClient` 覆盖基线的核销与合并落点，已全部由实跑实验检验收敛——**评审与立卡请直接参照 [材料 4：二轮源码纠偏与实验定稿](2026-12-14-experiments-and-landing-decisions.md)**。

---

## 一、四档分流模型与约束底线

每项外部借鉴必须先过四档分流，**绝不允许跳过 DSH 原生盘点直接重造轮子，也不允许绕开 [policy.md](../../../../docs/policy.md) 约束**：

| 档位 | 含义 | 判据与工程态度 |
|---|---|---|
| **A 档 · DSH 原生已供未用（最高 ROI）** | `vendor/dsh` 已暴露测试支持包、运行态生命周期钩子或上游验证蓝本，而本仓未接线或只用到表皮 | **零造轮子、先接满**——成本最低、不增加双源维护债，且严守 `vendor/dsh/` 零字节只读 |
| **B 档 · 现有防线去假绿与清债** | 本仓已有同类防线（如 `src-lib-mutation`、`generative.e2e`、`verifier-calibration`、`behavior-eval`、`doc-budget`、`compliance-guards`），但在 `BUG-007..715` 中暴露盲区、空转或冻结豁免债 | **先治假绿、排干冻结债、用减法替换弱检测**，不盲目新增第 73+ 道门禁 |
| **C 档 · 原生真空白按需补充** | 经盘点确认 `vendor/dsh` 无此机制且对当前高频故障（压缩失忆、熔断缺位、$0 决策切片重放等）确有决定性收益 | **先在 `advise`/`observe` 试跑并设负例自证，再决定是否升格为阻塞门** |
| **D 档 · 显式减法（今天不做）** | 违背本仓 [notes/rejected/](../../../../notes/rejected/AGENTS.md) 禁区、打破 `MAX_GATES = 72` 封顶、或超越桌面单公司插件真实规模的过度设计 | **明文写入「不做清单」**，防后续演进走偏 |

---

## 二、系统一：生产态（开发态 Repo Harness）借鉴清单

### 总览表（按 `P0 / P1 / P2` 与三态 `gate / advise / observe` 分级）

| 编号 | 借鉴机制 | 档位 | 对准逃逸机理 | 首选 DSH 原生 / 蓝本 | 落地态与成本 |
|---|---|---|---|---|---|
| **`DEV-A1`** | 真实执行器往返取代浅层替身 + 清零测试类型逃逸 | **A** | `M1` / `M9`（`BUG-688/700/709`；`779` 逃逸） | `@deepseek-ai/dsh-tool-testkit`（含 `post-execute` & Native/PTC 差分）+ `dsh-tool-fs` + `FileSystemSkillProvider` | `gate`（Vitest spec；秒级） |
| **`DEV-A2`** | Client HMR 重载/断流压测 + Preset/Slot 静态蓝本 | **A** | `M7` / `M8`（`BUG-610..625/668/669/679`） | `@deepseek-ai/dsh-client-test-runtime`（`TestClient.reload/unload`、`options.access`、`dev+official`）+ `dsh-remote-mock`（`streams.fail`/`drained`）+ 镜像 `vendor/dsh/scripts/verify-cordis-config.ts` & `slot-walk.ts` | `gate`（Vitest / `verify`；秒级） |
| **`DEV-A3`** | HTTP/200 残缺混沌矩阵 + 双态纯 Node Loader 冒烟 | **A** | `M8` / `M9` + RE-21 Ch.03 | `@deepseek-ai/dsh-llm-mock-server`（`partial_eof`/`malformed_json`/`wrong_content_type`/`random` 种子）+ `@deepseek-ai/dsh-loader-smoke`（`resolveExampleLaunch` `src/lib` 纯 Node） | `gate`（Vitest + release smoke；秒–分钟） |
| **`DEV-A4`** | CI 抗篡改锁 + Oxlint 指纹锁 + 守门员语义地板 | **A+B** | `M3` / `M9` + RE-01/02/51 | 镜像 `vendor/dsh/scripts/lint-rule-fingerprint.spec.ts`；强化 `.github/workflows/ci.yml` 与 `tests/repo/` | `gate`（CI + pre-push；秒级） |
| **`DEV-B1`** | 增量 Diff 真变异测试（替代 25 行玩具探针）+ `RES-REM` | **B** | `M1` / `M9` + RE-31 Ch.01/07 | `stryker-js --incremental` 扫 `src/lib/` 与 `src/host/{delegation,fs,commands}/`；保留 `tests/checks/src-lib-mutation.test.ts` 重构演进 | `observe → advise`（夜间 / 收口；10–30s） |
| **`DEV-B2`** | `fast-check` 双轨 PBT + 只读种子锁 + `ParseGap` 差分 | **B** | `M1` / `M4`（`BUG-675/681/682/688/705/709/710`） | 扩写 `checks/lanes/generative.e2e.ts` + 真实下游加载器/`mdast`/`dsh-tool-fs` 差分 | `observe`（夜间/收口；<30s） |
| **`DEV-B3`** | 运行态实拼 `systemPrompt` Doc-as-Test + `SKILL.md` T2 预算/同轮差分 | **B** | `M6`（`BUG-519/671/713`）+ RE-12 G6/G7 | `checks/gates/presets.ts` + `tests/presets/tool-surface-consistency.spec.ts` + `requirements-check` | `gate`（T2 静态秒级）+ `advise`（技能差分） |
| **`DEV-B4`** | `verifier-calibration` & `behavior-eval` 抗作弊/校准加固 + 仓外 Holdout | **B** | RE-11 Ch.03/04/06 + RE-01 Ch.07 | 扩写 `tools/lib/eval/verifier-calibration.ts`、`behavior-eval.ts`、`checks/lanes/behavior-eval.entry.ts` | `observe`（离线校准/opt-in drift） |
| **`DEV-B5`** | 守门员防真空自检 + 冻结债排干 + 门禁代谢瘦身 | **B** | `M3` / `M9`（`BUG-630..646`）+ RE-02/03 | 改造 `checks/lanes/ui-scene.entry.ts`、`probes/browser-visual/cdp-probe.ts`、`checks/lib/static-audit-baselines.json`、`checks/gates/` | `gate` + 治理代谢（减法优先） |
| **`DEV-C1`** | `$0` Cut-Point 决策切面重放 + 压缩断点强制注入测试 | **C** | RE-21 Ch.05 + RE-12 G2 | 复用 `@deepseek-ai/dsh-tool-testkit` + `@deepseek-ai/dsh-session-snapshot` + 本仓 `tests/support/` 薄脚本 `LlmAdapter` | `advise`（收口/夜间；$0 模型费） |
| **`DEV-C2`** | 盲审 `claimcheck` 协议升级 + Preset 委派拓扑预检 | **C** | RE-41 Ch.06 + RE-21 Ch.04 | 升级独立盲审输入模板与 `quality-loop-verifier` 对照协议；新增静态 DAG 拓扑检查 | `advise`（`WARN` 起步，零误报放行） |

### 关键条目细则与减法约束

1. **`[DEV-A1]` 彻底清剿「自洽幻觉替身」（RE-31 + RE-51 + `M9`）**：
   - 将全部安全围栏、合规守卫、交付闸门、培养装载与回执语言用例迁入 `@deepseek-ai/dsh-tool-testkit`（`executeToolFixture` + `executeModelToolFixture`），**同时覆盖 'tools/post-execute' 与 Native vs PTC 调度双路径**（`BUG-688/700`）；
   - 继承 `tests/host/contract/authority-write-pipeline.spec.ts` 与 `tests/host/contract/cultivation-skill-loader.spec.ts` 范式：**所有写入格式检查必须直连下游真实消费者（`FileSystemSkillProvider`、`dsh-tool-fs`、`SubagentRuntime`）做往返断言**（`BUG-709/710`）；
   - **减法配对**：迁移过程中同步将 `checks/lib/static-audit-baselines.json` 中的 **779 处测试类型逃逸**（`593 as never` + `186 as unknown as`）清出安全与合同目录，新文件严格守零上限。
2. **`[DEV-A2]` 补齐 DSH 上游升级雷达与 UI/HMR 组合面（RE-51 + `M7/M8`）**：
   - 复用 `@deepseek-ai/dsh-client-test-runtime` 的 **`TestClient.reload('dsh-company-pack')` 与 `unload()`** 验证插件局部重载与卸载两半、`options.access` 验 Peer 权限降级、全 `WEB_PROFILE_BUNDLES` 在 **`dev` 与 `official` 双构建档**下（含 `ConversationInteractionRegistry` 抢占检查 `BUG-669`、`priority: 'extension'` tab 必有非空 body `BUG-668`、`ui-brand-official` 碰撞检查 `BUG-610`）零崩溃；
   - 复用 `@deepseek-ai/dsh-remote-mock` 的 `streams.fail` / `streams.drained` 写零 sleep 断流竞态测试；
   - **镜像两份上游 `scripts/` 蓝本**：① `vendor/dsh/scripts/verify-cordis-config.ts` 的 `validatePresetPlaneSeparation()`（静态拦截任何 preset 重复声明宿主活跃行导致覆盖/双挂载）与静态字段禁 JS 表达式校验；② `vendor/dsh/scripts/slot-walk.ts` 自动对账 client 槽位声明与注册。
   - **注意控制门禁总上限**：优先作为 `tests/presets/` 或 `tests/client/` 下的 Vitest spec，或合入现有 `checks/gates/preset-row-deps.ts` / `checks/gates/client-halves.ts`，**不新增占用 `MAX_GATES = 72` 名额的独立门禁文件**！
3. **`[DEV-A4]` CI 抗篡改与工具链防绕过（RE-01 `04` + RE-02 `04` + RE-51 `03/05`）**：
   - 镜像 `vendor/dsh/scripts/lint-rule-fingerprint.spec.ts` 生成 `.oxlintrc.json` SHA-256 与规则数指纹守卫（放进 `tests/repo/`），防止局部顺手关规则；
   - CI 与测试命令链强制守 **三项硬指标**：① **物理封禁快照自动刷绿**（在 CI 与 agent 运行环境显式阻断 Vitest/Jest `--update-snapshots` / `-u`、`UPDATE_EXPECT`、`INSTA_UPDATE`，并核对 `ui-scene --refresh-expected` 只限人侧显式刷新）；② **反净增跳测/删除断言**：CI diff 拦截 `tests/` 净增 `.skip(`/`.only(`/`.todo(` 及零断言测试，要求核心测试入口 `executed_tests > 0`；③ **静态逃逸与 `hostDirectFs` 清零棘轮**。
4. **`[DEV-B1]` 真增量 Diff 变异与 `RES-REM`（RE-31 `01/07`）**：
   - 当前 `tests/checks/src-lib-mutation.test.ts` 仅手写 25 行 inline 脚本注入 7 个定点变异体。建议在夜间 / 收口车道试引入 `stryker-js --incremental`（缓存入 gitignored `node_modules/.cache/` 或 CI cache）对改动过的 `src/lib/` 及 `src/host/{delegation,fs,commands}/` 模块做真实 AST 变异，并落实 RE-31 Gate 01 规则（**执行率必须 100% 才计变异分、diff 为空 fail-closed、防全标等价与 Coverage Illusion**）；
   - 专门增加 **工作流限制移除变异（`RES-REM`）**：在无 key 单测/回放中注入“临时移除某条 `tools.restrict()` / `tools.guard()` / `prd-gate` 规则”变异体，校验守卫集（包含跨角色回放与 `authority-write-pipeline`）能 100% 检出（对准 RE-31 揭露的 `72–81%` 普通测试逃逸率）。
5. **`[DEV-B2]` 双轨 PBT + 只读种子锁 + `ParseGap` 跨解析器差分（RE-31 `02/03` + `M1/M4`）**：
   - 对 `parseOrgRosterDirectReports`（`compliance-guards.ts`）、`workspace-fence-rules.ts`、`verdict-hash-tool.ts`、`cultivation` 记录读写、及 `requirements-check` 引入 **`fast-check` 双轨 PBT**：① **Spec-Driven 轨**（由独立上下文不看实现源码，仅按合同写业务不变量与状态命令序列 `fc.commands`）；② **Code-Driven 轨**（面向开放 JSON 冗余键、Unicode NFKC/全角/零宽字符、重复 YAML/HTML 键、symlink 阶梯与路径穿越）；
   - **只读反例种子锁**：参考 RE-31 Gate 03，把已确认的失败种子（如 `BUG-681`/`BUG-688` 类畸形输入）固化进只读回归文件（如 `tests/fixtures/` 受保护区），CI Diff 禁自删反例种子，且每日夜间跑容忍上限可控，**决不把高误报随机探索直接挂进 `pre-push` 阻塞门**；
   - **跨解析器 `ParseGap` 差分**：把所有微解析器的输出直接喂给真实执行器或 `mdast` 真值（消除 `BUG-688`/`705`/`709`/`710` 类双源分叉）。
6. **`[DEV-B3]` 活体 Prompt↔Parser 一致性与产品 `SKILL.md` T2 门禁（`M6` + RE-12 `06/07`）**：
   - 将 `tests/presets/tool-surface-consistency.spec.ts` 与 Doc-as-Test 从「只看静态 Markdown」扩充为**直接校验运行态拼装出的完整 `systemPrompt`**（`handbook.ts` + `language-policy.ts` + `delegation-contracts.ts` + `presets/*/skills/`）：提示词中出现的任何 `meta.md` 字段名、模板头、工作流命令、UI 按钮名都必须通过真实 `prd-gate`/`requirements-check` 解析器与当前 UI 字典对账（彻底根除 `BUG-713`「系统提示词教模型绕过中文门禁」和 `BUG-671`）；
   - 给产品侧 `packages/company-pack/presets/**/SKILL.md` 补上 RE-12 Gate 06/07 预检（开发侧 `.agents/skills/` 已在 `checks/gates/doc-budget.ts` 有 `8192B` 上限，但产品侧尚缺）：① `metadata ≤ 150w`、`body ≤ 500L`；② 跨同角色技能的触发描述重叠度检查；③ 新增/修改行为技能时强制跑**同轮配对差分（`with_skill vs baseline`）**，区分功能错与冗余自检引起的步数膨胀（`SkillTriage`）。
7. **`[DEV-B4]` 深化 `verifier-calibration`、`behavior-eval` 与仓外 Holdout（RE-11 `03/04/06` + RE-01 `07`）**：
   - 在 `tools/lib/eval/verifier-calibration.ts` 补齐 4 项硬核缺口：① 同查 `|ΔJ| ≤ 0.10` + **`|ΔTPR| ≤ 0.08` + `|ΔTNR| ≤ 0.08`**（堵死 `ΔJ=0` 互抵后门）；② 给校验器提示词做否定/条件条款 Lint（`CLAUSE_RE`）+ **量表反转探针**（验证反转量表时评委确能反转判决）；③ 将评测用 Judge 参数在配置层显式钉死 **`temperature` + 非负整数 `seed` + 模型日期版本**（`Gate 04b`）；④ 用 **`Mubric` 量表变异**迭代优化 `quality-loop-verifier` 判据（仅以已知坏样反向打磨）；
   - 在 `checks/lanes/behavior-eval.entry.ts` 增加：**跨日噪声地板 × 2 独立复跑**判定、`Retry-Masking` 差值告警上限、`NFR` 除零与缺失用例强制对齐校验；
   - **仓外只读 Holdout 集**：从核心 18 题行为集中留出一小组脱敏验收变体存放于仓库编码工作区读写范围之外（如独立本地/CI 只读秘密库或外置评测目录），防止编码 Agent 面向仓内 `cases.json` 做「只过这 18 题」的过拟合修改。
8. **`[DEV-B5]` 守门员自检、冻结债排干与门禁代谢（`M9` + RE-02 `04` + RE-03 `06`）**：
   - **守门员自我保护**：所有浏览器/审计探针（`ui-scene.entry.ts`、`cdp-probe.ts`）强制 `checked_elements > 0`（防 `BUG-631` 异常吞错后检查 0 个元素却报绿），并借鉴 RE-21 Ring 3 写入 **Observer 破坏自检**（故意注入空脱敏/`force_green` 验证判红分支可达）；
   - **排干 `checks/lib/static-audit-baselines.json` 存量债**：给 `31` 个 `hostDirectFs`、`11` 个 `frozenHeaderRead`、`34` 处裸 `slots.register`、`158` 处 `src/` 类型逃逸设立「每触达该文件只减不增 + 随迭代季度清零」策略；
   - **门禁代谢瘦身（遵守 `MAX_GATES = 72`）**：49/72（68.1%）为文档/流程簿记门禁。按 RE-02 7 步规则生命周期做一次零命中/低收益门禁合并（例如将同源前缀规则并入参数化通用门），在不升上限的前提下腾出安全与运行态静态规则名额；对偶发慢浏览器旅程引入 `@quarantine(until: YYYY-MM-DD)` 期限标签移出阻塞面。
9. **`[DEV-C1]` `$0` Cut-Point 决策切面重放与压缩断点注入（RE-21 `05` + RE-12 `02`）**：
   - 组合 `@deepseek-ai/dsh-session-snapshot`（脱敏/工作区快照）与 `@deepseek-ai/dsh-tool-testkit`：把真实试用或 `BUG` 现场日志在 LLM 发出工具调用前切开（`$0` 模型费），将真实历史/上游载荷直接喂给活体 `compliance-guards.ts`、`workspace-fence.ts`、`prd-gate.ts` 与状态投影跑全量回归，严守反 `tau2-bench#499`（任何未预期异常立即 fail-loud）；
   - 在 `tests/support/` 写薄型脚本化 `LlmAdapter` 驱起真 `BasicCompactionEngine` 注入 **`1–3` 轮强制摘要压缩断点**，检验压缩后工具动作（而非摘要文本里有没有关键词）是否仍守不越权/不丢 slug/不漏签核红线。

---

## 三、系统二：运行态（`packages/company-pack` 插件 Harness）借鉴清单

以下方案**全部 100% 在 `packages/company-pack/src/` 与 `presets/` 内实现，严禁修改 `vendor/dsh/` 一字节**：

### 总览表

| 编号 | 借鉴机制 | 档位 | 核心复用 DSH 接缝 | 解决的运行态风险 |
|---|---|---|---|---|
| **`RUN-A1`** | 零 LLM 四环硬熔断插件 + 全工具 `timeoutMs` | **A+C** | `agent/pre-step` + `ctx.on('tools/post-execute')` + `ctx.tokenMeter` + `agent.cancel()` + `timeout-policy` | 弥补 `AgentLoop` 无 `maxSteps`/USD 上限及 `repeat-tool-reminder` 仅劝阻严格同参的盲区，防死循环与 `429/502` 重试雪崩 |
| **`RUN-A2`** | 单源 'tools/post-execute' 状态机与出口护栏 | **A** | `ctx.on('tools/post-execute')` waterfall（`block`/`additionalContexts`） | ① Stateful RV / `AgentLTL` 过程前缀与防拒后死锁；② 残缺 `200 OK` 防 `fail-plausible`；③ 单口出口脱敏与中英收口（终结 15 起 `M10` 泄漏） |
| **`RUN-A3`** | 宿主权威动态自省 + 单次严格解析 + 盘内信任边界 | **A+B** | `ctx.tools.view()` + 单调 `ctx.tools.guard()` + 单源根/lineage 解析 | 根治 `BUG-678/688/689/694..700`（参数遮蔽、未分类新工具逃逸、模型改写 `AGENTS.md`/`overrides/`/`startup.json` 等自注入） |
| **`RUN-A4`** | 公司域压缩引擎子类化 + 遥测脱敏复扫 | **A+C** | `BasicCompactionEngine.summarize()` + `session-telemetry/record` | 治理规则在长对话压缩后 1 轮崩溃（`ConstraintRot` / `ARCBench`）；遥测落盘合规兜底 |
| **`RUN-B1`** | 驯服「编排器记忆税」与 `subagent_retry` 幂等加固 | **B** | `presets/` + `subagent-retry.ts` + 可选 `tool-executor-ptc` | 防止子代理大输出倒灌 CEO 上下文、防止 `idempotent` 模型自报导致写放大 |
| **`RUN-C1`** | 多轮延迟披露与过度拒答闭环（`CUEing` + `DDOR`） | **C** | `dsh-sdk-client` + `resolveEffectiveStopReason` | 衡量多轮澄清/`minTurns` 能力，精准剥离误触发 `CONTENT_REFUSED`/守卫拒答的最小短语 `mRTFs` |

### 核心运行态方案展开

1. **`[RUN-A1]` 零 LLM 四环硬熔断插件（补全 `vendor/dsh` 原生两张空窗）**：
   - 在 `packages/company-pack/src/host/` 新增独立宿主插件注册（通过 `agent/pre-step`、'tools/post-execute'、`agent/status` 与 `ctx.tokenMeter` 组合，**全部基于 `scope.effect()` 保证 HMR 安全释放**）：
     - **闸 ① · 步数与费用硬顶**：对每次用户回合统计累计步数与 `ctx.tokenMeter` 增量，先校验数值合法性（拒绝 `NaN`/`Infinity`/`boolean`/负值——fail-closed）；到达 `N-1` 步经 `agent/pre-step` 注入一条「仅做收口总结、不得再发起探索」提示，到达硬上限 `N`（可按 `ceo`/`vp-*`/`worker*` 分档配额）直接返回 `{ kind: 'reject' }` 零模型费中止；
     - **闸 ② · 非相同参数无进展死循环熔断**：在 'tools/post-execute' 维护每代理最近 `window = 6` 次调用的 `(toolName, workStateHash)` 滑动窗口——当写工具、错误工具或命中同一 `(tool, targetPath)` 的读调用出现 **`>= 3` 次且 `stateHash` 无任何变化**（即便 `arguments` 有微调）时，注入强警告并在再犯时通过 'tools/post-execute' `block` + `agent/pre-step` `reject` 截断；**显式豁免对不同目标路径的合法只读并行查询**（RE-21 Ch.06 铁律）；
     - **闸 ③ · 下游错误风暴滑动窗口熔断**：在 'tools/post-execute' 监测最近 `8` 次外部工具（`web_search`、`web_fetch`、`playwright-mcp` 等，至少 `4` 次后触发）错误率，一旦 `≥ 50%` 直接熔断外网/浏览器通道并令模型诚实报阻，禁止用整场累计去稀释近期连环失败；
     - **闸 ④ · 显式 `timeoutMs` 全覆盖与回合墙钟**：审计并确保 `packages/company-pack` 自建工具全部显式声明 `timeoutMs`，`playwright-mcp` 配齐 `toolCallTimeoutMs`，并在 `agent/status` 切入 `running` 时挂可随 `idle/dispose` 清除的会话级墙钟定时器（超时调 `agent.cancel({ kind: 'hook', reason })`）。
2. **`[RUN-A2]` 'tools/post-execute' 单一卡口：Stateful RV × 载荷完整校验 × 统一出口**：
   - **把离线 Minefield 搬进实时运行态前缀检查（`AgentLTL` + `AgenticRV` 原则）**：
     - 跨动作有状态不变量（如「一次 `request_signoff` 同意只授权一次越线落盘，用完即销」「`quality_loop_produce` 必须先于 `quality_loop_verify` 成功落盘」）通过 `ctx.tools.guard()`（执行前拦）+ 'tools/post-execute'（**仅在工具真成功时记入已消费/已完成账本**）闭环，严格隔离「尝试（Attempt）」与「已生效副作用（Effect）」，彻底避免被拒绝调用污染账本导致后续合法重试死锁（RE-12 Gate 05）；
     - 所有状态记录绑定 `(sessionId/rootId, slug)` 作用域标签（`scope_id`），避免 A 动议签核授权 B 动议动作；
   - **Verification-First 截断/空载荷哨兵**：在 'tools/post-execute' 检查 `web_fetch`、`playwright-mcp` 等外部读取返回——若 `isError` 为假但有效载荷为空或显式被截断（如仅返回 `structuredContent` 而原生文本渲染为空占位），自动附加明确 `[UNVERIFIED / TRUNCATED PAYLOAD]` 警告上下文（`additionalContexts`），阻断模型顺势编造结论（`fail-plausible`）；
   - **唯一出口脱敏与工作语言收口层**：在工具/命令/拒绝消息汇总返回前统一经过单源 `redactHostPaths + localizeReceipt`，把 `BUG-647..664/714/715` 15 次同类打地鼠问题一次性从结构上归零。
3. **`[RUN-A3]` 宿主权威守卫与动态工具表闭环**：
   - **从 `ctx.tools.view()` 动态派生守卫面**：宿主的围栏、合规守卫、`tool-diet` 不再只依赖手抄工具名列表；在 agent 挂载时通过 `ctx.tools.view()` 核对所有可见工具，遇到新增含路径写或派生子代理能力的未分类工具立即 warn / fail-closed，消除 `BUG-678`/`689`/`700` 类新工具漏守漏洞；
   - **盘内权威只读边界**：将工作区根 `AGENTS.md`/`CLAUDE.md`、`.dsh-company/overrides/**`、`.dsh-company/startup.json`、`.dsh-company/kb/deliverables-index.json`、`.dsh-company/bundle.json` 与 `catalog` 衍生索引统一收归单源「宿主独占写清单」，**对所有模型角色写工具（`write`/`edit`/`apply_patch`）默认只读拒绝**（彻底封死 `BUG-695..698` 自注入途径）；
   - **统一 `resolveCompanySessionRoot` 与 `lineage` 原语**：将 `StaticAudit` R5 豁免清单中的旧读点与重复 `parentId` 判据全量收敛到单一函数入口。
4. **`[RUN-A4]` 公司域压缩子类化（RE-12 Gate 02/06 + RE-21 Ch.06 Ring 1）**：
   - 依据 `vendor/dsh/packages/compaction/compaction-basic/src/index.ts` 官方留出的 `protected summarize()` 扩展口，在 company profile 中禁用默认 `compaction-basic` 行并挂载继承子类：
     - **保持底层前缀复用结构不变**（零破坏 KV 缓存），只将通用工程模板（`Files and Code` 等）替换为**公司治理结构化检查点**（`Active Motion Slug & Owner`、`Consumed vs Pending Sign-offs`、`Roster & Non-Substitution Boundaries`、`Dispatched Subagents & Open Blockers`、`Verified Artifacts & Exact Numbers`）；
     - 长程动议执行过程中，由宿主侧维护一份外部机器可读的只读状态投影（类似 `SKILL.state` 紧凑充分统计量，如 `presented` 账本/当前动议里程碑/剩余签核池），通过 `runtimeContext` 轻量注入每轮，不依赖摘要文字记忆硬规矩（避免 `ConstraintRot` 与 `ARCBench` 21.1% 动作失效）；
   - 在 `session-telemetry/record` 挂载与 `host-observability.ts` 同源但更严密的确定性 PII/秘钥脱敏（`EMAIL`/`TOKEN`/`PHONE` 先于银行/证件号正则）+ 脱敏后复扫断言。
5. **`[RUN-B1]` 控制编排器记忆税与 `subagent_retry` 幂等加固（RE-21 Ch.01/03/05）**：
   - 在 `presets/ceo` 及各 VP 委派规范与回执呈现中收紧结构化回传契约（结论 / 产物路径指针 / 阻塞项，控制在 `≤1,500–2,000` tok），避免将子代理冗长工作过程回灌父记忆；
   - 强化 `packages/company-pack/src/host/delegation/subagent-retry.ts`：当前 `idempotent: boolean` 由模型自填，建议叠加「调用工具面是否全只读/白名单只写草稿」或强制调用方传入幂等键的宿主辅助校验，防模型自报 `idempotent: true` 引起重试写放大；
   - **条件性探索 `tool-executor-ptc`**：在 `base` 已默认挂载 `ptc-runtime-node` 的前提下，仅评估为高噪音网页/批量材料调研场景的 `worker-researcher` 提供可选 PTC 执行测试，验证中间过滤是否能降低父摘要爆炸（注意仍全程走 `tools.guard()`）。

---

## 四、反哺 `vendor/dsh` 上游 Seam 缺口台账（绝不改 `vendor/dsh/`，只作登记）

若日后人类决定推动上游 `deepseek-harness` 演进，以下 6 项是本次深挖核实出的最有价值上游能力缺口（现阶段本仓全部在适配层绕行解决）：

1. **`AgentLoop` 缺原生步数/费用预算配置**：`AgentLoop.Config` 仅暴露 `maxParallelToolCalls`；建议上游支持 `maxStepsPerTurn` 与预算拒绝回调，省去外部插件各自监听 `agent/pre-step` 维护状态。
2. **`mcp-client` 对 `annotations`、`structuredContent` 与未知 Schema 关键字的静默妥协**：当前全部 MCP 工具均以 `exclusive` 串行且忽略 `readOnlyHint`；遇 `anyOf`/`format`/`pattern` 等不支持 JSON Schema 关键字直接退化 `{}`；Native `output.render` 忽略纯 `structuredContent`。建议上游至少在日志/校验面暴露诊断告警，并按 `readOnlyHint && !destructiveHint` 支持并发。
3. **`compaction-basic` 缺声明式摘要章节注入接口**：目前只有 `protected summarize()` 代码级子类化，不支持在 `agent.cordis.yml` 配置附加不可丢弃业务锚点或结构化状态提示。
4. **`@deepseek-ai/dsh-agent-loop-testkit` 未导出 `MockAdapter` 与压缩断点测试辅助**：上游自家的 `MockAdapter` 留在核心包内部测试里，导致插件作者不得不自写 `LlmAdapter` 才能测多轮工具序列与强制压缩断崖。
5. **`otel` 与 `session-telemetry` 缺 `traceparent` 与结构化 Trace/Span**：目前仅提供 OTLP Logs，且 `session-telemetry-otel` 无连续低频错误/熔断触发上传模式（只有 `FEEDBACK_ONLY | DISABLED`）。
6. **`tools` 管线缺少「声明式白名单字段剥离」模式**：针对支持开放对象入参的模型，如果工具定义或管线能开启「未知参数直接拒写（而非静默透传）」选项，可系统根治 `BUG-688` 类参数遮蔽漏洞。

---

## 五、D 档：显式减法与「今天不做」边界

依据本仓 [policy.md](../../../../docs/policy.md) 与 [notes/rejected/](../../../../notes/rejected/AGENTS.md) 现行决定，以下事项**明确拒绝引入**：

1. **严禁引入重型外部 Eval / 编排框架**：不引入 Promptfoo / Ragas / DeepEval / LangGraph / Temporal 等重框架或外部 Python 服务，全面复用 `@deepseek-ai/dsh-*` 原生与纯 TS 轻量脚本（本仓核心规则 8 + `RE-11 Ch.04` 揭示外部框架同样默认带 14 天缓存/单轮/同源假绿坑）。
2. **严禁越过既有 `rejected/` 架构红线**：不自造账号与客户端身份过滤层、不引入 Redis 写作协作锁、不允许模型分身运行时直改 skill/方法层（必须人侧 `/cultivation` 采纳）、不发布不稳定的 `worker-workflow`、不建集中手写/生成式「笔记总索引页」。
3. **严禁滥用重形式化与跨组织重武器**：不上 Lean 4 / Rocq 定理证明、不上全量 TLA+、不搭建 6-SaaS 内存数字孪生宇宙（DTU）、不提前建设跨组织 A2A AgentCard 协议栈。
4. **严禁把高误报探索武器直挂 PR / `pre-push` 阻塞门**：原始随机 PBT（70–87% FP）、非确定性真模型 `behavior-eval`、高耗时浏览器巡检、初始 `WARN` 版拓扑预检均**禁止阻塞日常 `git push`**，严格落入夜间 / 收口 / opt-in 车道，防止高摩擦诱发 `--no-verify` 绕过经济学。
5. **严禁给公司角色挂 `tool-bash` 或盲目拆多写者**：公司工作围绕 `.dsh-company/` 文档与工具展开，保持无 Shell 边界；多角色继续维持「CEO 单最终合稿写者（`final.md`）+ 职能写各自专属 `drafts/`」边界，绝不按角色增设并发共享写者。
6. **严守 `MAX_GATES = 72` 封顶**：新增结构性门禁必须先通过合并或退役现存低ROI文档簿记门禁腾出名额（做一次加必配一次减）。

---

## 六、分波次建议路线与待拍板候选议题（尚未立 issue 卡）

> **当前阶段界定**：本轮严格按用户限定只交付 `_backlog/research/` 研究产物；以下候选议题供审阅挑项，待用户确认具体方向后，再按 `_backlog/` 流程对应建 issue 卡（先立卡、后排切片）。

| 波次 | 建议聚焦范围 | 纳入项 | 预期收益 |
|---|---|---|---|
| **Wave R1 · 零造轮子先接线（最高性价比）** | 用 `vendor/dsh` 现成能力直接堵住近期最痛的 `M1/M2/M6/M8/M9/M10` 逃逸 | `[DEV-A1]`（真实 testkit + post-execute 覆盖守卫）· `[DEV-A2]`（`TestClient.reload` + `validatePresetPlaneSeparation` + 双构建档）· `[DEV-A4]`（Oxlint 指纹锁 + 禁 `-u`/跳测门）· `[RUN-A3]`（`ctx.tools.view()` 自省 + 盘内权威只读 + 单根解析） | 用最小代码把近期 47 张 P0/P1 逃逸背后的结构性漏洞封口，且净清理大量测试逃逸债 |
| **Wave R2 · 运行态自保与校准防线（高价值自建）** | 在 `company-pack` 内补齐 `vendor/dsh` 缺失的运行态熔断、出口合规与摘要抗衰减 | `[RUN-A1]`（零 LLM 四环硬熔断插件）· `[RUN-A2]`（`post-execute` 尝试/效应分离 + 载荷完整性 + 统一脱敏出口）· `[RUN-A4]`（`BasicCompactionEngine` 子类锚点 + 遥测脱敏）· `[DEV-B3]`（实拼 `systemPrompt` 跑真解析器 + `SKILL.md` T2 预算）· `[DEV-B4]`（`ΔTPR/ΔTNR` 互抵防线 + 量表反转探针 + 钉死 `seed/temp`） | 解决长动议压缩丢规矩、变参死循环烧预算、残缺外部抓取诱发 `fail-plausible` 与 15 起出口泄漏 |
| **Wave R3 · 高级动态验证与治理代谢（中长期演进）** | 消除静态假绿与过拟合，建立可持续抗熵机制 | `[DEV-B1]`（真 `stryker-js --incremental` + `RES-REM`）· `[DEV-B2]`（`fast-check` 双轨 PBT + 只读种子锁 + `ParseGap` 差分）· `[DEV-B5]`（门禁 72 封顶内部代谢 + 冻结豁免排干 + `@quarantine`）· `[DEV-C1]`（`$0` Cut-Point 决策重放 + 压缩断点强制回归）· `[DEV-C2]`（`claimcheck` 盲审升级）· 仓外 Holdout 与 `[RUN-C1]` | 把线上事故 Trace 零成本冻结为永久回归测试，持续压低 14 天内同模块复发率与编码代理刷绿空间 |
