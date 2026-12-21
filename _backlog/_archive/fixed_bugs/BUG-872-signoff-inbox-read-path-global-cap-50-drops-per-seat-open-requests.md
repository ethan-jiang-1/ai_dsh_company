---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-872：`parseSignoffList` 读回仍用全局 `capRecent(50)`——BUG-857 的按席位保留在重启读回时被撤销，别人的待签核请求被静默删掉

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit f18a9c7aacd13075d787c171061c6670598af63d

## 症状
写路径 `capSignoffRequests`（`collaboration-inbox.ts:485-503`）已按 `fromSeat` 分桶、每席位可保留 50 条 open 请求（总量可 >50）；但重启读回走 `parseSignoffList`，末尾仍 `return capRecent(out)`（:809）取**全局最后 50 条**。任一席位发 50 条 open signoff-request 后，其他席位更早的 open 请求在下次读回时被静默删掉 → `signoff-tool` 按 requestId 匹配得到 `stale-request-id`、按 line 也找不到 → 合法签核无法回执，请求方永远收不到 receipt。

## 运行面
`lib`（`packages/company-pack/src/lib/company/collaboration-inbox.ts` 的 `parseSignoffList`；写路径 `capSignoffRequests` / `upsertSignoffRequest`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { EMPTY_COLLABORATION_INBOX, upsertSignoffRequest, parseCollaborationInboxResult } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
let inbox = EMPTY_COLLABORATION_INBOX
inbox = upsertSignoffRequest(inbox, { hubMessageId: 'm-ceo', requestId: 'req-ceo', fromSeat: 'ceo', line: 'margin', summary: 'ceo open request', status: 'open', createdAt: '2026-12-21T00:00:00.000Z' })
for (let i = 0; i < 50; i++) inbox = upsertSignoffRequest(inbox, { hubMessageId: `m-vp-${i}`, requestId: `req-vp-${i}`, fromSeat: 'vp-sales', line: `line ${i}`, summary: 'spam', status: 'open', createdAt: '2026-12-21T00:00:01.000Z' })
console.log('before:', { total: inbox.signoffRequests.length, ceoBefore: inbox.signoffRequests.some(r => r.requestId === 'req-ceo') })
const roundtrip = parseCollaborationInboxResult(JSON.stringify(inbox))
if (roundtrip.ok) console.log('after parse:', { total: roundtrip.snapshot.signoffRequests.length, ceoAfter: roundtrip.snapshot.signoffRequests.some(r => r.requestId === 'req-ceo'), firstRequest: roundtrip.snapshot.signoffRequests[0]?.requestId })
EOF
```
实跑输出：
```text
before: { total: 51, ceoBefore: true }
after parse: { total: 50, ceoAfter: false, firstRequest: 'req-vp-0' }
```

## 根因与证据
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:809`：`parseSignoffList` 的 `return capRecent(out)`（全局最近 50）与写路径 `capSignoffRequests` 的「按席位 50」口径不一致。
- `capSignoffRequests`（:485-503）允许每席位 50 → 总量最多 6×50；`upsertSignoffRequest`（:505-521）之后 `signoffRequests` 已 >50，`parseCollaborationInboxResult` → `boundCollaborationInbox` → `parseCollaborationInbox` 读回时被 `capRecent` 截掉数组前段（按插入顺序，正是更早的合法请求）。
- 该 cap 只在内存态生效到下次读盘：`readCollaborationInboxState` 走解析 → 重启即丢。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（纯逻辑 / 编解码）与 `#6`（持久化 / 迁移）。
- 同类排查：把 `parse*List` 的 cap 与对应 `upsert*` 的 cap 逐个对拍——`dutyAnswered`/`suggestions`/`outboundSignoffs`/`pendingOwnerAnswers`/`corrections` 都是 50 一致，只有 `signoffRequests` 写路径改成按席位分桶而读路径没跟上。`BUG-857` 修的是写路径 FIFO 驱逐与跨席覆盖（`capSignoffRequests`），本卡是它的修复在**读回解析层**被撤销（重启后重新可利用），根因行不同。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`parseSignoffList` 改为复用同一 `capSignoffRequests`（按 `fromSeat` 分桶 + 优先 open），不要全局 `capRecent`；补「写→JSON→parse 往返后另一席位的 open 请求仍在」的 spec。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（重启后合法签核请求被静默删除、无法回执）。

## 已修判定
- 上述复现的 `after parse` 仍含 `req-ceo` 且 `total === 51`；写路径的按席位保留语义在读回后成立；
- 单一席位 50 条 open 的既有 cap 行为不回归。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`、`tests/lib/company/collaboration-inbox.spec.ts`
- 红：修复前 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 通过（绿）。
- 提交：commit f18a9c7aacd13075d787c171061c6670598af63d
