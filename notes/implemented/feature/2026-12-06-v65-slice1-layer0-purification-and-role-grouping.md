# Agent Note: Layer 0 静默净化、解锁精选 6 高管设置页与 Hero 统筹/专项分组

Status: implemented

> Owns: `packages/company-pack/src/client/ux/surface-purification.ts#registerLayer0SurfaceShadows`
> Pin: `tests/client/ux/surface-purification.spec.ts`
> Supersedes: 部分 notes/implemented/feature/2026-12-06-curated-role-preset-picker.md

> （2026-12-06）；同步扩充 [`2026-11-02-remove-trajectory-terminal-ui.md`](../../archived/simplification/2026-11-02-remove-trajectory-terminal-ui.md) 的 bundle 收口表；部分取代 [精选角色选择器 Note](./2026-12-06-curated-role-preset-picker.md)；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md) · [`docs/contracts/profile.md`](../../../docs/contracts/profile.md)；DSH 0.2.2 撤除 #3/#4 死遮蔽并补禁 `ui-agent-team` 见 [`2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui.md`](2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui.md)。
> **2026-12-15 部分取代**：决定 4 的 `/company-diagnostics` dev-only 门被 [production diagnostics Note](./2026-12-15-production-diagnostics-default-on.md) 取代——命令恢复默认注册，客户端错误环默认落盘；其余决定仍现行。

## 问题

经 V6 与 V6.1 收口后，公司浏览器壳层仍残余面向编码代理的 DSH 工程暴露面：输入区露出无 Shell 下的权限预设、`ui-skill` 英文 skill slug、`/compact` / `/goal` / `/export` / `/feedback` / `/company-diagnostics` 及与顶栏重复的 `ComposerStatusPill`；设置弹窗露出开发者页签、`ui-agent-preset` 15 项预设混排以及「打开配置文件」「显示代码工作视图」；Web 非桌面端 `ui-chat` 默认展开 `detailed` 过程流；Hero 6 高管下拉未区分「统筹调度 · CEO」与「专项直聊 · 5 高管」。

## 决定

在**零改 `vendor/dsh/`** 且完整保留 `ui-workspace`、`ui-plan`、`ui-message-feedback`、`ui-shortcuts` 四项上游核心能力的前提下，分四层实施 Layer 0 静默净化：

1. **声明式关闭 16 项工程/冲突上游行 + `ui-chat` 缺省紧凑（`packages/company-pack/cordis.patch.yml`）**：扩展 2026-11-02/11-29 收口表（累计 21 行），整行 `disabled: true` 关闭 `ui-permission`、Host `permission`（`@deepseek-ai/dsh-permission-presets`，清除 `/` 里的 `/permission` 权限指令，底层 `sandbox-policy` 与 `approval` 保持启用）、`ui-agent-preset`、`ui-skill`、`ui-goal`、`ui-jobs`、`ui-cordis`、`session-log-download`、`command-feedback` 与 7 个开发者设置页（`ui-settings-{plugins,plugin-inventory,shell,agent-loop,subagent,web-search,session-log}`）；通过顶层 `ui-chat` 替换行将 `transcriptView` 与 `performanceUsage` 默认设为 `compact`（用户仍可手动调回）。宿主服务（`agent-preset-registry`、`skill`、`message-feedback`、`schedule`、`terminal-controller`、`sandbox-policy`、`approval`）与 `api-remotes` 保持启用。
2. **解锁 V6.1 精选 6 高管设置页 + Hero 统筹/专项分组（`packages/company-pack/src/client/preset-picker/`）**：因 `ui-agent-preset` 已声明禁用，`settings.section` `id: 'agent-presets'` 不再与 `ui-settings-general` 导航轨冲突，`COMPANY_PRESET_PICKER_CONFIG` 切至 `settingsMode: 'shadow-default-only'`、`primaryIds: ['ceo']`、`secondaryIds: ['vp-eng', 'cmo', 'vp-sales', 'coo', 'cfo']`；`CuratedPresetSeat` 用原生 `MenuLabel` + `MenuSeparator` 双语呈现「统筹调度 · 默认」与「专项直聊 · 1 对 1」分组，`CuratedPresetSettingsSection` 同源分组。
3. **四处 `ui-slots` `priority: -1` 零 CSS 精准遮蔽 + 撤除重复底栏胶囊（`surface-purification.ts`、`register-s1-ux.ts`）**：遮蔽 `settings.action`（`open-document`）、`settings.general.item`（`developer-tools`）、`conversation.session.header.utilities`（`open-in-app`，保留右栏 `sidebar.right.tab.document.actions` 文档打开）与 `sidebar.workspaces.session.menu.item`（`session-id`）；停止在 `conversation.composer.dock` 注册 `ComposerStatusPill`；仅对上游未提供槽位的 `ContextMeter` 与按钮外 `ModelSelect.triggerEffort` 登记作用域收窄到公司角色/Hero 的窄边界红区规则（零 `!important`、零裸 hex，登记在 `docs/contracts/client-ui.md` §3 并写明退役条件）。
4. **Preset 工具瘦身与 `/company-diagnostics` 切 dev-only**：所有 preset 移除 `command-compact`（保留自动 `compaction-basic` 与 `tool-result-pruner`），6 高管移除无 Shell 的 `tool-jobs`，CEO 移除 `command-goal` / `tool-goal` / `tool-cordis`；`client-diagnostics.ts` 在 `devOnly: true`（宿主入口默认启用）下仅于 `DSH_COMPANY_DEV=1` 或 `DSH_COMPANY_DIAGNOSTICS=1` 显式开启时注册 `/company-diagnostics`，生产 `/` 菜单不再暴露诊断命令，同时浏览器错误仍持续进入 `window.__DSH_COMPANY_ERRORS__`。（**2026-12-15 部分取代**：`/company-diagnostics` 恢复默认注册，见 [production diagnostics Note](./2026-12-15-production-diagnostics-default-on.md)；其余工具瘦身仍现行。）

