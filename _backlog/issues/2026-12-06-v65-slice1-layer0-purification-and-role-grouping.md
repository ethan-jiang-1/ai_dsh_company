---
status: 待落地
opened: 2026-12-06
---

# 推敲：V6.5 Slice 1 — Layer 0 静默净化底座、V6.1 精选 6 高管设置解锁与 Hero 统筹/专项分组

> 立卡：2026-12-06 ｜ 状态：待落地 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：否
>
> **结论/去向**：note — `notes/implemented/feature/<日期>-v65-slice1-layer0-purification-and-role-grouping.md`（待实施落地后填实链接）

**问题与期望结果：** 经 V6 与 V6.1 减重后，梦之队浏览器壳层仍残余大量面向编码代理的 DSH 工程暴露面：① 输入区仍露出无 Shell 下的「完全权限 / 自动审查 [EXP]」（`ui-permission`）、英文 skill slug（`ui-skill`）、`/compact` / `/goal` / `/export` / `/feedback` 与与顶栏三重重复的 `ComposerStatusPill`；② 设置弹窗仍露出 7 个开发者页签、`ui-agent-preset` 混排 11+ 出厂/内部 worker 预设，以及「打开配置文件」「显示代码工作视图」；③ Web 非桌面端 `ui-chat` 默认 `transcriptView: 'detailed'` 与 `performanceUsage: 'detailed'`，工具过程满屏刷屏；④ Hero 精选 6 高管下拉虽已白名单化，但未在菜单内区分「统筹调度 · CEO」与「专项直聊 · 5 高管」，新老板难以一眼明白找 CEO 与直找 VP 的区别。期望在**零改 `vendor/dsh/`**、**保留 `WorkspaceChip` / `ui-plan` / `ui-message-feedback` / `ui-shortcuts` 四项核心能力**的前提下，一次落齐 Layer 0 静默净化底座，激活 V6.1 精选 6 高管设置页并上线 Hero 分组心智。

**当前情况：** 前置研究 [chairman-native-company-ux](../research/chairman-native-company-ux/README.md) 已完成三轮实码核验并定性（含 [V6.5 架构研究](../research/chairman-native-company-ux/2026-12-06-v65-chairman-native-company-ux-architecture.md) 与 [7 场景交互原型](../research/chairman-native-company-ux/prototype-chairman-ui.html)）；用户已于 2026-12-06 确认 Q1–Q7 全部拍板（本卡承接 **Q7** 与 **Slice 1**）。

**未决问题：** 无方案层未决项；等待实施授权（或 `/goal` 点名本卡）后按 `## 验收标准` 落地。

**下一步：** 获得实施授权后，按 Slice 1 范围落码并同步更新 `tests/ui/ui-surface.spec.ts`、preset 工具一致性单测、客户端单测与真浏览器 `ui-scene`，经 Policy §P5 独立只读盲审 0 Blocker 后落 Note 归档。

---

## 范围与排除项

### 纳入本卡（Slice 1 · Layer 0 净化与高管心智分组）

1. **声明式关闭 15 项纯工程/冲突上游插件行（[`packages/company-pack/cordis.patch.yml`](../../packages/company-pack/cordis.patch.yml)）**：
   - 主路径与权限/技能噪声（4 项）：`ui-permission`、`ui-agent-preset`（释放 `settings.section` `id: 'agent-presets'`）、`ui-skill`（宿主 `<available_skills>` 无损）、`ui-goal`；
   - 无 Shell 残余与内部指令（4 项）：`ui-jobs`、`ui-cordis`、`session-log-download`（`/export`）、`command-feedback`（`/feedback`；**保留 `ui-message-feedback`**）；
   - 设置弹窗开发者页（7 项）：`ui-settings-plugins`、`ui-settings-plugin-inventory`、`ui-settings-shell`、`ui-settings-agent-loop`、`ui-settings-subagent`、`ui-settings-web-search`、`ui-settings-session-log`；
   - `ui-chat` 默认配置覆写：`transcriptView: 'compact'`、`performanceUsage: 'compact'`（用户仍可在设置里手动调回）。
