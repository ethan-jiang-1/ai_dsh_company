---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-776：收件箱 JSON 超过 2 MiB 读取上限后，HQ 四桶整面被静默清空

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`POST /notices` 的单条 notice 允许最大约 2 MB；`routeIncomingHubNotice` 把 `suggestion` 的 `body` 原样存进本地 `.dsh-company/collaboration-inbox.json`（50 条 cap 只限条数，不限字节）。两条各 1.5 MB `body` 的 suggestion 到齐后本地 JSON 达到 3,000,549 字节，超过 vendor `workspaceFiles.read` 的默认 `maxBytes = 2 MiB` 上限。之后 `company-hq.tsx` 的 `readWorkspaceFile(primaryId, collaborationInbox, 4500)` 读取失败（或 `eof=false`），`setCollaborationInbox(... : EMPTY_COLLABORATION_INBOX)` 把四桶全部置空：待答问题、签字请求、同事建议、更正**全部静默消失**，角标也归 0。

## 运行面
`host` 的 inbox 写入（`packages/company-pack/src/host/company-node/notice-router.ts`）＋ `client` 的 inbox 读取（`packages/company-pack/src/client/ux/company-hq.tsx:1112-1123`、`read-limits.ts`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, writeFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { routeIncomingHubNotice } from './packages/company-pack/src/host/company-node/notice-router.ts'
import { readCollaborationInbox } from './packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { encodeHubNoticePayload } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-big-inbox-'))
mkdirSync(join(ws, '.dsh-company'), { recursive: true })
const big = 'a'.repeat(1_500_000)
for (let i = 0; i < 2; i += 1) {
  routeIncomingHubNotice({
    workspace: ws, self: 'ceo',
    message: { id: 'notice-' + i, seq: i + 1, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't-' + i, kind: 'notice', state: 'sent',
      body: encodeHubNoticePayload({ kind: 'suggestion', suggestionId: 'sug-' + i, expectation: 'e', body: big }) },
    deliverOwnerAnswer: () => {},
  })
}
const p = join(ws, '.dsh-company', 'collaboration-inbox.json')
console.log({ bytes: statSync(p).size, over2MiB: statSync(p).size > 2 * 1024 * 1024, suggestions: readCollaborationInbox(ws).suggestions.length })
"
```
实跑输出：
```text
{ bytes: 3000549, over2MiB: true, suggestions: 2 }
```

## 根因与证据
- `notice-router.ts:55-89` 把 `payload.body`/`expectation` 无长度上限写入 inbox；`collaboration-inbox-store.ts:25-31` 写紧凑单行 JSON；`upsertIncomingSuggestion` 只对**条数**做 50 条 cap（`collaboration-inbox.ts:281-285`）。
- vendor 读面默认 `maxBytes = 2 * 1024 * 1024`（`vendor/dsh/packages/api/workspace-files/src/index.ts:225`）；`cutPage` 在单页字节超过 `maxBytes` 时抛 `workspace-file/too-large`（同文件 `147-168`）。`makeWorkspaceTextReader` 捕获后返回 `{ ok:false }`（`packages/company-pack/src/client/contract/cultivation-data.ts:92-104`）。
- `company-hq.tsx:1112-1123` 对 inbox 使用 `inboxRes.ok && inboxRes.eof ? parse... : EMPTY_COLLABORATION_INBOX`——只要“读不全”，**不是提示截断，而是把整个四桶 UI 变成空**。超过 4500 行的 prettified 文件走同一分支。
- 证据：上面实跑产出 3,000,549 字节 / 2 条 suggestion；`workspaceFiles.read` 的 2 MiB 硬上限与 UI 清零分支为同仓源码。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（持久化上限）与 `#9`（client UI 静默空态）。
- 同类排查：`parseCollaborationInbox` 本身不设字符串字段长度上限；`refreshCompanyPulseIfEnabled` 等的读取同样走 `eof` 判定但尺寸有小上限。`collaboration-inbox.json` 的写入没有触发 trim/压缩/拒绝；`routeIncomingHubNotice` 的 deleted? 无。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：对 inbox 条目（尤其 body/expectation/work/correctionText）设明确长度上限并在写入/解码时按 cap 截断或拒绝；`company-hq.tsx` 读失败要显示“收件箱过大/不可读”而非把四桶和角标清零；同时给 inbox 读取增加分段/按需读取路径。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（公开 UI 行为/数据上限契约）。

## 已修判定
- `boundCollaborationInbox` 把超长文本截到 4000 字符并在序列化 >1,000,000 字节时丢最旧条目，`writeCollaborationInbox` 统一写有界快照；旧有超大文件读失败时，HQ 用 `workspaceFileExists` 探针区分“缺文件（正常空态）”与“存在但读失败（`data-hq-inbox-problem=unreadable` 错误态）”，不再静默全部空；
- 新增 1,000,000 字节 bound 回归（collaboration-inbox.spec.ts）与 `ok:false + 文件存在` 的 HQ 错误态回归（company-hq.spec.ts）。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`
- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`
- 改动面：`packages/company-pack/src/client/ux/register-s3-ux.ts`
- 红：修复前同一 `pnpm test tests/client/ux/company-hq.spec.ts` 中 BUG-776 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/client/ux/company-hq.spec.ts` 通过。
- 提交：commit 30c1004c2767980949c268f2fdd20572feba68a9
