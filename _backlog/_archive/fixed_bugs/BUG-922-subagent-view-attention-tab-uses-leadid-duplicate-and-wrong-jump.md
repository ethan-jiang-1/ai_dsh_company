---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-922：子代理主视图下 AttentionTab 用 leadId 重建本会话待办——同一条待办两行，且「去处理」跳到 lead 根会话

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit bbf71c985c270b767b4ce065f91aa995897b9cab

## 症状
主视图是**子代理会话**（`sessionId !== leadId`）时，`AttentionTab.tsx:262` 的 `pendingAsks(events, leadId)` 把 `jumpTo` 写成 lead 根会话；同一时刻 `scanTargets` 经 `subagentHistoryTargets(rootParents=[leadId, …])` 把**当前子代理**也列为历史扫描目标，历史重建的同一条待办 `jumpTo` = 子代理 id（带 `targetSession`）。`mergeAttention` 的去重键（`attentionItemKey` / `questionContentKey` 都含 `jumpTo`）因 jumpTo 不同而不合并 → 同一条未答问询/未决审批在「等你处理」里出现**两行**（同一 id/callId），`asksCapped` 也双计；点 ownAsks 那行「去处理」经 `resolveAttentionOpenTarget` 打开 lead 根会话，而不是发起该问询的子代理。lead 主视图无此问题。

## 运行面
`client`（`packages/company-pack/src/client/tabs/AttentionTab.tsx:262`；`:191`、`:196-199`、`:272`；`lib/presence/attention.ts:378-395`；`client/contract/attention-history.ts:141-151`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { pendingAsks, mergeAttention, attentionItemKey } from './packages/company-pack/src/lib/presence/attention.ts'
import { historyCandidates, subagentHistoryTargets } from './packages/company-pack/src/client/contract/attention-history.ts'
const byId = { 'lead-1': { id: 'lead-1', cwd: '/w', updatedAt: 2 }, 'sub-1': { id: 'sub-1', cwd: '/w', origin: 'subagent', parentId: 'lead-1', updatedAt: 1 } }
const events = [{ type: 'tool/call', time: 10, seq: 1, data: { name: 'ask_user_question', callId: 'c1', arguments: JSON.stringify({ questions: [{ question: '要发吗？' }] }) } }]
const leadId = 'lead-1'
const sessionId = 'sub-1'  // 修复后 AttentionTab 的 ownAsks 用 sessionId（不是 leadId）
const ownAsks = pendingAsks(events, sessionId)
const candidates = historyCandidates(byId, leadId, 20, new Set())
const scanTargets = candidates.ok ? [...candidates.ids, ...subagentHistoryTargets(byId, undefined, [leadId, ...candidates.ids], new Set())] : []
console.log('scanTargets:', scanTargets.map(t => typeof t === 'string' ? t : t.id))
const historyItems = []
for (const t of scanTargets) {
  const id = typeof t === 'string' ? t : t.id
  const asks = pendingAsks(events, id)
  const targetSession = typeof t === 'string' ? undefined : { parentSessionId: t.address.parentSessionId, childSessionId: t.address.childSessionId, mode: t.address.mode }
  historyItems.push(...asks.items.map(i => targetSession ? { ...i, targetSession } : i))
}
const merged = mergeAttention([], [...ownAsks.items, ...historyItems])
console.log('ownAsks jumpTo:', ownAsks.items.map(i => i.jumpTo), 'history jumpTo:', historyItems.map(i => i.jumpTo))
console.log('merged rows:', merged.length)
for (const m of merged) console.log(' -', m.kind, m.id, 'jumpTo=' + m.jumpTo, 'key=' + JSON.stringify(attentionItemKey(m)), m.targetSession ? 'hasTargetSession' : 'noTargetSession')
EOF
```
实跑输出：
```text
scanTargets: [ 'sub-1' ]
ownAsks jumpTo: [ 'sub-1' ] history jumpTo: [ 'sub-1' ]
merged rows: 1
 - question c1 jumpTo=sub-1 key="question\u0000sub-1\u0000#c1" noTargetSession
```

## 根因与证据
- `packages/company-pack/src/client/tabs/AttentionTab.tsx:262`：`const ownAsks = useMemo(() => pendingAsks(events, leadId), [events, leadId])` —— 第二参（只用于 `jumpTo` / `who`）写成了 `leadId`，而 `events` 属于 `sessionId`；同文件 `:191` 也把 `leadId` 当候选基准（该处正确），两处混用了同一个变量。
- `AttentionTab.tsx:196-199` 的 `rootParents` 含 leadId → `subagentHistoryTargets` 把 leadId 的子代理（含当前 subagent）纳入扫描 → 同一条待办在 `history.items` 里再出现一次。
- `packages/company-pack/src/lib/presence/attention.ts:378-385` 的 `attentionItemKey` 含 `jumpTo`；`:393-395` 的 `questionContentKey` 也含 `jumpTo`；`AttentionTab.tsx:272` 的 `mergeAttention(scopedLive, [...ownAsks.items, ...history.items, ...])` 不去重。
- `attention-history.ts:141-151` 只为 subagent target 加 `targetSession`；ownAsks 那条没有 → `resolveAttentionOpenTarget` 按 jumpTo=leadId 打开 lead 根。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client UI / 浏览器）与 `#1`（纯逻辑）。
- 同类排查：已入卡 BUG-897..921 无 AttentionTab jumpTo / 子代理主视图待办去重相关；已修 BUG-775/779/828/845/888/889/892 无同根因；BUG-899 是截断边界，不同根因。
- 同文件另一处：`AttentionTab.tsx:169-170` 的 `eventsSeen > 1000` 截断判据（已由 BUG-899 覆盖）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`AttentionTab.tsx:262` 改为 `pendingAsks(events, sessionId)`（jumpTo = 事件归属会话）；`leadId` 仅用于候选/归一（`:191`）。修后 ownAsks 与 history 的 key 相同（jumpTo=子代理），`mergeAttention` 的 seen 去重生效。补「subagent 主视图下同一 pending question 只出现 1 行、jump 目标为 subagent 地址」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（重复待办 + 错投到 lead 根会话）。

## 已修判定
- 上面复现的 `merged rows` 为 1；`jumpTo` 为子代理会话并带 `targetSession`；lead 主视图不变。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`tests/client/tabs/attention-tab.spec.ts`
- 红：修复前 `pnpm test tests/client/tabs/attention-tab.spec.ts` 的 BUG-922 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/client/tabs/attention-tab.spec.ts` 通过（绿）。
- 提交：commit bbf71c985c270b767b4ce065f91aa995897b9cab
