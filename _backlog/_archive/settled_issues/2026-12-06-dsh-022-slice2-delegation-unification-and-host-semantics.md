---
status: 已结
opened: 2026-12-06
closed: 2026-12-06
---

# 推敲：DSH 0.2.2 迁移 Slice 2 — 委派脊柱合流、Host 精准 Team 模式与安全/态势重构

> 立卡：2026-12-06 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — Round-1 (`0452554b`) 发现 3 Blocker（`ROOT_AGENT_NAME='lead'` / 深层斜杠子代理名解析 / `workflow-runs.ts` 旧工具名）全部修复后，Round-2 (`0452554b`) 独立只读盲审 APPROVE（0 Blocker，`vendor/dsh/` 零改动）
>
> **结论/去向**：note — [`notes/implemented/architecture/2026-12-06-dsh-022-slice2-delegation-unification.md`](../../../notes/implemented/architecture/2026-12-06-dsh-022-slice2-delegation-unification.md)

**问题与期望结果：** 在 DSH `0.2.2` 中，Agent Teams 毕业转正并与标准具名 `subagent` 运行时合流：`spawn_teammate` 彻底删除、`ctx.agentTeams.{tryMembership,listMembers,spawnTeammate,sendMessage,interrupt,waitForChange}` 全部移除、`send_message`/`interrupt_agent` 入参由 `target` 改为 `agent`、`wait_agent` 不再被任务板变更唤醒也不再拉起空闲成员、`tool-subagent` 回执由 `subagentId` 改为 `<name>`、`tool-schedule` 全面重写，同时 `tool-agent-team` 挂到全局层（会向 CEO 下的 `worker-researcher`/`quality-loop-*` 泄漏任务板工具）、`skill-office` 通过独立 `dsh-office` 提供方绕过 `includeDefaultRoots: false` 泄漏 4 条不可用 Python 技能。期望按已定案的 Owner 长远架构决策（D1 / D2-Host / D4 / D5），一次完成统一具名委派脊柱、三层安全/隔离防线、`companySessionPulse` 静默失配根治、`delegation-control.ts` 退役、团队 Skill 与轨迹判官同步，通过 `preset.entry` 与 `delegation.entry` 真挂载验收。
**当前情况：** 已于 2026-12-06 全部实施落地并通过两轮独立只读盲审（Round-2 `0452554b` APPROVE 0 Blocker），`vendor/dsh/` 工作树保持 0 字节改动；5 路 `pnpm typecheck` 0 错、`pnpm lint` 0 错、`pnpm dup` 0 克隆、`pnpm test` 330/330 文件全绿、`pnpm test:checks` 19/19 全绿、`preset.entry.mjs` 11/11 预设真挂载全绿（含 D2-Host `session/list` 校验）、`pnpm verify` 71/72（仅预期暂缓 `vendor-pin`）。
**未决问题：** 无。
**下一步：** 已归档收口，转入 Slice 3。

---

## 范围与排除项

### 纳入本卡（Slice 2 · 委派脊柱合流、Host 安全/态势重构与 Skill 升级）

1. **CEO / 职能 Preset 委派与 `cordis.patch.yml` 策略收口（D1 · D4 · D5）**：
   - `presets/ceo/agent.cordis.yml`：补挂 `@deepseek-ai/dsh-tool-subagent-control`（显式 `config: { interrupt: true }`，赋予 CEO 中断失控直属子代理权限；注意 `interrupt` 由引擎硬锁为仅限祖先→后代）；5 个职能 VP preset（`vp-eng`/`vp-sales`/`cmo`/`coo`/`cfo`）的 `tool-subagent-control` 显式配置 `config: { interrupt: false }`（对齐上游 `standard`，防止隐式吃默认值漂移）；
   - `packages/company-pack/cordis.patch.yml`：显式加 `- id: fs-observation-policy` / `disabled: false`（D4，保护无 Shell/无 Git 的 6 高管共享盘防并发盲覆写，6 角色 `tool-fs` 保持默认 `applyPatch: false`）；显式加 `- id: skill-office` / `disabled: true`（D5，彻底堵住 `dsh-office` 绕过 `includeDefaultRoots: false` 向 8 个公司 preset 泄漏 4 条 Python Office 技能）；
   - 6 角色 preset 的 `preset-clock` 注释与测试面同步 `tool-schedule` 0.2.2 四工具（`schedule_create`/`schedule_list`/`schedule_view`/`schedule_edit` + RRULE + 禁子代理调用）。
