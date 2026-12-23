---
status: 已定性
opened: 2026-12-23
---

# 职能角色节点内的自适应子代理与 Agent Team：Owner 空间 vs Duty 值班空间的边界研究

> 问题：在「一角一节点」（`company-node`）与 DSH `0.2.2` / `0.3.0` 结构变化之后，CEO 召唤 CMO、CFO 等职能角色后，职能角色在自己空间里自主判断任务复杂度、按需单兵执行或拉起 1–3 个子代理 / Agent Team 分工完成，究竟是荒唐的想法还是合理的探索？
> 消费者：用户 2026-12-23 探索委托（评估一角一节点与 DSH 0.2.2/0.3.0 结构变化后，CEO 下属职能角色在自身空间按复杂度自适应启动 0 / 1 / 2–3 个子代理或 Agent Team 的合理性与工程边界）
> 产出的卡：—
> 结论：经第二轮落地自省与 DSH 原生插件全景核查，**明确砍掉现行 Duty 值班空间的多代理/Agent Team 路线**（低熵无载荷 + 4 处 DSH 源码硬地雷，现阶段不靠谱）；唯一靠谱且 100% 借用 DSH 原生插件可落地的路径是「Owner 空间 + 单机全权 VP」的 `S-Native-1`（原生 `tool-subagent` 启用 `allowedAgentPresets: ['worker', 'worker-researcher']` 做 0/1/2–3 星型只读取证 + 已挂载原生 `subagent_fork` 按需承接同角色协作 + 复用 `delegation-policy` 与 `ui-subagent`），并须以 L4 对照停损线实测验收，不提前自造调度器。

## 研究摘要

1. **推翻初稿 Phase 2 幻觉**：现行 Duty 值班空间不是「补齐 4 道闸就能跑」，而是低熵无载荷伪需求（`worker-researcher` 无 `tool-skill` 与 `browser-use`，Duty 禁网且隔绝私有盘/wiki），且真写代码会撞上 `rootOf` 冷恢复盲区、`drainDescendants` 永久变砖、`waitForTreeWork` 与真人介入串答、缺少单次数量硬顶 4 个 DSH 源码地雷。
2. **纠正重复造轮子倾向**：初稿提议自造类似 `subagent_retry` 的 `delivery: 'caller'` 同步编排工具违反原生原则；`S-Native-1` 改为 100% 借鉴 DSH 原生插件（`tool-subagent` 的 `allowedAgentPresets`、已挂载的 `subagent_fork` + `agent-team`、`ui-subagent` 与 `sandbox-policy` `read-only` 加固），不给非研发高管挂 `workflow-ptc`。
3. **补齐最大结构真相**：`standard` 原生能跑 Agent Team 是因为 `tool-subagent` 不钉 `agentPreset`（子代理继承全套控制面与任务板）；本仓 `BUG-813` 把叶高管 `subagent` 钉死为 `worker`（阉割成单向执行手），真正自带独立任务板与 CMO skills 的原生入口其实是已挂载的 `subagent_fork`（但继承高管全权面且无同角色写冲突硬锁）。
4. **解耦轻咨询与重委派**：现行 Duty 空间只做快答非终局单兵；需要联网、私有资料与 1–3 路并行调研的正式重活分流给 Owner 空间（或单机全权 VP）。同时预算已贴顶（CEO persona `2958/2958B`、VP-Eng skill catalog `2252/2304B`），分档规则只能精修现有 `delegation-policy`，且须联动 `BUG-813`、`retry-policy.ts` 与 `tool-schemas.expected.json`。
5. **保留现存裂缝与 L4 停损门**：顺带记录 `company-team-mode.ts` 未排除 `duty-*`（S1 17 次 / S2 9 次误导尝试）与 CMO `tier1Scope=draft` 写路径不对齐（`duty-tools.ts` 只放 `drafts/${self}.md`）；真落地 `S-Native-1` 前须过 L4 三条停损线（误触发率、多轮 `pass^k` 采纳与质量增益、单次数量/成本上限）。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-23-role-local-team-feasibility-and-architecture.md](2026-12-23-role-local-team-feasibility-and-architecture.md) | 2×3 空间×形态决策矩阵、单机 vs 一角一节点源码基线、Duty 7 处硬碰撞取证、外部权威实证、2 处现存源码裂缝、三阶段演进蓝图与维护者决策问题 | 2026-12-23 |
| [2026-12-23-self-critique-and-dsh-native-plugin-audit.md](2026-12-23-self-critique-and-dsh-native-plugin-audit.md) | 落地导向自我反省（推翻初稿 Phase 2 幻觉、戳破 4 处隐藏落地坑）、10 个 DSH 原生插件源码核查表与 100% 原生可落地极简方案 `S-Native-1` 及停损线 | 2026-12-23 |
