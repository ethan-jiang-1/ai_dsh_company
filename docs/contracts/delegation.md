# delegation · 汇报线合同（0.2.1：activation 世界里的两条路）

> **读法**：改 CEO 派活或排查委派行为时读；路线 = 通道表（A/B）→ 边界节。
> 机制依据 = [architecture](../../notes/implemented/architecture/2026-11-10-architecture-rationale.md) · [roles-isolation](../../notes/implemented/architecture/2026-11-10-roles-isolation-rationale.md) · [delegation-model](../../notes/implemented/architecture/2026-11-09-presets-delegation-model.md) ·
> [surface-single-source](../../notes/implemented/architecture/2026-11-09-delegation-surface-single-source.md) · [capability-enforcement](../../notes/implemented/architecture/2026-11-10-capability-surface-enforcement.md) ·
> [seat-single-source](../../notes/implemented/architecture/2026-11-11-capability-seat-single-source.md) · [contract-truth](../../notes/implemented/architecture/2026-11-11-delegation-contract-truth.md) ·
> [policy-scoped](../../notes/implemented/architecture/2026-11-11-delegation-policy-capability-scoped.md) · [seat-matrix](../../notes/implemented/architecture/2026-11-11-seat-matrix-team-collaboration.md) · [spawn-depth](../../notes/implemented/architecture/2026-11-11-seat-spawn-depth.md)；
> **否决** = [不发布 worker-workflow](../../notes/rejected/feature/2026-11-09-worker-workflow-profile.md)。

## 0. 一句话

CEO 有两条派活路，**按"要不要协作面"分，不按"熟不熟"分**：

- **要协作面**（任务板、互审、会议上下文、能反复追加意见）→ `spawn_teammate`（Agent Teams，
  主通道 D4）。
- **只要一份稿**（单职能快捷出稿）→ `vp_eng` / `vp_sales` / `vp_cmo` / `coo` / `cfo` / `subagent_research`
  （命名委托工具，通道 A；0.2.1 起每次调用都是一次 **activation**）。

## 1. 命名委托工具（通道 A）

| 工具 | 汇报对象 | 关键 config（**深度值见 preset 行，本表不复制**） |
|---|---|---|
| `vp_eng` | VP-Eng（研发） | `provider: spawn` · `agentPreset: vp-eng` |
| `vp_sales` | VP-Sales（销售） | `provider: spawn` · `agentPreset: vp-sales` |
| `subagent_research` | 只读调研执行手（一次性调研） | `provider: spawn` · `agentPreset: worker-researcher`（只读工具面） |
| `vp_cmo` | CMO（市场与产品定义；CEO 版 / VP-Eng 版各一行，深度见行） | `provider: spawn` · `agentPreset: cmo` |
| `coo` | COO（运营与交付） | `provider: spawn` · `agentPreset: coo` |
| `cfo` | CFO（财务与合规） | `provider: spawn` · `agentPreset: cfo` |
| `quality_loop_produce` | 产出者（质量环"做"的一侧；**只在 vp-eng preset**） | `provider: spawn` · `agentPreset: quality-loop-producer` |
| `quality_loop_verify` | 验证者（质量环"验"的一侧，只读手；**只在 vp-eng preset**） | `provider: spawn` · `agentPreset: quality-loop-verifier` |

- **CEO 五个直接汇报各有命名行**（`vp_eng` / `vp_sales` / `vp_cmo` / `coo` / `cfo`；深度见各自 preset 行）；child 拿自己的 preset/skills，但一次性、无任务板；多职能仍走 team，team 成员是软角色，要角色方法用命名行或[任务书角色包](../../notes/implemented/feature/2026-11-10-team-role-packet-taskbook.md)。
- **质量环两条行**：`quality_loop_produce` → 收工 → `quality_loop_verify`，两个独立 activation、严格串行；流程住 `_shared/skills/quality-loop`，方法住 `<DSH_HOME>/company/methods/<preset id>/`（任务书名 `<pack>@<version>`，缺了 fail-closed）；行只管独立上下文与工具面（[presets.md](./presets.md)「质量环能力档」）。

