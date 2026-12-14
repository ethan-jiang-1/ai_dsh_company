---
status: 已定性
opened: 2026-12-14
---

# single-agent-engineering 全 Harness 借鉴研究：生产态 × 运行态 × DSH 原生优先

> 问题：结合本仓开发态（生产态）与插件运行态两套 Harness 的现状、Git 与 704 缺陷逃逸史及 `vendor/dsh`（`dsh-v0.2.2-rc.5`）原生能力边界，系统挖掘 `../ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering` 及其上游 `20-*` 知识库中可借鉴的机制，回答「哪些 `vendor/dsh` 原生已供先用满、哪些现有防线需去假绿、哪些属真空白需补充、哪些坚决不做」。
> 消费者：—（用户 2026-12-14 显性立题，面向后续研发与运行质量演进决策）
> 产出的卡：[2026-12-14-harness-infra-upgrade.md](../../settled_issues/2026-12-14-harness-infra-upgrade.md)
> 结论：已完成一轮 8 项源码纠偏、EXP-1–7 实跑验证与 18 项基础设施三路对抗拆弹，收敛为 4 波 7 切片正式实施计划并立卡推进，已全数落地并结项归档（详见 [实施 Note](../../../../notes/implemented/process/2026-12-14-harness-infra-upgrade.md)）。
> 归档：2026-12-14

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-14-escape-forensics-and-dsh-native-audit.md](2026-12-14-escape-forensics-and-dsh-native-audit.md) | 地基盘点：双系统上下文、704 缺陷逃逸法医归因（`M1–M10`）与 `vendor/dsh`（`dsh-v0.2.2-rc.5`）运行态/开发态原生能力及未用满接缝全盘点 | 2026-12-14 |
| [2026-12-14-single-agent-engineering-deep-digest.md](2026-12-14-single-agent-engineering-deep-digest.md) | 外部知识包深挖：`MODEL.md` 与 `single-agent-engineering` 跨接全部 10 条上游线（RE-01/02/03、RE-11/12 全 7 门禁、RE-21/22、RE-31/41/51）核心机制、定量门槛、反例边界与 TS/Node 切口剥皮 | 2026-12-14 |
| [2026-12-14-borrowing-blueprint-dev-and-runtime.md](2026-12-14-borrowing-blueprint-dev-and-runtime.md) | 双向借鉴蓝图：按「A 档 DSH 原生接线 → B 档防线去假绿与清债 → C 档真空白补充 → D 档显式减法」拆出生产态 `[DEV-*]` 与运行态 `[RUN-*]` 方案、上游 Seam 缺口台账及待拍板候选卡清单 | 2026-12-14 |
| [2026-12-14-experiments-and-landing-decisions.md](2026-12-14-experiments-and-landing-decisions.md) | **正式实施计划（Execution Plan，三路对抗复核定稿）**：拆解 18 项深坑前置防爆方案、4 波 7 切片施工规格、门禁 72→57/58 安全收敛与机械联动清单（**待拍板立卡主入口**） | 2026-12-14 |

---

## 一、研究缘起与用户原始约束（完整上下文交接）

本研究源自 2026-12-14 用户多轮连续输入。为确保后续**独立评审 Agent** 在无对话历史的情况下也能准确理解立题意图与评判标准，先钉死五项原始约束：

1. **双系统联看（生产态 × 运行态）**：必须区分两套质量控制系统——① **生产态（开发态 Repo Harness）**：保护本仓源码、文档、门禁与发版质量的研发护栏；② **运行态（`packages/company-pack` 插件 Harness）**：保护用户使用桌面高管幕僚团期间的模型交互、权限、持久化、委派与客户端 UI 运行质量。禁止做“对象平移”，需分别评估借鉴点在两个系统上的适用性。
2. **外部知识输入源**：要求彻底深挖同级外部研究仓 `../ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering/` 及与之相连的上游研究结论，作为灵感库与反例库，而不是机械照搬模板。
3. **DSH 原生手段绝对优先（且零字节改动 `vendor/dsh/`）**：必须结合 `vendor/dsh/`（`dsh-v0.2.2-rc.5`）既有组件、工具管线、钩子、测试套件与工程脚本进行方案设计——**优先深度挖掘并接满原生机制，确属原生缺口才在本仓适配层补充**；同时严守本仓最高宪章：**`vendor/dsh/` 绝对只读，不得改动一字节**。
4. **以 Git 历史与历史漏 Bug 为校准锚**：结合本仓 Git 历史与 704 张已修缺陷卡（`BUG-007..715`）深挖「为什么已有大量门禁与测试却依然漏掉如此多 bug」，据此校准高优先级借鉴方向，避免脱离本仓真实失效模式空谈方法论。
5. **本轮产出边界**：当前仅在 `_backlog/research/` 下完成研究与规划，**严禁改动仓库代码、门禁、合同文档、`_backlog/issues/` 或 `vendor/dsh/`**；待独立评审指出错漏、去伪存真并由用户最终拍板后，再按 `_backlog/` 流程对应建 `issue` 卡推进实施。

