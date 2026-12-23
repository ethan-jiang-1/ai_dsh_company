---
topic: 初稿自我反省与 DSH 原生插件全景核查
intent: 站在真正要落地的视角反省初稿中会翻车的设计，逐项核查 10 个 DSH 原生插件的源码能力与边界，收敛出 100% 借鉴原生插件的极简方案 S-Native-1 与停损线。
---

# 初稿自我反省与 DSH 原生插件全景核查

> 题名页：[README.md](README.md) · 前置初稿：[2026-12-23-role-local-team-feasibility-and-architecture.md](2026-12-23-role-local-team-feasibility-and-architecture.md) · 日期：2026-12-23
> 立场：不护短、不粉饰。站在「明天真要改代码落地」的视角重新拿 `vendor/dsh`（`dsh-v0.3.0-rc.4`）与本仓源码对账，**能借原生插件就绝不自造轮子；不靠谱的路线现在就判死刑，别等施工一半才报崩。**

---

## 1. 对初稿的 5 处硬核自我反省（哪些思路真落地会翻车？）

### 反省 1：推翻初稿 Phase 2 幻觉 —— 现行 Duty 值班空间搞多代理不是「补齐 4 道闸就能跑」，而是现阶段就不靠谱的伪需求

初稿留了一个「Phase 2：补齐 4 道闸后可在 Duty 试点 ≤3 路只读扇出」的口子。重新核查真实源码后，**这个口子现在就不靠谱**：

1. **有效载荷趋近于零**：`packages/company-pack/presets/worker-researcher/agent.cordis.yml` 没有 `tool-skill` / `skill-filesystem`（读不到 `methods/cmo/` 与 `mrd-playbook`），也没有 `browser-use`。如果遵守 S1/S2 Duty 禁网红线，派出去的 `worker-researcher` 既不能联网、也不能读 Owner 私有盘/日记/wiki、还不懂 CMO 方法论——只能对着共享投影盘里几页 markdown 干瞪眼。花 10 倍工程复杂度和安全风险去搬几页 markdown，投入产出比完全不成立。
2. **真写代码会踩爆 4 个源码地雷**：
   - **冷恢复 `rootOf` 盲区**：`vendor/dsh/packages/subagent/subagent/src/manager.ts:524-535` 的 `rootOf(caller)` 仅在 root 驻留内存且 child 在 `resident` map 里才返回 root，否则直接抛 `UNAUTHORIZED`。初稿说「靠 `rootOf` 写 `isDutyLineage`」在冷恢复/重启后会失灵；真正可用的做法是效仿 `vendor/dsh/packages/subagent/subagent/src/archive-admission.ts:62-75` 沿 `header.parentSession` 向上追溯，且断链时 fail-closed。
   - **`drainDescendants` 会把可复用 Duty 会话永久变砖**：`vendor/dsh/packages/subagent/subagent/src/manager.ts:310-319` 与 `vendor/dsh/packages/subagent/subagent/src/index.ts:441` 明确规定 `drainDescendants([root])` 会把 `root` 加入 `closingRoots`，直到 `root` 触发 `agent/disposed`。而 `DutyShell` 按线程复用活体 `duty-*` 会话，超时调 `drainDescendants` 会直接把该 duty 会话永久废掉；反过来，只调 `interrupt` 既不等待停稳也不递归终止孙子（`vendor/dsh/packages/subagent/tool-subagent-control/src/index.ts:138`）。
   - **`waitForTreeWork` 与真人中途介入复用会话冲突**：DSH 原生确实提供了 `ctx.subagents.waitForTreeWork(root)`（官方用法见 `vendor/dsh/packages/bundle/headless/src/index.ts:411-416`），但 `headless` 是一次性独占进程，`duty-*` 是会被真人 Owner 从浏览器打开介入的共享会话。直接用 `whenIdle() + waitForTreeWork()` 会把真人介入轮的文本当成 consult 结果串答回去（重演 V3 事故），必须重写区分 `source.kind === 'subagent-settled'` 与 `source.kind === 'user'` 的多轮状态机。
   - **缺少单次请求子代理数量硬闸**：DSH 原生 `tool-subagent` 没有 per-turn / per-task 数量上限，`maxActiveSubagents` 默认 8 只是整棵树的全局并发槽（`vendor/dsh/packages/subagent/subagent/src/index.ts:200`）。

