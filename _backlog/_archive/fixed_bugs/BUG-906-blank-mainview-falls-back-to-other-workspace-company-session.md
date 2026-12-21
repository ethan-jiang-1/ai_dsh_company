---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-906：blank mainView 被候选过滤后 pickCompanySessionTarget 回落到另一工作区的公司会话——当前工作区锚点被丢掉

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit bbf71c985c270b767b4ce065f91aa995897b9cab

## 症状
打开一个新的空白会话（`blank: true`, `retainedBy.mainView > 0`, cwd=/ws2）后，`pickCompanySessionTarget` 的 candidates 把 blank 过滤掉 → mainView 分支落空 → 走 defaultWorkspaceId（w1）匹配，返回 w1 的旧公司会话 a。HQ 的身份锚点于是从当前工作区（ws2）跳到另一工作区（ws1）。

> 复核定级（2026-12-21）：blank mainView 存在时身份锚点回落到另一工作区的公司会话 → 用户可见的跨工作区错投（同 BUG-844/892 一类）。

## 运行面
`client`（`packages/company-pack/src/client/contract/workspace-text.ts:490-535`；调用 `client/ux/register-s3-ux.ts:222`、`client/index.ts:492`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { pickCompanySessionTarget } from './packages/company-pack/src/client/contract/workspace-text.ts'
const snap = { byId: {
  a: { id: 'a', cwd: '/ws1', projectionValues: { agentPreset: 'ceo' }, updatedAt: 1 },
  b: { id: 'b', cwd: '/ws2', blank: true, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' }, updatedAt: 2 },
}, projectionsBySession: {} }
const ws = { defaultWorkspaceId: 'w1', items: [
  { workspaceId: 'w1', path: '/ws1', sessionIds: ['a'] }, { workspaceId: 'w2', path: '/ws2', sessionIds: ['b'] },
] }
console.log('picked =', pickCompanySessionTarget(snap, ws)?.id)
EOF
```
实跑输出：
```text
picked = a
```

## 根因与证据
- `packages/company-pack/src/client/contract/workspace-text.ts:520-535`：candidates 先 `.filter(... s.blank !== true ...)`，之后 `const mainView = candidates.find(s => (s.retainedBy?.mainView ?? 0) > 0)` —— blank mainView 已被过滤，mainView 分支永远找不到它。
- 之后 `preferredWs`（defaultWorkspaceId）匹配返回 w1 的 `a` → 跨工作区锚点。
- 调用点 `client/ux/register-s3-ux.ts:222`（openRoleProfile）、`client/index.ts:492`（currentSessionId）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client UI）与 `#1`（纯逻辑）。

- 同类排查：BUG-844 的修复要求 mainView 不得绕过 blank/非公司过滤；这里过滤之后没有「blank mainView 是当前工作区」的补偿支。`activeMainRootId`（company-hq.tsx:965-973）对 mainView 只看 retainedBy、不看 blank。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：在过滤前记下 mainView 的 cwd，作为「当前工作区」优先；或在 blank mainView 存在时不回落到别的 cwd 的会话。补「blank mainView + 另一工作区有公司会话 → 不跨区锚定」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现不再返回 `a`（返回 undefined 或同 cwd 的合法候选）；无 blank mainView 时原优先级不回归。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/workspace-text.ts`、`tests/client/contract/workspace-text.spec.ts`
- 红：修复前 `pnpm test tests/client/contract/workspace-text.spec.ts` 的 BUG-906 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/client/contract/workspace-text.spec.ts` 通过（绿）。
- 提交：commit bbf71c985c270b767b4ce065f91aa995897b9cab
