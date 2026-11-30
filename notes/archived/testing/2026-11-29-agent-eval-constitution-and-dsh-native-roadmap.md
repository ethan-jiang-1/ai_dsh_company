# Agent Note: 产品 Agent 行为评估宪章内化与 DSH 原生四波次路线（Eval Wave 0）

Status: implemented
Archived: 2026-11-30

> （2026-11-29）
> 取代：无（与既定 Note 共存）
> 上游卡：[agent-eval-and-harness-evolution 研究题（已归档）](../../../_backlog/_archive/research/agent-eval-and-harness-evolution/README.md)

## 决定

（自 2026-11-29 起生效）在 2026-11-29 测试资产整备 Wave 1–4 补齐研发侧测试底座后，针对「研发侧 Harness L2+ vs 产品侧多角色 Agent 行为评估 L0.5」的结构性不对称，确立**宪章先内化、DSH 原生零造轮子、四波次 `/goal` 递进落地**的长远路线：

1. **宪章与政策内化（永久常驻，不随研究归档消失）**：
   - [docs/testing.md §3.12](../../../docs/testing.md)：立「产品 Agent 行为评估铁律」——真模型行为评估 ≠ `n=1` 冒烟；评测器先过空操作自检；每 trial 独立只读快照拆算正向完成 `Rc` 与旁文件零污染 `Mb = 0`；过程红线走 Minefield 一票清零，禁喂答案与隐藏重试遮蔽（并报 `first-attempt` / `pass@k` / `pass^k` / 条件 NFR）；LLM Judge 惩罚外置代码并拆报 TPR/TNR/Youden J。
   - [docs/policy.md §P2](../../../docs/policy.md)：新增第 3 条「规则代谢与拆拐杖」——仅确定性代码/门禁跨代复利；文本规则与 persona 微操须记凭证与淘汰条件，升 pin 或换模型时经行为回归压测真删除（安全红线禁自动剪枝，禁无回归推土机重写）。
   - [tests/failure-classes.md](../../../tests/failure-classes.md) 与 [asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs)：新增第 13 失败类「产品 Agent 行为决策与副作用合规」（词表 `'Agent行为合规'`，当前显式标「缺」待 Eval Wave 1–3 关闭）与第 8 级「DSH 原生 Agent 行为评估栈」。
   - [`.agents/skills/agent-eval-definition/SKILL.md`](../../../.agents/skills/agent-eval-definition/SKILL.md)：新建可执行完成定义 Skill（DSH 会话自动发现），并从 `preset-change-definition`、`test-asset-definition`、`close-out-definition` 挂单行指针。
2. **显性化研究与 4 张 `/goal` 驱动卡（`_backlog/` 标准流）**：
   - 研究题 [agent-eval-and-harness-evolution（已归档）](../../../_backlog/_archive/research/agent-eval-and-harness-evolution/README.md)（已定性，随 Wave 4 结项迁入归档）承载外部 `RE-01/02/04` 缺口审计与 `vendor/dsh`（`dsh-v0.2.1-rc.5`）原生积木逐包实核；
   - 4 张依赖递增的 `待落地` 问题卡按序推进：**Eval Wave 1**（坏 Eval 减法 + 8 项零消费者清账 + keyless 离线 Minefield/`first-attempt` 判分器）→ **Eval Wave 2**（`dsh-sdk-client` + `sandbox-local` + `captureWorkspaceSnapshot` 薄多跑评估底座）→ **Eval Wave 3**（DSH `message-feedback` 回流飞轮 + 15–20 题不喂答案行为集与 1998 蜕变对 + `quality-loop-verifier` TPR/TNR/Youden J 校准）→ **Eval Wave 4**（50+ 工具面保依赖静态瘦身、`ctx.tools.guard()` 下沉与规则代谢 SOP、周期逃逸率与 `src/lib/` 增量变异）。

## 备选方案

