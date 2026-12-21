---
status: 已修
severity: P2
opened: 2026-12-21
---
# BUG-903：boundCollaborationInbox 的字节预算漏了 seenNoticeIds/outboundConsults——bound 后仍 >1MB，越过 2MiB 读上限时四桶整页消失

> 严重级别：P2（次要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 3265bc97a6a934e7ce247ef87cbeb8a155c173c8

## 症状
`boundCollaborationInbox` 的 `bucketKeys` 只列 7 个条目桶，不含 `seenNoticeIds` 与 `outboundConsults`；`clipInboxStrings` 只把每条字符串剪到 4000 字符（`COLLABORATION_INBOX_TEXT_LIMIT`），2000 条 `seenNoticeIds` 仍可撑到 ~8MB。实跑：300 条 4004 字符 id 的 inbox 在 `boundCollaborationInbox` 前后 = 1,202,290 → 1,201,090 字节（预算常量 1,000,000 名不副实）。继续增长越过 vendor `workspace-files` 默认 `maxBytes` 2 MiB 后，客户端 `readWorkspaceFile` 返回 !ok → `inboxProblem='unreadable'` → 四桶不显示。

## 运行面
`lib`（`packages/company-pack/src/lib/company/collaboration-inbox.ts:363-380`；读取上限 `vendor/dsh/packages/api/workspace-files/src/index.ts:225` 默认 2 MiB）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { EMPTY_COLLABORATION_INBOX, boundCollaborationInbox, advanceNoticeSeq } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
let inbox = EMPTY_COLLABORATION_INBOX
for (let i = 0; i < 300; i++) inbox = advanceNoticeSeq(inbox, i + 1, 'n'.repeat(4000) + String(i).padStart(4, '0'))
console.log('seen', inbox.seenNoticeIds.length, 'bytes before', JSON.stringify(inbox).length, 'after bound', JSON.stringify(boundCollaborationInbox(inbox)).length)
EOF
```
实跑输出：
```text
seen 300 bytes before 1202290 after bound 1201090
```

## 根因与证据
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:363-380`：`bucketKeys` 只有 `suggestions/outboundSuggestions/corrections/dutyAnswered/outboundSignoffs/signoffRequests/pendingOwnerAnswers`，`seenNoticeIds` 与 `outboundConsults` 不在任何可驱逐桶里；while 循环挑最大桶时永远选不到它们。
- `clipInboxStrings`（`:334-348`）只做逐串 4000 字符裁剪，不限制 `seenNoticeIds` 总字节。
- 消费端：`client/ux/company-hq.tsx:1140` 用 `COLLABORATION_INBOX_READ_LIMIT`（4500 行）读单行 JSON → vendor `cutPage` 的 maxBytes 2 MiB 超限抛错 → `inboxProblem`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（会话 / 持久化 / 预算）与 `#11`（性能敏感路径）。

- 同类排查：`boundCollaborationInbox` 的 `bucketKeys` 是唯一预算判据；`SEEN_NOTICE_ID_LIMIT` 2000 条来自 `advanceNoticeSeq`（`:408`）；`outboundConsults` 也有 `OUTBOUND_CONSULT_MAX_ITEMS` 500 的条目上限但无字节预算。属第二轮 plan §6 末 P2 候选，本轮实跑确认。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：把 `seenNoticeIds` / `outboundConsults` 纳入字节预算（可驱逐最旧项），或给它们单独的字节上限；补「大 seenNoticeIds → bound 后 ≤ 1MB」的负例。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否（边界 / 预算修复型）**。

## 已修判定
- 上述复现 `after bound` ≤ 1,000,000；`seenNoticeIds` 仍保留最近 2000 条的正常语义。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`、`tests/lib/company/collaboration-inbox.spec.ts`
- 红：修复前 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 的 BUG-903 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 通过（绿）。
- 提交：commit 3265bc97a6a934e7ce247ef87cbeb8a155c173c8
