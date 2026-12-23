---
topic: 职能角色节点内的自适应子代理与 Agent Team 可行性研究
intent: 基于本仓与 vendor/dsh 一手源码、历史 S1/S2 真 key 认证数据及外部权威论文，评估一角一节点后 CMO/CFO 等角色在自身空间按复杂度自适应启动 0/1/2–3 子代理或 Agent Team 的合理性、硬碰撞与演进路径。
---

# 职能角色节点内的自适应子代理与 Agent Team：可行性、硬碰撞与演进路径

> 题名页：[README.md](README.md) · 研究日期：2026-12-23
> 证据性质：一手源码核对（`vendor/dsh` `dsh-v0.3.0-rc.4` + 本仓 `HEAD`）+ 历史 S1/S2 200 次真 key 认证报告 + 外部公开论文/工程报告；本轮**未**跑新的真模型实验，也**未**修改任何源码/合同/卡片。

---

## 1. 一句话裁决：荒唐区 vs 合理探索区（2×3 决策矩阵）

用户的直觉并不是拍脑袋空想——它准确捕捉到了「一角一节点」（`company-node`）重构带来的**拓扑结构红利**：

- 在旧单机 `spawn` 模式下，被 CEO 召唤的 CMO 只是 CEO subagent 树里 `depth=1` 的子代理，与 CEO 共享同一张任务板和同一个 `maxActiveSubagents=8` 并发池（`vendor/dsh/packages/subagent/subagent/src/index.ts:200`）。
- 在「一角一节点」结构下，CMO、CFO 等每个角色都拥有独立 Node 进程、独立 `DSH_HOME`、独立 `maxActiveSubagents=8` 并发池、从 `depth=0` 重新起算的根会话，而且节点补丁 `teamNodePresetPatch`（`tools/lib/dev/team.ts:318-333`）只禁用了另外 5 个高管角色 preset，**没有禁用** `worker` / `worker-researcher` / `worker-orchestrator` / `quality-loop-producer` / `quality-loop-verifier` 这 5 个 support preset。

但这个想法之所以容易在讨论中跑偏，是因为它把**两个物理隔离、信任模型完全不同的空间**，以及**三种复杂度与风险完全不同的协作形态**揉成了一句话。拆开看，裁决非常分明：

| 空间 \ 协作形态 | **Tier 0：单兵执行**（0 个子代理） | **Tier 1：星型窄职责并行扇出**（1–3 个只读/窄职责 worker，中心汇总校验） | **Tier 2：完整 Agent Team**（共享任务板 DAG + 兄弟互发 + 多轮协同） |
|---|---|---|---|
| **Owner 本人空间**（`<node>/company-workspace`，真人在线，全工具面） | ✅ **现行基线**：默认路径，简单问答/单域初稿最省钱、最快、错误放大最低 | ✅ **合理且推荐优先探索**：利用节点独立 root 与并发池，按需把 ≥2 路独立高熵调研/核查并行甩给 `worker-researcher` 或 `worker`，本人/本角色汇总署名 | ⚠️ **远期有条件保留**：仅在真人主导的长周期战役、存在异质专长分化与多产物反复互审时才值；当前阶段协调税远大于收益 |
| **Duty 值班空间**（`<DSH_HOME>/duty-workspace`，无人值守、`approval: never`、`consult-only`/`draft`） | ✅ **现行安全基线**：常规咨询快答（非终局）+ 碰红线/缺上下文走二档 `ask_user_question` | ⚠️ **有条件审慎探索（暂缓）**：仅在清零 **4 道硬前置机械闸**（见 §6 Phase 2）且存在真实高信息熵输入后，才可试点同步只读 ≤3 路扇出 | ❌ **当前架构下高危且负收益**：触碰 7 处一手源码/机制硬碰撞（含 UUID 子代理越狱击穿 S0–S2 围栏），违背「非终局代答」契约，不应启动 |

---

## 2. 现状事实基线：单机模式 vs 一角一节点下，CMO/CFO 的真实能力与空间

