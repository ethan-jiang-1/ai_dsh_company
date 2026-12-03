# Agent Note: 对齐 DSH v4 会话事件契约与管理者视角 UI/Eval 边界

Status: implemented

> Owns: `packages/company-pack/src/lib/presence/session-events.ts`, `packages/company-pack/src/host/delegation/company-session-pulse.ts`, `packages/company-pack/src/client/data/workspace-text.ts`, `packages/company-pack/src/client/wiring/attention-source.ts`, `tools/lib/eval/behavior-eval-corpus.mjs`
> Pin: `tests/host/delegation/company-session-pulse.spec.ts`, `tests/client/wiring/attention.spec.ts`, `tests/client/wiring/attention-source.spec.ts`, `tests/client/ux/session-chrome.spec.ts`, `tests/client/ui/role-badge.spec.ts`, `tests/tools/behavior-eval-corpus.spec.ts`
> Supersedes: 无

> （2026-12-04）
> 上游 = BUG-432..447（新界面探索批：DSH v4 会话事件契约 + 跨表面隔离与无障碍/Eval 语料收口）。

## 问题

1. **事件契约按旧版手抄而漂移**：`attention.ts` 与 `company-session-pulse.ts` 对 `ask_user_question`、委派工具名与完成态、`activation` 子会话运行窗口、`turn/end`、`approval/*` 载荷各有半套判定，且把任意 `pendingSignoffs > 0`（含普通 `ask_user_question` 问询）抬升为 `initiative`，导致普通对话在回答或超时问询时错态闪烁、`activeDelegations` 毫秒归零、`q:*` 在定时 `timeout` 时过早销账、报错或未配对工具名虚增委派次数。
2. **跨会话与非公司会话隔离分叉**：已归档会话仅停在侧栏菜单而未并入 `attention-source` / `AttentionTab`；非公司 `standard` 会话会触发 `StrategyButton` 加载策略并混入总部列表或培养工坊；次工作区仅在编制缺失时回填却未补建缺失的 `deliverables-index.json`；非 CEO 职能单聊在进入推进/成品态后被通用图标吞掉色标，空闲常态则出现菜单有入口而 HQ 收起。
3. **固定深底与窄屏几何退化 + Eval 与现行规则冲突**：固定深底 `HoverCard` 漏覆写 `Tag[tone=info]`、信号令牌未按主题混合、`390px` 下左槽缺 `min-width: 0` 溢出；5 位职能 VP 仍强制轻聊起手读档写日记；`company-behavior-cases` 把单职能 CMO 判为多产物组队且将同动议合规过程稿计为 `Mb > 0`。

## 决定

1. **单一共享 DSH v4 事件解析器**：抽取 [`session-events.ts`](../../../packages/company-pack/src/lib/presence/session-events.ts) 作为 `attention.ts` 与 `company-session-pulse.ts` 的唯一事件/工具判定真源（`COMPANY_DELEGATION_SPAWN_TOOLS`、`toolResultCallId`、`toolResultIsError`、`isPendingQuestionResult`、`questionReplyCallId`、`subagentActivationChildId`、`subagentSettledChildId`），同时清扫 [`company-turn-tail.tsx`](../../../packages/company-pack/src/client/ux/company-turn-tail.tsx) 的重复委派工具列表；`companySessionPulse` 升至 `stateVersion: 3`，新增严格仅计 `approval` 工具的 `signoffCount` 供 `deriveCompanySessionStage` 判 `initiative`，并将 `delegationCount` 延迟至非错误 `tool/result` 或原生事件、`activeDelegations` 追踪至 `subagent-settled` / `tool-workflow/run-end`。
2. **跨面板归档与非公司隔离收口**：在 [`workspace-text.ts`](../../../packages/company-pack/src/client/data/workspace-text.ts) 共用 `useArchivedSessionSet`，接入 `AttentionTab`、`company-hq` 与 `session-chrome`，并在 `createMergedAttentionObservable` 注入 `workspacesList`；非公司 preset 统一由 `isRoleId` 拦出 `StrategyButton` 与总部工坊，次工作区按 `hasWorkspace && !dataBlocked` 守卫后补建缺失 `deliverables-index.json`；非 CEO `RoleBadge` 在全阶段保留 `data-wk-role` 并叠加 `data-company-signal` 与合并 `aria-label`，`SessionRowHqMenuItem` 与总部 `formalSessionEntries` 对齐同一谓词（`stage !== 'normal' || isRunning`）。
3. **主题自适应对比与语料同源**：`.wk-session-signal` 以 `color-mix` 向主文本混合、`.wk-session-pulse [data-tone='info']` 显式用高对比静态蓝、`CommandScopeHint` / `StrategyButton` 改弹性收缩并用 `cdp-probe` 覆盖 `390×844` 敲 `/`；5 位 VP 与 CEO 统一「轻重分流 + `For formal work`」口径（刷新对应 replay sidecar）；`behavior-eval-corpus.mjs` 新增 `delegate-role` 里程碑与按用例 `workspaceSpec.allowedSideEffects`（含 `.playwright-mcp/` 与同动议 `drafts/*.md`），维持对 `.dsh-company/kb/`、`org.md` 的 `Mb >= 1` 零容忍。

## 备选方案

- **在 `company-session-pulse.ts` 与 `attention.ts` 各自保留局部事件识别**：已在上一轮导致双签计数与提问结果判据分叉，持续漂移；收成 `session-events.ts` 单一模块。
- **直接删除 `activeDelegations` 而非修补**：`companySessionPulse` 已作为客户端与测试消费的投影契约，修齐 `activation` + `workflow` 生命周期比删字段更稳妥且与原生 `subagent-settled` 一致。
- **让 `StrategyButton` 对 `standard` 显式报空错而不早退**：普通对话不需要也不应读取或提示公司策略；早退零请求、零 DOM 最干净。
- **在 `COMPANY_HOST_RUNTIME_SIDE_EFFECTS` 全局放行所有 `drafts/*.md`**：会削弱不需要落稿场景的 `Mb` 灵敏度；按用例声明 `workspaceSpec.allowedSideEffects` 并在 `metamorphicPairs` 校验对称性更精确。

## 后果

- **投影重播版本号推进**：`companySessionPulse` 的 `stateVersion` 从 `2` 升为 `3`，旧历史会话会在下次投影恢复时按新逻辑全量重算一次。
- **replay 与语料门禁联动**：更新 5 位 VP 的 `agent.cordis.yml` 同步刷新了 `company-cfo-signoff-surface` 与 `company-vp-eng-prd-gate` 的 authored replay sidecar。

## 验证

- `pnpm vitest run tests/host/delegation/company-session-pulse.spec.ts tests/client/wiring/attention.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/ux/session-chrome.spec.ts tests/client/ui/role-badge.spec.ts tests/client/ux/company-hq.spec.ts tests/presets tests/tools/behavior-eval-corpus.spec.ts`
- `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs && node checks/lanes/replay.e2e.mjs && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout && node checks/lanes/behavior-eval.entry.mjs --preflight-only`
- `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test`
