---
topic: agent-eval-and-harness-evolution
intent: 对照外部研究手册 RE-01 / RE-02 / RE-04 审计本仓现状，分清已达标强项与真实缺口并定型四波次演进次序
---

# RE-01 / RE-02 / RE-04 缺口审计与本仓演进次序（2026-11-29）

> 外部参考源：维护者本机研究树 `ai_dev_harness_testing/20-deliverables/{re-01-test-strategy, re-02-harness-engineering, re-04-agent-eval-engineering}`（只读参考，不写绝对路径；本仓不建外部强依赖）。
> 盘点基线：2026-11-29 测试资产整备 Wave 1–4（提交 `12de1183..c3bc4e7d`）与 2026-11-28 运行态观测（`pnpm diagnose --tree`）落地之后的 `HEAD`。

## 1. 先立基线：本仓呈现「研发侧 L2+ vs 产品 Agent 侧 L0.5」结构性不对称

### 1.1 研发侧已建强的底座（不重复造轮子）

对照 `RE-01`（测试策略）与 `RE-02`（Coding Harness 控制面），本仓已经落地大量高质量确定性防线：
- **入口与文档预算**：根 [AGENTS.md](../../../../AGENTS.md) 99 行、[`packages/company-pack/content/AGENTS.md`](../../../../packages/company-pack/content/AGENTS.md) 37 行，由 `doc-budget`（UTF-8 字节 5% headroom + 350 字符反正文墙）机械守卫；
- **分层证明与 DSH 原生下沉**：[docs/testing.md](../../../../docs/testing.md) 九层边界、[tests/failure-classes.md](../../../../tests/failure-classes.md) 武器梯队、Wave 1–4 完成的 `SlotTestRuntime` / `createClientTest` / Host 真 Cordis `Context` / 5 场景 keyless `.v4.jsonl` 组装回放矩阵；
- **防假绿与验收权分立**：`prove-it-red`（`guard-red-record`）、`generative.e2e.mjs`（1000 样本 `mdast` 差分 + 门禁分支变异）、`coverage-ratchet`、独立只读子代理盲审（[docs/policy.md §P5](../../../../docs/policy.md)）、以及 `pre-push` 免环境按面安全网（`asset-lanes.mjs`）；
- **运行态观测地基**：2026-11-28 落地 `plugin:company/*` log-only 事件、`company-host.log` 与 `pnpm diagnose --tree` 多角色树统计及 4 类纯事后反模式体检。

### 1.2 产品 Agent 侧与长期演化侧的 8 项真实缺口

本仓交付物本身是一个挂载 **49–54 个有状态工具** 的多角色 AI 公司（CEO + 5 VP + 4 Support + Quality Loop）。对照 `RE-04` 与 `RE-01/02` 演化章节，盘出 8 项硬缺口：