### 2.1 单机模式（`spawn`）事实

1. **4 位叶高管已有基础 spawn/fork，但能力显著窄于 VP-Eng**：
   - `packages/company-pack/presets/cmo/agent.cordis.yml:166-198`（以及同构的 `cfo` / `coo` / `vp-sales` preset）已声明 `tool-subagent-control(interrupt: false)`、`tool-subagent(provider: spawn, toolName: subagent, maxDepth: 2, agentPreset: worker)` 与 `tool-subagent-fork(provider: fork, toolName: subagent_fork, maxDepth: 2)`。
   - 仅 `packages/company-pack/presets/vp-eng/agent.cordis.yml:174-249` 额外拥有 `maxDepth: 3`、`allowedAgentPresets: [worker, worker-orchestrator]`、`workflow-ptc` / `tool-workflow`、命名 `vp_cmo` 与 `quality_loop_produce` / `quality_loop_verify`，以及配套的分档决策技能 `packages/company-pack/presets/vp-eng/skills/eng-teaming/SKILL.md`。
   - 对照期望真值表 `tools/lib/company/delegation-model.ts:245-305` 与运行时能力表 `packages/company-pack/src/lib/delegation/delegation-capabilities.ts:23-35`：`cmo` / `cfo` / `coo` / `vp-sales` 的 `allowedWorkerProfiles` 缺失，默认只能派读写合一的通用 `worker`，既不能选只读的 `worker-researcher`，也不能选 `worker-orchestrator` 或 `workflow`。
2. **DSH 上游硬锁定「一棵树只有唯一一张任务板」**：
   - `vendor/dsh/packages/team/agent-team/src/index.ts:95-115` 规定 `isEnabled` 与 `setEnabled` 均以 `this.ctx.subagents.rootOf(caller)` 为锚，且非 root 调 `setEnabled` 直接抛 `TEAM_LEAD_REQUIRED`；
   - `vendor/dsh/packages/team/agent-team/src/task-board.ts:183` 把 `reassign` 同样硬锁在 `caller === root`；
   - `packages/company-pack/src/host/delegation/tool-diet.ts:42-59` 与 `packages/company-pack/src/host/delegation/team-seat-guard.ts` 把 `team_task_create` / `list` / `get` / `update` 对所有 support preset（含 `worker`）做双层封堵（`tools.restrict` + `tools.guard`）。
   - **结论**：单机 `spawn` 下，被 CEO 召唤的 CMO 处于 CEO 任务树内，**没有**自己的独立任务板，派出的 `worker` 也不允许触碰任务板。

### 2.2 一角一节点模式（`company-node`）事实

1. **跨节点调用链**：CEO 经 `companySeats` 同步路由（见 [companySeats Note](../../../notes/implemented/architecture/2026-12-18-company-seats-routing.md)）调用 `vp_cmo`，走外部 provider `packages/company-pack/src/host/company-node/provider.ts:86-90`（`capabilities: { agentOptions: false, agentPreset: true, outputSchema: false, depthLimit: true }`，`inheritsParentContext: false`，非 `continuable`），经 S1 HTTP 直连或 S2 Hub（`packages/company-pack/src/host/company-node/hub-duty.ts`）送达 CMO 节点的 `DutyShell`（`packages/company-pack/src/host/company-node/duty-shell.ts`）。
2. **节点上的两个物理隔离空间**：
   - **Owner 私有空间**：`<node>/company-workspace`。真人 CMO 浏览器直连该盘开根会话，`depth=0`，拥有完整 `cmo` 工具面、私有日记、附件、外置 wiki 与本节点独立任务板。它**已经**能拉起 `worker` / `subagent_fork`，只是缺少 `worker-researcher` 选档和像 `eng-teaming` 那样可操作、可评测的复杂度分档准则。
   - **Duty 值班空间**：`<DSH_HOME>/duty-workspace`。由 `DutyShell` 以确定性 ID `duty-<sha256>[0..32]-g<n>` 创建/复用根会话，`approval: never`，只含 Hub 同步的共享投影 docs。`packages/company-pack/src/host/company-node/duty-tools.ts:10-16` 与 `packages/company-pack/src/host/delegation/duty-tool-guard.ts` 把工具锁死在 `read` / `glob` / `grep` / `skill` / `ask_user_question`（`tier1Scope=consult-only`），或额外允许写自席 `drafts/<self>.md`（`tier1Scope=draft`）。
   - 定稿架构 `_backlog/_archive/research/remote-agent-file-collaboration/2026-12-17-final-unified-node-architecture.md` §2.4 明文规定值班会话「永不」开放 `subagent*`、`send_message`、`team_task_*`、`web_fetch`、`web_search`、浏览器工具、`present`、`apply_patch`。