## 备选方案

- **继续保持 `ui-agent-preset` 启用并维持 `settingsMode: 'keep-upstream'`**：设置页仍会暴露 11+ 出厂与内部 worker 预设，无法实现面向非技术高管的消费级 3 栏设置体验。
- **用大面积 CSS `display: none` 隐藏设置页签与顶栏按钮**：上游组件仍会挂载并发出 RPC，且容易被上游 CSS Modules 改名或键盘焦点穿洞击穿；优先声明式禁用与 `priority: -1` 零 CSS 遮蔽，把 CSS 红区压缩到仅 2 处。
- **一并禁用 `ui-message-feedback` / `ui-plan` / `ui-shortcuts`**：会破坏消息赞踩闭环、公司化中文推敲模式以及 `package.json` `dsh.client.inject` 显式快捷键依赖。
- **彻底删除 `/company-diagnostics` 命令**：会丧失开发者自检租约/闸门/客户端错误落盘的排障抓手；改为显式环境变量门控既净化生产 `/` 又保留开发诊断能力。（该 dev-only 门控已于 2026-12-15 撤销；见 production diagnostics Note。）

## 后果

- **买到**：董事长与业务管理者打开设置仅见 3 个基础消费级页签（常规 / 模型 / 公司角色；登录后另见账号）；主路径与 `/` 菜单零编码代理权限（含 `/permission`）、零英文 skill slug、零内部诊断指令；Hero 选角一眼区分找 CEO 统筹还是 1 对 1 专项问诊；Web 默认紧凑视图大幅降低工具噪音；所有遮蔽在 HMR `dispose()` 后自动恢复上游 `priority: 0` 能力。
- **付出**：生产态不自动把前端错误经 `/company-diagnostics` 写入 `logs/company-client-errors.log`（仅存 `window.__DSH_COMPANY_ERRORS__`，需排障落盘时以 `DSH_COMPANY_DEV=1` 启动——**2026-12-15 起已撤销，见 production diagnostics Note**）；`ContextMeter` 与按钮外 `triggerEffort` 依赖 2 条窄边界 CSS 红区规则，待上游暴露官方配置/槽位后退役。

## 验证

- [`tests/ui/ui-surface.spec.ts`](../../../tests/ui/ui-surface.spec.ts)：核验 `cordis.patch.yml` 全部禁用行真实存在于 `vendor/dsh` `web-app`/`base` bundle、`ui-chat` 紧凑缺省、四项核心能力保留与 preset 工具瘦身；删掉任一禁用行或加回 `command-compact` / `tool-jobs` 即红。
- [`tests/client/ux/surface-purification.spec.ts`](../../../tests/client/ux/surface-purification.spec.ts)：在真 DSH `SlotTestRuntime` 下验证 4 处 `priority: -1` 遮蔽、邻居与右栏文档 `open-in-app` 无损，以及 HMR `dispose()` 恢复上游 `priority: 0`；撤掉任一遮蔽或破坏卸载即红。
- [`tests/client/preset-picker/curated-preset-picker.spec.ts`](../../../tests/client/preset-picker/curated-preset-picker.spec.ts)：验证 `shadow-default-only`、Hero 统筹/专项双语分组菜单、设置页 6 高管分组与 `en` 零中文残留。
- [`tests/client/company-client-lifecycle-and-surface.spec.ts`](../../../tests/client/company-client-lifecycle-and-surface.spec.ts) 与 [`tests/host/index/host-composition.spec.ts`](../../../tests/host/index/host-composition.spec.ts)：验证真实 Web+Company 组合裁减、无重复 `agent-presets` 导航键；`/company-diagnostics` 的生产默认两脸已由 [production diagnostics Note](./2026-12-15-production-diagnostics-default-on.md) 改为默认注册（现行验证见该 Note）。
- [`tests/client/ui/client-css.spec.ts`](../../../tests/client/ui/client-css.spec.ts)：守卫两处红区 CSS 作用域收窄到公司会话且零 `!important`。
- [`checks/lanes/preset.entry.ts`](../../../checks/lanes/preset.entry.ts)、[`checks/lanes/client-load.entry.ts`](../../../checks/lanes/client-load.entry.ts) 与 [`checks/lanes/ui-scene.entry.ts`](../../../checks/lanes/ui-scene.entry.ts)（`--isolated --audit-layout --slash-check` 与 `--lang en`）：在真 profile 与真 Chromium 下验证全部 preset 可挂载、设置弹窗无开发者项泄漏、`/` 无工程指令与英文 skill slug、多视口双主题对比度与英文零残中。
