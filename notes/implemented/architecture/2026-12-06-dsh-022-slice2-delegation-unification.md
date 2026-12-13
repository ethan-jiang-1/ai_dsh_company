# Agent Note: DSH 0.2.2 Slice 2 —— 统一具名委派脊柱、Host 精准 Team 模式与安全/态势重构

Status: implemented

> Owns: packages/company-pack/src/host/delegation/company-team-mode.ts
> Pin: tests/host/delegation/company-team-mode.spec.ts
> Supersedes: notes/archived/architecture/2026-11-10-capability-surface-enforcement.md

## 问题

DSH `0.2.2` 将 Agent Teams 毕业转正并与标准具名 `subagent` 运行时合流，带来五项必须由 Host/Preset 承接的结构性变化：

1. `spawn_teammate` 与 `ctx.agentTeams.{tryMembership,listMembers,spawnTeammate,sendMessage,interrupt,waitForChange}` 彻底移除，旧 `delegation-control.ts`（`list_subagents` / `send_to_subagent`）与 `team-spawn.md` 失去存在前提；
2. `agent-team` 默认 `defaultEnabled: false` 且 `tool-agent-team` 移至全局层按 `rootOf(agent)` 放行，既需要为 6 高管根会话精准开启，又必须防止 CEO 派出的 support 子代理继承 4 个 `team_task_*` 工具；
3. `tool-subagent` 回执由 UUID 改为 `started subagent <name>`、`subagent-settled` 改传 `stopReason`，直接导致 `companySessionPulse` 的 `activeDelegations` 与运行态席位永不归零；
4. 同根会话重用子代理名抛 `DUPLICATE_AGENT_NAME`，且任务板变更不再唤醒 `wait_agent` 或空闲成员；
5. `skill-office` 经独立 `dsh-office` 提供方绕过 `includeDefaultRoots: false` 向无 Shell 公司预设泄漏 4 条 Python Office 技能，`fs-observation-policy` 在 base 默认关闭。

## 决定

1. **统一具名委派脊柱 + 退役 `delegation-control.ts`（D1）**：CEO 与 5 VP 全部走命名职能工具（`vp_eng`/`vp_sales`/`vp_cmo`/`coo`/`cfo`）+ 共享任务板（`team_task_*`）+ 原生 `@deepseek-ai/dsh-tool-subagent-control`（CEO 显式 `interrupt: true`；5 VP 显式 `interrupt: false`）。彻底删除 `delegation-control.ts` 与 `team-spawn.md`，归档并取代 3 篇 `Owns: delegation-control.ts` 旧 Note（`2026-11-08-delegation-contract-repair.md`、`2026-11-09-subagent-identity-observable.md`、`2026-11-10-capability-surface-enforcement.md`）。在 persona、团队 skills 与委派合同中固化 `<role>-<short-slug>` 唯一命名与 `send_message` 显式唤醒纪律。
2. **Host 精准 Team 模式 + support 双层硬隔离（D2-Host）**：新增 `company-team-mode.ts`（`registerCompanyTeamMode`），利用 host-only 投影 `companyTeamModeSelection` 判断未显式选择后，仅为 6 高管根会话在 `source === 'startup'` 自动调用 `ctx.agentTeams.setEnabled(agent, true, signal)`；在 `tool-diet.ts` 的 `SUPPORT_DENY` 补齐 4 个 `team_task_*` 工具做表层硬隐藏，保留缩窄版 `team-seat-guard.ts` 作纵深兜底；`seat.ts` 改读 `agentTeams.isEnabled` + `subagents.rootOf`；`delegation-contracts.ts` 改为动态 `text: ({ agent, scope, toolSet }) => ...` 回调；`compliance-guards.ts` 将 `.dsh-company/kb/org.md` 编制守卫迁至 CEO 5 个命名 VP 工具；通用 `subagent`/`subagent_fork` 的公司职能名禁令其后扩至全部公司与 support 角色（`BUG-674`，现行口径见 [delegation.md](../../../docs/contracts/delegation.md)）。
3. **根治 `companySessionPulse` 失配与 `CONTENT_REFUSED` 保护**：`companySessionPulse`（`stateVersion: 6`）维护有界 `catalogNames`（`name → childId`）把 `started subagent <name>` 归位为真实 SessionId，优先读 `source.stopReason` 并支持 `mode: 'external'`；`delegation-terminal.ts`（`stateVersion: 3`）与 `subagent-retry.ts` 将 `CONTENT_REFUSED` 归类为不可重试 `refusal`。
4. **策略收口（D4 · D5）与轨迹判官同步**：`cordis.patch.yml` 显式设 `fs-observation-policy: disabled: false` 与 `skill-office: disabled: true`；同步 `motion-trajectory-oracle.mjs`（放行命名 VP + 任务板多职能动议）、`surface-matrix.mjs`、`delegation-model.mjs`、`delegation.entry.mjs` 与 `preset.entry.mjs`。

## 备选方案

- **将 `agent-team` 设为 `defaultEnabled: true`**：被拒——会污染 `standard` 与独立 support 会话，破坏非公司会话零侵入边界（BUG-470）。
- **保留 `delegation-control.ts`（`list_subagents` / `send_to_subagent`）作为兼容层**：被拒——在 `0.2.2` 原生统一控制面就位后形成平行工具面，增加模型选路噪声与维护债务。
- **保留 `skill-office` 默认挂载**：被拒——其 `dsh-office` 提供方绕过 `includeDefaultRoots: false`，向无 Shell 角色暴露不可用的 Python Office 技能。

## 后果

- **买到**：单通道具名委派（VP 同时拥有真实职能 preset 与共享任务板）、零 `office*` 技能泄漏、零 support `team_task_*` 泄漏、态势投影准确归零、共享公司盘防并发盲覆写，以及净删除 479 行过渡代码。
- **付出**：模型在同 CEO 长会话开启第二场独立动议时必须遵守 `<role>-<short-slug>` 命名纪律以防 `DUPLICATE_AGENT_NAME`，且任务板变更后必须显式 `send_message`；已通过 persona/skill 文本、轨迹判官与真挂载测试锁紧。

## 验证

- 单元测试与红→绿回归：`tests/host/delegation/company-session-pulse.spec.ts`、`tests/host/delegation/company-team-mode.spec.ts`、`tests/host/delegation/compliance-guards.spec.ts`、`tests/host/delegation/seat.spec.ts`、`tests/host/delegation/subagent-retry.spec.ts`、`tests/host/delegation/delegation-terminal.spec.ts`、`tests/host/prompt/delegation-contracts.spec.ts`、`tests/contract/session-persistence-terminal.spec.ts`、`tests/presets/tool-surface-consistency.spec.ts`、`tests/session/motion-trajectory-oracle.spec.ts`；
- 真挂载验证：`checks/lanes/preset.entry.ts`（11 preset 零 broken、8 技能 preset 零 `office*` 泄漏、6 高管自动开 Team vs 5 support 关闭）与 `pnpm typecheck && pnpm test && pnpm verify`。
