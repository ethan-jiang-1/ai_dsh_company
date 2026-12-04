# Agent Note: 允许分身运行时直接改写 skill 或自动自评升级方法层

Status: rejected — 禁止分身运行时直接改写 pack/方法层 skill 或自动自评升级；仅允许分身提案、人侧 /cultivation 命令采纳

## 问题

公司角色在真实动议中持续产出复盘教训（journal），需要把经过验证的改进沉淀到角色工作方法里，形成跨会话生效的“分身成长”闭环。如果让模型在运行时自行总结并直接覆写 skill 文件，看似自动化程度最高、无需人工审批介入。

## 提案

赋予公司角色分身在运行时直接写入或更新其 skill / 方法层文件（或把方法层放在模型可写 workspace 根内由分身自动自评后升级生效）的能力，省去人工审查与显式采纳环节。

## 否决理由与证据

1. **安全与所有权越界**：pack 内的 `presets/<role>/skills/` 是跨公司复用的通用方法层，由维护者拥有；部署本地方法层 `<DSH_HOME>/company/methods/<role>/` 是角色驾驭者（人）确认后的长期行为约束。允许分身运行时自改会把未经人审的偶然幻觉、单次个案偏置或公司私有事实直接写进永久行为面，污染后续所有会话。
2. **与隔离架构冲突**：方法层刻意存放在模型可写 workspace 之外的 `<DSH_HOME>` 下；在 `workspace-write` 模式下，分身用 fs 工具写方法层会被沙箱明确拒绝（2026-10-13 活体实测日志锚定 `[sandbox: file access denied under workspace-write mode]`），将方法层迁入 workspace 以迁就自改会彻底破坏方法层写隔离边界（见 [cultivation.md](../../../docs/contracts/cultivation.md)）。
3. **无可靠自动判准**：仅靠模型自评无法区分“跨任务有效的方法改进”与“迎合单次提示的过拟合指令”，验证失败也不应触发自动静默回滚或重写；同理，CEO 对他角也只拥有建议权而无直接改写权。

## 备选方案

- **已采用（分身提案 + 人侧命令采纳闭环）**：分身只能通过 `cultivation_propose` 工具向 `<workspace>/.dsh-company/cultivation/records/` 提交提案，或写 `kb/<role>/journal/` 留存素材；采纳、拒绝、验证与撤回一律走人侧 `/cultivation` 命令通道（GUI 培养面板经 `remote.commands.execute` 发同一行命令、host 记 `source: user` 并校验目标角色闸），模型侧零直写权限。完整现行语义见 [cultivation.md](../../../docs/contracts/cultivation.md)。
- **维护者手工提炼进 pack skills**：跨公司通用的方法论由维护者读 journal 审定后写入 `packages/company-pack/presets/<role>/skills/`（只写方法论、不含公司事实与出处）。

## 重启条件

仅当同时满足以下条件才可重议受限自动化：

1. DSH 上游提供可验证的只读/沙箱试跑隔离环境与独立于被改角色的客观离线行为评测套件，能在写入方法层前对候选改动跑完回归与反例校验；
2. 写入范围严格限定在待审沙箱分支/候选区，且具备人侧一键审计、强制回滚与作用域隔离保障；
3. 用户明确放宽“方法层变更必须经人侧显式采纳”的治理红线。

## 历史出处

- 历史初版裁决（冻结）：[2026-09-24-twin-cultivation.md](../../../notes/archived/feature/2026-09-24-twin-cultivation.md)
- 历史方法层落地（冻结）：[2026-10-13-agent-cultivation-loop.md](../../../notes/archived/feature/2026-10-13-agent-cultivation-loop.md)
- 历史推敲归档卡：[2026-10-13-agent-cultivation.md](../../../_backlog/_archive/settled_issues/2026-10-13-agent-cultivation.md)
- 现行活合同：[cultivation.md](../../../docs/contracts/cultivation.md)
