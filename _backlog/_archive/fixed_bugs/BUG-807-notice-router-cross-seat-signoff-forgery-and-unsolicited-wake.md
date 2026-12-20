---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-807：`notice-router` 缺失 `fromSeat` 校验，导致跨席位伪造签核、冒充董事长置顶与无关联唤醒全权会话

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
入站 Hub 通知路由 `routeIncomingHubNotice` 与收件箱应用函数完全信任发送方 JSON 载荷且不校验 `message.fromSeat` 或会话关联：
1. **发起人/第三席位远程关闭签核人的待审批签核**：`ceo`（或任意席位）向 `cfo` 发 `signoff-receipt` 携带 `cfo` 待批 `requestId`，`applySignoffReceipt` 直接把 `cfo` 本地 `signoffRequests` 翻为 `status: 'decided', decision: 'allowed-once'`，绕过人类签核并让后续 `request_signoff` 报 `stale-request-id`；
2. **第三席位伪造回执**：`cmo` 可向 `ceo` 发送带 `cfo` `requestId`/`suggestionId` 的 `signoff-receipt`/`suggestion-receipt`（源码实证：`applySignoffReceipt`/`applySuggestionReceipt` 均未核对 `fromSeat === item.toSeat`）；
3. **非 CEO 伪造董事长置顶**：`cmo` 发送带 `chairmanPinned: true` 的 `suggestion` 通知即在对方收件箱获得董事长置顶权重；
4. **无关联唤醒全权 owner/duty 会话**：任意同行席位向 `POST /notices` 发纯文本或 `owner-answer` 载荷，`threadKey` 填受害人实时 owner `sessionId`（或可推导 `duty-*` id），无需任何在途 consult 即直接调 `agent.followup(...)` 唤醒对方全权会话注入提示词。

## 运行面
`host` + `lib`（`notice-router.ts`、`collaboration-inbox.ts` 与 `duty-host.ts` 的 `deliverOwnerAnswerNotice`）。