2. **解锁 V6.1 精选 6 高管设置页 + Hero 心智分组（[`packages/company-pack/src/client/preset-picker/`](../../packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts)）**：
   - 将 `COMPANY_PRESET_PICKER_CONFIG.settingsMode` 从 `'keep-upstream'` 切至 `'shadow-default-only'`，激活 [`CuratedPresetSettingsSection.tsx`](../../packages/company-pack/src/client/preset-picker/CuratedPresetSettingsSection.tsx)（因 `ui-agent-preset` 已声明禁用，彻底避免上游 `ui-settings-general:149` 导航重复键）；
   - 在 [`CuratedPresetSeat.tsx`](../../packages/company-pack/src/client/preset-picker/CuratedPresetSeat.tsx) 中利用既有 `Menu` `separator` 将 6 高管清晰分为两组：**「统筹调度 · CEO（默认，发大事自动拉通班子）」** 与 **「专项直聊 · CMO / VP-Eng / VP-Sales / COO / CFO（1 对 1 快速问诊）」**，中英双语对称。
3. **`ui-slots` `priority: -1` 零 CSS 精准遮蔽 4 项工程入口 + 撤除冗余胶囊**：
   - `settings.action`（`id: 'open-document'`，`priority: -1`）→ 隐去设置右上「打开配置文件」；
   - `settings.general.item`（`id: 'developer-tools'`，`priority: -1`）→ 隐去设置页「显示代码工作视图」；
   - `conversation.session.header.utilities`（`id: 'open-in-app'`，`priority: -1`）→ 隐去会话顶栏冗余按钮（**保留右栏文档打开能力**）；
   - `sidebar.workspaces.session.menu.item`（`id: 'session-id'`，`priority: -1`）→ 隐去会话菜单「复制会话 ID」；
   - 撤除 `conversation.composer.dock` 重复的 `ComposerStatusPill` 注册（[`register-s1-ux.ts`](../../packages/company-pack/src/client/ux/register-s1-ux.ts)）；
   - 将 `ContextMeter` 与 `ModelSelect` 按钮外 English 尾标 `triggerEffort` 的窄边界隐藏正式登记入 [`docs/contracts/client-ui.md`](../../docs/contracts/client-ui.md) §3 红区台账并写明退役条件（0 `!important`、0 裸 hex、`z-index < 1000`）。
4. **Preset 工具瘦身与 `company-diagnostics` 切 dev-only**：
   - 清理各 `presets/*/agent.cordis.yml` 中无消费口/工程工具行：全 preset 移除 `command-compact`，`ceo` 移除 `command-goal`/`tool-goal`/`tool-cordis`，6 高管移除 `tool-jobs`（严格守住 `preset-row-deps` 与 `tool-surface-consistency`）；
   - [`packages/company-pack/src/host/commands/client-diagnostics.ts`](../../packages/company-pack/src/host/commands/client-diagnostics.ts)：默认生产模式不再把 `/company-diagnostics` 暴露到 `/` 列表，仅在显式 dev 标志开启时注册。

### 明确排除项