### 反省 2：纠正初稿重复造轮子倾向 —— 「类 `subagent_retry` 的 `delivery: 'caller'` 同步工具」违背原生原则

初稿在 Phase 2 里顺手提议走「类 `subagent_retry` 的 `delivery: 'caller'` 同步工具」。这是明显偷懒的造轮子倾向：

- `vendor/dsh/packages/subagent/tool-subagent/src/index.ts` 永远走 `delivery: 'parent'` 异步激活；
- `packages/company-pack/src/host/delegation/subagent-retry.ts` 头注本身就明确写着它是临时有界补丁、上游补齐后删除。再自造一套同步子代理调度工具，会绕开统一的 `list_agents` / `send_message` / `ui-subagent` 控制与观测面，形成第二套调度器。
- 更尴尬的是，初稿居然**漏评了 3 个 DSH 原生已经提供的现成原语**：`ctx.subagents.waitForTreeWork(root)`、`@deepseek-ai/dsh-sandbox-policy` 的 `read-only` 自动向下继承（`vendor/dsh/packages/subagent/subagent/src/child-agent.ts:253-273`，现行 `duty-agent.ts` 连这都没接）、以及 `@deepseek-ai/dsh-workflow-ptc` + `@deepseek-ai/dsh-tool-workflow`。

### 反省 3：补全初稿漏看的最大结构真相 —— DSH 原生 `standard` 的 Agent Team 机制 vs 本仓 `BUG-813` 阉割 `worker`

直接对照 `vendor/dsh/packages/bundle/web-app/presets/standard.patch.yml:90-115` 就能看透本质：

- **DSH 原生为什么能直接跑 Agent Team？** 因为 `standard` 的 `tool-subagent` **不写 `agentPreset`**——派出的子代理默认继承父 preset，天然带有 `tool-subagent-control` 与 `team_task_*`。
- **本仓为什么 `subagent(worker)` 根本组不了 Agent Team？** 因为本仓出于 `BUG-813` 与角色治理，把 CMO / CFO / COO / VP-Sales 的 `subagent` 钉死为 `worker`（`packages/company-pack/presets/worker/agent.cordis.yml` 无 `tool-subagent-control`、无 `tool-skill`、无 `browser-use`），并且 `packages/company-pack/src/host/delegation/tool-diet.ts:42-59` + `packages/company-pack/src/host/delegation/team-seat-guard.ts` 把 `team_task_*` 双层封死。**所以 `subagent(worker)` 只是单向哑巴外包手，不是 Agent Team 成员。**
- **反过来，真正能跑 DSH 原生 Agent Team 的入口其实今天已经挂着了！** CMO / CFO / COO / VP-Sales preset 已经声明了 `subagent_fork`（`vendor/dsh/packages/subagent/subagent-fork-in-process/src/index.ts:36-43`）：它派出的子代理继承 `cmo` 完整 preset（不是 support preset，不被 `tool-diet.ts` 禁任务板），天然拥有 CMO skills、`send_message` 与本节点独立 `team_task_*` 任务板。**硬伤也同样明显**：`ForkInProcessProvider.capabilities.agentPreset === false`（不能钉窄 preset），子代理会继承全部高管写权/签字权/上交权，且 `packages/company-pack/src/host/delegation/compliance-guards.ts:615` 只拦跨角色代笔、**不拦同角色两个 `cmo` fork 并发抢写 `drafts/mrd.md`**（仅靠 `fs-observation-policy` 冲突检测兜底）。

