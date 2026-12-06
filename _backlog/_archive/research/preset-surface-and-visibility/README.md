---
status: 已定性
opened: 2026-12-06
---

# preset-surface-and-visibility：多角色 DSH 插件的 Preset 选择面隔离与原生能力复用

> 问题：在多角色 DSH 插件（本仓 `dsh-company-pack` 及其他领域插件仓）中，内部支撑 preset 与出厂编码模式全量涌入用户下拉菜单导致认知过载；在**上游 `vendor/dsh/` 绝对不允许碰**的前提下，如何最合理地替换/隔离用户角色选择面，并最大化利用 DSH 原生能力与插件机制形成跨仓可复用方案？
> 消费者：用户跨仓插件开发调研委托（2026-12-06；服务本仓 `dsh-company-pack` 与其他 DSH 插件仓）
> 产出的卡：[2026-12-06-curated-role-preset-picker.md](../../settled_issues/2026-12-06-curated-role-preset-picker.md)
> 结论：在**零改动上游 `vendor/dsh/`** 前提下，跨仓最干净、即插即用的原生机制是 **DSH `ui-slots` 优先级遮蔽（`priority: -1`，lowest renders）**：无需在 `cordis.patch.yml` 中 `disabled` 掉 `ui-agent-preset`，也不用 CSS `invisible` 隐藏原组件，只需新插件直接在原位置 `conversation.hero.agentPreset`（以及 `conversation.session.header.actions` `id: 'agent-preset'`、按需 `settings.section` `id: 'agent-presets'`）以 `priority: -1` 注册薄白名单选择器——框架 `SlotRenderer` 会直接只挂载/渲染新组件，原生 `AgentPresetSeat`（`priority: 0`）连挂载、DOM 与冗余 RPC 都不会触发，且 `settings.agentPreset` 字典与 Host `agent-preset-registry` 100% 完好；实证还发现 `dsh-v0.2.1-rc.5` `ui-settings-general/src/client/index.ts:149` 读原始 `slots.entries('settings.section')`，因此默认配 `settingsMode: 'keep-upstream'` 避免重复 nav key，仅当某产品需要把设置页「Agent 预设」替换/隐藏时再配合 `disabled: true` + `shadow-default-only`。
> 归档：2026-12-06

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-06-dsh-native-preset-surface-architecture.md](2026-12-06-dsh-native-preset-surface-architecture.md) | `vendor/dsh` 源码实证（含 `ui-slots` `priority: -1` 遮蔽机制）、五条路线对比、跨仓可复用薄选择器蓝图（含 6 条原生交互不变量）与上游能力边界备忘 | 2026-12-06 |
