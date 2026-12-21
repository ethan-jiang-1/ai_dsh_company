---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-882：`outboundConsults` 持久只留最近 50 条——重启后旧 consult 的 owner-answer 被当「伪造通知」永久丢弃

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit f18a9c7aacd13075d787c171061c6670598af63d

## 症状
节点累计发出 >50 条 consult 后，持久化 `outboundConsults` 被 `capRecent` 裁到 50（`collaboration-inbox.ts:544-551` + `:322-326`）。同进程还有 `index.ts:132-143` 的 500 条内存 Map 掩盖；**Host 重启后 Map 为空**，此时旧 consult 的 owner-answer 到达：`duty-host.ts:177-187` 的 `matchesOutboundConsult` 只在 inbox 里找 → 找不到 → `deliverOwnerAnswerNotice`（`:375-380`）返回 `true`（"dropped"）→ notice-router 随后 `advanceNoticeSeq` 把它记成已见，**既不入 pendingOwnerAnswers 也不重试，永久丢失**。重启窗口外的 owner 作答全部丢失。

## 运行面
`lib` + `host`（`packages/company-pack/src/lib/company/collaboration-inbox.ts:544-551`；`host/company-node/duty-host.ts:177-187`、`duty-host.ts:375-380`；`src/index.ts:132-149` 的内存 500 与持久 50 不对称）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { EMPTY_COLLABORATION_INBOX, recordOutboundConsult, parseCollaborationInbox } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
let inbox = EMPTY_COLLABORATION_INBOX
for (let i = 0; i < 60; i += 1) inbox = recordOutboundConsult(inbox, { consultId: `consult-${String(i)}`, toSeat: 'cfo', threadKey: `thread-${String(i)}`, createdAt: '2026-12-21T00:00:00.000Z' })
const ids = (inbox.outboundConsults ?? []).map(e => e.consultId)
console.log('count', ids.length, 'has consult-0:', ids.includes('consult-0'), 'first kept:', ids[0])
const round = parseCollaborationInbox(JSON.stringify(inbox))
console.log('after parse has consult-0:', (round.outboundConsults ?? []).some(e => e.consultId === 'consult-0'))
EOF
```
实跑输出：
```text
count 50 has consult-0: false first kept: consult-10
after parse has consult-0: false
```

## 根因与证据
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:544-551`：`recordOutboundConsult` 用全局 `capRecent`（`COLLABORATION_INBOX_MAX_ITEMS = 50`，:10）→ 第 51 条起最旧 consult 被丢。
- `packages/company-pack/src/host/company-node/duty-host.ts:177-187`、`duty-host.ts:375-380`：`matchesOutboundConsult` 查不到 → `deliverOwnerAnswerNotice` 直接 `return true`（被当成功消费，不排 pendingOwnerAnswers）。
- `packages/company-pack/src/index.ts:132-149`：内存 `outboundConsults` Map 上限 500（可容忍），持久 50 → 重启后窗口骤缩。
- 与 `parseSignoffList` 全局 cap 是不同字段、不同失败面（那条是读回丢签核请求），同类但非重复。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（纯逻辑 / cap）与 `#6`（持久化状态）。
- 同类排查：`pendingOwnerAnswers` 也是全局 50 cap（`:418-424`）但有 7 天 TTL，影响较小；`outboundConsults` 与 `index.ts` 的内存 Map 双轨口径不对称。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`outboundConsults` 不随 50 条通用 cap 裁（或与内存 500 对齐并做 TTL/按席位）；查不到 outbound 关联的 owner-answer 不应直接当伪造 `return true` 丢掉——至少保留为 pending / 告警。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（owner 作答永久丢失）。

## 已修判定
- 60 条 consult 后重启，`consult-0` 仍在 outbound 集合（或 cap ≥ 500）；
- 旧 consult 的 owner-answer 在重启后仍能匹配并唤醒；真正未关联的伪造通知仍被拒。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`、`tests/lib/company/collaboration-inbox.spec.ts`
- 红：修复前 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 通过（绿）。
- 提交：commit f18a9c7aacd13075d787c171061c6670598af63d