- **严禁改动 `vendor/dsh/` 任何字节**（[policy §P0](../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
- **禁止禁用或破坏 4 项上游核心能力**：`WorkspaceChip`（多项目工作区）、`ui-plan`（公司化中文推敲位）、`ui-message-feedback`（赞/踩反馈）、`ui-shortcuts`（`package.json` `dsh.client.inject` 显式依赖）；
- **诚实保留 2 处上游边界**：不以 CSS 伪元素伪改 `placeholder.hero`，不破坏 `ModelSelect` 点击展开后的原生二级「模型/思考力度」选择；
- 本卡不改 `companySessionPulse`、右栏页签结构、决策桌、HQ 或培养机制（分属 Slice 2–4）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同：[client-ui.md](../../docs/contracts/client-ui.md)、[presets.md](../../docs/contracts/presets.md)、[profile.md](../../docs/contracts/profile.md)；
  - `pnpm notes:for packages/company-pack/cordis.patch.yml`：核心主 owner [`2026-11-02-remove-trajectory-terminal-ui.md`](../../notes/implemented/simplification/2026-11-02-remove-trajectory-terminal-ui.md)（`Owns: packages/company-pack/cordis.patch.yml`，`Pin: tests/ui/ui-surface.spec.ts`）、[`2026-12-06-curated-role-preset-picker.md`](../../notes/implemented/feature/2026-12-06-curated-role-preset-picker.md)、[`2026-12-04-manager-friendly-session-ux.md`](../../notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md)；
  - `notes/rejected/` 全目录（5 篇）：无冲突禁区；
  - 上游源码实证：`vendor/dsh/packages/client/ui-slots/src/index.ts` `entriesOfSlot` 支持 `list` 槽同 `id` 最低 `priority` 胜出；`vendor/dsh/packages/client/ui-chat/src/chat-settings.ts` 确认 Web 默认 `detailed`。

---

## 方案与取舍

- **声明式禁用 + `priority: -1` 零 CSS 遮蔽优先**：凡可由 `cordis.patch.yml` 禁用或 `ui-slots` `priority: -1` 遮蔽的上游入口，一律不用 CSS `display: none`（零 DOM 挂载、HMR 卸载自动恢复）。仅对上游未暴露插槽的 `ContextMeter` 与按钮外 `triggerEffort` 登记窄边界红区规则与退役条件。
- **通过禁用 `ui-agent-preset` 彻底解开 V6.1 `keep-upstream` 妥协**：`ui-agent-preset` 仅负责前端 preset 渲染，禁用不影响 Host `agent-preset-registry`、`remote.agentPresets` RPC 与子代理委派，同时释放 `settings.section` `id: 'agent-presets'`，让 `CuratedPresetSettingsSection` 在设置页干净接管 6 高管默认设置。

---

## 事实与读者

- **事实（新增/修改）**：`cordis.patch.yml` 15 项插件禁用与 `ui-chat` 默认 `compact`、`presets/*/agent.cordis.yml` 工具瘦身、`preset-picker/` 启用 `shadow-default-only` 与分组选单、4 项 `priority: -1` 空遮蔽槽位、`ComposerStatusPill` 撤除、`client-diagnostics` dev-only 门控、`docs/contracts/client-ui.md` §3 红区台账。
- **唯一入口**：`packages/company-pack/cordis.patch.yml`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts`、`packages/company-pack/src/host/commands/client-diagnostics.ts`。
- **读载体 / 写载体**：组合层由 DSH loader 读取 `cordis.patch.yml` 与 `agent.cordis.yml`；浏览器侧只消费原生 `ui-slots` 与 `remote.agentPresets`/`remote.settings`。
- **环境坏法**：禁用 `ui-agent-preset` 时必须验证 `remote.agentPresets` 仍由 Host + `api-agent-preset` 正常提供（不依赖 `ui-agent-preset`）；禁用插件不能导致 `package.json` `dsh.client.inject` 出现悬空依赖（`ui-shortcuts` 必须保留）；移除 preset 工具行后须全量核对 `preset-row-deps` 与 `tool-surface-consistency` 不留死引用。

---

## 抽象度

- **换公司要改吗？** → 不会（Layer 0 净化的是 DSH 开发者界面暴露面，不绑定具体公司业务）。
- **换产品类型要改吗？** → 不会（与产品类型完全正交）。
- **换做法要改吗？** → 不会（角色技能与工作方法留在 `presets/*/skills/` 与 `content/`）。
- **只有机制本身变才改吗？** → 是（仅当上游 DSH 插件 ID、槽位契约或新增原生配置开关时变更）。
- **第二消费者**：`CuratedPresetPickerConfig` 分组与 `priority: -1` 遮蔽模式同时适用于任何面向非技术用户的 DSH 角色产品包。
- **搬家成本**：低（集中于 `cordis.patch.yml` 与 `src/client/preset-picker/` / `src/client/ux/` 独立注册模块）。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `git diff --name-only vendor/dsh && git -C vendor/dsh status --porcelain` | 均为空，`vendor/dsh/` 零字节改动 | 任一输出非空或 `vendor-clean` 红 |
| `pnpm vitest run tests/ui/ui-surface.spec.ts tests/presets/ tests/client/preset-picker/ tests/client/ui/client-css.spec.ts` | ① `cordis.patch.yml` 15 项禁用与 `ui-chat: compact` 声明正确且 `WorkspaceChip`/`ui-plan`/`ui-message-feedback`/`ui-shortcuts` 完好；② preset 工具瘦身零死引用且 `persona-budget`/`tool-surface-consistency` 全绿；③ `CuratedPresetSettingsSection` 在 `shadow-default-only` 下仅列 6 高管、Hero 下拉含「统筹调度/专项直聊」双语分组；④ 4 项 `priority: -1` 遮蔽在 `SlotTestRuntime` 下生效且 `dispose()` 还原；⑤ CSS 守卫 0 `!important` / 0 裸 hex | 任一禁用项缺失、工具引用悬空、分组丢失、HMR 残留或 CSS 违规 |
| `node tools/dev/build-client.mjs && pnpm typecheck && pnpm lint && pnpm dup` | client/host 构建、全量 tsconfig、oxlint、`company-static-audit`、jscpd 全部 exit 0 | 构建、类型或静态审计报错 |
| `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs && node checks/lanes/client-load.entry.mjs` | Host `11/11` preset 零 broken（禁用 `ui-agent-preset` 不影响 Host 预设与委派），浏览器端加载零报错、零悬空 inject | `remote.agentPresets` 缺失、preset broken 或 client 启动报错 |
| `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check && node checks/lanes/ui-scene.entry.mjs --isolated --lang en` | 真 Chromium 双主题多视口下：设置弹窗仅留消费级 3 栏且「公司高管角色」无工程预设泄漏；无「完全权限/工作区内修改」、无「打开配置文件」「显示代码工作视图」、顶栏无 `open-in-app`、会话菜单无「复制会话 ID」、`/` 无 `/permission`/`/goal`/`/compact`/`/export`/英文 skill slug/`/company-diagnostics`、`en` 零中文残留、`pageerror=0` | 任一已净化工程项重新露出、对比度/几何不达标或 `pageerror > 0` |
| `source tools/dev/env.sh && pnpm verify && pnpm test` | 72/72 门禁全绿（不增门禁数）、全量 keyless 单测全绿 | 任一门禁或既有单测回归 |

---

## 落地证据

- **立卡基线（2026-12-06 只读实证；待实施落地后回填真实改动面、红→绿实证与盲审结论）**：
  - 基线验证：`pnpm verify`（72/72 ALL PASS）、`rg -n "settingsMode" packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts` 命中第 49 行 `'keep-upstream'`；
  - 计划改动系统面：`packages/company-pack/cordis.patch.yml`、`packages/company-pack/presets/*/agent.cordis.yml`、`packages/company-pack/src/client/preset-picker/`、`packages/company-pack/src/client/ux/register-s1-ux.ts`、`packages/company-pack/src/client/ux/ambient-chrome.tsx`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/host/commands/client-diagnostics.ts`、`docs/contracts/client-ui.md`。

---

## 关闭条件

- `## 验收标准` 全绿，经 Policy §P5 无历史上下文独立只读子代理盲审 0 Blocker；
- 同步更新 `docs/contracts/client-ui.md`、`docs/contracts/profile.md`、`packages/company-pack/src/README.md`，落盘实施 Note（含 `Owns`/`Pin`/`Supersedes`）；
- 回填 `## 落地证据`、填实卡顶 `结论/去向` 链接与 `审查：` 记录，翻 `status: 已结` 并 `git mv` 归档。