### 反省 4：戳破初稿 Phase 1 的 4 个隐藏落地坑

别以为把事情放到 Owner 空间就能一把梭，下面 4 个坑不提前看清，落地一样绊跟头：

1. **能力错配**：`worker-researcher` 没 `browser-use`（看不了公众号/JS 重站）、没 `tool-skill`（读不到 `methods/cmo/` 与 `mrd-playbook`），只适合「公开网页搜索抓取 + 只读读盘取证」，不适合需要部门方法论的撰写工作。
2. **提示词预算已经贴顶**：`persona-budget`（CEO 已占满 `2958/2958B`）与 `skill-catalog-budget`（VP-Eng 已占 `2252/2304B`，仅剩 `52B` 余量）几乎没有新开常驻 skill 或加长 persona 的空间——任何分档触发规则都**只能**整合进既有 `packages/company-pack/presets/_shared/delegation/skills/delegation-policy/SKILL.md`，不能再新起技能。
3. **既有测试与侧车强联动**：
   - `tests/presets/delegation-composition.spec.ts:154-166`（`BUG-813`）强断言所有带通用 `subagent` 行的公司高管必须钉 `agentPreset: worker`；
   - `packages/company-pack/src/lib/delegation/retry-policy.ts:35`（`SUBAGENT_RETRY_SURFACE.childPreset`）硬绑 `'worker'`；
   - 给 `cmo`/`cfo`/`coo`/`vp-sales` 新增 `allowedAgentPresets` 会改变工具 JSON Schema，联动 `snapshots/replay/company-cfo-signoff-surface/replay/tool-schemas.expected.json` 与 `tools/lib/company/delegation-model.ts`。
4. **单次派活无数量硬闸**：DSH 原生 `tool-subagent` 没有 `maxChildrenPerTurn` 硬限，光靠 prompt 软约束极易飘（见 `BUG-051` 老债）。真落地必须先由 L4 真 key 对照实测摸底，若出现单轮乱派再补一条极窄的 host 侧 `tools.guard()` 计数封顶。

### 反省 5：根因级架构重塑 —— 解耦「轻量跨节点咨询（Duty）」与「重型正式委托（Owner 空间）」

回头看用户最开始的问题：

> CEO 召唤了 CMO 之后，CMO 自己不是有个空间吗？他自己是不是可以启动一个 agent team，用不着自己干？简单的事单独一个 agent 就行了；复杂的找合适的一两个还是三个 agent 分配出去干。

真正的问题不在「怎么在 Duty 盒子里塞进多代理」，而在于初稿没有挑战一个隐含错配：**S1/S2 的 Duty 空间本来只是「真人不在场时的快答非终局值班盒」，硬把需要联网、读私有资料、用部门方法论并行拆解的重活塞进去，当然处处碰壁。**

真正顺畅且零违和的分流应该是：

- **轻量快答 / 常规咨询** → 走现行 **Duty 单兵**（最快、最安全、明标「非终局」）；
- **复杂正式委托（需联网 / 私有资料 / 1–3 路并行取证 / 正式 MRD）** → 经二档交给 **CMO Owner 空间**（或在单机全权 `spawn` 模式下直接执行）。在那里，CMO 本身就是独立 `depth=0` 根会话，拥有独立并发池、完整联网/知识库/方法层与真人把关，可以 **100% 借用 DSH 原生插件**自适应跑 0 / 1 / 2–3 个子代理，成品再经现有 Hub `docs` / `owner-answer-relay` 回传 CEO。

---

## 2. DSH 原生插件全景核查表（`dsh-v0.3.0-rc.4`，能借什么 / 不能借什么）

