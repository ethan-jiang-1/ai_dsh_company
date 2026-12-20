---
status: 已修
severity: P2
opened: 2026-12-20
---

# BUG-795：`outboundBySeat` 每个席位只保留最后一条发出的建议，早先建议/回执状态在席位墙消失

> 严重级别：P2（次要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`deriveFourBuckets` 构造 `outboundBySeat: Partial<Record<RoleId, OutboundSuggestionEntry>>` 时对 `inbox.outboundSuggestions` 循环赋值 `outboundBySeat[entry.toSeat] = entry`，同一个目标席位的多条 outbound suggestion 只剩遍历顺序的最后一条。 HQ 席位墙（`company-hq.tsx:2492-2495`）只拿这个单条值渲染 `data-hq-outbound-suggestion` 标签。因此 CEO 同日给 CFO 发 2 条建议、第 1 条已被采纳、第 2 条还在等时，席位墙只显示“已提建议（待对方处理）”，第 1 条“已采纳”状态和它的记录永远不可见（`outboundSuggestions` 本身仍在 inbox 里）。

## 运行面
`lib` 纯派生（`packages/company-pack/src/lib/company/collaboration-inbox.ts:661-664`）＋ `client`（`company-hq.tsx:2492-2512`）。

## 复现
```sh
node --import tsx/esm -e "
import { deriveFourBuckets, EMPTY_COLLABORATION_INBOX } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const inbox = { ...EMPTY_COLLABORATION_INBOX, outboundSuggestions: [
  { suggestionId: 's1', toSeat: 'cfo', localRecordId: 'r1', expectation: 'first', chairmanPinned: false, status: 'adopted', createdAt: 't' },
  { suggestionId: 's2', toSeat: 'cfo', localRecordId: 'r2', expectation: 'second', chairmanPinned: false, status: 'sent', createdAt: 't' },
] }
const v = deriveFourBuckets({ mode: 'multi-node', self: 'ceo', pendingAttention: [], inbox })
console.log(Object.fromEntries(Object.entries(v.outboundBySeat).map(([k, x]) => [k, x.suggestionId])))
"
```
实跑输出：
```text
{ cfo: 's2' }
```

## 根因与证据
- `collaboration-inbox.ts:661-664`：循环直接按 `toSeat` 覆盖写；`colleagueSuggestions`（收到）用数组全部保留，发出去的却丢历史；UI 只读 `outboundBySeat[roleId]` 单一对象（`company-hq.tsx:2492-2495`）。
- 数据本身未丢（`inbox.outboundSuggestions` 数组还在），所以不是持久化问题，而是派生+UI 的可见性丢失。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（派生逻辑）＋ `#9`（UI 可见性）。
- 同类排查：`outboundSuggestions` 的 50 条 cap 之外没有其他 UI 入口；之前建议的状态可以在 `applySuggestionReceipt` 正确更新但被 UI 掩盖。`pendingQuestions` 的 `seenDuty` 去重是另一个根因（BUG-779）。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：派生返回 `outboundBySeat: Record<RoleId, readonly OutboundSuggestionEntry[]>`，UI 按状态列出或至少显示汇总（open/adopted/rejected 计数）；不要以最后一条覆盖。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（展示层修复型）。

## 已修判定
- 同 seat 有多条 outbound suggestion 时，席位墙仍可看到已采纳/被拒/待处理各自状态（或汇总），不再被最后一条覆盖；
- 新增两条同目标建议的派生/渲染回归用例。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`
- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：修复前同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 中 BUG-795 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
