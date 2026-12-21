---
status: 已修
severity: P2
opened: 2026-12-21
---
# BUG-904：同 dutySessionId 两条 needs-owner + 一条 attention question 时三行同时入桶，actionableCount 多算 2

> 严重级别：P2（次要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit bbf71c985c270b767b4ce065f91aa995897b9cab

## 症状
`deriveFourBuckets` 的 needs-owner 去重条件是 `seenDuty.has(dutySessionId) && needsOwnerPerDuty.get(dutySessionId) <= 1`。同一 duty 会话有 ≥2 条 needs-owner 时条件恒假：两条 inbox 行全部入桶，再加一条 live attention question，一共 3 条待答、`actionableCount = 3`（真实只有 1 个待答 question）。用户看到重复条目、角标多算。

## 运行面
`lib`（`packages/company-pack/src/lib/company/collaboration-inbox.ts:982`、`:999-1012`、`:1033`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { deriveFourBuckets, EMPTY_COLLABORATION_INBOX } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const inbox = { ...EMPTY_COLLABORATION_INBOX, dutyAnswered: [
  { consultId: 'c1', toSeat: 'ceo', line: 'x', promptSummary: 'p1', replySummary: 'r1', status: 'needs-owner', createdAt: '2026-12-21T00:00:00Z', fromSeat: 'cto', dutySessionId: 'duty-1' },
  { consultId: 'c2', toSeat: 'ceo', line: 'x', promptSummary: 'p2', replySummary: 'r2', status: 'needs-owner', createdAt: '2026-12-21T00:00:01Z', fromSeat: 'cfo', dutySessionId: 'duty-1' },
] }
const view = deriveFourBuckets({ mode: 'multi-node', self: 'ceo', pendingAttention: [{ kind: 'question', jumpTo: 'duty-1', detail: 'waiting', id: 'q1' }], inbox })
console.log('pendingQuestions', view.pendingQuestions.map(x => x.key))
console.log('actionableCount', view.actionableCount)
EOF
```
实跑输出：
```text
pendingQuestions [ 'attn:q1:question:duty-1:waiting', 'inbox:c1', 'inbox:c2' ]
actionableCount 3
```

## 根因与证据
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:982`：`needsOwnerPerDuty` 按 dutySessionId 计数。
- `:1002`：`if (seenDuty.has(row.dutySessionId) && (needsOwnerPerDuty.get(row.dutySessionId) ?? 0) <= 1) continue` —— count ≥2 时条件恒假，attention 行（`:988` `seenDuty.add(item.jumpTo)`）与全部 inbox 行同时入桶。
- `:1033`：`actionableCount = pendingQuestions.length + openSuggestions + openSignoffs`，随重复线性放大。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑）与 `#9`（client UI 计数）。

- 同类排查：BUG-779 的修复把「同 duty 多 consult」放开（有意），但没有压掉 live attention 行 → 1+N 重复。approval/escalation 不压制 needs-owner 是 BUG-845 有意。属第二轮 plan §6 末 P2 候选，本轮实跑确认。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：当同 duty 已有 live question 时，把 needs-owner 行折叠成一行（或合并成带计数的摘要）；补「同 duty 2 条 needs-owner + 1 question → pendingQuestions 1 条 / actionableCount 1」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否（展示层修复型）**。

## 已修判定
- 上述复现 `pendingQuestions` 只剩 1 条、`actionableCount = 1`；无 attention 行时多条 needs-owner 仍各自可见。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`、`tests/lib/company/collaboration-inbox.spec.ts`
- 红：修复前 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 的 BUG-904 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 通过（绿）。
- 提交：commit bbf71c985c270b767b4ce065f91aa995897b9cab
