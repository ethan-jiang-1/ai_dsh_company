---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-858：`BUG-821` 回归——`isPermanentHubNoticeError` 在瞬态 `408`/`401`/`404` 下永久删除 durable 通知

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
提交 `9bd4117a`（`BUG-821`）新增 `isPermanentHubNoticeError` 将所有 `400 <= status < 500 && status !== 429` 一律视作“永久毒丸”，一旦命中即在 `flushHubNoticeOutbox` 中调用 `removeHubNotice` 永久删除本地 durable outbox 通知。然而：
- `408` 是 `hub-server.ts:471` 显式抛出的请求体超时（以及代理常见瞬态超时）；
- `401` 在令牌轮换期间新旧切换窗口瞬态出现；
- `404` 在 Hub 滚动恢复重建库或路由短暂未注册席位时出现。
以上任意瞬态错误都会导致 `owner-answer`、`signoff-receipt`、`signoff-request` 与 `suggestion` 从 `.dsh-company/collaboration-notice-outbox.json` 静默永久丢失。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-duty.ts`、`packages/company-pack/src/host/hub/hub-server.ts`）。

## 复现
在 outbox 写入一条通知后，让 `flushHubNoticeOutbox` 收到 HTTP `408`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { enqueueHubNotice, readHubNoticeOutbox, flushHubNoticeOutbox } from './packages/company-pack/src/host/company-node/hub-duty.ts'
// 写入一条通知后调用 flushHubNoticeOutbox，mock fetchImpl 返回 new Response('', { status: 408 })
// 输出 readHubNoticeOutbox(ws)
EOF
```
实跑结果：`readHubNoticeOutbox` = `[]`（durable 通知被永久删除）。

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-duty.ts:58-60`：`isPermanentHubNoticeError` 判定 `status >= 400 && status < 500 && status !== 429`，将 `408`/`401`/`404`（及 `425`/`499` 等）一概视为永久 payload 错误。
- `packages/company-pack/src/host/company-node/hub-duty.ts`（L94-98,118,168-171）：`postHubNotice` 不重试、`postHubNoticeDurably` 拒入队、`flushHubNoticeOutbox` 调 `removeHubNotice` 永久删除。
- `packages/company-pack/src/host/hub/hub-server.ts:471`：服务端主动抛出 `new HttpError(408, 'request body timeout')`；`hub-store.ts:609-611` 在席位暂未注册时返回 404。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（outbox 持久化与重试语义）。
- 同类排查：直接由 `BUG-821`（`9bd4117a`）过宽的 `4xx` 谓词引入；`BUG-861` 的 `ackHub` 也属同类瞬态网络错误处理缺失。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：将“永久 payload 毒丸”收窄为明确白名单（如确定性请求体校验失败 `400`/`413`/`415`/`422`，或搭配明确错误码），对 `408`/`401`/`403`/`404`/`429`/`5xx` 保留在 outbox 并按退避重试（`401` 记录需刷新令牌的显式诊断）。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（瞬态 `408`/`401`/`404` 静默永久丢失签核回执与拍板回答）。

## 已修判定
- `flushHubNoticeOutbox` 收到 `408`、`401` 或 `404` 时保留 outbox 条目并在后续成功响应时送达；
- 真正的确定性畸形 `400`/`413` 仍可被隔离或移出避免无限重试风暴。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-duty.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/company-node/hub-duty.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/company-node/hub-duty.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
