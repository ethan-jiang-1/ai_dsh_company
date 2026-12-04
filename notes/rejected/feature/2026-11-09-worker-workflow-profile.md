# Agent Note: 发布 worker-workflow 并行扇出子档（worker family 第三档）

Status: rejected — worker-workflow 子档在真模型 P-K 实测中采用不稳定（多次正确挂 preset 却直接回文本不跑 workflow），整片回退不发布

## 问题

研发委派（VP-Eng 向下派活）存在将 2–4 个独立核查子任务交给通用执行手做内部并行扇出的诉求。在既有的 `worker`（执行手）、`worker-researcher`（只读调研）和 `worker-orchestrator`（小工头）之外，曾试图增加专职触发 `workflow` 并行扇出的 `worker-workflow` 子档。

## 提案

在 worker family 下新增并发布 `worker-workflow` support preset（登记进 `WORKER_PROFILES` 与 `PRESET_IDS`），挂载 `workflow` 工具并通过强约束 persona 要求该子代理收到多路核查任务时优先用 `workflow` 并行扇出子分支再汇总。

## 否决理由与证据

1. **真模型采用不稳定，存在“假并行”风险**：2026-11-09 P-K 真实模型实测中，`worker-workflow` 虽然在结构上完全可挂载且首次曾成功跑通双分支 workflow（depth 1 → depth 2），但在进一步加强 persona（明文要求“必须先调用 workflow，不要用普通文本代替”）后的连续验证中，多次出现 child 正确加载了 `worker-workflow` preset 却直接输出普通文本、完全未调用 `workflow` 工具的情况。
2. **非接线故障，无法靠微调或裁工具根治**：核查日志确认不是 preset 接线或工具注入 bug，而是模型在子代理层不一定遵循 persona 调用 `workflow`；即便把工具面缩减到只剩 `workflow`，模型依然可以不调工具直接回文本，工具收窄不等于行为保证。
3. **发布或保留 `planned` 占位均伤害可靠性**：直接发布会导致调用方误以为任务已被可靠并行扇出，而实际上可能静默退化为单轮文本回复；在模型定义里保留未实现的 `planned` 档位则会持续制造假希望与死代码残留。

## 备选方案

- **已采用（整片回退 + 保持三档 worker family）**：从 `WORKER_PROFILES`、`PRESET_IDS`、文档与探针中彻底移除 `worker-workflow`，worker family 保持 `worker` / `worker-researcher` / `worker-orchestrator` 三档；需要同身份并行扇出的研发活由 `vp-eng` 自身挂载的 `workflow` 通道直接承担，需要多层下派的通用子任务由 `worker-orchestrator` 承担（见 [delegation.md](../../../docs/contracts/delegation.md) 与 [presets.md](../../../docs/contracts/presets.md)）。

## 重启条件

同时满足以下条件才可重新评估 `worker-workflow` 子档：

1. DSH 上游提供强制工具调用/结构化阶段门控机制（使子代理在未触发 workflow 扇出时可机械拦截或确定性路由），或目标基座模型在离线 `pass^k` 行为评估中对子代理 workflow 采用率达到稳定可控门槛；
2. 新方案在 `checks/lanes/behavior-eval.entry.mjs` 或独立可复跑多轮实测中给出连续多轮无静默回文本退化的实测证据；
3. 明确证明 `vp-eng` 原生 `workflow` 通道与 `worker-orchestrator` 无法覆盖的真实业务缺口。

## 历史出处

- 历史 no-go 裁决（冻结）：[2026-11-09-worker-workflow-no-go.md](../../../notes/archived/simplification/2026-11-09-worker-workflow-no-go.md)
- 相关活跃委派模型 Note：[2026-11-09-presets-delegation-model.md](../../../notes/implemented/architecture/2026-11-09-presets-delegation-model.md)
- 现行活合同：[delegation.md](../../../docs/contracts/delegation.md) · [presets.md](../../../docs/contracts/presets.md)