| # | 缺口 | 本仓实证位置 | 风险本质（RE-01/02/04） |
|---|---|---|---|
| 1 | **真模型全员 `n=1` + 隐藏重试** | `checks/lanes/{probe,product-team-e2e,presence-e2e,attention-e2e,human-loop-e2e,entry-probe}.entry.mjs`（`probe.entry.mjs` 头注另含“失败换会话重试一次”） | `pass@1` 与 `pass^k` 裂口超 3×；重试遮蔽首次策略退化（Retry-Masking）；无法识别旧对新错条件 NFR（10.1%–55.2% 隐藏翻转） |
| 2 | **共享可变排练场，缺只读快照 `Rc/Mb` 与空操作自检** | 上述 5 个真模型脚本共用 `runtime/rehearsal-workspace` 且仅补缺不重置；`workspace-oracle.mjs` 仅接在 keyless `replay.e2e.mjs` | 跨轮状态污染与旁文件附带损伤（`Mb > 0`）无检测；空操作自检缺失导致评测器自身可能造假绿 |
| 3 | **喂答案式 Prompt + 缺统一过程雷区（Minefield）** | `product-team-e2e.entry.mjs` L59–66、`presence-e2e.entry.mjs` L74–82 直接给出工具名与 DAG 编号 | 测的是强指令照抄而非自然业务动议自主路由；缺离线/在线一票清零的 Minefield 过程合规判分器 |
| 4 | **存在坏 Eval 与 8 个零消费者资产** | `probe.entry.mjs` L65–95 写死旧模拟公司数字且含正反皆过空壳正则（`/签\|不签\|条件/`、`/做\|不做\|标准包\|no-go/`）；`tests/CENSUS.generated.md` 记 8 个零消费者资产 | 制造虚假安全感与维护熵增；21 个 smoke 中 20 个为 `shape=example` |
| 5 | **内置 LLM Judge 缺元评测校准** | `quality-loop-verifier`（[quality-loop-audit.mjs](../../../../checks/audit/quality-loop-audit.mjs) L18 明言“不证明验证者判断对”） | 仅验程序防篡改，未实测好/坏稿 TPR、TNR、leniency、Youden J 与 sabotage 拦截能力 |
| 6 | **未锁三元组版本与缺少 Error-Analysis-First 行为错题集** | 仅锁 `vendor/dsh` SHA；无 `(model_snapshot_id, pack_git_sha, eval_dataset_sha)` 归档，无脱敏真实失败行为集 | 无法做跨日同模型噪声底双控、模型换代对比与 Regression/Capability 分账 |
| 7 | **角色工具面过胖（49–54 个工具）** | [tests/failure-classes.md](../../../../tests/failure-classes.md) 第 4 行：CEO 52 / VP-Eng 54 / CFO 49 工具 | 多轮 Agent Input 占 99.3% 且随步数近似二次方膨胀；僵尸工具抬高账单并稀释路由注意力（同时严禁靠破坏前置依赖的静态语义 RAG 盲裁） |
| 8 | **规则代谢与后验逃逸率台账缺失** | 75 个门禁、`AGENTS.md` 99 行、`presets/ceo/agent.cordis.yml` 积压旧模型微操句；`BUG-COVERAGE` 缺同期 PR/commit 分母 | 长期陷入 `Catastrophic Remembering`（只增不删或推土机重写）与行覆盖率泡沫 |

## 2. 为什么定型为「先宪章内化 + Eval Wave 1 → 4」四波次

遵循 `RE-01 / RE-02 / RE-04` 共同验证的**减法先行 → 确定性硬底盘 → 数据驱动行为集 → 演化瘦身**顺序，且每个波次严格作为下一波次的前提：

1. **Wave 0（本轮同 diff 已完成宪章内化）**：把产品 Agent 评估铁律写入 [docs/testing.md §3.12](../../../../docs/testing.md)、把规则代谢写入 [docs/policy.md §P2](../../../../docs/policy.md)、在 [tests/failure-classes.md](../../../../tests/failure-classes.md) 新增第 13 失败类「产品 Agent 行为决策与副作用合规」与第 8 级 DSH 原生评估栈、并落常驻执行技能 [`.agents/skills/agent-eval-definition/SKILL.md`](../../../../.agents/skills/agent-eval-definition/SKILL.md)。
2. **Eval Wave 1（减法 + keyless 离线 Minefield Oracle）**：先砍 `probe --full` 空壳正则、清理 8 个零消费者资产，并基于现有 `session-diagnose.mjs` 落 keyless 离线 Minefield + `first-attempt` 判分器（零 API 费、立刻赋能日常 `pnpm diagnose --tree` 与后续所有波次）。
3. **Eval Wave 2（DSH-SDK 薄多跑评估底座）**：复用 `@deepseek-ai/dsh-sdk-client` + `sandbox-local` + `captureWorkspaceSnapshot` 落地薄 Runner（per-trial 隔离快照 `Rc/Mb=0`、空操作自检、`repeat >= 3`、无偏 `pass@k`/`pass^k`、条件 NFR 与三元组锁定）。
4. **Eval Wave 3（Feedback Trace 回流 + 真实失败行为集 + Verifier 校准）**：打通 DSH 原生 `message-feedback` 人工标注回流，沉淀 15–20 条不喂答案行为题（含 1998 蜕变对、Regression/Capability 分账），并完成 `quality-loop-verifier` 的 TPR/TNR/Youden J 校准。
5. **Eval Wave 4（工具面保依赖瘦身 + 规则代谢 + 逃逸率闭环）**：用前 3 波立住的行为尺子保驾护航，做 50+ 工具静态瘦身、`ctx.tools.guard()` 下沉替代 persona 拐杖、`Stress-test & Strip` 换代 SOP、周期逃逸率账本与 `src/lib/` 增量变异抽检。
