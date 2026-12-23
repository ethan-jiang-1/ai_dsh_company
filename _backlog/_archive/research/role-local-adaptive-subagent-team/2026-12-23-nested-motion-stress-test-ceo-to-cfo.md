---
topic: 嵌套动议全链路压力推敲（CEO 召唤多人 → CFO 临场再唤醒 2–3 个）
intent: 针对「CEO 召唤一堆高管后，其中 CFO 在执行中途决定再唤醒几个子代理」的真实嵌套场景，逐行核对 vendor/dsh 与本仓运行时源码，拆解 5 颗必撞真雷并给出最终分场景裁决表与稳妥落地序。
---

# 嵌套动议全链路压力推敲：CEO 召唤一堆人后，CFO 临场再唤醒 2–3 个靠谱吗？

> 题名页：[README.md](README.md) · 前置初稿：[2026-12-23-role-local-team-feasibility-and-architecture.md](2026-12-23-role-local-team-feasibility-and-architecture.md) · 第二轮自省：[2026-12-23-self-critique-and-dsh-native-plugin-audit.md](2026-12-23-self-critique-and-dsh-native-plugin-audit.md) · 日期：2026-12-23
> 立场：**不护短、不留幻想**。第二轮收敛的 `S-Native-1` 把「独立 Owner 根会话（`depth = 0`）」和「单机 CEO 树下的子高管（`depth = 1`）」混为一谈了；按用户提出的真实嵌套场景走一遍 `vendor/dsh`（`dsh-v0.3.0-rc.4`）运行时，**现行 `tool-subagent` 异步路径在 `depth ≥ 1` 会 100% 静音丢结果**。

---

## 1. 场景复现与结论先行

还原用户给出的真实场景：

> 老板把一道复杂动议交给 **CEO**。CEO 一口气召唤了 **CMO、CFO、COO、VP-Sales、VP-Eng** 一堆人（单机模式下都在同一棵进程树里，处于 `depth = 1`；一角一节点模式下经 Hub 路由到各自节点的 `duty-*` 值班会话）。干到一半，**CFO** 觉得测算缺细项，想临场再唤醒 2–3 个子代理帮自己并行核算/取证。

为什么这个场景会当场触发而不是被配置拦住？因为 `packages/company-pack/presets/ceo/agent.cordis.yml` 的 `vp_eng`/`vp_sales`/`vp_cmo`/`coo`/`cfo` 设的是 `maxDepth: 1`（只限制直接子代深度），而 `packages/company-pack/presets/cfo/agent.cordis.yml` 的 `subagent` 与 `subagent_fork` 都显式配置了 `maxDepth: 2`。**配置门开了绿灯，但运行时语义并没有为 `depth ≥ 1` 的异步扇出做好准备。**

一句话结论：

- **Owner 独立根会话（`depth = 0`）**：✅ `S-Native-1` **完全靠谱**，100% 借用 DSH 原生插件，不踩下面的嵌套雷。
- **单机 CEO 树下的 `depth = 1`**：❌ 现行异步 `tool-subagent`（`delivery: 'parent'`）**100% 会翻车（静音丢结果 + 共享 8 槽枯竭）**；❌ `subagent_fork` **会污染 CEO 任务板并泄露高管写权**。**默认推荐先走扁平化 B1**；真有同层扇出刚需再评估薄同步只读工具 B2。
- **一角一节点多节点（`company-node`）**：❌ 现行 CEO → 远程 CFO 必进 `duty-*` 会话，**不能原地多代理**；只建议双层人控分流（2A），或另立独立工单根会话架构项目（2B）。

---

## 2. 源码级全链路拆雷：这个场景下必撞的 5 颗真雷

### 雷 1（100% 致命）：`depth ≥ 1` 非根成员异步派活后「自杀式提前收口」，孙子结果静音丢弃

DSH 运行时契约写得极其直白：

- `vendor/dsh/packages/subagent/subagent/README.md:135`：`"Work that depends on descendants must explicitly wait for their results."`
- `vendor/dsh/packages/subagent/subagent/README.md:141`：`"Ordinary members do not wait for descendants."` / `"Parent delivery emits its notice after settlement only if the creator is still online; caller delivery leaves collection to the awaiting workflow."`

顺着 `vendor/dsh/packages/subagent/subagent/src/manager.ts` 走一遍 CFO（`depth = 1`）派 2 个孙子的真实时序：