- **activation 语义**：调用即返回 `{ kind: 'activation', subagentId }`，终稿以完成通知送达父会话（`source.kind='subagent-settled'`, `form:'notice'`），不塞工具结果（0.2.1 模型见 vendor `subagent-activations/guide.md`）。
- **人格只能由 `agentPreset` 给**：0.2.1 删 per-instance `persona`/`toolFilter`/`backgroundMode`/`enableRunInBackground`（Config 硬拒）；child 拿所钉角色 preset 的 skills 与工具面。
- **深度**：`maxDepth` = child 绝对 depth 上限（`0` 禁、`1` 仅直子；`parent+1 > maxDepth` 抛 `SubagentDepthError`）。各行值唯一源 = `presets/<role>/agent.cordis.yml`（本节不复制数字）：`vp_eng`/`vp_sales` 限 depth 0 调，`vp_cmo` 允 depth 1 调、`spawn_teammate` 仅 Lead 可调。
- **改稿与归属**：优先 `send_to_subagent` 续同一 named child；CEO 团队互审仍归 team（`send_message`）。工具行归 `presets/ceo/agent.cordis.yml` `delegation` 组（自包含无继承，见 [presets.md](./presets.md)）。

## 2. 为什么 CEO 不放续驶控制行

CEO 会话**从第一个请求起**就是 team-scoped——`tool-agent-team` 按成员作用域 shadow 掉全局控制名，
而 **Lead（CEO）自己也是 team member**：

| 名字 | CEO 会话里实际是谁 | 寻址方式 |
|---|---|---|
| `send_message` | 团队版 | `target` = "Team member **name**, or lead" |
| `list_agents` | 团队版 | 无参数（只列 Lead + teammates） |
| `interrupt_agent` | 团队版 | `target` = "Teammate name" |
| *（全局版对照）* | *被 shadow* | `agent_id` = "any exact live Agent may target its **direct continuable child**" |

subagent child 不在团队名册上 ⇒ 在 CEO 会话里**既发不了消息、也中断不了、也列不出来**。所以：

- CEO preset 里**不放** `tool-subagent-control` / `tool-subagent-list-agents`：在 CEO 会话里它们
  是被团队版盖掉的**死行**。`pnpm test` 有**反向守卫**，别"修"回来。
- 职能 preset（vp-eng / vp-sales / coo / cfo）**要放**：根门虽是 Lead（团队版会装、这几行被 shadow），
  但**命名 child 不是 team member**——它加载该职能 preset 时只有全局行可用；缺了就是 activation child 失联。
- 续驶/连续对话归 team（§3）。

证据 = `snapshots/replay/foundation-workspace/replay/session.v4.jsonl` 首帧 `request/header`，及 `checks/lanes/delegation.entry.mjs`（全新会话复现，已固化为守卫）。

### 2.1 根门 = Team Lead（B1 机制事实）

任何没有 `parentSession` 的根会话都是 Lead（`agentTeam` 投影 = 单成员 `lead`）；这是引擎事实，产品侧再叠座位：**公司角色**根门可以
`spawn_teammate` 带研发小队（成员继承 VP-Eng 组合，是"VP-Eng 带的工程师"）；support preset 不是 team 座位——header 不列 team，九件套 team 工具由 host seat guard 拒并注入 `company:delegation-seat` 纠正段（BUG-072/076）；team 在 header 分 `team collaboration`（Lead+成员）与 `team spawn (Lead only)`（BUG-077）。
三种门的能力不同，别用一个门承诺另一个：① VP-Eng 根门 = Lead，能组 team、能命名请 CMO；
② CEO 命名 `vp_eng` child = 不是 member，不能 spawn，但能请专家（depth 2）；③ CEO teammate `vp-eng`
= 继承 CEO 组合，受 CEO 侧 `vp_cmo` 行的深度上限限制。root=Lead 的探针证据 =
`vp-eng-workflow-probe.mjs`（历史实测已于 Wave 1 退役，现行契约由 `checks/lanes/workflow-contract.e2e.mjs` 与 `checks/lanes/behavior-eval.entry.mjs` [`--case ceo-product-def-two-piece`] 守卫）。

## 3. 团队（通道 B，主通道 D4）

