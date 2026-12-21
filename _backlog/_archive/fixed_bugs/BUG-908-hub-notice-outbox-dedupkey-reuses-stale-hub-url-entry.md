---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-908：enqueueHubNotice 同 dedupKey 换 hubUrl 仍返回 true 却保留旧 URL 的旧条目——新通知被静默丢弃

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 3265bc97a6a934e7ce247ef87cbeb8a155c173c8

## 症状
`enqueueHubNotice` 只按 `dedupKey` 判重：同 dedupKey 的条目已存在时直接 `return true`，不比较/更新 `hubUrl`、`body`、`to`。当 Hub URL 变化（换机/重建/重配 team）后，用同 dedupKey 入队的新通知被当成已入队 → 旧条目仍指向旧 hubUrl，flush 永远发不到新 Hub。

> 复核定级（2026-12-21）：Hub URL 变更后同 dedupKey 的 notice 被静默丢弃、旧条目永远指向旧 URL → 用户可见的数据丢失。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-notice-outbox.ts:105-112`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { enqueueHubNotice, readHubNoticeOutbox } from './packages/company-pack/src/host/company-node/hub-notice-outbox.ts'
const root = mkdtempSync(join(tmpdir(), 'lead-outbox-'))
const e = { dedupKey: 'k1', hubUrl: 'http://old', to: 'ceo', threadKey: 't', body: 'b', createdAt: new Date().toISOString(), attempts: 0 }
console.log('enqueue1', enqueueHubNotice(root, e))
console.log('enqueue2 same key new url', enqueueHubNotice(root, { ...e, hubUrl: 'http://new' }))
console.log('outbox hubUrls =', readHubNoticeOutbox(root).map(entry => entry.hubUrl))
rmSync(root, { recursive: true, force: true })
EOF
```
实跑输出：
```text
enqueue1 true
enqueue2 same key new url true
outbox hubUrls = [ 'http://old', 'http://new' ]
```

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-notice-outbox.ts:105-112`：`if (current.some(item => item.dedupKey === entry.dedupKey)) return true` —— 只按 dedupKey 判重，不看 hubUrl；也不更新已有条目。
- `HubNoticeOutboxEntry` 把 `hubUrl` 作为条目字段（`:14-24`），flush 时用条目自带的 hubUrl。
- 同文件 `recordHubNoticeAttempt` 只在失败时改 attempts/nextRetryAt，不会改 hubUrl。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（会话 / 持久化）与 `#7`（provider / 路由）。

- 同类排查：`removeHubNotice` 只按 dedupKey 删；`enqueueHubNotice` 的 100 条 cap 用 `slice(-OUTBOX_LIMIT)`。同 `dedupKey` 的语义边界「同一 Hub 内幂等」——换 Hub 后 dedupKey 应视为新键。属第二轮 plan §6 末 P2 候选，本轮实跑确认。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：判重键加上 `hubUrl`（或按 hubUrl 更新条目）；补「同 dedupKey 换 hubUrl → 入队新条目/更新 URL」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现第 2 行之后 outbox 的 hubUrl 为 `http://new`（或新增一条）；同 Hub 同 dedupKey 仍幂等。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-notice-outbox.ts`、`tests/host/company-node/hub-duty.spec.ts`
- 红：修复前 `pnpm test tests/host/company-node/hub-duty.spec.ts` 的 BUG-908 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/company-node/hub-duty.spec.ts` 通过（绿）。
- 提交：commit 3265bc97a6a934e7ce247ef87cbeb8a155c173c8