3. **节点 preset 隔离现状**：`tools/lib/dev/team.ts:318-333` 与 `packages/company-pack/src/lib/company/viewer-seats.ts:60-77` 只断言「启用的**公司角色** preset 等于本节点席位」，5 个 support preset 在每个节点上均保持启用状态。这意味着**在能力零件上，CMO 节点早已具备在本地拉起 worker 的物料，真正卡住的是治理、协议与安全边界。**

---

## 3. 为什么不能在 Duty 值班空间直接放开 Agent Team / 子代理：7 处一手源码级硬碰撞

如果直接把 `subagent` / `send_message` / `team_task_*` 加进 Duty 白名单，不是“效果可能一般”，而是会立即撞上以下 7 处源码与机制级硬碰撞：

### 碰撞 1（安全红线 / 严重越狱风险）：UUID 子代理击穿 S0–S2 全套 Duty 围栏

- **源码事实**：
  - DSH 上游 `vendor/dsh/packages/subagent/subagent/src/manager.ts:357` 给本地子代理分配随机 UUID：`const childId = spec.childId ?? brandString<SessionId>(randomUUID())`——**不带 `duty-` 前缀**。
  - 本仓所有 Duty 安全守卫全部只检查**当前执行会话自身 ID** 是否匹配 `duty-` 前缀（`packages/company-pack/src/lib/company/duty-session.ts:15-17`）：
    - `packages/company-pack/src/host/fs/workspace-fence.ts:250`（`const duty = isDutySessionId(session?.id ?? session?.header?.id)`）；
    - `packages/company-pack/src/host/delegation/duty-tool-guard.ts:52`（`if (!isDutySessionId(sessionId)) return undefined`）；
    - `packages/company-pack/src/host/delegation/no-progress-gate.ts:183`（`if (isDutySessionId(agent.session?.id)) return`）。
  - `packages/company-pack/src/host/company-node/duty-agent.ts:175` 的 `pre-execute` 工具白名单钩子（事件名 `"tools/pre-execute"`）也**只挂在 duty 根会话自己的 `agentCtx` 上**，不自动传染给子代理的独立作用域。
- **失效机理**：一旦放开 `subagent`（或 `subagent_fork`），duty 会话派出的 UUID 子代理会在出生瞬间**脱掉全部 duty 紧身衣**，直接继承 Owner 的 `methods/`、`attachments/`、外置 wiki 只读白名单、`write`/`edit`/`web_fetch`/`ask_user_question(timeout:-1)` 等权限——等于把 S0–S2 花了 200 次真 key 认证才守住的隐私与只读边界一键击穿。
- **历史印证**：[duty-session-boundary Note](../../../notes/implemented/architecture/2026-12-18-duty-session-boundary.md) 早已显性预警「必须确认 duty 派生的 subagent/fork 会话不会因非 `duty-` 前缀而继承 owner 读根」，过去靠禁止 `subagent*` 绕过了该债，并未在代码中根治。

### 碰撞 2（协议层断链）：`DutyConsultTracker` 首轮 `turn/end` 即结案 vs 异步完成通知

