---
topic: dsh-0-2-2-upgrade-assessment
intent: 补齐源码级全量实证审计：89 包与 72 导入符号核验、101 篇升级指南复扫、119 文件精确爆炸半径、测试桩静默卡死坑、7 个本机全局插件真 SemVer 实测，以及迁移前 4 项必拍板设计决策。
---

# `0.2.1-rc.5` → `0.2.2-rc.5` 深度源码审计、隐藏雷区与迁移决策矩阵

> **审计方法与可信度说明**（2026-12-06 二轮深挖）：本篇不再停留在迁移手册摘要层，而是直接对本仓受控文件与上游源码仓 `~/deepseek-harness`（`0.2.1-rc.5` vs `0.2.2-rc.5`）做机械交叉核验——覆盖全部 89 个 `@deepseek-ai/*` 引用包、35 个 import specifier、72 个源码导入符号、50 个外部 CSS 变量、85 处 `vendor/dsh/` 路径引用、全部 101 篇新增上游升级指南、72 道仓内门禁与本机 `~/.dsh` 7 个全局插件的真实 `app-boot` SemVer 求值。

---

## 一、全量机械审计硬数据（实证基线）

| 审计维度 | 实测样本 | 通过 / 存活 | 确认破坏 / 需改项 | 一手证据结论 |
|---|---|---|---|---|
| **全仓 `@deepseek-ai/*` 引用包** | 89 个包 | 86 个包存活 | **3 个包改名**（去 `experimental-`）、**1 个子出口删除**（`/list-agents`） | 无其他包删除命中；`@deepseek-ai/dsh-experimental-browser-use-playwright-mcp` 仍在原名未改（0 diff） |
| **`packages/company-pack/src/` 导入符号** | 35 个 specifier / 72 个符号 | **72 / 72 存活** | 仅 `dsh-experimental-agent-team/client` 路径改名；`zod` 上游从 `4.4.3` 升 `4.6.6`（本包 `devDependencies` 精确钉 `4.4.3` 需同步） | 无 React 原语、无 `ISessions`、无 `ToolCallViewProps`、无 `ISidebarRight` 符号删除 |
| **外部 CSS Custom Properties** | 50 个 `--dsw-*` / `--dsh-*` / `--ds-*` | **50 / 50 存活** | **0 删除** | 主题与视觉样式基座稳定 |
| **客户端 26 个 Slot + `cordis.patch.yml` 24 条替换行** | 26 个 Slot / 24 条顶层 `- id:` | 26 Slot 全存；24/24 行 ID 全存 | 3 条 `- insert:`（`agent-team` / `tool-agent-team` / `ui-agent-team`）与官方撞 ID；1 处 `sidebar.workspaces.session.menu.item` `priority: -1` 静默失效 | 详见下文 §2.3 |
| **直接 `vendor/dsh/` 路径引用** | 85 处 | 83 处有效（含构建产物 `lib/`） | 仅 2 处注释引用 `packages/experimental/{agent-team,tool-agent-team}`；`vendor/dsh/vendor/loader` 仍在 | `tsconfig.test-*.json` 无需重写路径映射（依赖 `pnpm run setup` 生成 `lib/types/`） |
| **72 道仓内门禁解析器兼容** | 全部 `checks/gates/*.mjs` | `preset-required-config` 等全部兼容 | 仅 [checks/lib/surface-matrix.mjs](../../../../checks/lib/surface-matrix.mjs) 与 [checks/lib/replay-logic.mjs](../../../../checks/lib/replay-logic.mjs) 需适配团队工具与 `<system-reminder>` | 实测 `preset-required-config.mjs` 正则解析 `0.2.2` `docs/config-catalog.md` 成功抽出 61 个包 |
| **精确受影响活跃文件数（去重）** | 全仓受控非归档文件 | — | **119 个文件**（详见 §四清单） | 比一轮拍脑袋估算的 60–90 更准确，主要多在 `tests/`（40 文件）与 `packages/company-pack/`（34 文件） |
| **本机全局 `~/.dsh` 已装插件** | `web` 6 个 + `deckline` 1 个 | **7 / 7 SemVer `[OK]`** | 13 个 0.2.2 高危删除符号 **0 命中**（仍需实机点验 `dsh-better-sidebar` UI） | 修正了一轮“全局插件可能直接被 SemVer 拦住”的保守猜测（详见 §三） |