2. **Host 精准 Team 模式、全局泄漏阻断与守卫重构（D2-Host · D1）**：
   - 新增 6 高管精准 Team 启停挂钩：在 `agent/created` 中仅对 `source === 'startup' && origin !== 'subagent' && isRoleId(preset)` 且当前 `agentTeam` 投影 `enabled === undefined` 时调用 `await ctx.agentTeams.setEnabled(agent, true, signal)`（持久落 `team/mode` 事件，不重复写日志）；
   - **封堵 `tool-agent-team` 全局层向 support preset 泄漏**：因为 `isEnabled(agent)` 查 `rootOf(agent)`，CEO 派出的 `worker-researcher`/`quality-loop-verifier`/`quality-loop-producer`/`worker` 均会继承 `team_task_*`——利用 `0.2.2` `tool-agent-team` 移至全局层的红利，对 support preset 调用 `ctx.tools.restrict({ deny: ['team_task_create', 'team_task_list', 'team_task_get', 'team_task_update'] })` 在工具表层硬隐藏，并保留缩窄版 [team-seat-guard.ts](../../../packages/company-pack/src/host/delegation/team-seat-guard.ts)（仅守 4 个 `team_task_*` 工具）作纵深兜底；
   - [seat.ts](../../../packages/company-pack/src/host/delegation/seat.ts)：用 `ctx.subagents.rootOf(agent)` + `ctx.agentTeams.isEnabled(agent)` 取代已删 `tryMembership`；`TEAM_SURFACE_TOOLS` 精确收窄为 4 个 `team_task_*` 工具；
   - [compliance-guards.ts](../../../packages/company-pack/src/host/delegation/compliance-guards.ts)：移除已删 `tryMembership`（命名 VP 已有真实职能 preset；如须兼容 `subagent_fork` 用 `ctx.subagents.namesOf(agent)`）；将 `.dsh-company/kb/org.md` 编制守卫从已删 `spawn_teammate` 迁到 CEO 的 5 个命名 VP 工具（`vp_eng`/`vp_sales`/`vp_cmo`/`coo`/`cfo`），VP-Eng 禁派公司职能守卫迁到 `subagent`/`subagent_fork` 的 `name` 参数，零丢防线；
   - [delegation-contracts.ts](../../../packages/company-pack/src/host/prompt/delegation-contracts.ts)：改为动态 `text: ({ agent, scope, toolSet }) => ...` 回调（消除 `agent/created` 监听顺序竞态，匹配上游 `tool-agent-team` 写法），并退役过时的 `team-spawn` 通道（`content/contracts/delegation/team-spawn.md`）。
3. **根治 `companySessionPulse` 静默失配与 `CONTENT_REFUSED` 核验**：
   - [company-session-pulse.ts](../../../packages/company-pack/src/host/delegation/company-session-pulse.ts) 与 [session-events.ts](../../../packages/company-pack/src/lib/presence/session-events.ts)：`subagent/catalog` v3 先于 `tool/result` 落盘，在投影状态缓存 `name → childId` 映射，把 `tool/result` 的 `started subagent <name>` 解析回真实 `childId`（SessionId），根治 `activeDelegations` 与席位 `'running'` 永不归零的严重 Bug；同步 `subagentSettledIsFailure` 优先读 `source.stopReason`（兼容旧 `source.outcome`），`parseSeatMode` 补 `'external'`；
   - 核验 [delegation-terminal.ts](../../../packages/company-pack/src/host/delegation/delegation-terminal.ts) 与 [subagent-retry.ts](../../../packages/company-pack/src/host/delegation/subagent-retry.ts) 对 `0.2.2-rc.3` 流式拒答 `CONTENT_REFUSED` 归类为不可重试 `refusal`。