1. CFO 在 Turn 1 并行调用 `subagent` 派出 `w1`、`w2`（异步 `delivery: 'parent'`，立刻返回 `started subagent w1/w2`），然后结束 Turn 1，留下一句「我已派 w1/w2 去核验」。
2. `watchLocalSettlement`（`manager.ts:1172-1219`）与 `settlementState`（`manager.ts:1227-1235`）只检查 `inbox.nextTurn` / `inbox.nextStep` 是否为空和 `failureAt`，**完全不检查是否有存活后代**。
3. Turn 1 结束、inbox 为空 → 管理器立即 `close()` 并 `finishDisposal()`（`manager.ts:1238-1315`），**把 CFO 的 Turn 1 过渡文案当作最终答案上报给 CEO**。
4. 几十秒后 `w1`、`w2` 完成，`notifySettlement`（`manager.ts:1323-1335`）查 `this.ctx.agents.get(parentId)` 得到 `undefined` → **静默 return，孙子结果彻底丢弃**（该行为甚至有 DSH 单测钉死：`vendor/dsh/packages/subagent/subagent/tests/continuation.spec.ts:1359` 断言 `settlement notice was not delivered`）。

**更危险的是本仓和上游提示词都在主动教模型去自杀（潜伏 Bug）：**

- 上游 `vendor/dsh/packages/subagent/tool-subagent/src/index.ts:224` 写进 system prompt：`"When only waiting for their results remains, end your turn instead of sleeping or polling; the next result starts a new turn."`（227 行补了一句小字 `"If you are still online when it finishes"`，模型几乎不可能靠这半句识别自己是非根成员）。
- 本仓 `packages/company-pack/content/contracts/delegation/spawn.md:7` 同样教模型：`After dispatch, do other work; if none, **end this round** and let the completion notice open a new round.`
- 本仓 `packages/company-pack/src/host/prompt/delegation-contracts.ts:109` 再次强化：`End the turn and let the notice start a new turn.`

**为什么不能只靠 prompt 教 CFO 调 `wait_agent` 来救？**

1. `vendor/dsh/` 受只读铁律保护，不能删改上游 `tool-subagent` 注入的 `"end your turn"` 指令，模型会同时收到互相矛盾的两句话；
2. `vendor/dsh/packages/core/agent-loop/src/agent.ts` 只有 `agent/pre-step`（299 行）与 `turn/end`（410 行），**没有 `turn/pre-end` 拦截钩子**，宿主无法在 CFO 有活体孙子时强行拦住它结束本轮；
3. 即便 CFO 听了话循环调 `wait_agent`（`vendor/dsh/packages/subagent/tool-subagent-control/src/wait-agent.ts`），默认窗口仅 30s、且 `wait_agent` 收到任何新输入（包括无关通知或 steering）都会返回 `timedOut: false`，**需要模型自己做多轮计次等待，不可靠**；
4. 顺带揭开一个真相：为什么 `vp-eng` 过去很少炸？因为 `vp-eng` 大量依赖 foreground `workflow`（`packages/company-pack/presets/vp-eng/agent.cordis.yml:212-213`）和同步 `subagent_retry`（`packages/company-pack/src/host/delegation/subagent-retry.ts:13`），两条路都走 `delivery: 'caller'`，天然阻塞等到子代终态。

### 雷 2（高概率死锁/失败）：单机 CEO 整棵树共享 8 槽 `ActivationPool`

- `vendor/dsh/packages/subagent/subagent/src/index.ts:200`：`maxActiveSubagents` 默认 **8**；
- `vendor/dsh/packages/subagent/subagent/src/activation.ts:17-41`：`ActivationPool.reserve(capacity)` 超限时直接抛 `ACTIVATION_LIMIT_REACHED`；
- `vendor/dsh/packages/subagent/subagent/src/manager.ts:894` 通过 `this.rootPool(inputs.root).reserve(...)` 给整棵树的**每一层后代**扣同一个池子；
- 释放时机在 `finishDisposal`（`manager.ts:1303` 附近 `activation.releaseSlot()`）——**只要父级还活着等子级，父级自己也占 1 槽**。

算一笔账：CEO 一口气召唤 CMO / CFO / COO / VP-Sales 4 位高管（占 **4/8**）。如果 CFO 在线等 3 个子代理（+3 槽 = **7/8**），此时只要 CMO 再起 2 个子代理（+2 = **9 > 8**）就当场触发 `ACTIVATION_LIMIT_REACHED`；就算按理想态算，两位高管同时扇出 3 路（CEO 下 4 高管 + 3 + 3 = **10 > 8**）必爆池。

### 雷 3（严重越权与串板）：`depth = 1` 调 `subagent_fork` 会污染 CEO 任务板与角色写权

