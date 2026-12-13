---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-674：`compliance-guards` 仅拦 `vp-eng` 用职能名拉通用子代理，`cfo`/`cmo`/`coo`/`vp-sales` 均可跨职能冒名拉人

> 严重级别：P1（重要）｜发现：2026-12-13｜状态：已修｜审查：agent（独立盲审）— 2d5cf803 判据 A 通过，收口见 `b151c588`
>
> **留痕**：commit 2d5cf803

## 症状

`compliance-guards`（[compliance-guards.ts](../../packages/company-pack/src/host/delegation/compliance-guards.ts)）旨在通过确定性 `tools.guard()` 禁止角色用通用 `subagent` / `subagent_fork` 冒充其他公司职能席位（并绕过具名委托契约）。但该守卫仅对 `vp-eng` 生效；`cfo`、`cmo`、`coo`、`vp-sales` 四席在各自 `agent.cordis.yml` 中同样暴露了 `subagent` 与 `subagent_fork`（`maxDepth: 2`），且均可用 `name: "vp-eng"`、`name: "cmo"`、`name: "ceo"` 等公司职能名成功创建或分叉通用子代理，完全不被拦截。

## 运行面

host 工具执行守卫（`packages/company-pack/src/host/delegation/compliance-guards.ts` × `presets/{cfo,cmo,coo,vp-sales}/agent.cordis.yml`）。

## 复现

使用真实 Cordis `Context` + `@deepseek-ai/dsh-tools` `ToolRuntime` + `registerComplianceGuards`（同 [compliance-guards.spec.ts](../../tests/host/delegation/compliance-guards.spec.ts) 真宿主装配），执行一次性验证脚本对比 `vp-eng` 与其余 4 位 VP 职能角色调用 `subagent` / `subagent_fork`：

`pnpm exec tsx runtime/tmp/exp-2026-12-13/wave5-compliance-guards.ts`

实测输出：

```text
vp-eng subagent(cfo): {"isError":true,"text":"Error: VP-Eng subagents are engineering workers, not company functions (\"cfo\"). Use named delegation (e.g. \"vp_cmo\") for cross-function artifacts."}
cfo subagent(vp-eng): {"isError":false,"text":"ran:subagent"}
cfo subagent_fork(cmo): {"isError":false,"text":"ran:subagent_fork"}
cmo subagent(ceo): {"isError":false,"text":"ran:subagent"}
coo subagent_fork(cfo): {"isError":false,"text":"ran:subagent_fork"}
vp-sales subagent(cmo): {"isError":false,"text":"ran:subagent"}
```

同时核实 `presets/{cfo,cmo,coo,vp-sales}/agent.cordis.yml` 及回放工具面（如 `snapshots/replay/company-cfo-signoff-surface/replay/tool-schemas.expected.json`）：4 位 VP 均实际挂载 `subagent` 与 `subagent_fork`。

## 根因与证据

1. **守卫硬编码限定单一预设 `vp-eng`**：`packages/company-pack/src/host/delegation/compliance-guards.ts:295` 将跨职能冒名命名拦截条件写死为：
   - `if (effectiveRole === 'vp-eng' && (exec.name === 'subagent' || exec.name === 'subagent_fork'))`
2. **同行其它高管席位拥有同一通用子代理通道**：`presets/cfo/agent.cordis.yml:152-166`、`presets/cmo/agent.cordis.yml:174-188`、`presets/coo/agent.cordis.yml:152-166`、`presets/vp-sales/agent.cordis.yml:174-188` 均装配 `@deepseek-ai/dsh-tool-subagent`（`subagent` + `subagent_fork`，`maxDepth: 2`），使其在无守卫保护时能用任意其他高管职能名拉起 `worker` / 自身分叉。
3. **测试未覆盖非 `vp-eng` 席位**：`tests/host/delegation/compliance-guards.spec.ts` 仅验证了 `vp-eng` 调用 `subagent({ name: 'cfo' })` 被拒，未对 `cfo` / `cmo` / `coo` / `vp-sales` 跑负向断言。

## 失败类与同类排查

- **失败类**：#13 产品 Agent 行为决策与副作用合规（`tools.guard()` 守卫未按能力持有者全集覆盖，只拦单角色形成同类旁路）。
- **同类排查**：同步核对了同文件 `effectiveRole === 'ceo'` 的 `CEO_NAMED_VP_TOOLS`（另见 BUG-675）与 `final.md` / `drafts/*` 归属守卫：`drafts/*` 覆盖 `mrd.md` / `strs.md` / `prd.md` / `vp-eng.md` / `cfo.md` / `coo.md` / `vp-sales.md`（均按 `COMPANY_ROLE_SET` 全员检查，且确认 CMO 产物为 `mrd.md` 与 `strs.md` 无 `cmo.md` 产物）；唯 `subagent` / `subagent_fork` 命名禁冒名分支漏掉除 `vp-eng` 外的全部高管/支持角色。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/delegation/compliance-guards.ts`（及 `tests/host/delegation/compliance-guards.spec.ts`、`docs/contracts/delegation.md`）。将 `subagent` / `subagent_fork` 禁止用他方公司职能名命名的守卫泛化到所有携带通用子代理能力的公司作用域角色（仅允许合法自指以外的非职能工作命名，禁止冒充 `ceo` / `cmo` / `vp-eng` / `vp-sales` / `coo` / `cfo` 等其他职能），并按角色给出生效提示（如 `vp-eng` 用 `vp_cmo`，其余职能提示由 CEO 发起跨职能委派）。
- **不改面**：`vendor/dsh/` 零字节；不剥夺各 VP 使用 `subagent` / `subagent_fork` 执行本职能并行拆解的能力。
- **材料性判断**：属于确定性合规红线旁路（P1），修复需补全真 `ToolRuntime` 跨角色矩阵单测（先红后绿）并更新 `docs/contracts/delegation.md` 契约表述。

## 已修判定

- 在真 Cordis `ToolRuntime` + `registerComplianceGuards` 下，`cfo` / `cmo` / `coo` / `vp-sales` 任一调用 `subagent` 或 `subagent_fork` 且 `name` 指向其他公司职能（含 `ceo`、`cmo`、`vp-eng`、`vp-sales`、`coo`、`cfo` 及常见别名）均被确定性拒绝；以本职分工命名（如 `audit-slice-1`）仍正常放行。
- `tests/host/delegation/compliance-guards.spec.ts` 新增跨角色矩阵负例，修前红、修后绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：`pnpm test tests/host/delegation/compliance-guards.spec.ts`（守卫只判 `effectiveRole === 'vp-eng'` 时，`ceo`/`cfo`/`cmo`/`coo`/`vp-sales` 与 support preset 用 `cfo`/`coo`/`vp-eng`/`vp-sales` 等职能名调 `subagent`/`subagent_fork` 全部放行，矩阵用例报 `ceo subagent(cfo): expected false to be true`）
- 绿：`pnpm test tests/host/delegation/compliance-guards.spec.ts`（同一命令；改为 `isCompanyScopedPreset(effectiveRole)` 覆盖全部公司与 support 角色，`vp-eng` 保留原专属提示与 `vp-eng-1` 自指分叉，工作名 `pricing-analyst`/`backend-worker` 仍放行）
- 提交：commit 2d5cf803
