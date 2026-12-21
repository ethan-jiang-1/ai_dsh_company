---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-888：`capSignoffRequests` 的 `decided.slice(-room)` 在 `room === 0` 时退化成 `slice(0)`——50 条 open 后 decided 记录永不淘汰、每席上限被绕过

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit f18a9c7aacd13075d787c171061c6670598af63d

## 症状
某席位已有 50 条 open 签核请求时，后续 `decided` 记录全部保留（本应只保留 `room=0` 条）。`signoffRequests` 数组可无限增长；达到全局 1MB 字节预算后 `boundCollaborationInbox` 开始按桶驱逐，可能连带挤出其它桶的待办。`room === 0` 时 `decided.slice(-0)` 在 JS 中等价 `decided.slice(0)` → 全量保留。

## 运行面
`lib`（`packages/company-pack/src/lib/company/collaboration-inbox.ts:497-500`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { EMPTY_COLLABORATION_INBOX, upsertSignoffRequest } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
let inbox = EMPTY_COLLABORATION_INBOX
const row = (i, status = 'open') => ({ hubMessageId: `m-${i}`, requestId: `r-${i}`, fromSeat: 'ceo', line: `line ${i}`, summary: `summary ${i}`, status, createdAt: `2026-12-21T00:00:${String(i % 60).padStart(2, '0')}Z`, ...(status === 'decided' ? { decision: 'approved', signoffPath: `p-${i}`, decidedAt: '2026-12-21T00:01:00Z' } : {}) })
for (let i = 0; i < 50; i++) inbox = upsertSignoffRequest(inbox, row(i))
console.log('after 50 open:', inbox.signoffRequests.length)
inbox = upsertSignoffRequest(inbox, row(50, 'decided'))
console.log('after 1 decided:', inbox.signoffRequests.length, 'open=', inbox.signoffRequests.filter(x => x.status === 'open').length)
for (let i = 51; i < 70; i++) inbox = upsertSignoffRequest(inbox, row(i, 'decided'))
console.log('after 20 more decided:', inbox.signoffRequests.length)
EOF
```
实跑输出：
```text
after 50 open: 50
after 1 decided: 51 open= 50
after 20 more decided: 70
```

## 根因与证据
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:497-500`：
  `const room = Math.max(0, COLLABORATION_INBOX_MAX_ITEMS - keptOpen.length)` → `for (const item of decided.slice(-room)) keep.add(item)`；`room === 0` 时 `slice(-0) === slice(0)` 取全量。
- 应写成 `room === 0 ? [] : decided.slice(-room)`。
- 同文件其它 `slice(-常量)` 的常量均为正；`capRecent` 正确。`BUG-857` 修的是跨席位覆盖/驱逐，这是该修复引入的新 off-by-zero；`BUG-872` 是读回路径的全局 cap，另一处。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（纯逻辑 / 边界）与 `#6`（持久化 / 预算）。
- 同类排查：全仓 `slice(-room)` 仅此一处；`boundCollaborationInbox` 的字节预算驱逐会被这个无界增长触发（挤出其它桶的待办）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`room === 0 ? [] : decided.slice(-room)`；补「50 open + N decided 后数组仍 ≤50」的边界 spec。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（每席上限失效、无界增长触发跨桶驱逐）。

## 已修判定
- 上面复现的 `after 20 more decided` 仍为 50（open 50 + decided 0）；open 少于 50 时 decided 的正常保留不回归。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`、`tests/lib/company/collaboration-inbox.spec.ts`
- 红：修复前 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 通过（绿）。
- 提交：commit f18a9c7aacd13075d787c171061c6670598af63d
