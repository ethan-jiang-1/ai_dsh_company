---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-857：`upsertSignoffRequest` 允许跨席位覆盖打开中的签核请求、劫持回执并触发全局 FIFO 驱逐 DoS

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`BUG-807` 加固了 `signoff-receipt`、`suggestion-receipt`、`chairmanPinned` 与 `owner-answer` 的来源绑定，但 `upsertSignoffRequest` 仅跳过 `existing?.status === 'decided'`，未校验 `existing.fromSeat === entry.fromSeat`，也未拒绝覆写打开中（`open`）的请求：
1. 任意被攻陷或异常的同辈席位（如 `vp-sales`）只需发送同 `requestId` 的 `signoff-request` 通知，即可把 `ceo` 发起的打开中请求篡改替换（`summary`/`deliverableSlug`/`fromSeat` 全变），并在审批后将 `signoff-receipt`（`signoff-tool.ts:337`）劫持发回 `vp-sales`；
2. `capRecent` 按全局 50 条 FIFO 截断，任一席位发 50 条垃圾签核请求即可驱逐 `ceo` 等合法打开中的待签请求；发送 1 条同 `line`/同 `deliverableSlug` 伪造请求即可让匹配退化为 `ambiguous` DoS。

## 运行面
`lib` + `host`（`packages/company-pack/src/lib/company/collaboration-inbox.ts`、`packages/company-pack/src/host/company-node/notice-router.ts`、`packages/company-pack/src/host/commands/signoff-tool.ts`）。

## 复现
连续以 `from: 'ceo'` 与 `from: 'vp-sales'` 投递同 `requestId: 'req-1'` 的签核请求：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { EMPTY_COLLABORATION_INBOX, upsertSignoffRequest } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const s1 = upsertSignoffRequest(EMPTY_COLLABORATION_INBOX, { hubMessageId: 'm1', requestId: 'req-1', from: 'ceo', line: 'Margin', summary: 'Approve 18%', status: 'open', at: 1 })
const s2 = upsertSignoffRequest(s1, { hubMessageId: 'm2', requestId: 'req-1', from: 'vp-sales', line: 'Margin', summary: 'TAMPERED', status: 'open', at: 2 })
console.log(s2.signoffRequests.map(({ requestId, from, summary }) => ({ id: requestId, from, summary })))
EOF
```
实跑结果：`[ { id: 'req-1', from: 'vp-sales', summary: 'TAMPERED' } ]`。

## 根因与证据
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:485-497`：`upsertSignoffRequest` 按 `hubMessageId || requestId` 命中旧项后仅在 `existing?.status === 'decided'` 时返回，未校验 `fromSeat` 且未保护已存在的 `open` 请求；直接通过 `capRecent` 按全局上限 50 截断。
- `packages/company-pack/src/host/commands/signoff-tool.ts:333-348`：签核回执按最终被覆盖后的 `matched.fromSeat` 路由发送。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（收件箱状态机 / 跨席位来源校验）与 `#13`（HITL 治理完整性）。
- 同类排查：`BUG-807` 遗漏了 `signoff-request` 入站 upsert；对照 `notice-router.ts:117-123` 的 `suggestion` 已拒绝覆盖既有打开条目。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`upsertSignoffRequest` 遇到已存在的同 `requestId` 条目时，若 `existing.fromSeat !== entry.fromSeat` 或 `existing.status === 'open'` 且非幂等重投则一律拒绝覆盖并记告警；`capRecent` 优先保留 `open` 条目（仅优先淘汰 `decided` 旧记录）并考虑按发送席位限额防洪。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（跨席位篡改签核内容、劫持批准回执并可驱逐合法待签请求）。

## 已修判定
- 不同 `fromSeat` 投递同 `requestId` 的 `signoff-request` 时原请求与回执接收方完整保留；
- 50 条垃圾或已完结记录不会驱逐仍在 `open` 的合法签核请求。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`、`packages/company-pack/src/host/commands/signoff-tool.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/lib/company/collaboration-inbox.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
