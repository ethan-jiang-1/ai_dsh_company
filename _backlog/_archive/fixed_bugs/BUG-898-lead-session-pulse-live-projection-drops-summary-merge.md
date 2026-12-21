---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-898：lead 会话 live 投影缺 companySessionPulse 键时不回落 summary——DeliverablesTab 的失效键恒 undefined，present 后索引不重读

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit bbf71c985c270b767b4ce065f91aa995897b9cab

## 症状
`useLeadCompanySessionPulse` 的 selector 只要 `state.projectionsBySession[leadId].values` 存在就原样返回，不做 `mergeSessionProjectionValues`。若 live 投影对象只含部分键（例如仅 `agentPreset`）而 `companySessionPulse` 只在 `byId[leadId].projectionValues` 摘要里，`readCompanyPulse` 得到 undefined → 最后返回 undefined（ownPulse 通常也没有）。结果：`DeliverablesTab` 的 `invalidationKey: pulse?.presentedCount` 恒 undefined → present 后 host 重建索引不再触发重读（该页签无 refreshMs，只有手动「重读」）；`LedgerTab` 的 `pulse?.revision` 同样失效（尚有轮询兜底）。

## 运行面
`client`（`packages/company-pack/src/client/contract/workspace-text.ts:176`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { useLeadCompanySessionPulse } from './packages/company-pack/src/client/contract/workspace-text.ts'
const lead = 'lead-session'
const state = {
  projectionsBySession: { [lead]: { values: { agentPreset: 'ceo' } } },
  byId: { [lead]: { projectionValues: { companySessionPulse: { presentedCount: 3, revision: 7 } } } },
}
const pulse = useLeadCompanySessionPulse(lead, undefined, (sel) => sel(state), (id) => id)
console.log('useLeadCompanySessionPulse =>', JSON.stringify(pulse))
EOF
```
实跑输出：
```text
useLeadCompanySessionPulse => undefined
```

## 根因与证据
- `packages/company-pack/src/client/contract/workspace-text.ts:176-180`：`const live = state.projectionsBySession?.[leadId]?.values; if (live !== undefined) return live; return state.byId?.[leadId]?.projectionValues` —— 拿到 live 就不再 merge。
- 同文件 `mergeSessionProjectionValues`（:51 一带）与 `huddle-ribbon.tsx:176` 都做了合并；这里漏用。
- 消费点：`client/tabs/DeliverablesTab.tsx:376`（`invalidationKey: pulse?.presentedCount`）、`client/tabs/LedgerTab.tsx:122`（`pulse?.revision`）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client UI）与 `#1`（纯逻辑）。

- 同类排查：同文件 `useCompanySessionPulse` 只读 `useProjection` 不涉 summary；`readSessionProjectionValues` 已正确 merge；`company-hq.tsx` 的 `formalSessionEntries` 手写 `{...summaryValues, ...liveValues}` 合并（行为正确）。属第二轮 plan §6 末 P2 候选第 3 条，本轮实跑确认并升 P1。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：selector 拿到 live 后与 `byId` 的 `projectionValues` 做 merge（复用 `mergeSessionProjectionValues`），与 `huddle-ribbon.tsx` 同口径；补「live 只有部分键 + summary 有 pulse」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现 `useLeadCompanySessionPulse(...)` 返回 `{ presentedCount: 3, revision: 7 }`；live 与 summary 都缺 pulse 时仍返回 undefined。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/workspace-text.ts`、`tests/client/contract/workspace-text.spec.ts`
- 红：修复前 `pnpm test tests/client/contract/workspace-text.spec.ts` 的 BUG-898 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/client/contract/workspace-text.spec.ts` 通过（绿）。
- 提交：commit bbf71c985c270b767b4ce065f91aa995897b9cab