- `spawn_teammate` 建具名成员；`send_message` 按成员名 Steer 投递；共享任务板（CAS 修订号 +
  `blockedBy` DAG + `writeScopes` 告警）；`context` 默认 `fresh`，要带 Lead **已完成轮**时显式 `context: 'fork'`（当前任务书在**当前轮**，不在 fork 种子里）。
- 成员是**持久**的：running 就近步边界投递、idle 开新轮、inactive 冷恢复、消息不丢不重——
  **这才是"跟 VP 连续对话"的载体**（Q1 的答案）。
- 代价：teammates **共享 Lead 的组合**（工具/skills 面是 CEO 的，角色差异靠
  name/description + `team:policy` + KB 目录约定做软隔离；上下文隔离仍是硬的）。
  所以 CEO 团队成员**没有** vp-eng 的 `workflow` / `subagent`；这两个只在 `vp_eng` 命名 child
  （vp-eng preset）里。要 workflow/subagent 的活走命名委托；团队里叫 "vp-eng" 的成员不是 vp-eng preset。

## 4. 能力边界（诚实记账，别假装没有）

1. **委托 child 按 `agentPreset` 组合**：`delegation-smoke --delegate` 钉住 `vp_eng` child 首帧 `agentPreset = vp-eng` 且无 Team 工具。
2. **多角色与并行**：职能角色用 `subagent_fork`（续跑自身分叉）+ 命名委托；`workflow` 为 vp-eng 同身份并行扇出；CEO 编排归 team + 命名委托。同轮可并行发起多个 activation。
4. **控制面现状**：
   - **根门控制面**：根会话是 Lead，`send_message` / `list_agents` / `wait_agent` / `interrupt_agent` 归团队版，够不到根起的 `subagent` child；根门用不被 shadow 的 `list_subagents`（父会话 durable catalog，重启后可查）与 `send_to_subagent`（官方 `ctx.subagents`，续驶/催稿；五条直接汇报命名行与团队角色包见 [coo-cfo-delegation](../../notes/implemented/feature/2026-11-10-coo-cfo-delegation.md)）。
   - **引擎身份**：`list_subagents` 每行带 `agentPreset` 与 `delegationDepth`（读 child durable header，读不到显式返回 `unavailable`，不默认 `worker/0`；见 [subagent-identity](../../notes/implemented/feature/2026-11-09-subagent-identity-observable.md)）。
   - **深度预算**：`subagent` / `subagent_fork` 的 `maxDepth` 以各 preset 声明为准（分支与成员均为 activation 子代，深度 `parent+1`）。
   - **同步重试**：重试敏感的小活可用 `subagent_retry`（同步、最多 2 attempts，响应父轮取消见 [blocking-cancellation](../../notes/implemented/architecture/2026-11-10-blocking-tool-cancellation.md)，仅装在含通用 `subagent` 的职能角色），上限与通用 `subagent` 的 `maxDepth` 一致，触底返回 `stopReason: depth-exceeded` 且不起 child。
   - **多层委派与按座安装**：generic child 需要再派子层时 `agent_preset` 选 `worker-orchestrator`（仅带 leaf，fan-out 预算由父代理 brief 决定）。`list_subagents` / `send_to_subagent` 按座位安装：support 与无 child 预算的座位（如 CEO teammate）不装，root、命名 child 及有 child 预算的 teammate 保留。

## 5. UI：委派工具卡

- 槽 `tool.call.toolview`（keyed），key = `vp_eng` / `vp_sales` / `vp_cmo` / `coo` / `cfo`（五条；共享常量
  `DELEGATION_TOOL_KEYS`）；渲染“给职能的 brief 卡”（任务进、稿子出），状态 running/ok/error/stopped
  只从 call/result 切片推导（可回放）。
- ⚠ **key 必须与 preset 的 `toolName` 逐字一致**：keyed key 域开放，拼错**不报错**、只是永不渲染；两边由共享常量
  `src/client/wiring/delegation-keys.ts` 钉住，`pnpm test` 的 client-face 守卫比对 `toolName`。
- 卡片只依赖 `slots` 服务（不读团队状态），单独 `ctx.inject(['slots'], …)` 注册——不被 team remote 的缺席拖住。

验证分层与命令 = [tests/README](../../tests/README.md)；本文件不复述。