---

## 二、全部信息来源与精确锚点（一手溯源清单）

所有数字、结论与建议均直接源自下列可核查的一手材料（按本仓 `md-links` 与 `tracked-portability` 规则，仓外路径一律用相对/`$HOME` 代码跨度，禁写含本地用户名的绝对路径或仓外相对 Markdown 链接）：

### 2.1 外部研究知识仓（只读输入源）

- **仓库位置与远端**：同级目录 `../ai_dev_harness_testing/`（或 `$HOME/ai_dev_harness_testing/`），远端 `git@github.com:ethan-jiang-1/ai_dev_harness_testing.git`。
- **审计锁定提交**：`72271ad15c2af9d3a8755e134ee3bd8e23649d34`（`2026-12-14`，`polish(40-for-coding-agents): close all P1/P2 audit findings and de-duplicate §5.1 into trade-off axes`）。
- **核心入口文件（4 份）**：
  - `../ai_dev_harness_testing/MODEL.md`（跨 SUT 四轴模型、Oracle 二维、六条跨对象不变量与对象平移禁令）
  - `../ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering/README.md`
  - `../ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering/BRIEF.md`（Pre/In/Boundary/Post 五种状态切入地图、5 语言底座与主动留白边界）
  - `../ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering/probes-and-gates-map.md`（§1 四拍 × §2 资产 × §3 四类隐蔽 Bug × §4 语言切口 × §5 五条启发式追问）
- **精确跨接的 10 条上游研究 deliverables 目录（均位于 `../ai_dev_harness_testing/`）**：
  - 传统与工程底座：`../ai_dev_harness_testing/20-deliverables-traditional/re-01-test-strategy`、`../ai_dev_harness_testing/20-deliverables-traditional/re-02-harness-engineering`、`../ai_dev_harness_testing/20-deliverables-traditional/re-03-e2e-and-exploratory`
  - 单体 Agent 评测与运行态 7 门禁：`../ai_dev_harness_testing/20-deliverables-single-agent/re-11-agent-eval-engineering`、`../ai_dev_harness_testing/20-deliverables-single-agent/re-12-agent-runtime-contracts-and-simulation-testing`
  - 多环/编排韧性与协议互操作：`../ai_dev_harness_testing/20-deliverables-multi-agent/re-21-multi-agent-orchestration-and-resilience-testing`、`../ai_dev_harness_testing/20-deliverables-multi-agent/re-22-cross-boundary-interop-hitl-and-load-testing`
  - 经典动态验证、形式化分析与 Tests-as-Data：`../ai_dev_harness_testing/20-deliverables-classics-dynamic/re-31-dynamic-verification-weapons`、`../ai_dev_harness_testing/20-deliverables-classics-formal/re-41-formal-sim-and-analysis`、`../ai_dev_harness_testing/20-deliverables-classics-craft/re-51-tests-as-data-and-constrained-dsls`

### 2.2 `vendor/dsh` 原生权威源码（只读子模块）

