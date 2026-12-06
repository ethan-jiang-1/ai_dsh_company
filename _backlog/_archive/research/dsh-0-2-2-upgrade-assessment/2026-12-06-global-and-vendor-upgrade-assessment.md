---
topic: dsh-0-2-2-upgrade-assessment
intent: 对照上游 0.2.1→0.2.2 迁移手册与上游 0.2.2-rc.5 一手源码，评估全局 DSH 立即升级的必要性及本仓迁移的真实障碍、隐蔽坑与推荐顺序。
---

# DSH `0.2.1-rc.5` → `0.2.2-rc.5` 升级时机与全仓风险评估

> **核验日期与事实基线**：2026-12-06
> - **本机环境实测**：Node `v24.23.0`（已满足 0.2.2 `>= 24.9.0`）；全局 `dsh` = `0.2.1-rc.5`（`~/.nvm/versions/node/v24.23.0/bin/dsh`）；全局 `~/.dsh/profiles/web/package.json` 装有 6 个第三方插件（`dshmarket`、`dsh-better-sidebar`、`@quill507/dsh-auto-approval-llm`、`dsh-client-auto-continue`、`@arcships/dsh-dim-oauth`、`dsh-agy-link`），**未安装 `dsh-company-pack`**；`~/.dsh/profiles/deckline` 装有 `dsh-plugin-deck-studio`。
> - **立题历史基线**：`vendor/dsh` 当时钉住历史版本 `dsh-v0.2.1-rc.5`（现行 pin 见 [AGENTS.md](../../../../AGENTS.md) 簿记）；`packages/company-pack` 版本 `0.11.13`，`engines.dsh: ">=0.2.1-rc.2 <0.2.2"`。
> - **上游核验源（repo 外只读引用）**：`~/deepseek-harness/_misc/plugin-migration-0.2.1-to-0.2.2/`（全景手册 6 篇 + `agent-team/` 4 篇）、`~/deepseek-harness/_misc/dsh-global-upgrade/`（`00-index.md`、`04-runbook-0.2.2.md`）以及上游源码仓 `~/deepseek-harness` 目标版本 `0.2.2-rc.5` 一手源码（仓库 tag 线目前止步于 `0.2.2-rc.5`，尚无 `0.2.2` 正式版 tag）。

---

## 一、核心结论速览

| 问题 | 直接结论 | 关键依据 |
|---|---|---|
| **1. 现在应不应该立刻把全局 `dsh` 升到 `0.2.2-rc.5`？** | **不应该为了本仓判断/适配而立刻升；建议「先只读预检日用环境 → 先在仓内分支升 `vendor/dsh` 并改绿 → 决定切线后再升全局 `dsh`」。** | ① Agent 评判靠 `vendor/dsh` 与本机上游源码仓 `0.2.2-rc.5` 一手代码，与全局 `dsh` 二进制完全隔离；② 立刻升全局会因 `engines.dsh <0.2.2` 让本仓当前 `0.2.1` 线的 `channel-matrix-smoke --channel global` 失效；③ 全局 6 个第三方插件 + `deckline` 需先 `--dry-run` 预检，且 Session 存储单向不可降级。 |
| **2. 本仓升级到 `0.2.2` 是“轻松过”还是“有障碍”？障碍大不大？** | **不是轻松小改，属于中等偏大（Medium-High）的结构性迁移；估量级约 2–4 天（3–4 个垂直切片、跨 60–90 文件），但无上游死胡同，且架构净收益极大。** | 70%+ 工作量集中在「Agent Team 毕业转正 + `spawn_teammate` 彻底删除 + `agentTeam.members` 投影删除」；另实查出 1 处极隐蔽的 Layer 0 净化 P1 静默失效与 `sync-dsh.mjs` 跨破坏性版本事务死锁；同时能一举消灭 0.2.1 时代的双轨委派分裂与大量补丁。 |

---

## 二、问题 1 详析：是否立刻升级全局 `dsh`？

### 2.1 先澄清前提：升全局 `dsh` 不会让 Agent 对本仓判断更准