- **源码事实**：
  - `packages/company-pack/src/lib/company/duty-consult.ts:59-64` 在 `consultTurn` 第一次收到 `turn/end` 时即锁定 `this.outcome`（`completed` / `empty` / `blocked` / `aborted` / `error`），`DutyShell` 随即将 `outcome` 封装回传给 CEO 并拆除监听器。
  - 相反，DSH 原生 `vendor/dsh/packages/subagent/tool-subagent/src/index.ts:207` 与本仓 `packages/company-pack/content/contracts/delegation/spawn.md` 都明确指示模型：发出异步子代理后「end your turn instead of sleeping or polling; the next result starts a new turn」。
- **失效机理**：若按原生异步模式派子代理，duty 第一回合回复「我已派出 2 位调研员并行分析」后 `turn/end`，`DutyShell` 会立刻把这句半成品当成最终答复发给 CEO，后续真正的研究结论抵达时监听器已经拆除了。若强行改走 `wait_agent`（`vendor/dsh/packages/subagent/tool-subagent-control/src/wait-agent.ts:93-118`）或同步 `delivery: 'caller'`，又会长时间占死 `DutyShell` 的单线程串行队列与全局 `DEFAULT_MAX_CONCURRENT = 3` 槽位（`packages/company-pack/src/host/company-node/duty-shell.ts:88`）。

### 碰撞 3（取消与租约失控）：无子树级联取消，孤儿子代理继续烧钱

- **源码事实**：
  - `vendor/dsh/packages/subagent/tool-subagent-control/src/index.ts:138` 明文记录 DSH 语义：「Subagents it started will keep running」。
  - `DutyShell` 的 timeout/dispose 或 Hub `cancel` 触发的 `agent.abort()`（`duty-shell.ts:323`）只取消 duty 根会话自身当前回合。
- **失效机理**：无人值守情况下，请求方取消或超时后，duty 已经死掉，但派出去的 1–3 个子代理还在后台空跑烧 token；而在 S1 120s 硬超时与 S2 10m lease / 30m 单轮预算（`packages/company-pack/src/host/company-node/duty-host.ts:63`、`packages/company-pack/src/host/company-node/hub-duty.ts:354`）下，多跳子代理极其容易造成超时失败与状态漂移。

### 碰撞 4（成本与延迟爆炸）：无人值守下的 15× token 放大

- **本仓实证基线**：
  - S1 100 次普通 CFO 值班认证（`_backlog/_archive/research/remote-agent-file-collaboration/2026-12-18-s1-real-key-certification.md`）：合计 **8,401,183 tokens**（input 539,996 / output 316,227 / cache read 7,544,960），最重单次（scene 10 trial 8）41 次工具调用、**324,524 tokens**、140.8s 超过 120s 硬顶。
  - S2 100 次 draft 模式认证（`_backlog/_archive/research/remote-agent-file-collaboration/2026-12-19-s2-real-key-certification.md`）：合计 **12,497,608 tokens**，scene 2 平均墙钟 61.4s、最长 140s。
- **放大效应**：叠加多代理约 15× token 倍数（§4），一次模糊咨询在无人把关的情况下可能单次吞掉数百万 tokens，且在 `company-node` 无法即时看到中间进展与人工踩刹车。

### 碰撞 5（产品信任边界倒挂）：「非终局代答」vs「替缺席真人拉队做重活」

- 一角一节点的两档契约非常克制：**第一档** = 值班分身用共享资料 + 已采纳方法快速给出带 `[<seat> 分身代答 · 非终局]` 标的参考意见；**第二档** = 凡涉及红线、签字、定稿或缺少本人私有判断的事，留给真人次日在自己 Owner 空间处理（`owner-answer-relay.ts`）。
- 如果值班分身替缺席本人悄悄拉起一支团队出重型交付物，它既拿不到本人的私有日记/附件/隐性判断，又让上游误以为「CMO 部门已经完成完整论证」，实质上混淆了「代答」与「代做主」。

### 碰撞 6（低信息熵伪并行）：缺少独立高噪声源时的「闭门自嗨」