第二轮已经确认 Owner 独立根会话（`depth = 0`）里 `subagent_fork` 拥有独立任务板。但在单机 CEO 树下的 `depth = 1` 场景，情况完全反过来了：

- `packages/company-pack/presets/cfo/agent.cordis.yml` 挂着 `subagent_fork`（`maxDepth: 2`）；
- `subagent_fork` 派出的孙子继承完整 `cfo` preset，**不属于 support preset**，因此 `packages/company-pack/src/host/delegation/tool-diet.ts:43-59` 的 `SUPPORT_DENY` 不会对它生效，`team_task_*` 全部裸露；
- 孙子的 `rootOf(caller)`（`manager.ts:524`）一路溯回 **CEO**，意味着这些临时分身**直接并入 CEO 的公司共享任务板**，能在 `list_agents` / `send_message` 里看见 `lead` 与平级高管；
- `packages/company-pack/src/host/delegation/compliance-guards.ts:597` 计算 `effectiveRole` 时，非角色名子会话（如 `cfo-check`）回落为 `preset`（`'cfo'`），虽仍被 `614-615` 行挡在 `final.md` 外，但**拥有完整 CFO 权限**（可并发覆盖 `drafts/cfo.md` 或调用 `present` / `request_signoff` 等高管工具）。

所以：**`subagent_fork` 自组小队只允许留在 `depth = 0` 的独立 Owner 根会话；严禁放进单机 CEO 树下的 `depth ≥ 1`。**

### 雷 4（架构断层）：一角一节点（`company-node`）下 CEO → CFO 100% 进 `duty-*` 值班会话

- `packages/company-pack/src/host/company-node/provider.ts`（lines 2, 28, 286–303）与 `packages/company-pack/src/host/company-node/hub-duty.ts`（lines 143, 213）把 CEO 对远程具名高管的召唤全部投递为 Hub consult，由目标节点的 `duty-*` worker 认领执行；
- 目标节点**不存在**「CEO 无人值守直接触发 CFO Owner 空间自动开工」的通道；
- 而 `duty-*` 空间搞多代理已被第二轮证伪（低熵无载荷 + `rootOf` 冷恢复盲区 + `drainDescendants` 永久变砖 + 真人介入串答）。

### 雷 5（组织与成本税）：4 层传话筒、木桶长尾与重复调研

即便修好上述全部运行时硬伤，让 1 个 CEO × 4 个高管 × 3 个孙子同时炸开 = **17 个 Agent**：

- 按 Anthropic / `arXiv:2512.08296` 的多代理放大口径粗估（详见前置初稿），token 消耗会从单层委托抬升到 **30×–50×** 量级，且叠加上下游两层木桶等待（CEO 等最慢的 VP，VP 等最慢的孙子）；
- 更关键的是要分清两类诉求，绝不能一刀切用「多叫几个」解决：
  - **Type A（缺别的职能的事实）**：CFO 觉得「我得确认运营能不能扛 / 销售觉得卖不卖得动」→ **绝不能自己唤醒子代理代答**，必须通过 `send_message` 或回禀 CEO 升级给对应职能；
  - **Type B（职能内高熵并行核验）**：例如 3 份独立合同/财报口径拆开只读核对 → 只有这类任务才真正值得在同层并行扇出。

---

## 3. 推敲透彻后的最终分场景裁决表