1. **开发与验证基线完全物理隔离**：见 [tools/dev/env.sh](../../../../tools/dev/env.sh) 与 [AGENTS.md](../../../../AGENTS.md)。本仓所有构建、测试、观察窗与冒烟默认走 `pnpm dsh`（即 `vendor/dsh/apps/cli/src/bin.ts`）和仓内 `runtime/harness-home/`，`source tools/dev/env.sh` 甚至显式拦截裸 `dsh` 命令。
2. **源码级核验远比全局二进制准确**：评估 `0.2.2` 兼容性时，本机上游源码仓 `~/deepseek-harness` 已有完整的 `0.2.2-rc.5` tag 源码、TypeScript 类型、101 篇 `docs/upgrade-guide/` 与 `plugin-migration-0.2.1-to-0.2.2/`。本次评估中的所有破坏点（包括迁移手册未展开到本仓细节的 `sidebar.workspaces.session.menu.item` 优先级失效）全部由直接读取 `0.2.2-rc.5` 源码证出，与全局 `dsh` 装哪个版本无关。
3. **当前 Agent 运行环境独立**：维护本仓的编码 Agent 并不寄生在全局 `dsh` 0.2.1 进程内；即便你在全局 `dsh web` 里用其他日常会话，那属于日用 `~/.dsh` 环境，不影响本仓的编译、测试与源码判断。

### 2.2 现在就升全局 `dsh` 的真实利弊

- **仅有的好处（偏日用，而非研发）**：
  - 你的全局 `~/.dsh/profiles/web` 当前未安装 `dsh-company-pack`，本机 Node 也已是 `v24.23.0`，且已有完备脚本 `~/deepseek-harness/_misc/dsh-global-upgrade/dsh-upgrade-0.2.2.sh`；如果单纯为了**日常使用**提前体验 `0.2.2-rc.5` 的原生功能，技术上可以独立升级。
- **四个明确代价/风险**：
  1. **打断本仓 `0.2.1` 发布线的真实全局通道冒烟**：[checks/lanes/channel-matrix.entry.mjs](../../../../checks/lanes/channel-matrix.entry.mjs)（`--channel global` / `--channel all`）与 [checks/lanes/isolation-matrix.entry.mjs](../../../../checks/lanes/isolation-matrix.entry.mjs) 会调用 PATH 上的全局 `dsh` 安装当前 `_dist/dsh-company-pack-*.tgz`。在 `company-pack` 尚未完成 `0.2.2` 适配、仍宣告 `engines.dsh: ">=0.2.1-rc.2 <0.2.2"` 期间，全局 `dsh` 升到 `0.2.2-rc.5` 会直接拒装当前发布包，导致你在升完仓内前失去 `0.2.1` 线本地发布回归手段。
  2. **全局 `~/.dsh` 既有第三方插件可能翻车**：`web` profile 里的 `dsh-better-sidebar`、`dshmarket`、`dsh-agy-link`、`dsh-client-auto-continue`、`@quill507/dsh-auto-approval-llm`、`@arcships/dsh-dim-oauth` 以及 `deckline` profile 里的 `dsh-plugin-deck-studio` 均可能撞上 `0.2.2` 的 `ui-primitives`（移除 `useAnchoredPosition` / `Menu.getAnchorRect`）或 `ui-context-menu`（`ctx.menus` → `ctx.contextMenus`）破坏性变更。
  3. **Session 存储单向不可降级**：`0.2.2` 写入的 `team/mode`、`subagent/catalog` v3、带 `ownerName` 的 `team/task` 会被 `0.2.1` 进程拒绝；若升级后在全局跑出新会话再回滚 `0.2.1`，必须用 `sessions.tgz` 覆盖恢复 `~/.dsh/sessions`（期间新会话无法直接留给 `0.2.1` 读取）。
  4. **版本线尚未出正式版**：上游 `0.2.2` 目前最高 tag 为 `0.2.2-rc.5`（RC），仍可能还有后续 RC 或正式 `0.2.2` tag。

### 2.3 推荐执行次序

1. **第 0 步（可随时做，零风险只读）**：若关心日用环境插件健康度，可在独立终端跑一次只读预检：
   `cd ~/deepseek-harness/_misc/dsh-global-upgrade && ./dsh-upgrade-0.2.2.sh --dry-run --to 0.2.2-rc.5 --backup-sessions`
2. **第 1 步（先做仓内）**：决定启动升级后，在独立 Git 分支先将本仓 `vendor/dsh` 切至上游 `0.2.2-rc.5`（或届时的正式 `0.2.2` tag），完成 `company-pack` 适配并跑通 `pnpm verify` / `pnpm test` / `pnpm typecheck` / `release-smoke`（vendor 通道）。
3. **第 2 步（再升全局）**：当本仓 0.2.2 适配分支产出新版 `_dist` tarball 且准备正式切换 0.2.2 线时，再执行全局 `dsh` 升级，并立刻用新全局 `dsh` 跑 `channel-matrix-smoke --channel all` 完成端到端闭环验收。

---

## 三、问题 2 详析：本仓升级 `0.2.1-rc.5` → `0.2.2-rc.5` 的全量障碍地图