4. **整体退役 `delegation-control.ts` 与关联清理（D1）**：
   - 删除已退役的 `delegation-control.ts` 与 `delegation-control.spec.ts`；清理 `packages/company-pack/src/index.ts:68`、`packages/company-pack/src/host/logging/host-observability.ts`（L85/L95）、`packages/company-pack/src/host/README.md`、`tests/host/index/inject-reentrancy.spec.ts`、`tests/host/logging/host-observability*.spec.ts`、`checks/lib/coverage-baseline.json`、`checks/lib/static-audit-baselines.json`、`tests/README.md`；
   - 改写 `tests/contract/session-persistence-terminal.spec.ts` 为直接验证 `sessionPersistence.open(id, 'read')` + `delegation-terminal.ts`（不依赖已删模块）；
   - 交付同 diff 取代并收口 3 篇 `Owns: delegation-control.ts` 旧 Note（`2026-11-08-delegation-contract-repair.md`、`2026-11-09-subagent-identity-observable.md`、`2026-11-10-capability-surface-enforcement.md`），写明原生 `list_agents` + `companyDelegationTerminal` + `subagentCatalog` v3 的承接关系。
5. **团队 Skill、Persona、契约文案与轨迹判官同步**：
   - 更新 `presets/ceo/agent.cordis.yml`、`presets/vp-eng/agent.cordis.yml`、`presets/ceo/skills/assembling-the-team/SKILL.md`、`presets/ceo/skills/chairing-staff-meeting/SKILL.md`、`presets/vp-eng/skills/eng-teaming/SKILL.md`、`presets/vp-eng/skills/eng-workflow/SKILL.md`、`content/generic/collaboration.md`、`content/contracts/delegation/team.md`、`content/contracts/delegation/spawn.md`；
   - 清除 `spawn_teammate`/`target`/`agent_id`/`list_agents(scope)`/`noProgress`/`owner: "unowned"`/`send_to_subagent`，明文写入两条 `0.2.2` 铁律：① **同根会话命名纪律**——同动议续聊走 `send_message({ agent })`，同会话开启新独立动议先查 `list_agents()` 并用 `<role>-<short-slug>`（如 `vp-eng-q3`，≤32 字符，防 `DUPLICATE_AGENT_NAME` 硬抛错）；② **`wait_agent` 唤醒纪律**——建/改/解阻塞任务后必须显式 `send_message({ agent, message })`；
   - 同步更新 [motion-trajectory-oracle.mjs](../../../tools/lib/session/motion-trajectory-oracle.mjs)（修复 L485–506 `two-artifact-shortcut` 规则避免误杀 0.2.2 合法命名 VP + 任务板动议）、[surface-matrix.mjs](../../../checks/lib/surface-matrix.mjs)、[delegation.entry.mjs](../../../checks/lanes/delegation.entry.mjs)、[delegation-model.mjs](../../../tools/lib/company/delegation-model.mjs)、[quality-loop.mjs](../../../tools/lib/company/quality-loop.mjs)、`tests/host/**`、`tests/presets/**`、`tests/session/**` 与 `docs/contracts/delegation.md`、`docs/contracts/presets.md`。

### 明确排除项

- **严禁改动 `vendor/dsh/` 任何字节**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
- 不改 Client 数据面 `agentTeam.members → subagentCatalog` v3 改造、`TeamToolCard` 与 `ui-agent-team`/`surface-purification`（归 Slice 3）；
- 不重录 5 组 `snapshots/replay/`、不写 `pin-review` JSON 与发版簿记（归 Slice 4）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同：[delegation.md](../../../docs/contracts/delegation.md)、[presets.md](../../../docs/contracts/presets.md)、[host-and-lib.md](../../../docs/contracts/host-and-lib.md)；
  - `pnpm notes:for packages/company-pack/src/host/delegation/delegation-control.ts` 命中的 3 篇 `Owns` Note 与 `seat.ts` 主 owner（`2026-11-11-seat-matrix-team-collaboration.md`）须在本卡交付同 diff 完成取代/演进收口；
  - `notes/rejected/` 全目录（5 篇）：已核对 `2026-11-09-worker-workflow-profile.md`，无冲突；
  - 实证依据：[V3 定稿迁移计划](../../research/dsh-0-2-2-upgrade-assessment/2026-12-06-migration-plan-v2.md)（含全部 `vendor/dsh` 源码行号）。

