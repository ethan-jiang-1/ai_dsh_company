---
topic: preset-surface-and-visibility
intent: 在上游 vendor/dsh（dsh-v0.2.1-rc.5）绝对不可碰的前提下，基于一手源码论证 ui-slots priority -1 遮蔽与可选 disabled 方案，沉淀多角色 DSH 插件跨仓可复用的薄选择器蓝图
---

# 多角色 DSH 插件的 Preset 选择面隔离与原生能力复用

> 前提铁律：**上游 `vendor/dsh/` 绝对零字节改动**（[policy §P0](../../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）。所有方案必须完全在第三方插件仓的扩展面（`cordis.patch.yml` 与客户端/宿主插件代码）内自洽成立。
> 基线：`vendor/dsh` 钉住 `dsh-v0.2.1-rc.5`（commit `b830ec95`）；本仓合约参照 [presets.md](../../../../docs/contracts/presets.md) 与 [client-ui.md](../../../../docs/contracts/client-ui.md)。

## 1. 问题本质与跨仓共性

任何有一定复杂度的多智能体 DSH 插件（无论是本仓的虚拟公司，还是面向研发/数据分析/客服等其他领域的插件仓），运行期通常都会同时存在**三类性质完全不同的 preset**：

1. **用户入口角色（User-facing Entry Roles）**：面向终端使用者发起任务的主对话身份（例如本仓的 `ceo`、`vp-eng`、`cmo`、`vp-sales`、`coo`、`cfo`；其它领域插件可能是「架构师 / 审核员 / 顾问」等）。
2. **内部子代理支撑档（Internal Subagent / Support Presets）**：仅供父代理通过 `tool-subagent` 命名行点名调用、或内部质量环使用的无状态执行档（如本仓 `worker`、`worker-orchestrator`、`worker-researcher`、`quality-loop-producer`、`quality-loop-verifier`）。它们不面向终端用户建根会话，强行暴露在首页下拉里会制造严重的认知负担与误选风险。
3. **DSH 出厂编码模式（Built-in Modes）**：`dsh-web-app` bundle 随车携带的 `standard`（order 1）、`ptc`（order 2）、`minimal`（order 3）、`cordis`（order 4，见 `vendor/dsh/packages/bundle/web-app/presets/*.patch.yml`）。

在 DSH 当前版本中，**「Host 注册表声明了什么」与「Web 下拉菜单显示什么」是 1:1 直通的**：
- 本仓 6 个公司角色声明了 `order: 1..6`，与 `web-app` 出厂 4 个模式的 `order: 1..4` 完全撞车；
- 5 个内部支撑档虽排在 `order: 90..95`，仍全量进入同一个 `<Menu>`；
- 结果用户一打开新建会话下拉框，看到 15 个定位迥异的选项混排在一起（实测截图：CEO → 标准模式 → PTC 模式 → VP-Eng → 极简模式 → VP-Sales → COO → 创造模式 → CFO → CMO → Worker ×3 → 质量环 ×2）。

这个问题在所有多角色 DSH 插件仓都会重现，而且**不能靠删内部 preset 解决**（见下节源码实证）。

---

## 2. DSH 原生机制一手盘点（基线 `dsh-v0.2.1-rc.5`）

以下结论全部来自 `vendor/dsh/` 真实源码（绝对零改动前提）：

### 2.1 Host 注册与子代理绑定层

- **Preset 声明 schema 无可见性字段**：`vendor/dsh/packages/preset/agent-preset/src/index.ts`（L16–L23）与 `vendor/dsh/packages/preset/agent-preset-registry/src/definition.ts`（L5–L11）中，`PresetDefinition` 只有 `id`、`name`、`description`、`order`、`plugins` 五个字段，**没有任何 `hidden` / `internal` / `visibility` / `group` 字段**。
- **Registry RPC 全量返回**：`AgentPresetRegistry`（`vendor/dsh/packages/preset/agent-preset-registry/src/index.ts`）通过 `@Remote('list')`（`agentPresets/list`）返回全部 `definitions`，按 `(order ?? Infinity, id)` 排序，仅标注 `isDefault` 与 `broken`；同时提供 `@Remote('read')`（`agentPresets/read`）与 `@Remote('select')`（`agentPresets/select`）。
- **子代理强依赖 Registry**：`SubagentPresetSelection.validate()`（`vendor/dsh/packages/subagent/tool-subagent/src/preset-selection.ts` L57–L72）在工具发布前会校验并调用 `presets.readDocument(id)`。**这意味着内部 worker / 质量环 preset 必须继续留在 Host `agent-preset-registry` 中，绝不能从 Host 注册表移除。**
- **不可变首轮锁定与投影**：`AgentPresetRegistry.select()`（`index.ts` L349–L367）强制校验 `turnBoundary`——仅未开启第一轮的空白会话允许切换并记录 `agent-preset/selected` 事件；一旦开始对话，抛 `agent-preset/locked` 拒绝。客户端通过会话摘要 `projectionValues.agentPreset` 读取已落盘的 preset（`types.ts` L50–L58）。

### 2.2 官方客户端 UI 插件（`@deepseek-ai/dsh-client-ui-agent-preset`）

- **Host 半为空壳**：`vendor/dsh/packages/client/ui-agent-preset/src/index.ts` 的 `apply()` 是空函数，不提供任何 Host 服务，也不被其他 Host 插件 `inject`。
- **Client 半一次包办 4 个官方槽位**（`src/client/index.ts`）：
  1. `conversation.hero.agentPreset`（`kind: 'single'`, `scope: 'session-maybe'`）：`AgentPresetSeat`，首页/空白会话的下拉选择芯片；
  2. `conversation.session.header.actions`（`id: 'agent-preset'`, `order: -10`）：`AgentPresetLabel`，会话启动后顶栏的只读 preset 小标签；
  3. `settings.section`（`id: 'agent-presets'`, `order: 20`）：`AgentPresetSection`，设置页里的完整名册（含「设为默认」「查看配置 YAML」「创造模式」入口）；
  4. `plugins.add.actions`（`id: 'create-plugin'`）：`CreatePluginMenuItem`，插件管理页下拉菜单里的创造模式入口。
- **内置过滤逻辑极窄且硬编码**：
  - `AgentPresetSeat.tsx`（L105–L108）与 `settings-store.ts`（L53–L55）仅在 `developerTools`（通用设置 Coding Tools 开关）为 `false` 时，用 `requiresCodingTools()` 隐藏内置 `ptc` 和 `minimal`；对第三方插件注册的任意 preset 没有任何过滤或分组入口。
  - `section-store.ts` 的 `reconcileCodingTools()`（L85–L99）在重置默认时硬编码写 `'standard'`。
- **跨插件隐性依赖提醒（跨仓关键发现）**：
  - `vendor/dsh/packages/client/ui-settings-plugin-inventory/src/client/index.ts`（L8–L10, L44–L48）通过 `ctx.locale.bind('settings.agentPreset')` 翻译内置 preset 名称。如果某插件仓**没有禁用** `ui-plugin-manager` / `ui-settings-plugins`，保留 `ui-agent-preset` 仅通过槽位优先级遮蔽 UI（而不是 `disabled: true`）还能顺带保住这组默认词典与 `CreatePluginMenuItem` 不受任何影响。

### 2.3 公开槽位与导航原语

- `conversation.hero.agentPreset` 在 `vendor/dsh/packages/client/ui-conversation/src/client/contract/slots.ts`（L268）明确声明为 `kind: 'single'`、`scope: 'session-maybe'`，由 `ConversationContent.tsx`（L132）渲染，无任何硬编码组件耦合。
- `uiWorkspace.startSession(..., { agentPreset })`、`sessions.list` 投影与 `ctx.remote.agentPresets.{list,select}` 全部为官方公开契约，可直接消费。

### 2.4 核心发现：`ui-slots` 原生 `priority: -1` 遮蔽机制（Shadowing）

阅读 `vendor/dsh/packages/client/ui-slots/src/index.ts`（L1138–L1145、L1216–L1240）与 `vendor/dsh/packages/client/ui-renderer/src/client/scoped-slots.tsx`（L363–L365、L1179）证实：

- **框架级同一位置替换**：`ui-slots` 对 `single`、`keyed`、`list` 三类槽位都原生支持 **Shadowing（按优先级遮蔽）**——同一 cell（`single` 就是槽位本身；`list` 就是同 `id` 项）下不同 `priority`（默认 `0`）的注册可和平共存，排序按 `priority` 升序，**lowest renders（优先级数值更低者独占渲染）**。
- **注意同一优先级必炸**：若新插件在 `conversation.hero.agentPreset` 按默认 `priority: 0` 注册而不禁用原插件，会直接抛出 `single slot "conversation.hero.agentPreset" already has a registration at priority 0`。而显式传 **`priority: -1`** 即可合法压过原插件（本仓 `packages/company-pack/src/client/index.ts` L566–L576 已经在 `tool.call.toolview` 上使用 `priority: -1` 压过 DSH 内置明细行）。
- **`priority: -1` 远胜 CSS `invisible`（`display: none`）**：
  - CSS `invisible` 只是把原生 `AgentPresetSeat` 的 DOM 藏起来：原组件依然会挂载、`useEffect` 依然会请求 RPC、`single` 槽位依然被它占着导致同位置无法再注册第二个芯片；
  - `priority: -1` 遮蔽则让框架 `SlotRenderer` **根本不挂载原生 `AgentPresetSeat`**（零 DOM、零冗余请求、零焦点污染、占正同一个官方位置），原插件一行代码和 `cordis.patch.yml` 都不需要改，插件卸载后自动无痛回落原插件！
- **关于 Settings 页（`settings.section` `id: 'agent-presets'`）的细节**：
  - `vendor/dsh/packages/client/ui-settings/src/client/contract/slots.ts`（L57–L62）表明 `settings.section` 是 `list` 槽位，使用同 `id: 'agent-presets'` + `priority: -1` 可以用我们自己的极简「默认对话角色」页面**原位替换**原生 15 项预设页；
  - 只有当某插件产品希望**彻底从设置侧栏移除「Agent 预设」这个导航页签**时，才需要在 `cordis.patch.yml` 额外加 `- id: ui-agent-preset` + `disabled: true`。

---

## 3. 五条实现路线横向对比（零改 `vendor/dsh/` 约束下）

| 路线 | 做法 | 能否藏内部 preset | 能否控出厂模式与排序 | 副作用与维护风险 | 结论 |
|---|---|---|---|---|---|
| **A. 仅调 `order` + 禁用出厂 `preset-*` 行** | `cordis.patch.yml` 关 `preset-standard/ptc/minimal/cordis` | ❌ 5 个内部 support preset 仍全部暴露 | ⚠️ 去掉了出厂 4 项，但破了 `standard` 回落路径 | 治标不治本，无法隔离内部子代理 preset | **否决** |
| **B. CSS `invisible` / DOM 隐藏原组件或菜单项** | 用 CSS `display: none` 藏原生组件/Portal 菜单 | ⚠️ 仅视觉隐藏 | ❌ 原组件仍占 `single` 槽位且继续挂载发请求；Portal 无稳定属性、破坏键盘焦序 | 典型红区 DOM Hack；无法同位置合法放新选择器 | **否决** |
| **C1. `ui-slots` 原生 `priority: -1` 遮蔽接管（不 disable 原插件）** | 新插件在 `conversation.hero.agentPreset`、`conversation.session.header.actions`（`id: 'agent-preset'`）及按需 `settings.section`（`id: 'agent-presets'`）以 `priority: -1` 注册薄选择器 | ✅ **精确白名单 / 分组控制** | ✅ 完全按业务顺序排序；原生组件根本不挂载、不占 DOM | **零改 `vendor/dsh`**、甚至**不改 `cordis.patch.yml`**；`settings.agentPreset` 词典与卸载回落全完好；跨仓即插即用 | **#1 首选（跨仓最通用）** |
| **C2. `cordis.patch.yml` `disabled: true` 掉 `ui-agent-preset` + 同槽自注册** | `cordis.patch.yml` 整行禁用 `ui-agent-preset`，再注册上述槽位 | ✅ **精确白名单 / 分组控制** | ✅ 且可彻底让 Settings「Agent 预设」导航页签完全消失 | 同样零改 `vendor/dsh`，但需各仓配置 `cordis.patch.yml` 且丧失卸载即回落；未禁插件管理页时需注意 `settings.agentPreset` 词典 | **可选变体（仅当要求 Settings 页签彻底消失）** |
| **D. 上游理想态（能力边界对照，非可改范围）** | 若未来某个 DSH 版本原生提供 `visibility: 'internal'` 与行配置 | ✅ 原生支持 | ✅ 原生支持 | **上游完全不允许碰**——各插件仓不得依赖或等待上游修改 | **仅作能力边界备忘** |

**结论对比**：**C1（`priority: -1` 槽位遮蔽）是跨仓最合理的设计**——既做到了用户想的「原位置放我们自己的、原生的不出现」，又比 `invisible` 更干净（框架级不挂载、零额外请求），还比 `disabled: true` 少耦合一层 `cordis.patch.yml` 与跨插件词典依赖；若某个具体产品（例如本仓）同时要求设置侧栏彻底不要「Agent 预设」页签，再叠加 C2 的一行 `disabled: true` 即可，两者前端组件代码 100% 相同。

---

## 4. 跨仓可复用的薄选择器设计蓝图（最大化利用 DSH 原生能力）

### 4.1 原生复用清单 vs 插件自建清单（边界清晰、避免重造轮子）

| 能力 | 归属方 | 具体复用方式 |
|---|---|---|
| Preset 注册、作用域隔离、按修订号回收 | **DSH 原生** | Host 照常注册所有 `@deepseek-ai/dsh-agent-preset` 行，零改动 |
| 内部子代理引用校验与隔离加载 | **DSH 原生** | `tool-subagent` + `agent-preset-registry` 原样运行 |
| 名册查询、健康检查（`broken`）、默认值解析 | **DSH 原生** | 调 `ctx.remote.agentPresets.list()`，读取 `isDefault` 与 `broken` |
| 会话级切换、首轮锁定与持久化事件 | **DSH 原生** | 调 `ctx.remote.agentPresets.select(sessionId, id)`；订阅 `sessions.list` 的 `projectionValues.agentPreset` |
| 设置页默认角色读写（如保留） | **DSH 原生** | `ctx.remote.settings.update('agent-preset-registry', { selectedDefault: id })` |
| 菜单、图标、警告气泡（UI 组件） | **DSH 原生** | 直接复用 `@deepseek-ai/dsh-client-ui-primitives` 的 `Menu`、`Toast`、`Tag`、`IconAgentPresetOutlineRegular`、`IconChevronDownOutlineRegular` |
| 槽位原位接管与退场回落 | **DSH 原生** | `ui-slots` `priority: -1` 遮蔽同槽（`conversation.hero.agentPreset`、`conversation.session.header.actions` `id: 'agent-preset'`） |
| **白名单过滤、业务分组/排序、角色元数据渲染** | **插件薄层** | ~200–300 行纯前端 UI + 薄 Store（无任何新 Host RPC、无新持久化格式） |

### 4.2 推荐配置契约（Allowlist-first，Fail-closed）

跨仓实践最容易踩的坑是写 **denylist**（黑名单排除 `worker*`）：一旦后续新加一个内部 subagent preset（例如 `reviewer-leaf`），就会静默泄漏到终端用户菜单。因此应坚持 **Allowlist-first（白名单优先）**：

```ts
export interface CuratedPresetPickerConfig {
  /** 主区允许用户直接选择的 preset ID（按数组顺序排列，fail-closed） */
  primaryIds: readonly string[]
  /** 可选次区（例如在分割线下方保留 'standard' 作为通用助手退路） */
  secondaryIds?: readonly string[]
  /** 顶部会话头是否以 priority: -1 接管 `conversation.session.header.actions`（id: 'agent-preset'） */
  showHeaderLabel?: boolean
  /**
   * 设置页策略：
   * - 'shadow-default-only'（默认，配合 C1 无需 disable 原插件）：以 priority: -1 替换 `agent-presets` 设置页，只提供「默认对话角色」切换（不暴露内部预设/YAML/创造模式）
   * - 'disabled-in-patch'（配合 C2 `disabled: true`）：彻底隐藏设置页签，首页下拉即选即用
   */
  settingsMode?: 'shadow-default-only' | 'disabled-in-patch'
  /** 可选显示覆盖（名称/简述/徽标），未覆盖时自动回落 Host 返回的 name/description */
  displayOverrides?: Record<string, { name?: string; description?: string; badge?: string }>
}
```

**容错退化规则（关键）**：
- 若当前会话的 `projectionValues.agentPreset` 处于白名单之外（例如通过其他入口进入的 `standard`、`cordis` 或历史会话里的 `worker`），**顶部只读标签与芯片当前选中文本仍须按 Host 完整名册正常显示其名称，不可渲染空白或报错**；只是下拉候选列表严格只呈现白名单内且 `broken === undefined` 的健康选项。

### 4.3 必须继承原生 `seat-store.ts` 的 6 条交互不变量

从 `vendor/dsh/packages/client/ui-agent-preset/src/client/seat-store.ts` 与 `AgentPresetSeat.tsx` 提炼，任何自建选择器都必须守住这 6 条边界，否则会出现竞态或假成功：

1. **两段式 `stage → apply`**：当 `sessionId === undefined`（还没建立空白会话，用户刚打开空页）时，点击菜单只做 `stage(id)`；一旦用户选定工作区并产生空白会话，列表订阅触发 `apply()` 立即把 staged preset 通过 `remote.agentPresets.select(sessionId, id)` 落盘。
2. **仅 `blank` 会话可切**：当 `!session.blank` 或 `presetOf(session) === staged` 时直接清掉 stage，不再发 RPC；会话开始后改由 `conversation.session.header.actions` 只读标签展示，不给用户「可切换」的假象。
3. **并发请求防乱序**：维护递增 `loadGeneration`（丢弃过期 `list()` 响应）与 `busy` / `pendingSelection` 锁，防止连续点击或重连刷新把旧结果写回界面。
4. **跳过坏 preset**：下拉候选一律过滤 `preset.broken === undefined`，不让用户选到无法挂载的预设才在首轮报错。
5. **拒绝态用官方 `Toast` 显式反馈并回滚**：Host 拒绝切换（如 `agent-preset/locked` 或 `agent-preset/invalid`）时，用官方 `Toast` 锚定 `document.querySelector('[data-composer-card]')` 提示具体原因，并把芯片显示回滚到会话当前真实 `agentPreset`。
6. **无全局单例 + 完整 `ctx.effect` 清理**：所有 Store 实例化在 `apply(ctx)` 闭包内，订阅与槽位注册全部经 `ctx.effect` 返回卸载函数，保证 HMR 热重载与插件停用两半干净释放。

### 4.4 跨仓复用形态建议（分两步走）

- **第一步（单仓验证期）**：先在本仓 `src/client/preset-picker/` 实现纯数据驱动的薄组件 + `CuratedPresetPickerConfig`，用 `SlotTestRuntime` / whole-client 装配测试验证 `priority: -1` 遮蔽原插件后 `AgentPresetSeat` 不挂载、HMR 卸载自动还原，并过 `cdp-probe`。
- **第二步（多仓共享期）**：当其他插件仓接入时，将其抽成独立的跨仓 DSH 客户端插件包（例如 `@dream-team/dsh-client-ui-curated-presets`）：
  - 其他插件仓只需在自己的 `cordis.patch.yml` 里 `insert` 这一行插件并配置 `primaryIds` / `secondaryIds` / `settingsMode`，**连禁用 `ui-agent-preset` 都不必强制写**，即可零业务硬编码复用全部逻辑。

---

## 5. 上游能力边界备忘（上游绝对不碰下的长期视角）

各插件仓在实施与维护时，必须假定 **`vendor/dsh` 永不修改**，因此上述 **C1（`ui-slots priority: -1` 遮蔽）** 就是完全自足的生产终态，而非临时过渡。

仅作生态能力边界记录：若将来 DSH 上游自身演进（非本仓提议或依赖项），真正缺失的原语是两处——`@deepseek-ai/dsh-agent-preset` 缺少 `visibility: 'user' | 'internal'`，以及 `ui-agent-preset` 缺少行级过滤配置。在 DSH 未原生自带该能力之前，**`ui-slots priority: -1` 遮蔽（按需配合 `cordis.patch.yml` `disabled: true`）就是 DSH 插件体系内唯一不碰上游、不写 DOM Hack 的正道**。

---

## 6. 落回本仓（`dsh-company-pack`）的建议落地口径

若后续在本仓落地（**本调研轮次未修改任何代码或配置，待用户拍板后再立卡实施**）：

- **主推荐做法（C1 + 按需 C2）**：
  - 在 `packages/company-pack/src/client/` 注册 `conversation.hero.agentPreset`（`priority: -1`）与 `conversation.session.header.actions`（`id: 'agent-preset'`, `priority: -1`），白名单展示 6 位公司高管（`ceo` → `vp-eng` → `cmo` → `vp-sales` → `coo` → `cfo`）；
  - Settings 页两条可选路径二选一：
    1. **纯 C1**：同时以 `id: 'agent-presets'`, `priority: -1` 替换 `settings.section`，仅保留极简「默认对话角色」选择（全仓不 disable `ui-agent-preset`）；
    2. **C1 + `disabled: true`**：若希望设置页完全不出现「Agent 预设」tab，在 `cordis.patch.yml` 加 `- id: ui-agent-preset` `disabled: true`。
- **需要用户在正式立卡/实施前拍板的两项产品口径**：
  1. 下拉菜单底部是否保留「标准助手（`standard`）」作为分割线后的通用退路？
  2. 设置页是要保留极简「默认对话角色」（纯 C1），还是彻底隐藏该页签（C2 `disabled: true`）？

> **实施期源码实证增补（2026-12-06，`dsh-v0.2.1-rc.5`）**：落地验证时实查 [`vendor/dsh/packages/client/ui-settings-general/src/client/index.ts`](../../../../vendor/dsh/packages/client/ui-settings-general/src/client/index.ts#L149) 与 [`SettingsRoot.tsx`](../../../../vendor/dsh/packages/client/ui-settings-general/src/client/SettingsRoot.tsx#L75) 发现，设置壳构造左侧导航栏时读取的是原始 `ctx.slots.entries('settings.section')`（而非 `entriesOfSlot`）。因此当 `@deepseek-ai/dsh-client-ui-agent-preset` 保持启用时，同 `id: 'agent-presets'` 在 `priority: -1` 共存注册会导致导航栏重复渲染两个「Agent 预设」按钮与 React key 冲突；而 `conversation.hero.agentPreset` 与 `conversation.session.header.actions` 经 `renderSlot` → `entriesOfSlot` 渲染，零冲突。故 `COMPANY_PRESET_PICKER_CONFIG` 默认采用 `settingsMode: 'keep-upstream'`，同时保留并测通 `settingsMode: 'shadow-default-only'`（`CuratedPresetSettingsSection`）供禁用上游包或上游改为 `entriesOfSlot` 后按需一行启用。
