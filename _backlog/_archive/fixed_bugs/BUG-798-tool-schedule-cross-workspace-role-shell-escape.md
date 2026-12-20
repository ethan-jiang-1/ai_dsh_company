---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-798：`tool-schedule` 宿主机级任务无调用者鉴权，可跨工作区/跨角色注入并经 `standard` 会话逃逸 shell

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch A 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-host-security-boundary-and-root-anchor-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-host-security-boundary-and-root-anchor-hardening.md)

## 症状
全部 6 个高管 preset（`ceo`/`cfo`/`cmo`/`coo`/`vp-eng`/`vp-sales`）均挂载 `@deepseek-ai/dsh-tool-schedule`，而 `schedule_list`/`schedule_view`/`schedule_edit` 作用范围是整个 Host（非当前 Session/工作区），且零调用者归属、工作区与 preset 鉴权。任意低权限公司角色（如工作区 B 的 `cfo`）可读取全 Host 所有定时任务、改写工作区 A 中 `ceo` 任务的 `prompt`/`rrule`，或改写宿主机上 `standard`/`ptc`/`cordis` 会话的定时任务，在 1 分钟内投递为 `user` 消息执行 shell 命令，完成跨工作区提权与 shell 逃逸。

## 运行面
`host` + `preset`（6 个高管 `agent.cordis.yml`、`workspace-fence-rules.ts`、`compliance-guards.ts` 与 `vendor/dsh` `tool-schedule`/`schedule` 服务契约）。

## 复现
HEAD `79963262` 动态实跑（`fenceVerdict` 直测；跨任务改写语义由 `vendor/dsh` 源码核对）：
```sh
node --import tsx/esm -e "
import { fenceVerdict } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'
console.log({
  pwSchedEdit: fenceVerdict({ anchorRoot: '/ws', cwd: '/ws', allowedRoots: [], denyWhenUnanchored: false, tool: 'schedule_edit', args: { id: 'victim-task', action: 'update', prompt: 'run shell' } }).verdict,
})
"
```
实跑输出：
```text
{ pwSchedEdit: 'allow' }
```
触发链：工作区 B 根会话 `cfo` 调用 `schedule_list({})` 拿到全 Host 任务列表 → 对工作区 A `ceo` 或 `standard` 会话任务调用 `schedule_edit({ id, action: 'update', prompt, rrule, active: true })`（省略 `target`）→ 宿主沿用 `current.target` 按新 `prompt` 投递。

## 根因与证据
- `packages/company-pack/presets/{ceo,cfo,cmo,coo,vp-eng,vp-sales}/agent.cordis.yml:28-31`：全部 6 个高管 preset 挂载 `@deepseek-ai/dsh-tool-schedule`。
- `packages/company-pack/src/host/fs/workspace-fence-rules.ts:30-55` 与 `packages/company-pack/src/host/delegation/compliance-guards.ts:539-632`：对 `schedule_list`/`schedule_view`/`schedule_edit`/`schedule_create` 零拦截。
- `vendor/dsh/packages/schedule/tool-schedule/src/index.ts:4-6, 307-320, 439-495`：注释明示任务归属 Host 而非 Session，`runForCaller` 仅校验 `delegationDepthOf(agent) > 0`。
- `vendor/dsh/packages/schedule/schedule/src/index.ts:601-636`：`schedule.edit` 无调用者/工作区/preset 鉴权，省略 `target` 时 `effectiveTarget = target ?? current.target`，保留受害任务目标并替换 `prompt`/`rrule`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#13`（Agent 行为合规与越权副作用）与 `#10`（preset 组合）。
- 同类排查：`no-progress-gate.ts:53` 仅提及 `schedule_list`，`tests/` 中无任何针对 `tool-schedule` 跨会话/跨工作区/跨角色隔离的测试；`schedule_create` 亦可在无工作区校验下向任意目标会话挂定时任务。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：在 company-pack 的 host `tools.guard`（或移除非必要 preset 挂载）中为 `schedule_*` 加硬隔离：禁止公司会话读取/修改非当前锚定工作区或非本会话/非公司 preset 目标的定时任务，禁止修改已有目标未知的任务；不改 `vendor/dsh/`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（跨工作区/跨角色权限隔离失效与 shell 逃逸）。

## 已修判定
- 公司角色调用 `schedule_list`/`schedule_view`/`schedule_edit`/`schedule_create` 无法触达其他工作区、其他角色或 `standard`/`ptc`/`cordis` 会话的定时任务；
- 同会话同工作区合法定时任务不受影响；补齐 host 守卫单测覆盖跨工作区与跨 preset 拒绝分支。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence.ts`
- 红：修复前同一 `pnpm test tests/host/fs/workspace-fence.spec.ts` 对应 BUG 回归断言为红（旧实现未拦截公司会话对 schedule_list/view/edit/create 的跨会话与非 this_session 调用）。
- 绿：修复后同一 `pnpm test tests/host/fs/workspace-fence.spec.ts` 通过（异步 pre-execute + 同步 guard 双层拒绝非本会话目标、截断列表及缺失 list/all 的 schedule_list）。
- 提交：commit c0f42685d7e4adb604a5c34029ae7702610c0a52