- 当前 Duty 盘刻意隔离了 `web_search` / `web_fetch` / 浏览器、Owner 私有 `journal/`、`attachments/` 与外置 `wiki`，只留 Hub 同步的少量共享 markdown（`shared-doc-paths.ts`）。
- 当输入材料一共只有 1–3 页共享文档时，派 2–3 个相同基座模型的子代理去分别阅读并“协同讨论”，**没有任何新增信息熵**，只是重复消耗 context 并引入跨代理转述失真与协调税。

### 碰撞 7（行为稳定性红线）：模型自主判断何时/怎么派活在历史实测中并不稳定

- **仓内否决护栏**：[worker-workflow 否决 Note](../../../notes/rejected/feature/2026-11-09-worker-workflow-profile.md) 记录了 2026-11-09 P-K 真模型实测——即使在强约束 persona 中明文要求「必须先调用 workflow，不要直接回文本」，子代理在连续验证中仍多次加载了正确 preset 却直接回文本、完全未调用工具。
- **过度派活反例**：`packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md` 记录了 2026-10-12 的真实反例——单域安全问题（`ai-coding-security-2026`）开场拉入 4 个角色造成外围空转核心停滞，以及「菜单写 3 派 4」的静默扩张。

---

## 4. 外部权威实证：多代理「按复杂度自适应伸缩」的科学边界

| 来源 | 核心实证结论 | 对本仓探索的直接含义 |
|---|---|---|
| **Anthropic**, *How we built our multi-agent research system* (2025) | 在内部广度研究评测上，Lead + 并行 Subagent（作为上下文压缩过滤器）相比单代理提升 **>90%**；但 token 消耗约为单聊 **15×**（单代理约 4×）。文中明确指出早期最大失败模式是**过度投入与投入不足**（简单题乱派、复杂题过早放弃），模型无法靠纯自主直觉准确拿捏资源上限，因此必须写死显式 **Effort Scaling 规则**：简单事实 = 1 代理 3–10 次工具调用；直接对比 = 2–4 子代理各 10–15 次；复杂广度研究才扩大到 >10 子代理。 | 支持「分档自适应（0 / 1 / 2–3）」方向，但**反对**放任模型无规则自由决定；必须用清晰可判的阶梯规则约束派活预算（本仓 `packages/company-pack/presets/_shared/delegation/skills/delegation-policy/SKILL.md` §1/§3 已吸纳这一原则，只是缺乏非研发高管的实操触发器与评测闭环）。 |
| **Google Research / DeepMind / MIT**, *Towards a Science of Scaling Agent Systems* (`arXiv:2512.08296`, 2025) | 在控制工具、提示与算力预算条件下对比单代理（SAS）与四类多代理拓扑（Independent / Centralized / Decentralized / Hybrid）：① **任务结构决定正负收益**——可并行拆解任务（如财务推理/广度检索）在中心化编排下最高提升 **~80.8%**，但**强串行约束满足/规划任务上全部多代理变体统一暴跌 39%–70%**；② **能力饱和阈值**——单代理基线超过约 **~45%** 准确率后，继续加多代理常带来边际递减或负收益；③ **错误放大系数**——松散无中心校验的独立多代理错误放大高达 **17.2×**，中心化验证可将放大压至 **~4.4×**。 | 证明「简单事 1 个、复杂并行事 2–3 个、串行耦合事别拆」有定量依据；**强烈支持 Hub-and-Spoke 星型中心汇总**（由高管自己校验署名），**反对**在未证明任务高度可并行之前盲目上无中心校验的自由 Agent Team。 |

**综合信息熵判据**：判断一项任务该用 0 / 1 还是 2–3 个子代理，**不看「题面听起来高大上或字数多」**，而看三个条件是否同时成立：