| # | DSH 原生插件 / 原语 | 源码位置 | 能力与本仓现状 | 能否借 | 硬边界与落地判断 |
|---|---|---|---|---|---|
| 1 | `@deepseek-ai/dsh-tool-subagent`（`provider: spawn` + `agentPreset` + `allowedAgentPresets`） | `vendor/dsh/packages/subagent/tool-subagent/src/preset-selection.ts:5-76` | 允许模型在受控白名单内按任务选子代理 preset；VP-Eng 已用，4 位叶高管未开 | ✅ **直接借** | 零新代码；默认仍保持 `worker`（遵守 `BUG-813`），给叶高管开 `['worker', 'worker-researcher']` 即可做只读星型取证 |
| 2 | `@deepseek-ai/dsh-tool-subagent`（`provider: fork`）+ `@deepseek-ai/dsh-tool-subagent-control` + `@deepseek-ai/dsh-agent-team` + `@deepseek-ai/dsh-tool-agent-team` | `vendor/dsh/packages/subagent/subagent-fork-in-process/src/index.ts:36-43`、`vendor/dsh/packages/team/agent-team/src/index.ts` | Owner 空间已原生全套挂载；`subagent_fork` 继承父高管完整 preset、skills、独立任务板与 `send_message` | ✅ **Owner 空间直接借** | `agentPreset` 能力为 `false`，会继承高管全权面且无同角色写冲突硬锁（只靠 `fs-observation-policy`）；仅限真人 Owner 空间慎用 |
| 3 | `@deepseek-ai/dsh-workflow-ptc` + `@deepseek-ai/dsh-tool-workflow` | `vendor/dsh/packages/workflow/workflow-ptc/src/index.ts:106`、`host.ts:154-160,207-225,300-317`、`tool-workflow/src/index.ts:314` | 原生带 `delivery: 'caller'` 汇总、`maxTotalAgents` 与级联取消；当前仅 VP-Eng 挂载 | ❌ **不给非研发高管挂** | ① **不能选 `agentPreset`**（只能继承父 preset）；② 要求模型手写 JS 编排脚本；③ [worker-workflow 否决 Note](../../../notes/rejected/feature/2026-11-09-worker-workflow-profile.md) 已证明子代理非稳定默认通道 |
| 4 | `ctx.subagents.waitForTreeWork(root)` | `vendor/dsh/packages/subagent/subagent/src/index.ts:367`、`manager.ts:272-304`、`vendor/dsh/packages/bundle/headless/src/index.ts:411-416` | 原生等待整棵子代理树活动收口（`headless` 官方范式） | ⚠️ **仅限一次性独占根会话** | 直接照抄进可复用 `duty-*` 会话，会被真人中途打开介入的 `user` 轮打穿并串答（V3 事故） |
| 5 | `ctx.subagents.drainDescendants([root])` | `vendor/dsh/packages/subagent/subagent/src/index.ts:441`、`manager.ts:310-319` | 关闭接纳并停掉选定根会话全部后代 | ❌ **禁用于可复用 Duty 会话** | 会把 `root` 永久加入 `closingRoots` 直到 `agent/disposed`，超时调一次直接废掉该线程的 Duty 会话 |
| 6 | `@deepseek-ai/dsh-sandbox-policy`（`read-only` 随 delegation 自动继承） | `vendor/dsh/packages/subagent/subagent/src/child-agent.ts:253-273`、`vendor/dsh/packages/sandbox/sandbox-policy/src/index.ts` | 会话级沙箱模式在 spawn 时自动向下写入子代日志（`source: 'delegation'`） | ✅ **强烈建议借（纵深加固）** | 适合接入 `duty-agent.ts` 的 `consult-only` 档封写；但不能替代 `workspace-fence.ts` 的跨目录读围栏 |
| 7 | `@deepseek-ai/dsh-client-ui-subagent`（保留） vs `@deepseek-ai/dsh-client-ui-agent-team`（禁用） | `vendor/dsh/packages/client/ui-subagent/src/client/index.ts`、`packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx`、`packages/company-pack/cordis.patch.yml:89-98` | Owner 空间子代理已原生打通 `DelegationFlowPanel` + `ui-subagent` 侧滑对话抽屉；`ui-agent-team` 已按零噪声原则禁用 | ✅ **直接借 `ui-subagent`** | 零新 UI 代码即可观察 1–3 个子代理树状态与钻取会话现场 |
| 8 | `@deepseek-ai/dsh-subagent-dsh-sdk` | `vendor/dsh/packages/subagent/subagent-dsh-sdk/src/index.ts` | 起独立子 DSH 进程跑 subagent | ❌ **不借** | 冷启重、不支持 `agentPreset`/`depthLimit`/`outputSchema`，且脱离节点任务树，杀鸡用牛刀 |
| 9 | `@deepseek-ai/dsh-experimental-auto-review` | `vendor/dsh/packages/experimental/auto-review/src/index.ts` | LLM 驱动的工具调用审批闸 | ❌ **不借** | 概率模型判断不能替代确定性白名单，也不用于复杂度分档路由 |
| 10 | `@deepseek-ai/dsh-subagent` 全局 `maxActiveSubagents`（默认 8）与 `maxDepth` | `vendor/dsh/packages/subagent/subagent/src/index.ts:200` | 只限制整棵树同时活跃并发槽和递归深度 | ❌ **上游原生缺口** | **不限**单次请求或单轮可派出的子代理总数（`BUG-051` 老债），不能指望原生机制拦住「简单题一次派 6 个」 |