以下全部结论来自对本仓源码、配置、测试、门禁与上游 `0.2.2-rc.5` 源码的逐项交叉扫描。

### 🔴 一级障碍（核心架构重构，占工作量 ~70%）

#### 障碍 1：Agent Teams 毕业转正、`spawn_teammate` 退役与 `agentTeam.members` 投影删除

这是击穿本仓最深、波及面最广的变化，从配置、Host、Client、Preset 到评测/诊断脚本全线贯通：

1. **包名改名 + Bundle 行 ID 冲突 + 5 个旧配置键启动即抛错**：
   - 包名迁正：`@deepseek-ai/dsh-experimental-{agent-team,tool-agent-team,client-ui-agent-team}` → `@deepseek-ai/dsh-{agent-team,tool-agent-team,client-ui-agent-team}`。
   - **实查 ID 碰撞**：经比对上游 `0.2.2-rc.5` 的 `packages/bundle/base/cordis.patch.yml` 与 `web-app/cordis.patch.yml`，官方已默认挂载 `agent-team`、`tool-agent-team`、`ui-agent-team`。本仓 [packages/company-pack/cordis.patch.yml](../../../../packages/company-pack/cordis.patch.yml#L151-L166) 原来用 `- insert:` 直插这 3 个 ID，在 `0.2.2` 会**与官方行直接冲突**，必须改为顶层 `- id:` 替换或删除冗余插行（[tools/dev/overlays/company.overlay.yml](../../../../tools/dev/overlays/company.overlay.yml#L13-L16) 同步清理）。
   - **启动即抛错的旧配置键**：[packages/company-pack/cordis.patch.yml](../../../../packages/company-pack/cordis.patch.yml#L154-L162) 里显式配置的 `maxMembers: 8`、`maxMessageBytes: 65536`、`disposalTimeoutMs: 5000`、`freshProvider: spawn`、`forkProvider: fork` 在 `0.2.2` 全部改为**初始化阶段直接 throw**（`TEAM_INVALID_CONFIG` / Error）；且 `agent-team` 新根会话默认 `defaultEnabled: false`（若希望公司角色开箱即有任务板，需配置 `defaultEnabled: true` 并同步处理 support preset 根会话边界，或决定按需开关）。
   - 依赖文件同步点：[package.json](../../../../package.json#L58-L61)、[packages/company-pack/package.json](../../../../packages/company-pack/package.json#L96-L99) & `#L165`、[packages/company-pack/src/client/index.ts](../../../../packages/company-pack/src/client/index.ts#L7)、[packages/company-pack/src/client/data/use-company-data.ts](../../../../packages/company-pack/src/client/data/use-company-data.ts#L22)。

2. **`spawn_teammate` 彻底删除，CEO/VP 组队拓扑必须重塑（重大设计决策 + 重大架构红利）**：
   - `0.2.1` 的历史痛点：CEO 有两条互相割裂的通道——通道 A（命名委托 `vp_eng`/`vp_sales`/`vp_cmo`/`coo`/`cfo`）拿真实 VP preset 但进不了 team 任务板且被 team 版 `send_message` 遮蔽；通道 B（`spawn_teammate`）能用任务板但只能克隆 CEO 自己（迷你 CEO），为此仓内被迫造了 `list_subagents`/`send_to_subagent`、防冒充 `compliance-guards`、BUG-555 名册覆写等大量补丁。
   - `0.2.2` 的新范式：`spawn_teammate` 删除，所有通过 `dsh-tool-subagent` 启动的子代理（包括 `vp_eng`/`vp_sales`/`vp_cmo`/`coo`/`cfo` 与 `subagent`）**天然同属一棵具名 `subagent` 树**，只要根会话开启 `team/mode`，整棵树共享 `team_task_*` 并可跨分支直连 `send_message({ agent })`。
   - **必改项**：
     - [packages/company-pack/presets/ceo/agent.cordis.yml](../../../../packages/company-pack/presets/ceo/agent.cordis.yml#L182-L233)：CEO 需新增挂载 `@deepseek-ai/dsh-tool-subagent-control`（0.2.1 因被 team shadow 刻意未挂；0.2.2 它是唯一 `send_message`/`list_agents`/`wait_agent` 提供方，注意决定 `config.interrupt` 开关），并决定 CEO 是直接用 5 个命名高管工具组队（推荐，彻底消灭“迷你 CEO”），还是保留通用 `subagent`。
     - 5 个职能 preset（`vp-eng`/`vp-sales`/`cmo`/`coo`/`cfo` 的 `agent.cordis.yml`）：① **删除** `@deepseek-ai/dsh-tool-subagent-control/list-agents` 行（该子出口在 0.2.2 已删除，控制工具由主包统一注册）；② 将 `modelSelectionSettings: true` 改为 `modelSelection: true`（5 处）。
     - **全套协作 Prompt / Skill / 契约文案重写**：受影响的包括 `presets/{ceo,vp-eng}/agent.cordis.yml`、`presets/ceo/skills/{assembling-the-team,chairing-staff-meeting}/SKILL.md`、`presets/vp-eng/skills/{eng-teaming,eng-workflow}/SKILL.md`、`content/generic/collaboration.md`、`content/contracts/delegation/{team,team-spawn,spawn}.md`：
       - 移除 `spawn_teammate` / `noProgress` / `list_agents(scope)` / `target` / `agent_id` / `owner: "unowned"`；
       - 全部改用新参数：`send_message({ agent, message })`、`interrupt_agent({ agent })`、`list_agents()`、`team_task_list({ unowned: true })`、读取 `task.owner`；
       - **关键防死等改写**：`0.2.2` 的 `wait_agent` 只监听调用者自己的 inbox，**任务板创建/更新/完成/解除阻塞不再唤醒 `wait_agent`，也不会启动空闲成员**——所有交接与派活流程必须显式要求在改任务板后追加 `send_message({ agent, message })`。

3. **Host 委派与守卫面 6 个核心模块重构**：
   - [packages/company-pack/src/host/delegation/seat.ts](../../../../packages/company-pack/src/host/delegation/seat.ts#L29-L91)：`ctx.agentTeams.tryMembership` 已删 → 改用 `ctx.subagents.rootOf(agent)` + `ctx.agentTeams.isEnabled(agent)`；`TEAM_SURFACE_TOOLS` 从 9 工具拆分为 4 个任务板工具 + `tool-subagent-control` 4 工具。
   - `delegation-control.ts`（原 479 行，已于 Slice 2 退役）：使用了已删的 `agentTeams.tryMembership` / `listMembers`；且该模块头注第 23 行明写的**退役条件（「上游让根会话拿到全局控制名（team shadow 修复）后，本工具删除」）在 `0.2.2` 已正式达成**——升级时应评估整体退役 `list_subagents` / `send_to_subagent`，大幅降低维护面。
   - [packages/company-pack/src/host/delegation/compliance-guards.ts](../../../../packages/company-pack/src/host/delegation/compliance-guards.ts#L258-L328)：`tryMembership` 已删、工具名不再是 `spawn_teammate` → `org.md` 编制守卫与草稿越权守卫改为基于 `subagent` 名称/真实 `agentPreset` 判定（若 CEO 改走命名委托工具，编制守卫还可扩展到命名工具级别）。
   - [packages/company-pack/src/host/delegation/team-seat-guard.ts](../../../../packages/company-pack/src/host/delegation/team-seat-guard.ts) & [packages/company-pack/src/host/prompt/delegation-contracts.ts](../../../../packages/company-pack/src/host/prompt/delegation-contracts.ts#L141-L188)：`hasTool(scope, 'spawn_teammate')` 恒为 `false`；`tool-agent-team` 改条件注册 `{ when }` 后需对齐动态 `team/mode`；若全局开 `defaultEnabled: true`，仍需守住 support preset（`worker*`/`quality-loop-*`）不使用团队任务板。
   - [packages/company-pack/src/host/delegation/company-session-pulse.ts](../../../../packages/company-pack/src/host/delegation/company-session-pulse.ts#L550-L684)：`0.2.2` 不再新写 `team/member`（仅历史冻结），成员全走 `subagent/catalog` v3（新增 `name` 字段）；需优先解析 `subagent/catalog` v3 的 `name` 来填充席位（保留 `team/member` 分支以兼容旧会话回放）。

4. **Client 数据面与 UI 7 个核心模块重构（`TeamProjection.members` 删除）**：
   - `0.2.2` 中 `TeamProjection` 删掉了 `members` 字段，只剩 `{ enabled: boolean; tasks: TeamTaskView[]; failure?: string }`（每个任务新增 `ownerName?: string`）。
   - 必须从“读 `agentTeam.members`”迁为“读 `subagentCatalog` v3 投影 + `sessions.byId` 树”的模块：
     - [packages/company-pack/src/client/data/use-company-data.ts](../../../../packages/company-pack/src/client/data/use-company-data.ts#L45-L151)（`memberNames`、`rowsFromTeamView`）
     - [packages/company-pack/src/lib/presence/presence.ts](../../../../packages/company-pack/src/lib/presence/presence.ts#L84-L483) & [board.ts](../../../../packages/company-pack/src/lib/presence/board.ts#L190)
     - [packages/company-pack/src/lib/delegation/delegation-tree.ts](../../../../packages/company-pack/src/lib/delegation/delegation-tree.ts#L28-L140)（原 BUG-555 逻辑，改优先消费 `subagentCatalog` v3 `name`）
     - [packages/company-pack/src/client/cultivation/cultivation-context-data.ts](../../../../packages/company-pack/src/client/cultivation/cultivation-context-data.ts#L108)
     - [packages/company-pack/src/client/ux/contextual-actions.tsx](../../../../packages/company-pack/src/client/ux/contextual-actions.tsx#L93)
     - [packages/company-pack/src/client/tabs/live-matter-desk.tsx](../../../../packages/company-pack/src/client/tabs/live-matter-desk.tsx#L219)
   - 工具卡参数适配：[packages/company-pack/src/client/ui/TeamToolCard.tsx](../../../../packages/company-pack/src/client/ui/TeamToolCard.tsx#L121-L154) 当前 `send_message` / `interrupt_agent` 只读 `args.target` / `args.name` —— 必须增加优先读 **`args.agent`**（兼容旧日志再 fallback `args.target`），同时决定 `spawn_teammate` 仅保留旧日志只读渲染、新增对 `subagent` / `subagent_fork` 卡片的协同呈现。

5. **评测、诊断、门禁与测试夹具面同步（约 30+ 文件）**：
   - [checks/lib/surface-matrix.mjs](../../../../checks/lib/surface-matrix.mjs#L21-L101)、[checks/lanes/delegation.entry.mjs](../../../../checks/lanes/delegation.entry.mjs#L15-L214)、[checks/lanes/ui-scene.entry.mjs](../../../../checks/lanes/ui-scene.entry.mjs#L191-L201)
   - [tools/lib/company/delegation-model.mjs](../../../../tools/lib/company/delegation-model.mjs)、[tools/lib/session/motion-trajectory-oracle.mjs](../../../../tools/lib/session/motion-trajectory-oracle.mjs)、[tools/lib/session/session-diagnose.mjs](../../../../tools/lib/session/session-diagnose.mjs)、[tools/lib/session/tool-usage-audit.mjs](../../../../tools/lib/session/tool-usage-audit.mjs)、[tools/drivers/sdk-eval-driver.mjs](../../../../tools/drivers/sdk-eval-driver.mjs)、[tools/lib/eval/behavior-eval-corpus.mjs](../../../../tools/lib/eval/behavior-eval-corpus.mjs)
   - 对应 `tests/{presets,host,client,lib,session,evidence,contract,tools}/` 约 20+ 份 spec 夹具。

---

### 🟠 二级障碍（隐藏 P1 静默失效、API 硬破坏与工具链卡点）

#### 障碍 2：Layer 0 零 CSS 净化出现 1 处极隐蔽 P1 静默回归（实查 0.2.2 源码发现）

- **现状**：[packages/company-pack/src/client/ux/surface-purification.ts](../../../../packages/company-pack/src/client/ux/surface-purification.ts#L27-L32) 用 `priority: -1` 遮蔽 4 处上游入口，其中第 4 项为 `{ slot: 'sidebar.workspaces.session.menu.item', id: 'session-id', order: 450 }`（隐藏「复制会话 ID」）。
- **0.2.2-rc.5 源码实证**：查阅上游仓 `~/deepseek-harness`（`0.2.2-rc.5`）的 `packages/client/ui-workspace/README.md:160`：
  > *"The legacy `sidebar.workspaces.session.menu.item` Slot remains for external React entries... Legacy entries retain their own order and render together before Archive; **their priority no longer replaces built-in data actions**. New contributions use the menu service."*
- **后果**：
  - 好消息：`session-chrome.tsx` 的「在总部查看」与 `company-tab-registration.ts` 的 `sidebar.right.tab.menu.item`（Tab `...` 分屏菜单）因两个 legacy slot 被保留而**不会崩**；其余 3 处 Layer 0 shadow（`open-document`、`developer-tools`、`open-in-app`）经核对在 `0.2.2-rc.5` 均仍在场。
  - 坏消息：隐藏「复制会话 ID」这一条会在 `0.2.2` **静默失效**（不抛错，但按钮重新露出来）。升级时需检查 `ui-context-menu` 是否提供合法过滤/覆写机制，或做产品取舍并同步更新 [tests/client/ux/surface-purification.spec.ts](../../../../tests/client/ux/surface-purification.spec.ts)。
- **附带清单核对（货架过账）**：本仓 [packages/company-pack/cordis.patch.yml](../../../../packages/company-pack/cordis.patch.yml) 的 24 条顶层 `- id:` 替换行（含 21 条 V6.5 Slice 1 `disabled: true`）在 `0.2.2-rc.5` 中 **24/24 全部存活**；但 `0.2.2` `web-app` 新增了 11 个出厂行（`deliverable-file-references`、`mcp-manager`、`message-quotes`、`office-kit`、`skill-office`、`ui-account-notifications`、`ui-agent-team`、`ui-context-menu`、`ui-file-actions`、`ui-file-drag`、`workspace-dependencies`），升 pin 时必须逐一过账并确认哪些需要保持开启或按董事长工作台标准禁用。

#### 障碍 3：两处直接崩编译/运行的 Subagent & Agent 硬破坏

1. **`SubagentActivationSpec` 移除嵌套 `request` 对象**：[packages/company-pack/src/host/delegation/subagent-retry.ts](../../../../packages/company-pack/src/host/delegation/subagent-retry.ts#L43-L54) 向 `ctx.subagents.startActivation` 传入了 `{ provider, label, delivery, signal, request: { prompt, parent, agentPreset, maxDepth } }` —— 0.2.2 已将 `request` 内字段全部铺平到顶层。改动小（~20 行 + spec），但不改必挂。
2. **`CreateAgentOptions.parentAgent` 彻底删除**：[tools/drivers/sdk-eval-preset-bridge.mjs](../../../../tools/drivers/sdk-eval-preset-bridge.mjs#L12-L21) 通过 `options.parentAgent !== undefined` 拦截根会话，0.2.2 同时删掉了 `parentAgent` 与 `ownerAgent`，需改用 `ctx.subagents` 或 `session.header.origin !== 'subagent'`。

#### 障碍 4：`SessionProjectionRegistry.register()` 改为异步句柄

- 命中 [packages/company-pack/src/host/delegation/delegation-terminal.ts](../../../../packages/company-pack/src/host/delegation/delegation-terminal.ts#L58-L65) 与 [packages/company-pack/src/host/delegation/company-session-pulse.ts](../../../../packages/company-pack/src/host/delegation/company-session-pulse.ts#L923-L929)（以及 [tests/host/cultivation/fs-record-sandbox.spec.ts](../../../../tests/host/cultivation/fs-record-sandbox.spec.ts#L21) 的旧 `stateOf` mock）。
- 0.2.2 返回 `Promise<ProjectionHandle<S>>`（运行时虽保留 callable thenable 兼容，但直调已弃用且 TS 类型改变），需改为 `async` 注册并 `await`，避免类型漂移与卸载竞态。

#### 障碍 5：行为默认值反转（FS 观察策略、`tool-schedule` 重写）与 5 组 Replay 快照失效

- **`fs-observation-policy` 默认关闭**：`0.2.2` `dsh-base` 将其设为 `disabled: true`（`write`/`edit` 不再强制先读）。若多角色共享工作区仍需要“先读后写防盲覆盖”，需显式在 `cordis.patch.yml` 补 `- id: fs-observation-policy` / `disabled: false`（否则就接受新默认并更新快照与文档）。`tool-fs` 新增 `applyPatch` 默认 `false`，只读 preset（`worker-researcher` / `quality-loop-verifier`）不受破坏。
- **`tool-schedule` 工具名与入参重写**：`schedule_update`/`schedule_delete` 删除，改为 `schedule_create`/`schedule_list`/`schedule_view`/`schedule_edit`（RRULE + 禁子代理调用）。命中 [tests/presets/tool-surface-consistency.spec.ts](../../../../tests/presets/tool-surface-consistency.spec.ts#L47)、[tools/lib/session/tool-usage-audit.mjs](../../../../tools/lib/session/tool-usage-audit.mjs#L30-L31) 与 6 角色 preset 注释。
- **5 组 `snapshots/replay/` 预期全线受影响**：`company-cfo-signoff-surface`、`company-handbook-smoke`、`company-support-isolation`、`company-vp-eng-prd-gate`、`foundation-workspace` 的 `system-prompt.expected.md` 与 `tool-schemas.expected.json` 会因 `fs-observation-policy`、`exit_plan_mode` 默认隐藏、`schedule_*` 重写、`tool-agent-team` 条件化与 `<system-reminder>` 变化而红，升 pin 后必须按 [docs/contracts/release.md](../../../../docs/contracts/release.md) §升 pin 程序 跑 `replay-smoke` 并逐项复核更新。

#### 障碍 6：CI Node 24 切换、`engines.dsh` 窗口与 `sync-dsh.mjs` 事务死锁

1. **Node `>= 24.9.0` 底座同步**：本机已是 `v24.23.0`，但 [package.json](../../../../package.json#L7)、[packages/company-pack/package.json](../../../../packages/company-pack/package.json#L30) 的 `engines.node` 仍写 `^22.19.0 || >=24.0.0`，且 [.github/workflows/ci.yml](../../../../.github/workflows/ci.yml)、[.github/workflows/fresh-clone.yml](../../../../.github/workflows/fresh-clone.yml)、[.github/workflows/drift-eval.yml](../../../../.github/workflows/drift-eval.yml) 中共有 **6 处 `node-version: 22`**，不升则 GitHub CI 必红。
2. **`engines.dsh` 兼容窗口无法双跨 `0.2.1` 与 `0.2.2`**：由于包名与 API 破坏性变化，新版 `dsh-company-pack` 需升 minor 版本（如 `0.12.0`）并同步推进 `engines.dsh`（`>=0.2.2-rc.5 <0.3.0`）及相关 4 处声明（`package.json`、`README.md`、`README.shipped.md`、`install-manual.mjs`）。
3. **`tools/repo/sync-dsh.mjs` 跨破坏性版本“鸡生蛋”死锁**：查阅 [tools/repo/sync-dsh.mjs](../../../../tools/repo/sync-dsh.mjs#L65-L108)，该脚本要求“工作树干净 → 旧 pin 先 `pnpm verify` 绿 → 切 `vendor/dsh` → 立刻跑通 `pnpm install` + `pnpm test` + `release-smoke`”。在 `0.2.1 → 0.2.2` 场景下，不先删 `dsh-experimental-agent-team` 则新 pin `pnpm install` 必败回滚，先删则旧 pin `pnpm verify` 必败——**脚本无法一键直接走通**。正确解法是在独立迁移分支上经人工显式授权分步落位（先切 `vendor/dsh` 指针 → 完成全套适配与 `pnpm verify` / `pnpm test` / `release-smoke` 全绿 → 补齐人审证据 JSON 与四处簿记，以 `DSH_ALLOW_VENDOR_PIN_BUMP=1` 原子提交；或给 `sync-dsh.mjs` 增加人工显式开启的 staging 模式）。

---

### 🟢 三级核对：高危变更中本仓**确认未踩中**的安全区

经全仓 `rg` 与上游 `0.2.2-rc.5` 一手源码比对，以下高危项本仓 **0 命中**，不会构成额外阻碍：

| `0.2.2` 高危破坏项 | 本仓源码实查结果 |
|---|---|
| `system-prompt/assemble` 移除 `tools` | **安全（0 命中）**：全仓未监听 `system-prompt/assemble`；本仓使用的 `tools.view()` / `tools.restrict()` / `tools.guard()` / `ctx.on('tools/pre-execute')` / `systemPrompt.getSectionOrder('TEAM_POLICY' \| 'TOOL_SUBAGENT')` 经核对在 `0.2.2-rc.5` 全部原样保留。 |
| `dsh-tools` 拆包与拒收 `mode`/`maxParallelSubCalls` | **安全（0 命中）**：未配置上述旧键，未引用 `DSH_TOOLS_MODE`、`ToolExecutionPipeline`、`CodeRunFailedError`、`new LlmError`。 |
| `ui-primitives` 删 `useAnchoredPosition` & `Menu.getAnchorRect` | **安全（0 命中）**：`CuratedPresetSeat.tsx` 与 `StrategyPanel.tsx` 均用 `<Menu anchor={...} portal minWidthFromAnchor>`，在 `0.2.2-rc.5` `MenuProps` 中全部保留。 |
| 内置 6 国语言（`ja/es/fr/de/ru/pt`）重复注册冲突 | **安全（0 命中）**：[packages/company-pack/src/client/index.ts](../../../../packages/company-pack/src/client/index.ts#L120) 仅向私有命名空间 `company` 调用 `ctx.locale.register('company', { zh, en })`，不调用 `addLanguage`。 |
| `session/created` 禁写 & `agent/request` 禁改模型 & `session.follow` 冷恢复 | **安全（0 命中）**：全仓未监听 `session/created` / `agent/request`；`session.follow` 仅用于只读跟随事件流。 |
| 特定领域删除包（Exa/Perplexity、`office-to-pdf`、`deepseek-account-platform`、`account-controller`、`ui-deepseek-model-label-1017`、Forge、CUA、Sandbox/Terminal Error） | **安全（0 命中）**。唯一运行期提醒：若开发/日用配了自定义 DeepSeek 模型网关，注意 `0.2.2-rc.4` 的 `web_search` 默认端点不再跟随模型网关，需在验收时确认 `web-search-deepseek.baseURL` 或 `web.searchProvider`。 |
| Client 构建 `tsdown.config.ts` | **基本安全**：[packages/company-pack/tsdown.config.ts](../../../../packages/company-pack/tsdown.config.ts) 仍匹配 `window.__ModuleLoader__.load` 外壳协议；升 pin 时按例复核一遍 `vendor/dsh/packages/client/tsdown.client.ts` 的 `INLINE_SAFE` 与外部模块表即可。 |

---

## 四、架构红利（为什么跨过这道坎很值）

虽然本次升级工作量明显大于过往 `0.2.1-rc.x` 小步升 pin，但收益非常实在：

1. **彻底终结 0.2.1 最大的架构撕裂**：CEO 的命名高管委托（`vp_eng`/`vp_sales`/`vp_cmo`/`coo`/`cfo`）与 Agent Team 共享任务板合二为一——每个队友都是拥有真实职能 preset、真实专属 skills、独立短名的 VP，不再是“靠 `compliance-guards` 和 BUG-555 硬掰身份的迷你 CEO”。
2. **可退役整块历史补丁**：`delegation-control.ts`（479 行，`list_subagents`/`send_to_subagent`）的退役条件直接满足；`delegation-tree.ts` / `cultivation-context-data.ts` 里为 BUG-555 写的 `agentTeam.members` 覆写黑魔法全部退场。
3. **只读工具并发与测试基建**：`0.2.2` 的 `isConcurrencySafe` 让 `read`/`glob`/`grep`/`team_task_list` 等只读工具天然并发，长动议读 KB/drafts 延迟显著下降；`tool-testkit` 补齐插件工具测试基座。

---

## 五、如果决定启动升级：推荐的 4 切片迁移路线（独立分支）

> 以下仅作后续立项参考；**未获用户明确升 pin 指令前，绝不触碰 `vendor/dsh` 指针**（见 [docs/policy.md](../../../../docs/policy.md) §P0 与 [docs/contracts/release.md](../../../../docs/contracts/release.md) §升 pin 程序）。

| 切片 | 目标与核心改动 | 阶段收口门禁 |
|---|---|---|
| **Slice 1 · 底座切齐与编译打通** | 独立分支切 `vendor/dsh` 至目标 `0.2.2` tag → 更新根与 pack `package.json`（去 `experimental-`、`engines.node >=24.9.0`、`engines.dsh`）、CI Node 24、`cordis.patch.yml`（改 `- id:` 替换、删 5 个已拒键、决策 `defaultEnabled` 与 `fs-observation-policy`）、6 preset 删 `/list-agents` 与改 `modelSelection`、修 `subagent-retry.ts` / `sdk-eval-preset-bridge.mjs` / 两处 `sessionProjections.register()` 异步化 | `pnpm install` + `pnpm run setup` + `pnpm typecheck` 绿 |
| **Slice 2 · 委派脊柱合流（Host + Presets + 契约）** | 拍板并落地统一委派模型（CEO 挂 `tool-subagent-control`，用命名 VP 委托 + 共享任务板取代 `spawn_teammate`）；重构 `seat.ts` / `compliance-guards.ts` / `team-seat-guard.ts` / `delegation-contracts.ts` / `company-session-pulse.ts`；评估退役 `delegation-control.ts`；重写 persona / skills / `content/contracts/delegation/`（含 `wait_agent` 不再被任务变更唤醒的显式 `send_message` 规则） | Host 单测 + `preset.entry` + `delegation.entry` 绿 |
| **Slice 3 · Client 数据面、UI 净化与工具卡收口** | `use-company-data.ts` / `presence.ts` / `delegation-tree.ts` / `live-matter-desk.tsx` / `cultivation-context-data.ts` 从 `agentTeam.members` 切到 `subagentCatalog` v3；`TeamToolCard.tsx` 适配 `args.agent`；处理 `surface-purification.ts` `session-id` 静默失效并完成 11 个 `0.2.2 web-app` 新增行的 Layer 0 货架过账 | Client 全量 spec + `client-load.entry` + `ui-scene.entry` 绿 |
| **Slice 4 · 快照、评测、人审证据与全局切换** | 更新 `checks/` 与 `tools/` 诊断/轨迹脚本、重跑并审核 5 组 `snapshots/replay/`、补齐 `notes/archived/process/<date>-pin-review-<tag>.json`（含 `experimental` 复核、货架过账、回放与 `Stress-test & Strip` 四项人审）与四处簿记 → `pnpm verify && pnpm test && pnpm release:verify` 全绿；再升级本机全局 `dsh` 并跑 `channel-matrix-smoke --channel all` | 全门禁 + 真实全局通道冒烟 + 观察窗人工验收 |
