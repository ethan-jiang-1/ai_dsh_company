# Agent Note: quality_loop method 盘面校验沉进 compliance-guards

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/host/delegation/compliance-guards.ts#evaluateCompanyComplianceGuard`
> Pin: `tests/host/delegation/compliance-guards.spec.ts`
> Supersedes: 无

## 问题

`compliance-guards` 只正则检查 prompt 里写了 `method: <pack>@<version>`，不查盘：写一个不存在的 method（如 `requirements-trace@1.0.0`）仍放行，白跑一轮 LLM 才在 `quality-loop` 撞 fail-closed。

## 决定

`evaluateCompanyComplianceGuard` 在 method 声明正则通过后，用 `qualityLoopMethodProblem` 查盘：`<DSH_HOME>/company/methods/quality-loop-{producer|verifier}/<pack>/SKILL.md` 必须存在，且 frontmatter 的 `method` / `version` / `side` 与声明逐字一致；不一致 → 0 token 直接 deny。`registerComplianceGuards` 新增 `methodsDir` 选项（`src/index.ts` 传 `join(runtime.dshHome, 'company', 'methods')`，与 `methods:init` 播种的运行时方法层同根——content 只是 starter 源），`ComplianceGuardDeps.methodsDir` 缺省时跳过盘面校验（既有测试不打折）。

## 备选方案

- **在 quality_loop_produce 工具内部校验**：已经把 LLM 派出去，晚了一步；守卫层才 0 token。
- **在 prompt 侧写死 method 清单**：清单会漂移；查盘为唯一家。

## 后果

- **买到**：不存在的 method / 版本 / side 误配在工具调用前被拒；不再白跑 LLM。
- **付出**：`methodsDir` 变成守卫依赖（运行时方法层，含人改的自定义 pack）；方法重命名需同步。
- **更正（2026-12-28）**：初版误用 `contentDir`（starter 源）会拒绝只装在 `<DSH_HOME>/company/methods` 的自定义 pack；已改为运行时方法层根。
- **未覆盖**：未做真模型活跑对账；不新增门禁。

## 验证

- `tests/host/delegation/compliance-guards.spec.ts`：合法 producer method 放行；不存在的 pack / 版本错 / side 错 → deny（`not on disk` / `does not match`）。
- `pnpm verify` / `pnpm typecheck` / `pnpm lint` 全绿。

相关：W4 [workspace fence 拒绝文案](2026-12-28-r2-w4-workspace-fence-overrides-message.md)。