## 复现
HEAD `79963262` 动态实跑（`cfoOwnSignoffHijackedByCeo` 与 `cmoForgedChairmanPinned` 已动态复现；出站回执伪造与 `deliverOwnerAnswerNotice` 无关联唤醒由源码实证）：
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { routeIncomingHubNotice } from './packages/company-pack/src/host/company-node/notice-router.ts'
import { readCollaborationInbox, updateCollaborationInbox } from './packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { encodeHubNoticePayload, upsertSignoffRequest } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const cfoWs = mkdtempSync(join(tmpdir(), 'r1-forged-'))
try {
  mkdirSync(join(cfoWs, '.dsh-company'), { recursive: true })
  updateCollaborationInbox(cfoWs, cur => upsertSignoffRequest(cur, {
    hubMessageId: 'm-orig', requestId: 'req-99', fromSeat: 'ceo', line: 'Margin', summary: 'Approve 50% discount',
    status: 'open', createdAt: '2026-12-20T00:00:00Z', deliverableSlug: '2026-deal',
  }))
  const base = { kind: 'notice', state: 'sent', toSeat: 'cfo', threadKey: 't1', createdAt: '2026-12-20T00:01:00Z' }
  routeIncomingHubNotice({ workspace: cfoWs, message: { ...base, id: 'm-forge', seq: 1, fromSeat: 'ceo',
    body: encodeHubNoticePayload({ kind: 'signoff-receipt', requestId: 'req-99', role: 'cfo', decision: 'allowed-once',
      path: '.dsh-company/deliverables/2026-deal/signoffs/cfo.md', decidedAt: '2026-12-20T00:01:00Z' }) }, deliverOwnerAnswer: () => true })
  routeIncomingHubNotice({ workspace: cfoWs, message: { ...base, id: 'm-pin', seq: 2, fromSeat: 'cmo',
    body: encodeHubNoticePayload({ kind: 'suggestion', suggestionId: 's-pin', role: 'cfo', work: 'x', expectation: 'y', body: 'z', chairmanPinned: true }) }, deliverOwnerAnswer: () => true })
  const snap = readCollaborationInbox(cfoWs)
  console.log({ cfoOwnSignoffHijackedByCeo: snap.signoffRequests[0], cmoForgedChairmanPinned: snap.suggestions[0]?.chairmanPinned })
} finally { rmSync(cfoWs, { recursive: true, force: true }) }
"
```
实跑输出（前两项分别在 `POC-3` 两次实跑中确认）：
```text
cfoOwnSignoffHijackedByCeo: {
  hubMessageId: 'm-orig',
  requestId: 'req-99',
  fromSeat: 'ceo',
  line: 'Margin',
  summary: 'Approve 50% discount',
  status: 'decided',
  createdAt: '2026-12-20T00:00:00Z',
  deliverableSlug: '2026-deal',
  decision: 'allowed-once',
  signoffPath: '.dsh-company/deliverables/2026-deal/signoffs/cfo.md',
  decidedAt: '2026-12-20T00:01:00Z'
}
cmoForgedChairmanPinned: true
```
说明：出站 `outboundSignoffs` 被第三席位伪造（`ceoOutboundCfoSignoffForgedByCmo`）在本轮快测脚本因入参形态返回 `undefined` 未复跑，系经源码 `collaboration-inbox.ts:483-506` 与 `notice-router.ts:164-175` 静态核对确认。

## 根因与证据
- `packages/company-pack/src/host/company-node/notice-router.ts:73-175`：`:124` 直接信任 `payload.chairmanPinned === true`（未要求 `fromSeat === 'ceo'`）；`:136-140` 与 `:164-175` 处理 `suggestion-receipt`/`signoff-receipt` 时从未传递或核验 `message.fromSeat`。
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:429-445, 483-506`：`applySignoffReceipt` 同时改写入站 `signoffRequests` 与出站 `outboundSignoffs`，且不验证回执来自 `item.toSeat`。
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:198-201`：任意不以 `HUB_NOTICE_PREFIX` 开头的纯文本都被解为 `{ kind: 'owner-answer', text: raw }`。
- `packages/company-pack/src/host/company-node/duty-host.ts:318-339`：`deliverOwnerAnswerNotice` 不核验 `parentId`/`consultId` 是否匹配本会话向 `fromSeat` 发出的在途 consult，也不拒绝 `duty-*` 目标会话。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（通知协议与收件箱契约）与 `#13`（签核治理与零无端唤醒不变量）。
- 同类排查：现有 `tests/host/company-node/collaboration-inbox-store.spec.ts:201` 实际上向同一工作区的 `signoffRequests` 发送回执，把不安全行为误钉进单测。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`applySignoffReceipt`/`applySuggestionReceipt` 仅更新**出站**数组并严格要求 `message.fromSeat === item.toSeat` 与 `payload.role === message.fromSeat`；`chairmanPinned` 仅在 `message.fromSeat === 'ceo'` 时生效；`deliverOwnerAnswerNotice` 必须绑定经验证的在途 consult（匹配 `consultId`/`parentId` 与 `fromSeat`）且禁止唤醒 `duty-*` 会话，拒绝未带协议头的纯文本唤醒。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（破坏签核治理、席位权威与零无端唤醒不变量）。

## 已修判定
- `ceo`/第三席位发往签核人的 `signoff-receipt` 不得修改 `signoffRequests`；第三席位回执不得修改他人的 `outboundSignoffs`/`outboundSuggestions`；
- 非 CEO 席位发送 `chairmanPinned: true` 后落盘仍为 `false`；无在途 consult 关联的 `owner-answer`/纯文本不得唤醒 owner 或 `duty-*` 会话；补齐负例单测。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`
- 改动面：`packages/company-pack/src/host/company-node/notice-router.ts`
- 改动面：`packages/company-pack/src/host/company-node/owner-answer-relay.ts`
- 改动面：`packages/company-pack/src/host/company-node/provider.ts`
- 改动面：`packages/company-pack/src/host/company-node/duty-host.ts`
- 改动面：`packages/company-pack/src/index.ts`
- 红：修复前同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts tests/host/company-node/collaboration-inbox-store.spec.ts tests/host/company-node/owner-answer-relay.spec.ts tests/host/company-node/duty-host.spec.ts` 对应 BUG 回归断言为红（旧实现接受无信封纯文本、允许非 CEO 置顶、允许回执改写 signoffRequests 并跳过 fromSeat/role 核验及 outboundConsults 关联。）。
- 绿：修复后同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts tests/host/company-node/collaboration-inbox-store.spec.ts tests/host/company-node/owner-answer-relay.spec.ts tests/host/company-node/duty-host.spec.ts` 通过（纯文本拒收、chairmanPinned 限 ceo、signoff-receipt 仅改匹配 outboundSignoffs、owner-answer 强绑定 outboundConsults 且拒 duty-*。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