- **锁定钉位**：`dsh-v0.2.2-rc.5` @ `9c2670d3bce5275e0d1610272958121af87787bb`（唯一人读簿记见 [AGENTS.md](../../../../AGENTS.md)）。
- **运行态核查包锚点**：
  - 默认包组合与 Web 配置：`vendor/dsh/packages/bundle/base`、`vendor/dsh/packages/bundle/web-app`
  - 核心循环与工具管线：`vendor/dsh/packages/core/agent`、`vendor/dsh/packages/core/agent-loop`、`vendor/dsh/packages/core/tools`、`vendor/dsh/packages/core/tool-executor-ptc`
  - 守卫、压缩、溢出与预算：`vendor/dsh/packages/guard/repeat-tool-reminder`、`vendor/dsh/packages/guard/timeout-policy`、`vendor/dsh/packages/compaction/compaction-basic`、`vendor/dsh/packages/compaction/compaction-tool-result-pruner`、`vendor/dsh/packages/compaction/compaction-image-offload`、`vendor/dsh/packages/spill/spill-policy`、`vendor/dsh/packages/spill/spill-local`、`vendor/dsh/packages/llm/llm-retry`、`vendor/dsh/packages/llm/token-meter`
  - 会话、遥测、MCP 与实验包：`vendor/dsh/packages/session/session-checkpoint-policy`、`vendor/dsh/packages/session/session-telemetry`、`vendor/dsh/packages/session/session-telemetry-otel`、`vendor/dsh/packages/telemetry/otel`、`vendor/dsh/packages/mcp/mcp-manager`、`vendor/dsh/packages/mcp/mcp-client`、`vendor/dsh/packages/experimental/browser-use-playwright-mcp`、`vendor/dsh/packages/experimental/hook-protocol`、`vendor/dsh/packages/experimental/auto-review`
- **开发态测试支持包锚点（`vendor/dsh/packages/test-support/` 全部 8 个子包）**：
  - `vendor/dsh/packages/test-support/tool-testkit`
  - `vendor/dsh/packages/test-support/llm-mock-server`
  - `vendor/dsh/packages/test-support/session-snapshot`
  - `vendor/dsh/packages/test-support/llm-replay`
  - `vendor/dsh/packages/test-support/client-runtime`
  - `vendor/dsh/packages/test-support/remote-mock`
  - `vendor/dsh/packages/test-support/loader-smoke`
  - `vendor/dsh/packages/test-support/agent-loop-testkit`
- **上游仓库纪律脚本蓝本（`vendor/dsh/scripts/`）**：
  - `vendor/dsh/scripts/verify-cordis-config.ts`、`vendor/dsh/scripts/lint-rule-fingerprint.spec.ts`、`vendor/dsh/scripts/verify-type-equiv.ts`、`vendor/dsh/scripts/slot-walk.ts`、`vendor/dsh/scripts/verify-no-bare-dispatcher.ts`、`vendor/dsh/scripts/pre-merge-check.ts`、`vendor/dsh/scripts/change-scope.ts`

### 2.3 本仓（`ai_dsh_company`）基线源码、治理合同与逃逸史取证入口

- **审计代码基线**：`acac1d868648e399a0af4418c60f1dd1b8882a52`（`packages/company-pack` 版本 `0.13.1`）。
- **治理宪章与测试合同**：[AGENTS.md](../../../../AGENTS.md) · [architecture.md](../../../../docs/architecture.md) · [testing.md](../../../../docs/testing.md) · [policy.md](../../../../docs/policy.md) · [dev-loop.md](../../../../docs/guides/dev-loop.md) · [external.md](../../../../docs/reference/external.md) · [tests/README.md](../../../../tests/README.md) · [failure-classes.md](../../../../tests/failure-classes.md) · [checks/README.md](../../../../checks/README.md) · [notes/rejected/](../../../../notes/rejected/AGENTS.md)。
- **Git 与 704 缺陷逃逸取证数据源**：
  - 逃逸审计脚本：`checks/audit/escape-rate-audit.ts`（90d / 30d / 7d 窗口）与 `checks/lib/static-audit-baselines.json`、`checks/lib/company-static-audit.ts`
  - 冷账水位与热池缺陷卡：`_backlog/_archive/ledger.json`（`maxPrunedBugId: 608`）与 `_backlog/_archive/fixed_bugs/`（107 张 L0 热池卡 `BUG-609..715`，含 `6a52bd1f` `BUG-669..680` 批次、`02750982` `BUG-681..715` 批次及随后的 `b42f133e` 至 `1088bcfa` 多轮盲审补口链）
- **运行态与生产态对照代码面**：
  - 插件入口与宿主模块：`packages/company-pack/cordis.patch.yml`、`packages/company-pack/src/index.ts`、`packages/company-pack/src/host/`（含 `commands`、`cultivation`、`delegation`、`fs`、`language`、`ledger`、`logging`、`prompt`、`run-bundle`、`startup`、`workspace`）及 `packages/company-pack/presets/`
  - 门禁、车道、评测与典型测试：`checks/gates/`、`checks/lanes/`、`tools/lib/eval/`、`tests/host/contract/`、`tests/presets/tool-surface-consistency.spec.ts`、`tests/checks/src-lib-mutation.test.ts`

---

## 三、研究原则与四篇材料导读

