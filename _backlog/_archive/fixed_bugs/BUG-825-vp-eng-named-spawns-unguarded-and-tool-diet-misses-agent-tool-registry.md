---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-825：`vp-eng` 具名派生工具绕过编制与冒名校验，且 `tool-diet` 无法隐藏 support 的 `team_task_*`

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch A 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-host-security-boundary-and-root-anchor-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-host-security-boundary-and-root-anchor-hardening.md)

## 症状
两处委派与工具裁剪守卫失灵：
1. **`vp-eng` 具名派生绕过编制与冒名检查**：当 `org.md` 将 `cmo` 标为空缺（`vacant`）时，`ceo` 调 `vp_cmo` 被拦截，但 `vp-eng` 调 `vp_cmo({ name: 'cfo', ... })` 却被放行——既绕过 `org.md` 编制又可冒名其他高管；`vp-eng` 的 `quality_loop_produce` 与 `quality_loop_verify` 同样绕过跨角色冒名检查；
2. **`tool-diet` 在真实 `AgentToolRegistry` + preset scope 层级下漏藏 `team_task_*`**：全部 support preset（`worker*`、`quality-loop-*`）中，`scopeParentOf(childAgent)` 是 preset generation scope（非 `undefined`），导致 `AgentToolRegistry.getAll(generation.key)` 返回 `[]`，`restrictedToolsForPreset` 把 4 个 `team_task_*` 从 `deny` 列表中剔除，使它们持续暴露在 support 子代理的模型工具列表里。

## 运行面
`host`（`compliance-guards.ts`、`tool-diet.ts` 与 `vendor/dsh` `AgentToolRegistry` / `agent-preset-registry` 作用域语义）。

## 复现
HEAD `79963262` 动态实跑（`vp-eng` 具名派生绕过；`team_task_*` 漏藏为源码 `tool-diet.ts` 与 `vendor/dsh` 联合核对）：
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { checkCompanyComplianceGuard } from './packages/company-pack/src/host/delegation/compliance-guards.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-vpeng-'))
try {
  mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })
  writeFileSync(join(ws, '.dsh-company/kb/org.md'), '# Org\n- ceo\n- vp-eng\n- cmo (vacant)\n')
  const ceo = checkCompanyComplianceGuard({ name: 'vp_cmo', args: { name: 'cmo-1', description: 'd', prompt: 'p' }, role: 'ceo', cwd: ws })
  const vpEngCmo = checkCompanyComplianceGuard({ name: 'vp_cmo', args: { name: 'cfo', description: 'd', prompt: 'p' }, role: 'vp-eng', cwd: ws })
  const vpEngQl = checkCompanyComplianceGuard({ name: 'quality_loop_produce', args: { name: 'cmo', description: 'd', prompt: 'p' }, role: 'vp-eng', cwd: ws })
  console.log({ ceoBlocked: ceo !== undefined, vpEngVpCmoAllowed: vpEngCmo === undefined, vpEngQlProduceCmoAllowed: vpEngQl === undefined })
} finally { rmSync(ws, { recursive: true, force: true }) }
"
```
实跑输出：
```text
{ ceoBlocked: true, vpEngVpCmoAllowed: true, vpEngQlProduceCmoAllowed: true }
```

## 根因与证据
- `packages/company-pack/src/host/delegation/compliance-guards.ts:566-631`：`:567` 仅在 `effectiveRole === 'ceo'` 时检查 `CEO_NAMED_VP_TOOLS`（放过 `vp-eng` 调 `vp_cmo`），`:617` 仅覆盖 `GENERIC_SPAWN_TOOLS`（放过 `quality_loop_produce`/`quality_loop_verify`）。
- `packages/company-pack/src/host/delegation/tool-diet.ts:118-137`：用 `tools.getAll(scopeParentOf(scopeKey))` 过滤 `SUPPORT_DENY`。
- `vendor/dsh/packages/core/tools/src/agent-tools.ts:26-31` 与 `vendor/dsh/packages/preset/agent-preset-registry/src/index.ts:146-200`：`team_task_*` 仅登记在具体 `Agent` scope 上，对 preset generation scope 查询返回 `[]`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#4`（工具定义/可见性）与 `#13`（委派合规与编制）。
- 同类排查：现有 `compliance-guards.spec.ts` 只测了 `ceo` 调 `vp_cmo` 与通用派生工具，且用静态 `host.tools.register` 假装 `team_task_*` 存在（未用真 `AgentToolRegistry` + preset scope）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`compliance-guards.ts` 将所有具名派生工具（不限 `ceo`）纳入编制与跨角色 `name` 冒名检查；`tool-diet.ts` 对 `SUPPORT_DENY`（至少包含 `team_task_*`）直接查当前 `agent` scope 或不做 `generation.key` 误过滤（`tools.restrict({ deny })` 对不存在的工具名不报错）；不改 `vendor/dsh/`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（突破编制与冒名防线，破坏 `tool-diet` 对 support 的隐藏不变量）。

## 已修判定
- 上述复现中 `vpEngVpCmoAllowed` 与 `vpEngQlProduceCmoAllowed` 均为 `false`；
- 挂载真实 `AgentToolRegistry` + preset scope 后，全部 support preset 的工具列表中均不出现 `team_task_*`；补齐单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 改动面：`packages/company-pack/src/host/delegation/tool-diet.ts`
- 红：修复前同一 `pnpm test tests/host/delegation/compliance-guards.spec.ts` 对应 BUG 回归断言为红（旧实现仅对 ceo 校验具名高管工具且 tool-diet 对 support preset 漏藏 AgentToolRegistry 中的 team_task_*）。
- 绿：修复后同一 `pnpm test tests/host/delegation/compliance-guards.spec.ts` 通过（全角色具名高管工具与 quality_loop_* 过编制/冒名校验；真实 AgentToolRegistry 下全部 5 个 support preset 隐藏 team_task_*）。
- 提交：commit c0f42685d7e4adb604a5c34029ae7702610c0a52