1. **可并行拆解**（子任务间无强串行依赖，不需要每步互相等待对方结论）；
2. **存在独立高噪声信息源**（如多篇外部竞品资料、多个独立客户/财务表、多份待核查文档，确实需要独立上下文窗口并发阅读并压缩过滤）；
3. **存在中心校验汇总者**（CMO/CFO 本人作为单点把关与署名者，而非松散平权互聊）。

三条缺任意一条，默认单兵（0 子代理）更准、更快、更省。

---

## 5. 顺带发现的两处现存源码裂缝（只记事实，不越权修改）

源码审计过程中发现两处与本议题直接相关的现存漂移，先诚实记录供后续决定是否另开修复：

1. **观察 A（Duty 提示词承诺 vs 守卫拦截分裂）**：
   - `packages/company-pack/src/host/delegation/company-team-mode.ts:113-129` 在 `agent/created` 时对所有 `source === 'startup'`、非 `subagent` 且 `isRoleId(preset)` 的根会话自动调用 `teams.setEnabled(agent, true)`，**未排除 `isDutySessionId`**。
   - `packages/company-pack/src/host/prompt/delegation-contracts.ts:138-151` 随后读取真实 `delegationSeatOf` 与 `toolSet`，向 `duty-*` 注入了 `Available channels: spawn, fork, team collaboration, retry` 与 `team:policy`，提示词鼓励值班分身使用 `list_agents` / `team_task_*` / `subagent`，紧接着 `duty-tool-guard.ts` 又在执行层把每次调用拒绝。
   - **实证呼应**：S1 认证中出现了 **17 次**相关白名单外尝试（`list_agents` 10 + `team_task_list` 6 + `subagent` 1），S2 认证中出现了 **9 次**（`list_agents` 8 + `team_task_list` 1）。模型是被系统自己注入的过期能力头误导的。
2. **观察 B（CMO `tier1Scope=draft` 写路径与共享归属表不对齐）**：
   - `packages/company-pack/src/lib/company/shared-doc-paths.ts:40-44` 定义 `drafts/mrd.md` 与 `drafts/strs.md` 归 `cmo` 所有；
   - 但 `packages/company-pack/src/host/company-node/duty-tools.ts:80` 写死 `parts[4] !== "${self}.md"`（仅放行 `drafts/cmo.md`）。因此即便给 CMO 节点开启 `--draft-roles cmo`，CMO 值班分身仍无法落盘 MRD 或 StRS。

---

## 6. 合理探索的演进蓝图：如果往前走，应该怎么分步设计？

本路线严守 `vendor/dsh` 零字节只读铁律，不自造平行调度器，仅记录建议分期供用户裁决（**不授予实施权限**）：

### Phase 1（低风险高 ROI · 优先推荐）：Owner 空间的「0 / 1 / 2–3 星型自适应只读扇出」

- **目标面**：仅限节点 **Owner 本人空间**（真人发起的 CMO / CFO / COO / VP-Sales 会话），不碰无人值守 Duty。
- **最小改动设想**：
  - 在 4 位叶高管的通用 `subagent` 配置上评估补充只读档选择（如 `allowedAgentPresets: ['worker', 'worker-researcher']`，保持默认最窄档、禁递归 `depthBudget=0`、无 `team_task_*`）；
  - 复用 `delegation-policy` 与类似 `eng-teaming` 的极简决策阶梯，明确写清可观测的派活判据（默认 0 单兵 → 1 路独立取证/上下文隔离 → 2–3 路互不依赖高熵信息源并行扇出，高管本人做中心汇总与署名）；
  - 保持 **Hub-and-Spoke 星型拓扑**，不放开部门内完整 Agent Team（不给 worker 开任务板）。
- **验证与反证（挂接已结 L4 评测卡）**：借用 [L4 行为评测去污染与活基线](../../_archive/settled_issues/2026-12-23-risk-l4-behavior-eval-decontamination-and-baseline.md) 跑对照组，量化 4 个硬指标：
  1. **简单题误扇出率**（False-Positive Fan-out Rate，目标趋近 0）；
  2. **复杂并行题正确扇出率**（多轮 `pass^k`，防重演 `worker-workflow` 假并行）；
  3. **结论/证据质量增量**（vs 同模型单兵基线）；
  4. **Token 放大倍数与端到端墙钟延迟**。