---

## 方案与取舍

- **统一具名 Subagent 树（D1）+ `DUPLICATE_AGENT_NAME` 显式治理**：避免继续维护“迷你 CEO”与 479 行过渡补丁；同时通过 `<role>-<short-slug>` 与 `send_message` 分流，彻底避免长 CEO 会话里第二场动议撞名崩溃。
- **Host 精准开 Team + 全局层 `tools.restrict` 硬隔离（D2-Host）**：既防止 `standard`/独立 support 会话误开 Team，又彻底封堵 CEO 派出的 `worker-researcher`/`quality-loop-*` 透过 `rootOf()` 看到 4 个 `team_task_*` 工具。
- **显式禁 `skill-office` + 显式开 `fs-observation-policy`（D4 · D5）**：杜绝无 Shell 角色收到 Python Office 幻觉技能，同时保护多高管共享公司盘防盲覆写。

---

## 事实与读者

- **事实（新增/修改）**：6 高管精准 Team 启用、support `tools.restrict` 隔离、统一命名 VP + 共享任务板契约、`companySessionPulse` `name→childId` 解析、`compliance-guards` 命名 VP 编制守卫、`delegation-control.ts` 退役、`skill-office` 禁用与 `fs-observation-policy` 启用、`motion-trajectory-oracle` 新判官口径。
- **唯一入口**：`packages/company-pack/src/host/delegation/seat.ts`、`packages/company-pack/src/host/delegation/company-session-pulse.ts`、`packages/company-pack/presets/ceo/agent.cordis.yml`、`docs/contracts/delegation.md`。
- **读载体 / 写载体**：DSH 运行时读取 preset YAML 与动态 `company:delegation-*` section；模型读写共享任务板与 `send_message({ agent })`；`companySessionPulse` 只读折叠 `subagent/catalog` v3 与 `subagent-settled`。
- **环境坏法**：① 同会话重用已有名字抛 `DUPLICATE_AGENT_NAME`；② `setEnabled` 必须放 `agent/created` 且先判 `enabled === undefined` 才不写重复事件；③ 删 `delegation-control.ts` 须同步清 `carrier-registry`（已核实未登记）、`static-audit-baselines.json`、`coverage-baseline.json` 与 3 篇旧 Note，否则门禁红。

---

## 抽象度