1. **先盘地基再谈借鉴**（[材料 1](2026-12-14-escape-forensics-and-dsh-native-audit.md)）：先把本仓双系统现状、`BUG-007..715` 提炼的十大逃逸机理（`M1–M10`）以及 `vendor/dsh` 哪些原生在跑、哪些零消费、哪些真没有盘透，避免盲目从外部引入重复或与 DSH 正交的方案。
2. **保留量化门槛与反例边界**（[材料 2](2026-12-14-single-agent-engineering-deep-digest.md)）：从 `MODEL.md` 与 `single-agent-engineering` 跨接的 10 条上游线中剥离出定量阈值、已知假绿陷阱（如 `Green CI`、`MCB/Mubric`、`ConstraintRot`、`ARCBench`、`Silent Corruption`、`Retry-Masking`）与 TS/Node 适用界线。
3. **四档分流与可拍板路由**（[材料 3](2026-12-14-borrowing-blueprint-dev-and-runtime.md)）：严格按「**A 档 DSH 原生先接满 → B 档现有防线去假绿与清债 → C 档原生真空白按需补 → D 档显式减法（不做清单）**」拆出生产态 `[DEV-*]` 与运行态 `[RUN-*]` 方案，同时受 `policy.md` 的 **`MAX_GATES = 72`** 与 `notes/rejected/` 红线硬约束。
4. **正式实施计划与三路对抗复核定稿**（[材料 4](2026-12-14-experiments-and-landing-decisions.md)）：**Execution Plan 主入口**——在 8 项一手纠偏与 `EXP-1..EXP-7` 实证之上，经三路基础设施与 DSH 接缝深度复核拆除 18 项隐藏深坑（含同步 `tools.guard`、`scopeParentOf` 工具裁剪、`handbook` 与动态不变量分拆、现有双层棘轮对齐及 72→57/58 安全收口），收敛为 4 波 7 切片施工规格与先红后绿总验收。

---

## 四、给评审 Agent 与人类维护者的交接状态（Execution Plan 待拍板）

一轮预设问题与二轮基础设施三路对抗审查现已在 [材料 4（Execution Plan）](2026-12-14-experiments-and-landing-decisions.md) 全部闭环并拆除 18 项深坑；请直接审阅 [材料 4 §1–§4](2026-12-14-experiments-and-landing-decisions.md) 并决定是否按 Wave 1–4 顺序于 `_backlog/issues/` 正式立卡推进：

1. **纠偏核销（已闭合）**：已核实 72 门禁真实分布（A+B = `25/72`）、`pipeline.ts` 与 `ctx.tools.guard()` 的 fail-closed 边界、`ToolsService.view()` 为 `private`、`BasicCompactionEngine` 未公开导出而应改用 `ctx.systemPrompt.context({ required: true })`、`'session-telemetry/record'` 仅响应 `feedback/*`、`mcp-client` 仅降级 `outputSchema`，以及本仓既有 `verifier-calibration` / `behavior-eval` / `cdp-probe` / `skip-budget` / `TestClient` 覆盖界线。
2. **逃逸率拆解与热点纠偏（已闭合）**：已拆清 107 张 L0 卡的四大互斥来源（修复回归与漏扫 36 例、存量揭盖 34 例、大爆炸引入 23 例、DSH `0.2.1 → 0.2.2-rc.5` 升 pin 14 例）及 10 个盲审追捉提交；`EXP-7B` 实证 `extractBugModules` 全文正则虚高了 `checks/lanes/ui-scene.entry.ts`（`21 -> 4`）。
3. **本目录门禁合规清单（改动必守）**：
   - 改动后务必运行 `pnpm verify` 与 `pnpm test tests/tools/backlog-liveness.spec.ts`；
   - **四项高频踩坑边界**：① `tracked-portability`：文中禁止出现真实家目录前缀（如本机用户名路径片段），仓外仓库请始终写 `../ai_dev_harness_testing/...` 或 `$HOME/...`；② `md-links`：禁止用 Markdown 行内链接写法指向仓外路径（仅使用反引号代码跨度）；③ `bare-path`：反引号内若直接以本仓一级目录前缀（含 `tools/`、`docs/`、`checks/`、`tests/`、`notes/`、`packages/`、`vendor/`、`_backlog/` 等）开头，会被当作仓内真实路径核验存在性——因此 Cordis 钩子名请写 `'tools/post-execute'` / `` `ctx.on('tools/post-execute')` ``，勿直接反引号写成仓库 `tools/` 下路径形式；④ `pin-currency`：正文出现 `dsh-v` 字面量必须写全当前钉位 `dsh-v0.2.2-rc.5`（除非同句显式标历史语义）。

