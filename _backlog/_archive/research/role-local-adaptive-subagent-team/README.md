---
status: 已定性
opened: 2026-12-23
---

# 职能角色节点内的自适应子代理与 Agent Team：Owner 空间 vs Duty 值班空间的边界研究

> 问题：在「一角一节点」（`company-node`）与 DSH `0.2.2` / `0.3.0` 结构变化之后，CEO 召唤 CMO、CFO 等职能角色后，职能角色在自己空间里自主判断任务复杂度、按需单兵执行或拉起 1–3 个子代理 / Agent Team 分工完成，究竟是荒唐的想法还是合理的探索？
> 消费者：用户 2026-12-23 探索委托（评估一角一节点与 DSH 0.2.2/0.3.0 结构变化后，CEO 下属职能角色在自身空间按复杂度自适应启动 0 / 1 / 2–3 个子代理或 Agent Team 的合理性与工程边界）
> 产出的卡：—（未立项 / 暂缓归档，冻结备查）
> 结论：**【未立项 / 暂缓归档】** 明确否决单机单进程 `depth ≥ 1` 异步嵌套与 `depth = 1` `subagent_fork`（非根提前收口静音丢结果、共享 8 槽池枯竭、任务板与写权污染）；独立 Owner 根会话（`depth = 0`）可用 100% 原生 `S-Native-1`；**第四轮架构纠偏确认**：在「一角一节点」（`company-node`）下，CFO 本身运行在独立进程/节点中，其值班会话即 `depth = 0` 根会话并拥有独立 8 槽池，技术上可遵循 DSH 原生机制（`waitForTreeWork` + `subagent-settled` + `sandbox-policy` `read-only` + `parentSession` 血统围栏 + 超时 `drainDescendants`/`dispose` 轮转）解锁，当前卡点是我们自己在 S1/S2 设定的 3 把值班锁以及「值班小弟是否给只读联网 + 无人值守派发成本」两项产品取舍。维护者 2026-12-23 决定本阶段暂不立项实施，整题冻结归档备查。
> 归档：2026-12-23

## 研究摘要

1. **推翻初稿 Phase 2 幻觉**：现行 Duty 值班空间不是「补齐 4 道闸就能跑」，而是低熵无载荷伪需求（`worker-researcher` 无 `tool-skill` 与 `browser-use`，Duty 禁网且隔绝私有盘/wiki），且真写代码会撞上 `rootOf` 冷恢复盲区、`drainDescendants` 永久变砖、`waitForTreeWork` 与真人介入串答、缺少单次数量硬顶 4 个 DSH 源码地雷。
2. **纠正重复造轮子倾向并补齐 `standard` 机制真相**：`S-Native-1` 在 `depth = 0` 独立 Owner 根会话 100% 借用 DSH 原生插件（`tool-subagent` 的 `allowedAgentPresets`、已挂载的 `subagent_fork` + `agent-team`、`ui-subagent` 与 `sandbox-policy` `read-only` 加固），不给非研发高管挂 `workflow-ptc`。`standard` 原生能跑 Agent Team 是因为不钉 `agentPreset`，本仓 `BUG-813` 把叶高管 `subagent` 钉死为 `worker`；`subagent_fork` 虽自带独立任务板与技能，但无 `agentPreset` 收窄能力且无同角色写冲突硬锁。
3. **第三轮拆爆单机 `depth = 1` 嵌套 5 颗真雷（修正第二轮过度外推）**：第二轮把 `depth = 0` 与 `depth = 1` 混为一谈。顺着 `vendor/dsh` 追踪「CEO 召唤一堆高管 → CFO 临场再唤醒 2–3 个」后证实：① **雷 1（100% 致命）**：非根成员不等待后代，CFO 结束 Turn 1 即被释放，孙子结果在 `notifySettlement` 静音丢弃，而上游 `tool-subagent` 与本仓 `spawn.md` / `delegation-contracts.ts` 都在教模型结束回合等通知，且 `agent-loop` 无 `turn/pre-end` 钩子；② **雷 2**：整棵树共享 8 槽 `ActivationPool`（父级等子级也占槽，两高管并发扇出即 `ACTIVATION_LIMIT_REACHED`）；③ **雷 3**：`depth = 1` `subagent_fork` 继承完整高管 preset（绕开 `SUPPORT_DENY`），并入 CEO 任务板且拥有 CFO 权面；④ **雷 4**：多节点 CEO → 远程 CFO 必进 `duty-*`；⑤ **雷 5**：组织与成本税（30×–50× token、两层木桶延迟、区分 Type A 缺别职能事实 vs Type B 职能内并行核验）。
4. **最终分场景落地序**：先做止损修复（修 `spawn.md` / `delegation-contracts.ts` 对非根成员的误导指令 + 禁用/收口 `depth = 1` `subagent_fork` + 清理现存裂缝 `company-team-mode.ts` 未排除 `duty-*` 与 CMO `duty-tools.ts` 路径错位），再以 L4 停损线落地场景 A（`S-Native-1`）+ 场景 B1（默认扁平化），仅在 B1 确被卡住时评估 **B2** 或立项 **C-2B**；预算已贴顶（CEO persona `2958/2958B`、VP-Eng skill catalog `2252/2304B`），且须联动 `BUG-813`、`retry-policy.ts` 与 `tool-schemas.expected.json`。
5. **第四轮「一角一节点」架构纠偏（2026-12-23 归档前补记）**：前文第三轮把单机单进程 `depth ≥ 1` 的两颗死穴外推过宽；在一角一节点（`company-node`）下，CFO 节点的值班会话本身是独立 `depth = 0` 根会话，拥有独立 8 槽并发池与 30 分钟 Hub 咨询超时（租约自动续期）。当前不能自动派 `worker-researcher` 并非 DSH 限制，而是本仓 S1/S2 主动上的 3 把锁：`duty-tools.ts` / `duty-tool-guard.ts` 工具白名单、`DutyConsultTracker` 首轮即收答、`workspace-fence.ts` 仅查 `duty-` 前缀未追 `parentSession` 血统。技术上可遵循 DSH 原生机制解锁，是否立项取决于「值班小弟是否给只读联网 + 无人值守派发成本」两项产品取舍；本阶段维护者决定暂不立项，整题冻结归档备查。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-23-role-local-team-feasibility-and-architecture.md](2026-12-23-role-local-team-feasibility-and-architecture.md) | 2×3 空间×形态决策矩阵、单机 vs 一角一节点源码基线、Duty 7 处硬碰撞取证、外部权威实证、2 处现存源码裂缝、三阶段演进蓝图与维护者决策问题 | 2026-12-23 |
| [2026-12-23-self-critique-and-dsh-native-plugin-audit.md](2026-12-23-self-critique-and-dsh-native-plugin-audit.md) | 落地导向自我反省（推翻初稿 Phase 2 幻觉、戳破 4 处隐藏落地坑）、10 个 DSH 原生插件源码核查表与 100% 原生可落地极简方案 `S-Native-1` 及停损线 | 2026-12-23 |
| [2026-12-23-nested-motion-stress-test-ceo-to-cfo.md](2026-12-23-nested-motion-stress-test-ceo-to-cfo.md) | 第三轮嵌套压力推敲：还原「CEO 召唤一堆人 → CFO 临场再唤醒 2–3 个」，拆解非根提前收口静音丢结果、共享 8 槽池枯竭、`depth = 1` `subagent_fork` 污染与多节点断层 5 颗真雷，收敛 A / B1 vs B2 / C-2A vs 2B 最终裁决表 | 2026-12-23 |
