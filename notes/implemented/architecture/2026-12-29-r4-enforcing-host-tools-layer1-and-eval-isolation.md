# Agent Note: R4-W0 强执宿主工具工厂、Layer-1 闭洞与离线 Eval 隔离

Status: implemented

> Owns: `packages/company-pack/src/host/shared/company-host-tool.ts#defineCompanyHostTool`
> Pin: `tests/host/shared/company-host-tool.spec.ts`
> Supersedes: 部分 `notes/implemented/architecture/2026-12-29-r3-host-tool-factory-and-trace.md`

## 问题

R3 Wave 0 建立了 `defineCompanyHostTool`、`runQualityLoopLayer1Precheck` 与 `failure-trace.ts`，但执行面仍未完全咬合：`defineCompanyHostTool` 仅包两个工具且不拦截 `execute()`，`request_signoff` 与 `cultivation_propose` 兜底写分支仍可穿透 `read-only` 沙箱；`validate_deliverable` 错档封杀 CMO 等角色；`init_motion` 用后缀匹配造成假重名冲突且漏查 `deliverables-archive/`；Layer-1 预检与 `quality-loop/SKILL.md` 标签错位并在缺稿/错列/中文加粗表格下 fail-open；离线 Eval 混入真浏览器、外网 `web_search` 与递归子代理，且仅在抛错时保存失败 trace。

## 决定

1. **工厂强执 `execute()`（全量覆盖全局宿主工具）**：`defineCompanyHostTool(ctx, meta, definition)` 校验 `HOST_TOOL_TIERS` 与默认 `sanitizeToolContentFinalizer`，并在 `mutating: true` 时包裹 `execute()`，在内部处理器执行前强执工作区解析、`sandboxPolicy: read-only` 与全局/目标盘写闸；提供 `shouldCheckWrite` 与 `onBlocked` 回调以保留各工具既有输出 schema 且零 `as unknown as` 强转。全部全局宿主工具统一经此工厂注册。
2. **工具分档与精确重名**：`HOST_TOOL_TIERS.validate_deliverable` 改为 `'all-company-roles'`（support preset 仍全禁）；`init_motion` 剥离日期前缀后做精确 slug 比对，并同时覆盖 `deliverables/` 与 `deliverables-archive/`。
3. **Layer-1 预检 fail-closed**：`extractQualityLoopPromptPaths` 兼容 `Artifact path:` / `Baseline path(s):` 标签与 `handoff-r<N>.md` 间接引用；已声明的 handoff/artifact/baseline 缺失、越界或不可读一律在零 token 阶段阻断且不泄漏宿主机内容；`SA-P02` 支持中英文与 Markdown 加粗单元格；`VV-P03` 改为按表头列名动态定位判据列。
4. **离线 Eval 隔离与全失败留证**：`runIsolatedPresetSession` 默认注入 `DSH_COMPANY_BROWSER=off`，新增 `disableWebTools`（在临时 profile 生成覆盖 `preset-<id>` 并固定 `baseUrl` 的 patch 禁用 `tool-web`）与 `stopOnLeadTurnEnd`（订阅 `subscribeSessionTree` 在 Lead `turn/end` 收口），零改动 `vendor/dsh/`；`runIsolatedSdkTrial` 与 `tier-a-eval.ts` 在所有 `outcome === 0` 或 `pass === false` 时持久化脱敏 trace。

## 备选方案

- **在每个工具内手抄沙箱与写闸检查**：已证实导致漏检（`request_signoff` 零检查、`cultivation_propose` 漏 `fs === undefined` 分支）与重复代码，故收拢为工厂运行期强执。
- **修改 `vendor/dsh/` 给 `session/wait` 加单角色参数或关 `tool-web`**：违背 `docs/policy.md` §P0 只读铁律，且 `subscribeSessionTree` 与 profile 级 `preset-<id>` patch 已足以无入侵实现。
- **在 Layer-1 缺稿或越界时放行给远侧 verifier**：会导致无意义 token 消耗与假通过，改为无泄漏信息 fail-closed。

## 后果

- **买到**：所有全局写工具在 `read-only` 沙箱与停写态下零落盘拦截；CMO/CFO 可用 `validate_deliverable` 自检而 support 仍被隔离；`quality-loop/SKILL.md` 格式下的机械坏稿零 token 拦死；单角色 Tier-A 不再受真浏览器、外网 `web_search` 与递归子代理拖死，且静默零 token 失败必然留证。
- **付出**：`defineCompanyHostTool` 参数从 2 个变为 3 个（传入 `ctx`），调用侧需显式提供 `onBlocked` 以保输出 schema 不漂；Layer-1 对声明了但不存在的 artifact/baseline 变为硬阻断，测试夹具必须落盘或经 `readText` 提供真实文件。

## 验证

- 工厂强执与零穿透：`tests/host/shared/company-host-tool.spec.ts`、`tests/host/commands/init-motion-tool.spec.ts`、`tests/host/index/signoff-tool.spec.ts`、`tests/host/cultivation/cultivation-command.spec.ts`、`tests/host/index/host-composition.spec.ts`（红形态：`read-only` 下调用内部处理器或穿透落盘、`foo-bar` 误拦 `bar`、support 拿到 `validate_deliverable`）。
- Layer-1 预检五洞闭合：`tests/lib/docs/quality-loop-precheck.spec.ts`、`tests/host/delegation/compliance-guards.spec.ts`（红形态：`Artifact path:` 漏提、缺稿放行、中文加粗硬件行漏报 `SA-P02`、5 列误报或 6 列漏报 `VV-P03`）。
- 离线 Eval 隔离与留证：`tests/tools/sdk-eval-driver-trace.spec.ts`、`tests/tools/tier-a-cases.spec.ts`（红形态：生成的 patch 仍含 `- insert:` 或未禁用 `tool-web`、未钉 `baseUrl`，或 `isolateLeadTurn` 误读子代理工具列表）。