---

## 五、实验脚本与可复现命令索引（`EXP-1` 至 `EXP-7`）

> 所有实验脚本与配置文件均严格收口于 `experiments/` 子目录，**零修改核心源码、门禁或 `_backlog/issues/`**。

| 文件 | 对应实验与复现命令 | 验证目的 |
|---|---|---|
| `_backlog/research/single-agent-harness-borrowing/experiments/vitest.experiments.config.ts` | 归并根 `vitest.config.ts` 并仅匹配 `experiments/*.exp.ts` | 在不污染 `pnpm test` 主赛道前提下复用 `vendor/dsh` test-support 别名 |
| `_backlog/research/single-agent-harness-borrowing/experiments/vitest.exp4-mut.config.ts` | 供 `exp4` 内存变异使用的独立 Vitest 配置（按单轮目标加载插件） | 支持无盘面落地的内存 Vite Transform 变异注入 |
| `_backlog/research/single-agent-harness-borrowing/experiments/exp1-vendor-seams-and-config-audit.ts` | `pnpm exec tsx _backlog/research/single-agent-harness-borrowing/experiments/exp1-vendor-seams-and-config-audit.ts` | 审计 Cordis 平面冲突、`slot-walk`、preset 剪枝件与 MCP/工具超时 |
| `_backlog/research/single-agent-harness-borrowing/experiments/exp2-dsh-native-runtime-seams.exp.ts` | `pnpm exec vitest run --disable-console-intercept --config _backlog/research/single-agent-harness-borrowing/experiments/vitest.experiments.config.ts _backlog/research/single-agent-harness-borrowing/experiments/exp2-dsh-native-runtime-seams.exp.ts` | 实测 `repeat-tool-reminder` + 无进展断路、`required` 抗压缩、`PostToolDecision` 与 `finalizeContent` |
| `_backlog/research/single-agent-harness-borrowing/experiments/exp3-live-adversarial-fuzz-probe.exp.ts` | `pnpm exec vitest run --disable-console-intercept --config _backlog/research/single-agent-harness-borrowing/experiments/vitest.experiments.config.ts _backlog/research/single-agent-harness-borrowing/experiments/exp3-live-adversarial-fuzz-probe.exp.ts` | Fuzz 探测 `redactHostPaths`、`subagent_retry` 混语/路径泄漏、`pre-execute` fail-open、RTL/大小写/多键/verdict 边界 |
| `_backlog/research/single-agent-harness-borrowing/experiments/exp4-inmemory-resrem-mutation.ts` | `pnpm exec tsx _backlog/research/single-agent-harness-borrowing/experiments/exp4-inmemory-resrem-mutation.ts` | 零落盘内存注入 10 个历史逃逸变异体，揭露 `register-s1-ux` `BUG-691` 单测幸存问题 |
| `_backlog/research/single-agent-harness-borrowing/experiments/exp5-client-hmr-reload-and-official-bundles.exp.ts` | `pnpm exec vitest run --disable-console-intercept --config _backlog/research/single-agent-harness-borrowing/experiments/vitest.experiments.config.ts _backlog/research/single-agent-harness-borrowing/experiments/exp5-client-hmr-reload-and-official-bundles.exp.ts` | `FULL_COMPANY_ROSTER` `reload/unload` 清理、断流恢复与 `PROTECTED_PLUGINS` 对账 |
| `_backlog/research/single-agent-harness-borrowing/experiments/exp6-cutpoint-replay-from-snapshots.exp.ts` | `pnpm exec vitest run --disable-console-intercept --config _backlog/research/single-agent-harness-borrowing/experiments/vitest.experiments.config.ts _backlog/research/single-agent-harness-borrowing/experiments/exp6-cutpoint-replay-from-snapshots.exp.ts` | `@deepseek-ai/dsh-session-snapshot` + `tool-testkit` 14ms `$0` 回放 13 个实录与历史切点 |
| `_backlog/research/single-agent-harness-borrowing/experiments/exp7-gates-timing-and-escape-repair.ts` | `pnpm exec tsx _backlog/research/single-agent-harness-borrowing/experiments/exp7-gates-timing-and-escape-repair.ts` | 72 门禁逐一计时与 10 簇 `72 -> 48` 收敛测算 + `extractBugModules` 全文 vs `改动面：` 修复对比 |