---

## 3. 反复打磨后的真正可执行方案 vs 明确否决的 3 条死路

### 3.1 ✅ 唯一确定靠谱、100% 借鉴 DSH 原生插件的方案：`S-Native-1`

适用范围：**Owner 空间 + 单机全权 VP**（`cmo` / `cfo` / `coo` / `vp-sales`），**零新增 host 调度引擎、零碰 `vendor/dsh`、零新 UI**。

1. **YAML 极窄配置**：给 `cmo` / `cfo` / `coo` / `vp-sales` 既有的 `tool-subagent` 行启用原生 `allowedAgentPresets: ['worker', 'worker-researcher']`（保留默认 `agentPreset: worker`，避免破坏 `BUG-813` 与 `SUBAGENT_RETRY_SURFACE.childPreset` 既有不变量）。
2. **双原生通道清晰分工**：
   - **0 单兵**（默认）：简单问答、单文档审阅、强串行权衡推理；
   - **1–3 路并行只读取证** → 调原生 `subagent(agent_preset: 'worker-researcher')`（公开网搜索抓取 + 只读盘并发压缩，零写盘冲突、零权限外溢）；
   - **极少数复杂且需要本角色方法/多轮协同** → 调已挂载的原生 `subagent_fork`（天然带角色 skills、`send_message` 与本节点独立 `team_task_*` 任务板；明确约束「主会话统一落盘正式交付物，fork 只回草稿意见或各自独立路径，由真人 Owner 在场把关」）。
3. **规则收敛零预算膨胀**：不新开常驻 skill（保住 VP-Eng 仅剩 `52B` 的 `skill-catalog-budget`），不撑大 persona（CEO 已满 `2958/2958B`）；只在既有 `packages/company-pack/presets/_shared/delegation/skills/delegation-policy/SKILL.md` 内精修极简分档触发与单写者边界。
4. **观测零新代码**：直接复用现有 `packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx` + DSH 原生 `@deepseek-ai/dsh-client-ui-subagent` 侧滑对话抽屉。
5. **两项低风险独立加固（可拆分，不与 `S-Native-1` 强绑定）**：
   - 在 `packages/company-pack/src/host/delegation/company-team-mode.ts` 排除 `isDutySessionId`，消除向 Duty 注入无效 `spawn/fork/team` 提示的分裂；
   - 在 `packages/company-pack/src/host/company-node/duty-agent.ts` 的 `consult-only` 档接入原生 `@deepseek-ai/dsh-sandbox-policy` `read-only` 做写侧纵深加固。

