# delegation · 汇报线合同（统一具名委派 + 共享任务板）

> **读法**：改 CEO 派活或排查委派行为时读；路线 = 统一通道 → 命名/唤醒纪律 → 能力边界。
> 机制依据 = [architecture](../../notes/implemented/architecture/2026-11-10-architecture-rationale.md) · [roles-isolation](../../notes/implemented/architecture/2026-11-10-roles-isolation-rationale.md) · [delegation-model](../../notes/implemented/architecture/2026-11-09-presets-delegation-model.md) ·
> [surface-single-source](../../notes/implemented/architecture/2026-11-09-delegation-surface-single-source.md) · [dsh-022-delegation-unification](../../notes/implemented/architecture/2026-12-06-dsh-022-slice2-delegation-unification.md) ·
> [coo-cfo-delegation](../../notes/implemented/feature/2026-11-10-coo-cfo-delegation.md) · [taskbook](../../notes/implemented/feature/2026-11-10-team-role-packet-taskbook.md) ·
> [seat-single-source](../../notes/implemented/architecture/2026-11-11-capability-seat-single-source.md) · [contract-truth](../../notes/implemented/architecture/2026-11-11-delegation-contract-truth.md) ·
> [policy-scoped](../../notes/implemented/architecture/2026-11-11-delegation-policy-capability-scoped.md) · [seat-matrix](../../notes/implemented/architecture/2026-11-11-seat-matrix-team-collaboration.md) · [spawn-depth](../../notes/implemented/architecture/2026-11-11-seat-spawn-depth.md) ·
> [r4-w0](../../notes/implemented/architecture/2026-12-29-r4-enforcing-host-tools-layer1-and-eval-isolation.md)；
> **否决** = [不发布 worker-workflow](../../notes/rejected/feature/2026-11-09-worker-workflow-profile.md)。

## 0. 一句话

Agent Teams 与标准具名 `subagent` 运行时合流，CEO 与 5 个职能 VP 走**单一统一脊柱**：

- **拉人统一走命名委托工具**：`vp_eng`/`vp_sales`/`vp_cmo`/`coo`/`cfo`（加调研手 `subagent_research`）；挂载真实职能 preset、skills 与工具面并继承根共享任务板（`team_task_*`）。
- **协作走原生控制面**：`send_message`/`list_agents`/`wait_agent`（CEO 另开 `interrupt_agent`，5 VP `interrupt: false`）。单稿直调单 VP；多职能或 ≥2 产物先建任务板 DAG（`team_task_create` + `set_dependencies`）。

## 1. 命名委托工具

| 工具 | 汇报对象 | 关键 config（**深度值见 preset 行，本表不复制**） |
|---|---|---|
| `vp_eng` | VP-Eng（研发） | `provider: !!js` · `agentPreset: vp-eng` |
| `vp_sales` | VP-Sales（销售） | `provider: !!js` · `agentPreset: vp-sales` |
| `subagent_research` | 只读调研执行手（一次性调研） | `provider: spawn` · `agentPreset: worker-researcher` |
| `vp_cmo` | CMO（CEO/VP-Eng 各一行） | `provider: !!js` · `agentPreset: cmo` |
| `coo` | COO（运营与交付） | `provider: !!js` · `agentPreset: coo` |
| `cfo` | CFO（财务与合规） | `provider: !!js` · `agentPreset: cfo` |
| `quality_loop_produce` | 产出者（质量环"做"的一侧；**只在 vp-eng preset**） | `provider: spawn` · `agentPreset: quality-loop-producer` |
| `quality_loop_verify` | 验证者（质量环"验"的一侧，只读手；**只在 vp-eng preset**） | `provider: spawn` · `agentPreset: quality-loop-verifier` |

> 六席位 `provider: !!js` = [companySeats](../../notes/implemented/architecture/2026-12-18-company-seats-routing.md) 路由：旧单机 spawn、remote company-node。

- **activation 与命名语义**：调用即返回 `started subagent <name>`（`{ kind: 'activation', name }`），终稿由完成通知送达父会话（`source.kind='subagent-settled'`, `source.stopReason`）；`subagent/catalog` v3 持久化 `name → childId` 映射，`companySessionPulse`（v6）据此把激活与终态对账归零。
- **两条硬纪律**：
  1. **同根会话永久唯一命名**：复用已有子代理名会抛 `DUPLICATE_AGENT_NAME`。同动议续聊/改稿走 `send_message({ agent: '<name>', message })`；同 CEO 会话开新独立动议前先查 `list_agents()` 并传 `<role>-<short-slug>`（如 `vp-eng-q3`，≤32 小写字符）。
  2. **`wait_agent` 唤醒纪律**：任务板变更永不唤醒 `wait_agent` 或空闲成员；建/改/解阻塞任务后必须显式 `send_message({ agent, message })`。
