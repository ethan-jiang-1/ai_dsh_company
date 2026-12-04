# Agent Note: injectEachAgent 监听 tools/change 随实时 preset 变更重挂注入 fiber

Status: implemented

> Owns: `packages/company-pack/src/host/run-bundle/for-each-agent.ts`
> Pin: tests/host/run-bundle/for-each-agent.spec.ts
> Supersedes: 无

> （2026-12-05）

## 问题

`agentPresets.select(agent.ctx, target)` 热切空会话 preset 时，上游只重算 tools/prompts 并触发 'tools/change'，不发射 `agent/created`。若 `injectEachAgent` 仅在 `agent/created` 时挂载一次回调，所有按创建期 `composedPresetOf(agent.ctx)` 闭包的宿主机守卫与注入（`compliance-guards`、`tool-diet`、`team-seat-guard`、`subagent_retry`、`workflow_runs`、`handbook`、`workflow-contract`、`startup-settings`）都会永远冻结在初始 preset（如从 `ceo` 切到 `worker` 或 `standard` 后仍保留特权写权限与 CEO 工具面）。

## 决定

在 [`for-each-agent.ts`](../../../packages/company-pack/src/host/run-bundle/for-each-agent.ts) 的 `injectEachAgent` 内统一承担按 agent 粒度的实时 preset 重算与重挂：

- 维护活跃 agent 的已知集合与各自最近一次生效的 `preset`，同步订阅上游 'tools/change' 事件；
- 事件到达时逐一重读 live `composedPresetOf(scope) ?? composedPresetOf(agent.ctx)`，仅当 `preset` 真正变化（且借助 per-agent 重入守卫防止同步 `tools.register`/`tools.restrict` 递归重入）时先卸载旧作用域 `dispose` 再以新作用域重挂回调；
- 各消费者（`compliance-guards`、`team-seat-guard` 等）在回调内部及 `tools.guard` 钩子内均读取 live `composedPreset`，不在注册闭包外永久缓存角色判断。

## 备选方案

- **只在个别守卫（如 `compliance-guards`）各自补监听 'tools/change'**：会在 `tool-diet`、`team-seat-guard`、`subagent_retry`、`handbook`、`workflow-contract` 七处复制生命周期状态，且遗漏未来新增消费者；收进 `injectEachAgent` 单一缝一次解决全部注入面。
- **在每个 `tools.guard` / `tools.pre-execute` 每次调用都全量重读并动态改 schema**：无法撤回已注册的工具 schema 与 systemPrompt section（比如从 `ceo` 切到 `worker` 后暴露给模型的工具列表本身仍残留特权工具），仍须按 `preset` 变化重挂 fiber。

## 后果

- **付出**：热切 preset 瞬间会触发各消费者回调做一次幂等的卸载与重挂，`reconciling` 重入锁必须在所有变更路径内保证单次生效。
- **买到**：所有基于 `injectEachAgent` 的宿主机能力天然具备实时 `agentPresets.select` 响应力，不再被冻结在首帧 preset，零修改 `vendor/dsh/`。

## 验证

- `pnpm vitest run tests/host/run-bundle/for-each-agent.spec.ts tests/host/delegation/compliance-guards.spec.ts`：包含从 `ceo` 热切至 `worker` 与 `standard` 热切至 `vp-eng` 的双向矩阵；若撤销 `'tools/change'` 重挂逻辑，用例立刻报 `CMO final.md` 写放行及 `worker` 工具面泄漏。