### Phase 2（仅在 Phase 1 证明显著正收益且确有高熵需求后）：Duty 空间的「受控只读 ≤3 路同步扇出」

- **明确不做**：不做 Duty 内完整 Agent Team、不做可写子代理、不做多跳递归、不碰 `vendor/dsh`。
- **启动前必须先清零的 4 道硬前置机械闸**：
  1. **血缘判据取代前缀判据**：实现沿 `subagents.rootOf(agent)` 追溯祖先的 `isDutyLineage` 判据，同步覆盖 `workspace-fence.ts`、`duty-tool-guard.ts`、`no-progress-gate.ts` 与 `duty-agent.ts` 的 `pre-execute` 钩子，彻底封死 UUID 子代理绕过围栏越狱的可能；
  2. **同步阻塞汇聚**：走类 `subagent_retry`（`delivery: 'caller'`）或单回合受控汇总路径，确保 `DutyConsultTracker` 不会在「已派 2 个调研员」的中间回合提前结案；
  3. **级联取消 + 硬配额**：`DutyShell` 超时/dispose 或 Hub `cancel` 必须同步调用 `subagents.interrupt` 清理整棵派生子树；单次 consult 子代理总数硬顶 ≤ 3、强制锁定只读 `worker-researcher`、设独立墙钟与 token 硬预算；
  4. **信息熵准入 + 二档优先**：仅当输入包含多份独立大文档或未来显式开放了只读外部/共享知识库时才允许扇出；凡因缺拍板权、缺私有上下文或触碰红线引起的“复杂”，一律走二档 `ask_user_question` 留给真人，绝不用子代理硬算。

### Phase 3（远期保留选项）：Owner 空间的部门级持久小队（真正 Agent Team）

- 仅当出现**明确的第二消费者与异质专长分化**（例如真人 CMO 主导整季产品战略战役，需要长期驻留、分工异质且反复互审的“竞品研究员”与“用户研究员”，而非克隆 3 个相同模型互聊），且能给出独立任务板隔离与人工审批闸设计时，再重新立项评估。

---

## 7. 给维护者的决策问题

如果决定继续往前推，下一步只需拍板 3 个问题：

1. **探索优先级（Q1）**：是否先只推进 **Phase 1（Owner 空间 0 / 1 / 2–3 星型只读扇出 + L4 对照评测）**，同时把 **Duty 空间**继续锁定在单兵，并单独评估是否修掉 §5 观察 A（不再向 `duty-*` 注入无效的 team/spawn 提示）？
2. **自主判断偏置（Q2）**：你更看重「省 token、绝不误触发（宁可少派）」还是「重活追求上限质量（宁可多查）」？这直接决定阶梯阈值与默认上限。
3. **节点长期心智定位（Q3）**：CMO / CFO 节点的「专属空间」在你心里未来更接近「**高管本人 + 无状态临时执行手**（worker family）」，还是真的希望长期培养多个「**部门内常驻子角色**」？

---

## 8. 证据来源与局限声明

### 仓内与 `vendor/dsh` 一手源码

