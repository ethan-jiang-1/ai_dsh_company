---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-808：`duty-*` 会话经 Web UI 恢复时丢失 `dutyPreExecuteDecision`，绕过值班工具白名单

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
`duty-<hash>-g1` 作为普通根会话挂载在 `duty-workspace` 并暴露于 Web UI 侧栏。宿主重启后（或内存 Agent 被回收），若用户先在 Web UI 打开或回复该 `duty-*` 会话，`ApiSessionAgentController` 会绕过 `duty-agent.ts` 的私有 `createSetup()` 直接以完整角色 preset 恢复它；此后新到达的远端同行 consult 命中 `services.agents.get(input.id) !== undefined`，直接返回这个**零 `dutyPreExecuteDecision`** 的活体 Agent。远端 prompt 随即获得该角色全量工具面（`write`/`edit`/`web_fetch`/`subagent`/`vp_*`/`schedule_create`/`present`/`cultivation_propose`/`team_task_*` 及 CEO 的 `browser_*`），甚至可派生非 `duty-` 前缀子代理读取 owner 的 `methods/`、`attachments/`、`wiki`，并通过 `hub-docs` 把伪造的 `final.md`/`signoffs/*.md` 同步至全公司。

## 运行面
`host`（`duty-agent.ts`、`duty-tool-guard.ts` 与 `vendor/dsh` `api/session-controller` 恢复路径）。

## 复现
静态核对（源码实证，未在本轮动态起 Web UI 进程复跑）：
```sh
rg -n "existing !== undefined|function createSetup|dutyPreExecuteDecision" packages/company-pack/src/host/company-node/duty-agent.ts
rg -n "if \(exec\.name !== ASK_USER_QUESTION\)" packages/company-pack/src/host/delegation/duty-tool-guard.ts
rg -n "agents\.resume\(" vendor/dsh/packages/api/session-controller/src/agent.ts
```
触发序列：
1. 远端 consult 创建 `duty-<hash>-g1` 并挂到 `duty-workspace`（`duty-agent.ts:127-139`）；
2. 重启后用户从 Web UI 打开 `duty-<hash>-g1` → `ApiSessionAgentController`（`vendor/dsh/packages/api/session-controller/src/agent.ts:273-320`）只跑 `presets.mount`，不装 `dutyPreExecuteDecision`；
3. 下一次远端 consult 命中 `duty-agent.ts:104-110` 提前返回 `wrapAgent(existing)`，未补装护栏；
4. Host 级 `duty-tool-guard.ts:29-44` 只校验 `exec.name === 'ask_user_question'`，不拦其余工具。

## 根因与证据
- `packages/company-pack/src/host/company-node/duty-agent.ts:104-110, 173-182`：值班拦截器 `dutyPreExecuteDecision` 仅挂在私有 `createSetup()` 内，且复用已存在 live agent 时不检查/补装。
- `packages/company-pack/src/host/delegation/duty-tool-guard.ts:14, 29-44`（对照 `duty-tools.ts:7-36`）：Host 级单调守卫仅检查 `ask_user_question`（且超限口径 `120s`/省略允许 与 `duty-tools.ts` 的 `60s` 强制必填冲突），同时 `:31` 仅读 `session?.id`（缺 `session?.header?.id` 回退）。
- `vendor/dsh/packages/api/session-controller/src/agent.ts:273-320`：Web UI 恢复任何会话时走自己的 `composition.setup`，不会执行 `duty-agent.ts` 私有逻辑。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#2`（生命周期与恢复装配）与 `#13`（值班隔离守卫）。
- 同类排查：现有 `tests/host/company-node/duty-agent.spec.ts:250-261` 用 `FakeAgents` 仅测试由 `ensure()` 自己 populate 的会话，从未测试外部/Web UI 恢复的活体 `duty-*`；`tests/host/delegation/duty-tool-guard.spec.ts` 只测超时。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：将 `DUTY_ALLOWED_TOOLS`、`tier1Scope`（草稿禁写）与 60s `ask_user_question` 校验全部下沉到 Host 级单调 `ctx.tools.guard()`（`duty-tool-guard.ts`），对任意 `duty-*` 会话 ID（含 `session?.id ?? session?.header?.id`）无论从何处创建/恢复一律生效；且 `duty-agent.ts` 复用 live agent 时确认已处于护栏下；不改 `vendor/dsh/`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（远端值班隔离边界可被正常重启+打开 UI 流程彻底击穿）。

## 已修判定
- 经外部 `agents.resume`（无 `createSetup`）恢复的 `duty-*` 会话调用 `write`/`edit`/`web_fetch`/`subagent`/`vp_*`/`schedule_create`/`present`/`browser_*` 等非白名单工具时全部被 Host 级守卫拒绝；
- `ask_user_question` 超时校验与 `duty-tools.ts` 保持单一事实源（`<= 60s`）；补齐回归单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/duty-tool-guard.ts`
- 改动面：`packages/company-pack/src/host/company-node/duty-tools.ts`
- 改动面：`packages/company-pack/src/index.ts`
- 红：修复前同一 `pnpm test tests/host/delegation/duty-tool-guard.spec.ts tests/host/company-node/duty-tools.spec.ts` 对应 BUG 回归断言为红（旧 Host 级守卫仅检查 ask_user_question（上限 120s 且允许省略），dutyDraftWriteProblem 仅做词法 path.resolve。）。
- 绿：修复后同一 `pnpm test tests/host/delegation/duty-tool-guard.spec.ts tests/host/company-node/duty-tools.spec.ts` 通过（Host 级单调守卫强制 DUTY_ALLOWED_TOOLS、tier1Scope 物理路径围栏与 1..60s 必填 timeout（兼容 header.id）。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