- **只把经验留在 `_backlog/research/` 不进宪章/Skill**：研究题在末张活卡结项后即整目录归档（默认不读），后续会话极易退回 `n=1` 单跑、共享排练场与喂答案脚本。
- **引入第三方开源 Agent Eval 框架或自建重型评估平台**：`RE-04` 源码审计显示主流开源框架默认带磁盘缓存、`10×` 吞错重试、共享工作区与隐式同源 Judge，且 `vendor/dsh` 原生已备齐 `dsh-sdk-client`、`sandbox-local`、`captureWorkspaceSnapshot`、`dsh-tools.guard/restrict`、`dsh-session-query/stats/telemetry`、`dsh-feedback` 与 `dsh-llm-mock-server`——薄胶水坐 DSH 底座零重造轮子。
- **直接用静态语义 RAG 裁 50+ 角色工具池或用 `auto-review` 替代硬守卫**：前者被 `ComplexMCP` 证伪会截断隐式前置依赖；后者默认同源模型自评且无确定性白名单，不适用于公司硬合规红线。
- **提前上 `AGENTS.src.md` 双文件编译剥离链**：当前根入口与核心文档仍在百行/预算内，双文件维护税高于收益，改为轻量 `warrant/refute` + 升 pin/换模型 `Stress-test & Strip` 检查单。

## 状态事实与载体

| 面 | 载体 | 边界 |
|---|---|---|
| 测试宪法与规则代谢 | [docs/testing.md](../../../docs/testing.md) §3.12 · [docs/policy.md](../../../docs/policy.md) §P2 | UTF-8 字节均守在 95% headroom 内，未提额 |
| 失败类账本与词表 | [tests/failure-classes.md](../../../tests/failure-classes.md) · [asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs) · [CENSUS.generated.md](../../../tests/CENSUS.generated.md) | 新增第 13 类 `'Agent行为合规'`（当前 0 资产，标「缺」待关闭） |
| 执行态 Skill 与指针链 | [agent-eval-definition](../../../.agents/skills/agent-eval-definition/SKILL.md) · [preset-change-definition](../../../.agents/skills/preset-change-definition/SKILL.md) · [test-asset-definition](../../../.agents/skills/test-asset-definition/SKILL.md) · [close-out-definition](../../../.agents/skills/close-out-definition/SKILL.md) | DSH 会话自动发现；只管执行次序与完成判据，不复述细则 |
| 研究与 `/goal` 路线卡 | [agent-eval-and-harness-evolution（已归档）](../../../_backlog/_archive/research/agent-eval-and-harness-evolution/README.md) · [_backlog/_archive/README.md](../../../_backlog/_archive/README.md) | 4 张 `/goal` 问题卡（Eval Wave 1–4）及研究题已全部结项归档 |

## 验证

| 层 | 失败类 | 负控（见过红）与真绿命令/结果 |
|---|---|---|
| 文档预算与结构门禁 | `doc-budget` 超 95% headroom / `_backlog` 五道门形状 / 死链 / 绝对路径 | 首版写入 `docs/testing.md`（10826B > 10579B）与 `docs/policy.md`（14588B > 14470B）实测触发 `doc-budget` headroom 告警，压薄历史括注后降至 `10471/11136B` 与 `14414/15232B` 转绿；`pnpm verify`、`pnpm notes:audit`、`pnpm typecheck` 与 `vitest` 资产/门禁回归全绿（具体结果见本轮收尾回执）。 |
| `vendor/dsh` 只读铁律 | 上游子模块污染 | `git -C vendor/dsh status --porcelain` 为空，`vendor-pin` / `vendor-clean` 全绿。 |

## 未覆盖轴

- [covered] 宪章/政策/Skill 内化、第 13 失败类账本登记、研究题与 4 张 `/goal` 就绪问题卡的机械一致性与文档预算均已实跑验证 → 去向：[docs/testing.md](../../../docs/testing.md) / [docs/policy.md](../../../docs/policy.md) / [agent-eval-definition](../../../.agents/skills/agent-eval-definition/SKILL.md) / [_backlog/issues/README.md](../../../_backlog/issues/README.md)
- [policy] Eval Wave 1–4 对应的代码、离线 Minefield 判分器、DSH-SDK 薄 Runner、行为错题集、Verifier 校准与工具面瘦身已全部按波落地结项归档 → 去向：[Eval Wave 1（已结归档）](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave1-diet-and-minefield-oracle.md) / [Eval Wave 2（已结归档）](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave2-dsh-sdk-eval-harness.md) / [Eval Wave 3（已结归档）](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md) / [Eval Wave 4（已结归档）](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md)