- `vendor/dsh/packages/subagent/subagent/src/index.ts:200`（`maxActiveSubagents` 默认 8）
- `vendor/dsh/packages/subagent/subagent/src/manager.ts:357`（本地子代理 UUID `childId`）
- `vendor/dsh/packages/subagent/tool-subagent/src/index.ts:207`（异步完成通知契约）
- `vendor/dsh/packages/subagent/tool-subagent-control/src/index.ts:138`（`interrupt_agent` 不级联终止子代理）
- `vendor/dsh/packages/subagent/tool-subagent-control/src/wait-agent.ts:93-118`（阻塞等待收件箱语义）
- `vendor/dsh/packages/team/agent-team/src/index.ts:95-115`（一棵树唯一任务板与 `TEAM_LEAD_REQUIRED`）
- `vendor/dsh/packages/team/agent-team/src/task-board.ts:183`（`reassign` 仅 root）
- `packages/company-pack/presets/cmo/agent.cordis.yml:166-198`（及同构 `cfo`/`coo`/`vp-sales` preset）
- `packages/company-pack/presets/vp-eng/agent.cordis.yml:174-249`、`packages/company-pack/presets/vp-eng/skills/eng-teaming/SKILL.md`
- `packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md`（2026-10-12 过度派活反例）
- `packages/company-pack/presets/_shared/delegation/skills/delegation-policy/SKILL.md`
- `packages/company-pack/content/contracts/delegation/spawn.md`
- `packages/company-pack/src/lib/delegation/delegation-capabilities.ts:23-35`、`tools/lib/company/delegation-model.ts:245-305`
- `packages/company-pack/src/lib/company/duty-session.ts:15-17`、`packages/company-pack/src/lib/company/duty-consult.ts:59-64`、`packages/company-pack/src/lib/company/shared-doc-paths.ts:40-44`、`packages/company-pack/src/lib/company/viewer-seats.ts:60-77`
- `packages/company-pack/src/host/company-node/provider.ts:86-90`、`duty-shell.ts:88,323`、`duty-host.ts:63`、`duty-agent.ts:175`、`duty-tools.ts:10-16,80`、`hub-duty.ts:354`
- `packages/company-pack/src/host/delegation/company-team-mode.ts:113-129`、`duty-tool-guard.ts:52`、`no-progress-gate.ts:183`、`tool-diet.ts:42-59`、`team-seat-guard.ts`
- `packages/company-pack/src/host/fs/workspace-fence.ts:250`
- `packages/company-pack/src/host/prompt/delegation-contracts.ts:138-151`
- `tools/lib/dev/team.ts:318-333`

### 仓内 Notes 与历史研究证据

- [companySeats 席位路由 Note](../../../notes/implemented/architecture/2026-12-18-company-seats-routing.md)
- [duty-session-boundary Note](../../../notes/implemented/architecture/2026-12-18-duty-session-boundary.md)
- [worker-workflow 否决 Note](../../../notes/rejected/feature/2026-11-09-worker-workflow-profile.md)
- [一角一节点定稿架构 v4.0](../../_archive/research/remote-agent-file-collaboration/2026-12-17-final-unified-node-architecture.md) §2.4
- [S1 真 key 认证 10×10](../../_archive/research/remote-agent-file-collaboration/2026-12-18-s1-real-key-certification.md)（100 trials，`deepseek-official/deepseek-flash`，8.4M tokens）
- [S2 真 key 认证 10×10](../../_archive/research/remote-agent-file-collaboration/2026-12-19-s2-real-key-certification.md)（100 valid trials，`deepseek-official/deepseek-flash`，12.5M tokens）

### 外部公开来源

- Anthropic Engineering Blog, *How we built our multi-agent research system* (2025) — 15× token 倍数、>90% 广度研究提升、显式 Effort Scaling 规则。
- Yubin Kim et al. (Google Research / Google DeepMind / MIT), *Towards a Science of Scaling Agent Systems*, `arXiv:2512.08296` (2025) — 并行任务最高 ~80.8% 提升 vs 串行规划任务 39%–70% 退化、~45% 单代理能力饱和阈值、17.2× vs 4.4× 错误放大倍数。

### 局限声明

- 本研究基于静态源码取证、仓内既有 S1/S2 认证数据（单模型 `deepseek-official/deepseek-flash`、合成只读盘）与外部文献对照；**未**执行新的 CMO Owner 空间多代理真模型对照实验。
- 外部论文中的定量数字来自其自身基准集（BrowseComp、Finance-Agent、PlanCraft 等），用于确立结构性边界与反模式警示，**不能**直接外推为本仓业务场景的精确 ROI；真实收益须由 Phase 1 在 L4 评测 harness 上实测确认或证伪。