### 3.2 ❌ 提前判死刑、明确不落地的 3 条路线

1. **在现行低熵 Duty 值班空间硬塞 Agent Team 或多子代理**（低载荷伪需求 + 4 处源码地雷；未来若真要把「异步正式工单」引入节点，应单独作为新架构命题重审，而不是往值班盒里打补丁）。
2. **给非研发高管（CMO/CFO/COO/VP-Sales）挂 `workflow-ptc` / `tool-workflow`**（不支持 `agentPreset`、强依赖模型写 JS、且与既定否决护栏冲突）。
3. **绕开 DSH 原生 `tool-subagent` 自造 `delivery: 'caller'` 同步多代理编排工具**（违反原生插件优先原则，且分裂控制面与 UI 观测）。

---

## 4. 落地前必须过掉的「反证与停损门」

未来如果用户决定把 `S-Native-1` 立项落地，必须先对齐改动面并跑通停损门——**不达标就直接停步回退，绝不硬推上线**：

### 精确改动面清单（届时按此核对）

- 4 份 preset YAML：`packages/company-pack/presets/{cmo,cfo,coo,vp-sales}/agent.cordis.yml`（启用 `allowedAgentPresets`）
- 期望模型：`tools/lib/company/delegation-model.ts`
- 既有断言与侧车：`tests/presets/delegation-composition.spec.ts`、`tests/presets/delegation-model.spec.ts`、`snapshots/replay/company-cfo-signoff-surface/replay/tool-schemas.expected.json`
- 共享策略文案：`packages/company-pack/presets/_shared/delegation/skills/delegation-policy/SKILL.md`

### 真模型 L4 对照停损线（挂接已结 [L4 行为评测去污染与活基线](../../_archive/settled_issues/2026-12-23-risk-l4-behavior-eval-decontamination-and-baseline.md)）

| 停损线 | 量化判据 | 未达标动作 |
|---|---|---|
| **1. 误触发率** | 简单问答 / 单文档审阅误派子代理率趋近 `0%`；若 `> 10%` 即亮红灯 | 说明软提示词约束不足，收紧触发词或在 `company-pack` 补极窄护栏后再测 |
| **2. 采纳稳定性与质量增益** | 可并行广度题（如 3 竞品并行调研 MRD）在 `pass^k` 上稳定选用 `worker-researcher`，且相对单兵基线有可核验证据覆盖面/完整度提升 | 防止重演 `worker-workflow` P-K 假并行；若无稳定增益则直接撤回，保持单兵 |
| **3. 成本与数量失控** | 观测是否出现单轮/单任务派 `> 3` 个子代理的失控现象 | 因 DSH 原生缺单次数量硬顶，一旦出现就在 `company-pack` 补极窄的 per-turn `tools.guard()` 计数闸（不碰 `vendor/dsh`），否则不铺开 |

---

## 5. 更新后的直白结论

- **砍掉**：现行 Duty 值班空间的多代理 / Agent Team 试点、非研发高管挂 `workflow-ptc`、自造 `delivery: 'caller'` 同步编排工具。这三条现在就可以定性为**落地不靠谱或得不偿失**。
- **保留且唯一推荐**：**`S-Native-1`** —— 把「轻咨询（Duty 单兵）」与「重委派（Owner 空间 / 单机全权）」彻底分开，在 Owner 空间 100% 借用 DSH 原生 `tool-subagent(allowedAgentPresets)` + 已挂载 `subagent_fork` + `ui-subagent` 实现 0 / 1 / 2–3 自适应执行，并在真正铺开前过完 L4 三条停损线。
- **当前状态**：本文仍是研究定性材料，**未**改任何代码、合同或卡片；下一步是否按 `S-Native-1` 立项（以及是否顺手拆分修掉 `company-team-mode.ts` 跳过 `duty-*` 和 Duty `sandboxPolicy: read-only` 加固），等待用户拍板。
