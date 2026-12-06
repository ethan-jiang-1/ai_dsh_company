# Agent Note: 零改 vendor/dsh 通过 ui-slots priority: -1 遮蔽实现精选角色选择器

Status: implemented

> Owns: `packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts#registerCuratedPresetPicker`
> Pin: `tests/client/preset-picker/curated-preset-picker.spec.ts`
> Supersedes: 无

> （2026-12-06）；关联已结问题卡 = [`2026-12-06-curated-role-preset-picker.md`](../../../_backlog/_archive/settled_issues/2026-12-06-curated-role-preset-picker.md)；调研 = [`2026-12-06-dsh-native-preset-surface-architecture.md`](../../../_backlog/_archive/research/preset-surface-and-visibility/2026-12-06-dsh-native-preset-surface-architecture.md)；独立只读盲审 `APPROVE`（0 blocker）；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)。
> 被部分取代 = [Layer 0 静默净化与角色分组 Note](./2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md)（2026-12-06 在 `cordis.patch.yml` 禁用 `ui-agent-preset` 解锁 `settingsMode: 'shadow-default-only'`，并将 Hero 下拉拆为统筹调度/专项直聊两组）。

## 问题

DSH 官方 `@deepseek-ai/dsh-client-ui-agent-preset` 把公司高管角色、出厂通用编码模式与内部 worker / 质量环支持预设平铺渲染进新会话 Hero 选单。在**严禁改动 `vendor/dsh/` 任何字节**、且不能删减 Host `agent-preset-registry`（子代理委派、质量环与用户显式 `standard` 回退均依赖这些内部/出厂 preset）的前提下，终端用户起手选角需要只见公司核心高管角色。

## 决定

在 [`packages/company-pack/src/client/preset-picker/`](../../../packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts) 新增数据驱动、可跨仓抽取的精选角色选择器模块，利用 DSH `ui-slots` 原生最低优先级胜出机制（`priority: -1`）在原位置遮蔽官方 `ui-agent-preset`（`priority: 0`）：

1. **allowlist-first 白名单过滤（fail-closed）**：`filterCuratedOptions` 按 `CuratedPresetPickerConfig.primaryIds`（公司默配 6 位高管 `ceo → vp-eng → cmo → vp-sales → coo → cfo`）过滤选项并剔除 `broken !== undefined` 项，绝不靠黑名单枚举；同时保留完整 `allById` 只读索引，确保历史 `standard` / `worker*` 会话仍能正常显示角色名称。
2. **Hero 与 Header 原位 `priority: -1` 遮蔽**：注册 `conversation.hero.agentPreset`（`CuratedPresetSeat`）与 `conversation.session.header.actions`（`id: 'agent-preset'`，`CuratedPresetHeaderLabel`）并保持 `@deepseek-ai/dsh-client-ui-agent-preset` 在 `cordis.patch.yml` 处于启用态；100% 复用官方 `agentPresets.select`、`Toast` 拒绝提示、`Menu`、双语 `locales.ts` 与 `RoleBadge`。
3. **遵循 `ui-settings-general` 导航约束**：`dsh-v0.2.1-rc.5` 的 [`ui-settings-general/src/client/index.ts`](../../../vendor/dsh/packages/client/ui-settings-general/src/client/index.ts#L149) 构造左侧设置导航时读取原始 `ctx.slots.entries('settings.section')` 而非 `entriesOfSlot`，共存注册同 `id: 'agent-presets'` 会导致导航重复渲染与 React key 冲突。因此 `COMPANY_PRESET_PICKER_CONFIG` 默认采用 `settingsMode: 'keep-upstream'` 保持设置页零冲突，同时保留并测试 `CuratedPresetSettingsSection`（`settingsMode: 'shadow-default-only'`）供禁用上游包的消费仓或上游修复后一行切换。

## 备选方案

- **CSS `display: none` 隐藏原生 Hero 芯片或弹窗菜单**：原生组件仍挂载发 RPC 并占住 `single` 槽位，且无法阻断键盘或异步竞态，维护脆弱。
- **在 `cordis.patch.yml` 将 `ui-agent-preset` 整行设为 `disabled: true`**：虽可消去官方设置页，但违背最小入侵原则且强绑定站点配置；相比之下仅在必须接管 `settings.section` 时由消费侧显式配置更灵活。
- **从 `agent-preset-registry` 删掉内部/出厂 preset**：会直接破坏 `tool-subagent` 按 `presetId` 委派子代理与质量环流水线。

## 后果

- **收益**：`vendor/dsh/` 零字节改动；Hero 起手菜单严格收敛为面向业务使用者的核心高管；原生 `AgentPresetSeat` 与 `AgentPresetLabel` 在 `priority: -1` 遮蔽下零挂载；HMR `dispose()` 卸载公司包后即时恢复原生 `priority: 0` 能力。
- **已知边界**：在未禁用 `ui-agent-preset` 的站点上，「设置 → Agent 预设」页仍由原生插件承担（直至消费侧启用 `shadow-default-only` + disabled 或上游改用 `entriesOfSlot`）。

## 验证

- [`tests/client/preset-picker/curated-preset-picker.spec.ts`](../../../tests/client/preset-picker/curated-preset-picker.spec.ts)：覆盖 `filterCuratedOptions`、`secondaryIds` 去重、6 条原生状态机不变量，以及真 `SlotTestRuntime` 下 `priority: -1` 遮蔽、`zh↔en` 切换与 HMR 卸载恢复；若放开 `filterCuratedOptions` 不过滤即红（全量漏出菜单）。
- [`tests/client/company-client-composition.spec.ts`](../../../tests/client/company-client-composition.spec.ts) 与 [`tests/client/company-client-lifecycle-and-surface.spec.ts`](../../../tests/client/company-client-lifecycle-and-surface.spec.ts)：覆盖 `CLOSED_ROSTER`、`@deepseek-ai/dsh-client-ui-agent-preset` 共存装配与 HMR 两半零残留。
- [`tests/client/ui/client-css.spec.ts`](../../../tests/client/ui/client-css.spec.ts)：守卫 `--dsw-*` 令牌存在性、无裸 hex 与布局红线；未定义的 `--dsw-*` 令牌即红。
- [`checks/lanes/ui-scene.entry.mjs`](../../../checks/lanes/ui-scene.entry.mjs) 与 [`probes/browser-visual/cdp-probe.mjs`](../../../probes/browser-visual/cdp-probe.mjs)：实测 Hero 精选菜单仅含高管项、禁词零泄漏、打开关闭正常及 `--lang en` 零中文残留；菜单数偏离或禁用词出现即红。