- **换公司要改吗？** → 不会（按角色能力表、`isRoleId` 与 `org.md` 活读驱动）。
- **换产品类型要改吗？** → 不会（产品类型路由留在 `content/product-types/`）。
- **换做法要改吗？** → 不会（领域做法留在角色 skills 与方法层）。
- **只有机制本身变才改吗？** → 是（仅随 DSH `subagent`/`agent-team` 协议演进变化）。
- **第二消费者**：任何基于 DSH `0.2.2` 的多角色专家团队插件都复用同一套“命名 preset subagent + 根会话精准 `team/mode` + support `tools.restrict` + `name→childId` 态势映射”模式。
- **搬家成本**：中（集中于 `src/host/delegation/`、`src/host/prompt/`、`presets/*/skills/` 与 `content/contracts/delegation/`）。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm typecheck && pnpm test` | 全量 0 错、0 failed；含 `companySessionPulse` 的 `started subagent <name>` → `subagent-settled(senderSessionId)` 归零正负例、`DUPLICATE_AGENT_NAME` 契约断言、`motion-trajectory-oracle` 命名 VP + 任务板通过正例；`rg -n "spawn_teammate\|tryMembership\|listMembers" packages/company-pack/src packages/company-pack/presets packages/company-pack/content` 仅剩历史旧日志只读回放兼容分支 | `activeDelegations` 滞留 > 0、`two-artifact-shortcut` 误杀、或活跃路径残留 `spawn_teammate`/`tryMembership` 即红 |
| `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs` | 11 个 preset 零 broken、8 个带 `tool-skill` preset 零 `office*` 技能泄漏、`ceo` 可见 `send_message`/`list_agents`/`wait_agent`/`interrupt_agent`/`team_task_*`、5 VP 可见 `send_message`/`list_agents`/`wait_agent`（无 `interrupt_agent`） | 未禁 `skill-office` 出现 `office-docx` 或 `ceo` 缺 `tool-subagent-control` 即红 |
| `source tools/dev/env.sh && node checks/lanes/delegation.entry.mjs` | 6 高管根会话自动开启 `team/mode`、support/`standard` 根会话 `team/mode` 保持关闭、CEO 下 `worker-researcher` 工具表零 `team_task_*`、命名 VP child 可读写根任务板并按 `agent` 名跨兄弟互发消息、缺席 `org.md` 的命名 VP 工具调用被 `compliance-guards` 拦截 | support 看到 `team_task_*`、或命名 VP 编制守卫失效即红 |
| `pnpm verify` | 71/72 全绿（仅剩 `vendor-pin` 待 Slice 4），含 `notes-format` / `notes-supersession` / `company-root-carriers` / `presets` / `preset-required-config` / `preset-row-deps` | 退役 `delegation-control.ts` 漏清基线或 3 篇旧 Note 时门禁红 |

---

## 落地证据

- **红→绿测试资产前置**：
  - `company-session-pulse.spec.ts` 新增 `subagent/catalog` v3（含深层斜杠路径 `vp-eng/worker-a`）与 `CONTENT_REFUSED` 拒答用例先红后绿（17/17 PASS）；
  - 新建 `tests/host/delegation/company-team-mode.spec.ts` 覆盖 6 高管根会话精准 `setEnabled(agent, true)`、非公司/support/subagent 跳过、已显式 `team/mode { enabled: false }` 不覆盖（host-only 非 wire 投影）；
  - 升级 `tool-surface-consistency.spec.ts` 封禁已退役 0.2.1 工具名（`spawn_teammate`/`send_to_subagent`/`list_subagents`/`schedule_update`/`schedule_delete`）并强制 5 VP `tool-subagent-control` 显式 `interrupt: false`。
- **全量验证**：
  - `node tools/dev/build-client.mjs` PASS；
  - `pnpm typecheck`（5/5 = 0 errors）、`pnpm lint`（0 errors，`company-static-audit` 0 violations）、`pnpm dup`（0 clones）；
  - `pnpm test`（330/330 文件全绿）、`pnpm test:checks`（19/19 PASS）；
  - `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs`（11/11 预设 0 broken、6 高管 0 `office*` 泄漏、6 高管 `session/list` `agentTeam.enabled === true` vs 5 support `enabled !== true`、57 client 模块 0 缺失）；
  - `pnpm notes:audit --strict`（0 hard findings，3 篇 `delegation-control.ts` 旧 Note 归档并 `notes-seal` 封存）；
  - `pnpm verify`（71/72 PASS，仅预期暂缓 `vendor-pin`）；`git -C vendor/dsh status --porcelain` 空（0 字节改动）。
- **独立盲审**：Policy §P5 无历史上下文独立只读子代理两轮盲审（`0452554b`）——Round-1 发现 3 Blocker（`'root'` → `'lead'` / 深层斜杠路径解析 / `workflow-runs.ts` 旧工具名）全部修复后，Round-2 **APPROVE（0 Blocker）**。
- **毕业去向**：[notes/implemented/architecture/2026-12-06-dsh-022-slice2-delegation-unification.md](../../../notes/implemented/architecture/2026-12-06-dsh-022-slice2-delegation-unification.md)（取代 3 篇已归档 `delegation-control.ts` 旧 Note）。

---

## 关闭条件

Slice 1 已结、本卡全部验收标准绿灯、更新 `docs/contracts/delegation.md` / `docs/contracts/presets.md` 与 3 篇旧 Note 取代链、经 Policy §P5 无历史上下文独立只读子代理盲审 0 Blocker 并落 `notes/implemented/architecture/` Note 后归档。
