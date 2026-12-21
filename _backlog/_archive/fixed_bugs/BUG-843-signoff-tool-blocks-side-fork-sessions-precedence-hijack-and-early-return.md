---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-843：`request_signoff` 误封 `side`/fork 根会话、模型参数抢先用户轮劫持请求、早退丢回执且漏查写锁

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`request_signoff` 工具（`signoff-tool.ts`）在 `BUG-817` 后存在四重治理/完整性缺陷：
1. **误封所有 DSH `side` 会话与历史 fork 根会话**：`isDelegatedSubagent` 将 `header.parentSession` 非空一律视为委派子代理，导致可交互的 `side` 与 fork 根会话全部报 `decision: 'unavailable'`；
2. **参数优先级倒置劫持/DoS**：先在模型传入的 `args.line`/`args.summary`/`args.detail` 中提取 `[signoff-request: ...]` 与 `deliverableSlug`，后看权威用户轮 `recentTexts`——模型或摘要提及另一交付物路径即报 `stale-request-id` 拒绝，注入 `[signoff-request: req-B]` 即可劫持签核目标并给 `req-B` 发批准回执；
3. **`allowed-once` 早退丢回执且漏查写锁**：`signoff-tool.ts:244-252` 未调用 `companyWriteBlockReason()`，失锁时仍弹审批并返回 `allowed-once`（脑裂批准）；`existing.includes('- decision: allowed-once')` 用裸子串匹配（历史拒绝记录引用该词即永久锁死），且对新被拒的同交付物请求早退跳过 `markSignoffRequestDecided` 与 `postHubNoticeDurably`；
4. **`latestUserTurnTexts` 易被合成消息遮蔽**：遇首条非 `<system-reminder>` 合成消息（如 `no-progress-gate`、`working-directory` 或子代理通知）即 `break`，丢弃真实用户轮标签。

## 运行面
`host` / `lib`（`packages/company-pack/src/host/commands/signoff-tool.ts`、`packages/company-pack/src/lib/accounting/signoff.ts`）。

## 复现
动态验证 `side` 误封与参数抢先（`node --import tsx/esm --input-type=module`）：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { extractSignoffDeliverableSlug, extractSignoffRequestId } from './packages/company-pack/src/lib/accounting/signoff.ts'
const args = { line: 'Margin', summary: 'see deliverables/deal-beta/final.md', detail: '[signoff-request: req-B]' }
const recentTexts = ['[signoff-request: req-A] [deliverable: deal-alpha]']
console.log({
  extractedSlug: extractSignoffDeliverableSlug(args.line, args.summary, args.detail, ...recentTexts),
  extractedReqId: extractSignoffRequestId(args.line, args.summary, args.detail, ...recentTexts),
})
EOF
```
实跑结果：
- `request_signoff` 在 `origin: 'side', parentSession: 'root-1', delegationDepth: 0` 上返回 `{ approvalCalled: false, sideRes: { decision: 'unavailable', note: '委派子代理不可发起或覆写签核，请由主会话发起。' } }`；
- 上述优先级测试输出 `{ extractedSlug: 'deal-beta', extractedReqId: 'req-B' }`（完全盖过权威用户轮中的 `deal-alpha` 与 `req-A`）。

## 根因与证据
- `packages/company-pack/src/host/commands/signoff-tool.ts:70-89`：第 83 行 `if (typeof parentSession === 'string' && parentSession.trim() !== '') return true`，未区分 `origin === 'subagent'` 与 DSH `side`/fork 根会话；对照 `vendor/dsh/packages/api/session-controller/README.zh.md:71`。
- `packages/company-pack/src/host/commands/signoff-tool.ts:106-124`：`latestUserTurnTexts` 未检查 `data.source?.kind === 'user'`。
- `packages/company-pack/src/host/commands/signoff-tool.ts:244-272`：仅查 `targetWorkspaceWriteBlockReason`，未查 `companyWriteBlockReason()`；`writeCompanyAtomic` 抛错后仍返回 `{ decision: 'allowed-once' }`。
- `packages/company-pack/src/host/commands/signoff-tool.ts:273-286` 与 `packages/company-pack/src/lib/accounting/signoff.ts:248-272`：模型参数排在 `...recentTexts` 之前。
- `packages/company-pack/src/host/commands/signoff-tool.ts:295-345`：裸子串 `existing.includes('- decision: allowed-once')` 且早退跳过收件箱关闭与 `signoff-receipt` 回执；第 325 行 `updateCollaborationInbox` 位于 `try/catch` 之外。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#4`（工具逻辑）、`#6`（会话来源语义 / 状态机）与 `#13`（HITL 签核治理）。
- 同类排查：`BUG-817` 引入 `isDelegatedSubagent` 时未核对 `side`/fork 语义；客户端 `BUG-829` 仅封了发送端 `signoffLineDraft` 分隔符而未改服务端提取顺序；另一处跨席位覆盖 `signoff-request` 另立 `BUG-857`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`isDelegatedSubagent` 仅按 `origin === 'subagent'` 或 `delegationDepth > 0` 判断；`latestUserTurnTexts` 只认 `source.kind === 'user'`；将 `recentTexts` 置于模型参数之前并严格限定 `[signoff-request: ...]` 来自权威用户轮；在调 `ctx.approval.request` 前先检查 `companyWriteBlockReason()`；将 `allowed-once` 检测改为结构化字段解析，且即使保留既有批准文件仍必须完成本请求的 `markSignoffRequestDecided` 与 `signoff-receipt` 发送。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（阻断合法 `side`/fork 签核、支持跨请求劫持并破坏失锁/被拒回执闭环）。

## 已修判定
- `side` 与 `delegationDepth: 0` 的 fork 根会话可正常发起 `request_signoff`，真 `subagent` 仍被拒绝；
- 模型参数含其他路径或伪造 `[signoff-request: req-B]` 无法覆盖用户轮的 `req-A` / `deal-alpha`；
- 宿主失锁时审批前即返回 `unavailable`；同交付物新请求被拒时保留旧批准文件同时正确关闭收件箱并发送 `rejected` 回执。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/signoff-tool.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/commands/signoff-file.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/commands/signoff-file.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
