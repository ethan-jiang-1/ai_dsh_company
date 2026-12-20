---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-775：多节点四桶派生只认 question/approval，`escalation` 待办在 HQ 消失且角标少算

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`pendingItems` 的注意力条目包含 `question` / `approval` / `escalation`（`completion` 在更早处被过滤）；旧单机 HQ 直接把 `pendingItems` 全量渲染并把 `pendingItems.length` 作为待办角标。切到多节点后，`deriveFourBuckets` 只接收 `kind === 'question' || kind === 'approval'`，所以 `escalation`（子代理升级消息）既不渲染、也不计入 `actionableCount`。多节点用户会漏掉需要本人处理的升级项，角标也显示 0。

## 运行面
`lib` 纯派生（`packages/company-pack/src/lib/company/collaboration-inbox.ts`）＋ `client`（`company-hq.tsx` 的多节点分支与角标）。

## 复现
```sh
node --import tsx/esm -e "
import { deriveFourBuckets, EMPTY_COLLABORATION_INBOX } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const v = deriveFourBuckets({
  mode: 'multi-node', self: 'ceo', inbox: EMPTY_COLLABORATION_INBOX,
  pendingAttention: [{ kind: 'escalation', jumpTo: 's-1', detail: 'Subagent needs a decision' }],
})
console.log(JSON.stringify({ actionableCount: v.actionableCount, pendingQuestions: v.pendingQuestions }))
"
```
实跑输出：
```text
{"actionableCount":0,"pendingQuestions":[]}
```

## 根因与证据
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:628-637` 过滤只放行 `question` / `approval`，`escalation` 被直接跳过。
- `packages/company-pack/src/client/ux/company-hq.tsx:1395-1397` 的 `pendingItems` 只过滤 `completion`，证明 `escalation` 会到达 `pendingAttention`；同文件 `1569` 行在多节点把角标改为 `fourBuckets.actionableCount`；多节点分支（约 `1720` 起）用四桶取代旧 `pendingItems` 列表，因此它彻底不可见。
- `escalation` 的来源与语义见 `lib/presence/attention.ts:184-201`（以 `ESCALATION_MARK` 开头的 lead/subagent 消息）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#9`（client UI）＋ `#1`（纯派生丢条目）。
- 同类排查：`completion` 在进入四桶前已被 `pendingItems` 过滤（不算本卡）；`seenDuty` 对同 `dutySessionId` 多处 `needs-owner` 的合并是另一根因，见 BUG-779。单机分支仍渲染旧 `pendingItems`，不受影响。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：四桶派生对所有既定 attention 类型保序保量（或把 `escalation` 作为第五类明确渲染并计入角标）；统一多节点/单机的待办计数口径，加入该 kind 的回归夹具。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（多节点公开 UI 行为）。

## 已修判定
- `deriveFourBuckets` 输入 `escalation` 后 `actionableCount` 至少为 1 且四桶 UI 有可见条目（或明确归入既有桶），多节点角标与渲染一致；
- 单机与多节点均显示该 escalation 条目，无重复/丢失。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`
- 红：修复前同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 中 BUG-775 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
