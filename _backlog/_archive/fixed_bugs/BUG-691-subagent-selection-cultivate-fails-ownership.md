---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-691：在右栏子代理会话（`one-shot` / `continuable`）正文划选触发「培养 `<角色>`」时直传子 `sessionId` 给 `/cultivation`，提交通道必然被宿主 `session/subagent-ownership` 拦截失败

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：commit 56d66d8d

## 症状

在真实 `company` 组合的右栏子代理面板（无论 `continuable` 还是 `one-shot`）中，用户在某个高管（如 CFO / CMO / VP-Eng）回复里划选文本并点击 `培养 <角色>` / `Cultivate <role>`（`BUG-669` 引入的共存条目 `CompanyQuoteSelectionAction` 故意允许打开 `one-shot` 与 `continuable` 两种子代理选区按钮）：

1. 浮层 `InlineCoachingOverlay` 被传入**子代理自身的 `sessionId`**，而非所属 Lead 根会话 ID；
2. 填写期望并点击「立即立规矩（Enact）」或「记入收件箱（Defer）」时，前端调用 `remote.commands.execute(subagentSessionId, '/cultivation ...')`；
3. 上游 `session-controller` 拒绝在子代理会话上执行命令（`session/subagent-ownership`），浮层当场报错，使右栏子代理回复上的「划选培养」能力100%无法提交（注意同仓另一处助手回复下按钮 `register-s1-ux.ts:442` 已用 `context.parentSessionId ?? context.sessionId` 归并回主根会话）。

## 运行面

client + upstream session-controller（`packages/company-pack/src/client/ux/register-s4-ux.ts`、`packages/company-pack/src/client/ux/cultivation-selection-action.tsx`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`packages/company-pack/src/client/contract/company-data-plane.ts` 与 `vendor/dsh/packages/api/session-controller/src/agent.ts:170-173`）。

## 复现

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
# 通过 SlotTestRuntime + registerWaveS4Ux + CompanyQuoteSelectionAction + InlineCoachingOverlay：
# 对 origin='subagent', parentId='lead-ceo', agentPreset='cfo' 的子会话触发划选点击 [data-cultivate-selection] 并提交
```

关键观察结果（真实 `SlotTestRuntime` 断言全中）：

1. `CompanyQuoteSelectionAction` 打开 `coachingStore.open` 收到的 `req` 为 `{ sessionId: 'child-cfo', defaultRole: 'cfo', sceneText: '...' }`（未归并至 `'lead-ceo'`）；
2. 点击提交后 `remote.commands.execute` 被以 `sessionId = 'child-cfo'` 调用，`InlineCoachingOverlay` 收到 `{ ok: false, error: { code: 'session/subagent-ownership', ... } }` 并在 `[data-coaching-error]` 渲染失败提示；
3. 核对 `vendor/dsh/packages/api/session-controller/src/agent.ts:170-173`：`hasApiSessionSubagentOwner(attached)` 命中即直接返回 `apiSessionSubagentOwnershipError(sessionId)`。

## 根因与证据

1. `packages/company-pack/src/client/ux/register-s4-ux.ts:49-53` 直接透传 `coachingStore.open(req)`，与 `register-s1-ux.ts:442`（`targetSession = context.parentSessionId ?? context.sessionId`）不一致，从未把子代理 `sessionId` 归一化到所属 Lead 根会话。
2. `packages/company-pack/src/client/contract/company-data-plane.ts:65-69` 构建 `cultivationActions(sessionId)` 时未像同对象的 `cultivationFiles`（`:64`）与 `readWorkspaceText`（`:71`）那样经 `leadOf(sessionId)` 寻址，直接把原始 `sessionId` 喂给 `makeCultivationActions(scoped.remote.commands, sessionId)`。
3. 即使想靠 `InlineCoachingOverlay` fallback，子代理自身若被 `session-controller` 拒掉命令执行，两条按钮（`Enact` / `Defer`）以及 Toast 中的 `Undo`（`:195`）全部卡死失败。

## 失败类与同类排查

- **失败类**：#9 客户端命令通道未归并至 Lead 根会话（子代理所有权冲突）。
- **同类排查**：检视 `packages/company-pack/src/client/contract/company-data-plane.ts`：`cultivationFiles` 与 `readWorkspaceText` 均已接收 `leadOf`，`prefillPromptToMain` 与 `makeMotionCheckRunner` 也均经 `leadOf` 归并；唯独 `cultivationActions`（`:65`）与 `startup-handlers.ts:48` 直接透传原始 `sessionId`。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/client/ux/register-s4-ux.ts`、`packages/company-pack/src/client/contract/company-data-plane.ts` 与 `tests/client/ux/cultivation-selection-action.spec.ts` / `tests/client/company-client-composition.spec.ts`。
  - 在 `register-s4-ux.ts`（或通过 `leadOf(sessionId)` 在执行侧统一归一）确定命令发送的目标根会话（`commandSessionId = leadOf(sessionId)`），保留 `defaultRole` 为子代理本身的角色（例如 `cfo`）；并在 `InlineCoachingOverlay` 需要区分 `sessionRole` 时基于触发源会话角色而非盲用根会话角色（否则 `Defer` 在子代理 `cfo` 面板上也会把本该对子代理规则误认成 CEO 自改）。
- **不改面**：`vendor/dsh/` 零字节不碰。
- **材料性判断**：直接决定 `BUG-669` 刚宣称支持的子代理划选场景能否提交成功，属核心回归/断点。

## 已修判定

- 在 `continuable` 与 `one-shot` 子代理会话（`preset: cfo`、`parentId: lead-ceo`）中划选文本点击「培养 CFO」，填入规矩后点「立即立规矩」或「记入收件箱」，`remote.commands.execute` 必须发往所属根会话 `lead-ceo`（而非子会话 `child-cfo`）并成功落地到 `cfo` 名下。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/company-data-plane.ts`
- 红：把提交会话退回触发源 sessionId → 子代理命令被 subagent-ownership 拒的归并断言红 → `pnpm test tests/client/cultivation/cultivation-actions.spec.ts`
- 绿：接回修复 → `pnpm test tests/client/cultivation/cultivation-actions.spec.ts` 全绿
- 提交：commit 56d66d8d