| 场景 | 是否靠谱 | 推荐路线 | 为什么 & 代价 |
|---|---|---|---|
| **A. 独立 Owner 根会话（`depth = 0`）**（老板直接打开 CMO/CFO 窗口干活） | ✅ **完全靠谱** | **`S-Native-1`（窄口径）**：叶高管 `tool-subagent` 开 `allowedAgentPresets: ['worker', 'worker-researcher']` + 既有 `subagent_fork` 按需同角色协作 + 精修 `delegation-policy/SKILL.md` + L4 停损线 | 雷 1–4 全部不成立（独立根会话、独立 8 槽池、自有任务板、真人在线把关），100% 复用 DSH 原生插件；仍须注意预算贴顶与 `BUG-813` / `retry-policy.ts` / `tool-schemas.expected.json` 联动 |
| **B1. 单机 CEO 树 `depth = 1` — 默认推荐** | ✅ **稳妥靠谱** | **扁平化上收**：把并行取证收口到 CEO 层 `subagent_research`（`depth = 0`）并行分发，再把取证包喂给 CFO 签判断；**同步修复** `spawn.md:7` / `delegation-contracts.ts:109` 教非根成员 `"end your turn"` 的误导文案 | 零新增工具、零 8 槽爆炸、零任务板污染、彻底绕开雷 1–3；代价是 CFO 不能自己临场拍板再拉 3 个人，而是向 CEO 提出「需要 2–3 路并行调研包」 |
| **B2. 单机 CEO 树 `depth = 1` — 仅在真有原位扇出刚需时** | ⚠️ **可行但有补丁成本** | **极薄同步只读并行工具**：基于官方 `ctx.subagents.startActivation({ provider: 'spawn', delivery: 'caller', agentPreset: 'worker-researcher', maxDepth: 2 })`，标 `isConcurrencySafe: () => true`（依托 `vendor/dsh/packages/core/tools/src/pipeline.ts:173-174` 实现同一轮多调用真并行），接 `exec.signal` 取消释放、调用前查 `ctx.subagents.capacityOf(parent)`（`vendor/dsh/packages/subagent/subagent/src/index.ts:316` / `manager.ts:971-974`）并设硬顶 `≤ 3` | 利用 `delivery: 'caller'` 彻底避开雷 1（不丢结果），`worker-researcher` 走 `SUPPORT_DENY` 避开雷 3，并发预检压制雷 2；**诚实代价**：这是一个新增的薄 host 工具（需配齐测试与侧车，并在上游支持非根等待/同步语义后退役，类似 `subagent_retry`） |
| **B-禁止. 单机 CEO 树 `depth = 1` 走异步 `tool-subagent` 或 `subagent_fork`** | ❌ **绝对禁止** | 砍掉 | 100% 踩雷 1（静默丢结果）+ 雷 2（共享 8 槽炸池）+ 雷 3（污染 CEO 任务板与高管写权） |
| **C-2A. 多节点 `company-node` — 近期默认** | ✅ **稳妥靠谱** | **双层人控分流**：`duty-*` 永远只做轻量快答非终局单兵；涉及联网、私有盘与 1–3 路并行取证的重活，显式转给真人 Owner 在场景 A 里开独立根会话干 | 零改动 `duty-*` 风险面，符合当前 S1/S2 安全边界；代价是重活需要人类点开目标角色窗口接手 |
| **C-2B. 多节点 `company-node` — 远期独立架构** | 🔬 **需单独立项** | 新建「一次性异步工单根会话」（独立 root + `waitForTreeWork` + 显式联网/预算授权 + 完成回传 Hub）——**绝不在可复用 `duty-*` 会话上打补丁** | 唯一能在多节点下无人值守跑嵌套多代理的干净方案；属于大工程，当前无实证刚需前不动工 |

---

## 4. 最终给维护者的决策收口：先拍哪一步最稳？

按风险从低到高、收益从确定到探索，只摆 3 个不废话的选择：

1. **止损修复（强烈建议最先做，小改高回报）**：
   - 修掉 `packages/company-pack/content/contracts/delegation/spawn.md:7` 与 `packages/company-pack/src/host/prompt/delegation-contracts.ts:109` 把「结束后等通知」无差别教给 `depth ≥ 1` 非根成员的潜伏误导（同时可一并清理第二轮记录的 `company-team-mode.ts` 未排除 `duty-*` 裂缝）；
   - 明确在规范层面把 `depth = 1` 里的 `subagent_fork` 禁用或收口，避免 CFO/CMO 误污染 CEO 任务板。
2. **落地场景 A 的 `S-Native-1` + 场景 B1（默认推荐主线）**：
   - 先给独立 Owner 根会话（`depth = 0`）开 `allowedAgentPresets: ['worker', 'worker-researcher']`（联动 `BUG-813`、`retry-policy.ts`、`tool-schemas.expected.json`）并精修 `delegation-policy/SKILL.md`，用 L4 停损线（参考已归档卡 [2026-12-23-risk-l4-behavior-eval-decontamination-and-baseline.md](../../settled_issues/2026-12-23-risk-l4-behavior-eval-decontamination-and-baseline.md) 的评估口径）实测「该不该派、派几个、有没有正收益」；
   - 单机 CEO 召唤一堆人时默认走 **B1 扁平化**（并行调研由 CEO 发 `subagent_research`）。
3. **只有真被 B1 卡住痛点了，再拍板 B2 或立项 C-2B**：
   - 如果真实使用中反复出现「CEO 派完人，CFO 必须自己原地读 3 份独立材料并行算」且扁平化上收体验太差，再开卡做极薄同步只读工具 **B2**（明确写清退役条件）；
   - 如果多节点无人值守自动化成为硬需求，另立架构卡设计 **C-2B** 一次性工单根会话，绝不往 `duty-*` 里塞补丁。