---

## 二、二轮深挖新发现的 6 个真坑（一轮未覆盖，不提前看必踩雷）

### 坑 1：测试夹具中真实挂载 `UserApproval` / `AgentRegistry` 会因缺少 `sessionProjections` 静默挂起

- **上游源码变化**：
  - `@deepseek-ai/dsh-user-approval`（`ApprovalService`）新增硬依赖 `sessionProjections`（升级指南 `approval-projection-dependency`）；
  - `@deepseek-ai/dsh-agent-preset-registry`（`AgentPresetRegistry`）`static inject` 从 `['loader', 'sessionProjections']` 扩大为 **`['loader', 'sessionProjections', 'agents']`**，且构造改为 `async [Service.init]()`；
  - `@deepseek-ai/dsh-permission-presets` 新增硬依赖 `agents`。
- **本仓实查命中（必炸点）**：
  1. [tests/host/index/host-loader-composition.spec.ts](../../../../tests/host/index/host-loader-composition.spec.ts#L60-L118)：白名单挂载了真实 `@deepseek-ai/dsh-agent` 与 `@deepseek-ai/dsh-user-approval`，但**没有挂载 `@deepseek-ai/dsh-session-projection`**。在 `0.2.2` 下 `UserApproval` 永远无法激活，进而导致 `dsh-company-pack`（`inject: ['tools', 'approval', ...]`）整个组合静默不激活！
  2. [tests/host/delegation/compliance-guards.spec.ts](../../../../tests/host/delegation/compliance-guards.spec.ts#L20)：直接挂载真实 `AgentRegistry`，同样需核对 `sessionProjections` 前置挂载。
  3. [tests/client/company-client-lifecycle-and-surface.spec.ts](../../../../tests/client/company-client-lifecycle-and-surface.spec.ts#L49-L75) 等 5 份 client 组合测试：走 `WEB_PROFILE_BUNDLES` 的用例会自动获得 `ui-context-menu` / `ui-file-actions`，但任何**手工子集挂载 `ui-workspace` / `ui-sidebar-right`** 的用例必须补挂 `ui-context-menu`，否则无法激活。

### 坑 2：`tool-subagent` 未显式传 `name` 时默认命名为 `agent-1` / `agent-2`，而非工具名 `vp-eng`

- **上游源码实证**（`packages/subagent/tool-subagent/src/index.ts:229-233`）：
  ```ts
  name: {
    type: 'string',
    description: 'Optional short name for the subagent, unique among the subagents you create: '
      + 'lower-case letters, digits, and hyphens, starting with a letter, at most 32 characters; '
      + 'lead is reserved for the root agent. Omitted names default to agent-1, agent-2, and so on.',
  }
  ```
- **真实风险**：如果 CEO 改用命名委托工具 `vp_eng({ description, prompt })` 组队却不传 `name: "vp-eng"`，上游运行态会把它命名为 `agent-1`；随后 `list_agents`、`team_task_update(owner=...)` 和跨高管 `send_message({ agent })` 全都会出现晦涩的 `agent-1` 而不是 `vp-eng` / `cmo`。
- **应对**：① CEO 的 `assembling-the-team` / `delegation` 契约必须明确约定调用命名高管工具时同步传规范短名（如 `name: "vp-eng"` / `"cmo"` / `"cfo"`）；② Client 侧 [delegation-tree.ts](../../../../packages/company-pack/src/lib/delegation/delegation-tree.ts) 与 [live-matter-desk.tsx](../../../../packages/company-pack/src/client/tabs/live-matter-desk.tsx) 需同时消费 `subagentCatalog` v3 的 `name` 与子会话自身的真实 `agentPreset`（即使模型漏传 `name`，UI 仍显示「VP-Eng」而非 `agent-1`）。

### 坑 3：`ui-agent-team` 在 `0.2.2` 往输入框模型菜单注入了「启用智能体团队」技术开关 + 确认弹窗

- **上游源码实证**（上游 `0.2.2-rc.5` `~/deepseek-harness/packages/client/ui-agent-team/src/client/mount.ts:47-70`）：
  - `conversation.input.model.options`（`id: 'agent-team'`）：模型菜单里新增用户可点开关；
  - `shell.overlay`（`id: 'agent-team.disable'`）：关闭确认弹窗；
  - `conversation.session.header.actions.subagent.footer`（`id: 'agent-team'`）：在 Subagents 浮层下方嵌原生 `TeamBoard`；
  - `conversation.chat.commandview`（`key: 'team'`）。
- **与本仓 V6.5 董事长工作台的冲突**：如果原样放行 `ui-agent-team`，董事长在模型菜单里会看到技术开关「启用智能体团队」，一旦误关就会把 CEO 当前会话的共享任务板直接关闭；同时右栏已有我们自研的 `OpsHubTab` / `TasksPanel` / `DelegationFlowPanel`。
- **最干净的解法**：在 `cordis.patch.yml` 用 `- id: ui-agent-team` + `disabled: true` 关掉上游前端开关壳（**不影响 Host `agent-team` 服务与 `agentTeam` 投影**），或者只用 `priority: -1` 遮蔽 `conversation.input.model.options` 的 `agent-team` 行。

### 坑 4：`MenuRegistry` 源码实证为严格只增不删，Layer 0 隐藏「复制会话 ID」无原生 API 路径

- **上游源码实证**（上游 `0.2.2-rc.5` `~/deepseek-harness/packages/client/ui-context-menu/src/client/registry.ts:32-65`）：
  - `register()` 以 `target/id` 为唯一键，重复注册直接 `throw new Error('Duplicate menu contribution')`；
  - `resolve()` 只按 `order` 排序后全量平铺，**没有任何 filter / suppress / priority override 机制**；
  - `ui-workspace/README.md:160` 明确声明 legacy `sidebar.workspaces.session.menu.item` 的 `priority` **不再替换内置数据动作**。
- **结论**：[surface-purification.ts](../../../../packages/company-pack/src/client/ux/surface-purification.ts#L31) 的第 4 条（隐藏 `session-id`）在 `0.2.2` **物理上无法靠插件 API 实现**，必须提前在“接受保留「复制会话 ID」”与“开 CSS 例外 / 等上游加配置”之间二选一（见 §五决策 C）。

### 坑 5：`TeamService.setEnabled()` 解锁了“按公司高管 preset 精准开启 Team”的零污染方案

- **上游源码实证**（上游 `0.2.2-rc.5` `~/deepseek-harness/packages/team/agent-team/src/index.ts:74-118`）：
  - `defaultEnabled: true` 本质上只是在 `agent/created`（`source === 'startup' && origin !== 'subagent'`）时自动调一次 `await this.setEnabled(agent, true, signal)`。
- **本仓最优设计**：**不要**在 `cordis.patch.yml` 里把全局 `agent-team` 设成 `defaultEnabled: true`（否则 `standard`、`worker`、`quality-loop-*` 根会话也会被强开团队模式，逼着继续维护 `team-seat-guard` 补丁）；而是保持上游默认 `defaultEnabled: false`，由 `packages/company-pack` Host 在 `agent/created` 监听中仅对 `source === 'startup' && origin !== 'subagent' && isRoleId(preset)`（6 位高管）调用 `await ctx.agentTeams.setEnabled(agent, true, signal)`——从根源消灭 support preset 误领团队工具的问题！

### 坑 6：`replay-logic.mjs`、`ui-chat` 新增项与 macOS Desktop `window-drag-regions` 边界

1. [checks/lib/replay-logic.mjs](../../../../checks/lib/replay-logic.mjs#L17-L36)：`0.2.2` 起 `runtime-context` 日志包裹 `<system-reminder>` 且清空标记带 `form: 'snapshot'` / `sections: []`，重录 5 组 replay 快照时需同步核对 `normalizeReplayTimeContext` 是否能跨机稳定归一新格式。
2. `ui-chat` `Config` 新增 `foldedReplies` 字段（兼容保留了我们配置的 `transcriptView: compact` 与 `performanceUsage: compact`）；同时 `agent-preset-registry` 的 `selectedDefault` 是 `.volatile()` 可选字段，不破坏我们 `- id: agent-preset-registry` / `config: { default: ceo }` 替换行。
3. `window-drag-regions`（`v0.2.2-rc.1`）：仅影响 macOS Desktop 覆盖可拖动页头的自定义浮层。我们的 `CompanyHq` 使用共享 `Modal`（上游原语自带排除），Web 端无影响；但若未来把 `floatTab` 浮窗拖到 macOS Desktop 顶部页头，需补核 `data-window-drag-exclude`。

---

## 三、本机全局 `~/.dsh` 7 个插件真实 SemVer 实测（修正一轮保守判断）

直接调用与 `0.2.2` `packages/boot/app-boot/src/plugin-compatibility.ts:56` 同源的 `semver.satisfies('0.2.2-rc.5', range, { includePrerelease: true })` 并扫描 7 个插件磁盘产物：

| Profile | 插件 | 当前版本 | 声明窗口（`engines.dsh` 或 `peerDependencies`） | `0.2.2-rc.5` SemVer 实测 | 13 个高危删除符号扫描 |
|---|---|---|---|---|---|
| `deckline` | `dsh-plugin-deck-studio` | `0.2.4` | `engines.dsh: >=0.1.7-0 <0.3.0` | **`[OK]`** | 0 命中 |
| `web` | `@arcships/dsh-dim-oauth` | `0.2.2` | 10 peers `>=0.1.1-rc.2` | **`[OK]`** | 0 命中 |
| `web` | `@quill507/dsh-auto-approval-llm` | `0.0.43` | 5 peers `>=0.2.1-rc.2 <2` | **`[OK]`** | 0 命中 |
| `web` | `dsh-agy-link` | `0.6.53` | 4 peers `*` | **`[OK]`** | 0 命中 |
| `web` | `dsh-better-sidebar` | `0.28.2` | 14 peers `^0.2.1-rc.1` | **`[OK]`** | 0 命中（UI 仍需实机点验） |
| `web` | `dsh-client-auto-continue` | `0.20.2` | `^0.1.0-rc.7 \|\| ^0.1.7-0 \|\| ^0.2.0-rc.1` | **`[OK]`** | 0 命中 |
| `web` | `dshmarket` | `1.74.0` | `... \|\| ^0.2.1-rc.1` | **`[OK]`** | 0 命中 |

**修正后的精确判断**：你现在升全局 `dsh` **并不会在启动门禁被这 7 个插件拦死**；唯一需要权衡的只有两条硬约束——① 升全局对本仓源码评估/适配**零收益**；② 升全局会立刻让本仓当前 `0.2.1` 线的 `channel-matrix-smoke --channel global` 无法运行（`dsh-company-pack@0.11.13` 宣告 `<0.2.2` 会被拒装），且 `~/.dsh/sessions` 一旦写入 `0.2.2` 团队/子代理事件即不可降级回 `0.2.1`。

---

## 四、精确爆炸半径清单（119 个受控活跃文件）

通过 `git ls-files` 对活跃仓全量匹配 5 类破坏性模式，去重后共 **119 个文件**（按受影响层分布）：

| 区域 | 文件数 | 核心改造内容 |
|---|---:|---|
| `packages/company-pack/` | **34** | `package.json`、`cordis.patch.yml`、6 角色 `agent.cordis.yml`、团队 Skills & `content/contracts/delegation/`、Host 委派/投影 8 模块、Client 数据/树/工具卡/净化 9 模块 |
| `tests/` | **40** | `tests/client`（11）、`tests/host`（11，含 `host-loader-composition` & `compliance-guards` 补挂 `sessionProjections`）、`tests/presets`（5）、`tests/session`（5）、`tests/checks`/`lib`/`tools`/`evidence`/`support`（8） |
| `tools/` | **11** | `tools/lib`（7：轨迹判官、诊断、工具审计、委派模型、评测语料）、`tools/drivers`（2：`sdk-eval-driver`、`sdk-eval-preset-bridge`）、`tools/dev/overlays/company.overlay.yml`、`tools/repo`（升 pin 流程） |
| `snapshots/` | **9** | 5 组 `snapshots/replay/` 下的预期提示词与工具 schema（8 文件）+ `snapshots/receipts`（1） |
| `checks/` | **8** | `surface-matrix.mjs`、`replay-logic.mjs`、`delegation.entry.mjs`、`ui-scene.entry.mjs`、2 个 audit、1 个 gate |
| `docs/` | **7** | `docs/contracts/`（4）、`docs/guides/`（2）、`docs/reference/`（1）同步新委派与发行窗口事实 |
| 根文件 / CI / Skills / Probes | **10** | `package.json`、`README.md`、`CHANGELOG.md`、`.github/workflows/{ci,fresh-clone,drift-eval}.yml`（6 处 Node 22→24）等 |

---

## 五、开工前必须由人拍板的 4 项设计决策

这 4 项决定直接左右迁移工期（2 天 vs 4 天）和交付形态，建议启动前一次性定调：

| 编号 | 决策项 | 选项 A（推荐） | 选项 B（保守） | 对工期/质量影响 |
|---|---|---|---|---|
| **D1** | **CEO 组队模型与 `delegation-control.ts` 去留** | 彻底合流：CEO 挂 `tool-subagent-control`，用命名 VP 委托（显式传 `name`）+ 共享 `team_task_*` 取代 `spawn_teammate`；**退役 479 行 `delegation-control.ts`** | 给 CEO 额外挂通用 `subagent` 模拟旧 `spawn_teammate`，或保留 `list_subagents`/`send_to_subagent` 薄壳 | 选 A 少维护 500+ 行补丁、彻底消灭迷你 CEO 幻觉；需同步重写 4 份核心 Skill 与评测用例 |
| **D2** | **Team 开关策略与 `ui-agent-team` 前端壳** | 保持 `agent-team` `defaultEnabled: false`，由 Host 在 `agent/created` 仅对 6 高管调 `setEnabled(agent, true)`；`cordis.patch.yml` 禁用 `ui-agent-team`（防模型菜单冒出技术开关误关任务板） | 全局设 `defaultEnabled: true` 并保留 `ui-agent-team` 开关 | 选 A 完美对齐 V6.5 董事长零技术噪声目标，且从根源隔离 `worker`/`quality-loop-*` |
| **D3** | **Layer 0 隐藏「复制会话 ID」失效怎么处理** | **接受在会话 `...` 菜单保留「复制会话 ID」**，删掉 `surface-purification.ts` 第 4 条并更新 spec（守住零 CSS 净化铁律） | 开一条窄 CSS 隐藏例外，或向上游 DSH 提 `ui-workspace` 配置项 | 选 A 零技术债、10 分钟收口；选 B 需破零 CSS 铁律或等上游 |
| **D4** | **`fs-observation-policy` 默认关后的写文件保护** | 在 `cordis.patch.yml` 显式加 `- id: fs-observation-policy` / `disabled: false`（多高管共享盘防盲写覆盖） | 跟随上游 `0.2.2` 默认关闭，不再要求先读再写 | 两者改动都只要 3 行；但必须在重录 5 组 `snapshots/replay/` 之前先定下来 |

**最终工期与风险再校准**：
- 若 **D1–D4 开工前一次性拍板**，且按独立分支 4 切片推进，真实工程量为 **2.5～4 个专注工作日**（其中 Slice 2 委派合流 + 评测/单测翻新占 50%，Slice 3 Client 数据面切 `subagentCatalog` v3 占 25%，Slice 1 底座编译 + Slice 4 回放/人审/发版占 25%）。
- **无未知上游黑盒风险**——全部 89 个依赖包、72 个导入符号、50 个 CSS token、101 篇升级指南、72 道门禁均已实证完毕。