- **编制与红线守卫**：`compliance-guards.ts` 结构化解析 `.dsh-company/kb/org.md`（识别 `Count=0`/空缺/单人 CEO）拦截 CEO 调用未入编的命名 VP 工具（编制取自盘根，盘外回退 boot 盘，无编制 fail-closed）。
- **写路径判据**：一次 `write`/`edit` 全部候选键（`file_path`/`path`/`filePath`）逐条判定，任一命中 final 独占/代笔/MRD 先行即拒；代笔含 `ceo.md`/`cmo.md`/`<role>-review.md`。
  依据 = [守卫覆盖](../../notes/implemented/architecture/2026-12-14-compliance-guard-tool-call-coverage.md) · [哈希与守卫下沉](../../notes/implemented/architecture/2026-12-26-agent-content-hash-binding-and-guard-sinking.md)。
- **冒名与质量环**：全角色禁以公司职能名命名通用子代理（`vp-eng` 留自指分叉例外）；`wait_agent` 限 ≤180s；`quality_loop_*` 须声明 `method:` 且先产后验（[presets.md](./presets.md)）。
- **深度**：`maxDepth` = child 绝对 depth 上限（各行值唯一源 = `presets/<role>/agent.cordis.yml`）。

## 2. 精准 Team 模式与三层隔离（D2-Host）

`agent-team` 保持 `defaultEnabled: false`，避免污染 `standard` 与独立 support 会话：

1. **6 高管根会话精准开启**：Host `registerCompanyTeamMode`（`company-team-mode.ts`）在 `agent/created`（`source === 'startup'`、非 `subagent` 根会话、`isRoleId(preset)` 且尚未有显式 `team/mode` 记录）调用 `ctx.agentTeams.setEnabled(agent, true, signal)`；子代理树经 `ctx.subagents.rootOf(agent)` 自动继承共享任务板。
2. **support 全局层硬隔离**：因 `tool-agent-team` 挂全局层且按 `rootOf(agent)` 放行，CEO 派出的 `worker-researcher` / `quality-loop-*` / `worker` 由 `tool-diet.ts`（`ctx.tools.restrict({ deny: ['team_task_*'] })`）在工具表层硬隐藏，并由 `team-seat-guard.ts`（`tools.guard`）与动态 `company:delegation-seat` 纠正段纵深兜底。
3. **动态能力合同注入**：`delegation-contracts.ts` 使用动态 `text: ({ agent, scope, toolSet }) => ...` 回调，在 prompt 装配时读取真实 `delegationSeatOf`（`agentTeams.isEnabled` + `subagents.rootOf`）与 `toolSet`，零监听序竞态；原 `team-spawn` 通道已随 `spawn_teammate` 退役。

## 3. 能力边界（诚实记账）

1. **统一原生控制面**：`delegation-control.ts`（`list_subagents` / `send_to_subagent`）已退役；CEO（`interrupt: true`）与 5 VP（`interrupt: false`）共用原生 `@deepseek-ai/dsh-tool-subagent-control`（`send_message` / `list_agents` / `wait_agent`），按 `agent` 名称在整棵 subagent 树内寻址（含跨兄弟互发与冷恢复）。
2. **多角色与并行**：职能角色用 `subagent_fork`（续跑自身分叉）+ 命名委托；`workflow` 为 vp-eng 同身份并行扇出；CEO 编排归命名 VP + 共享任务板。同轮可并行发起多个 activation。
3. **同步重试与 `CONTENT_REFUSED`**：`subagent_retry`（同步、最多 2 attempts，响应父轮取消见 [blocking-cancellation](../../notes/implemented/architecture/2026-11-10-blocking-tool-cancellation.md)，仅装在含通用 `subagent` 的职能角色）与 `companyDelegationTerminal`（v3）均把 `CONTENT_REFUSED` 归类为不可重试 `refusal`。
4. **多层委派**：generic child 需要再派子层时 `agent_preset` 选 `worker-orchestrator`（仅带 leaf，fan-out 预算由父代理 brief 决定）。

## 4. UI：委派工具卡

- 槽 `tool.call.toolview`（keyed），key = `vp_eng` / `vp_sales` / `vp_cmo` / `coo` / `cfo`（五条；共享常量
  `DELEGATION_TOOL_KEYS`）；渲染“给职能的 brief 卡”（任务进、稿子出），状态 running/ok/error/stopped
  只从 call/result 切片推导（可回放）。
- ⚠ **key 必须与 preset 的 `toolName` 逐字一致**：keyed key 域开放，拼错**不报错**、只是永不渲染；两边由共享常量
  `src/client/wiring/delegation-keys.ts` 钉住，`pnpm test` 的 client-face 守卫比对 `toolName`。
- 卡片只依赖 `slots` 服务（不读团队状态），单独 `ctx.inject(['slots'], …)` 注册——不被 team remote 的缺席拖住。

验证分层与命令 = [tests/README](../../tests/README.md)；本文件不复述。
