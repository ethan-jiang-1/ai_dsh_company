---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-893：duty 的失败回复（timeout / blocked / error / empty）仍写成 `tier1-answered`——HQ 显示成「分身代答」并掩盖 diagnostic

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit eae089d9aefe289bfc23b5128c752d202b0e3f84

## 症状
`duty-host.ts` 的 consult 闭包只按 `reply.needsOwner` 决定 status，从不看 `reply.ok`/`reply.failure`。于是 `{ok:false, failure:'timeout', diagnostic:'duty consult timed out'}` 也写成 `tier1-answered`。四桶派生把非 needs-owner 的 `dutyAnswered` 全进第二桶，客户端固定显示 `hq.fourBuckets.bucket2Status.tier1`＝「分身代答」，且展示的 summary 是 `promptSummary || replySummary`（有 prompt 就看不到 diagnostic）→ 用户看到「已答复」但实际超时/被拦/出错。

## 运行面
`host` + `lib`（`packages/company-pack/src/host/company-node/duty-host.ts:213` 的 `status:` 三元；`lib/company/collaboration-inbox.ts:997` 的 `dutyAnswered = ...filter(row => row.status !== 'needs-owner')`；`client/ux/company-hq.tsx:1875-1880` 的固定标签）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { deriveFourBuckets, EMPTY_COLLABORATION_INBOX } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const inbox = { ...EMPTY_COLLABORATION_INBOX, dutyAnswered: [{ consultId: 'c-1', dutySessionId: 'duty-x-g1', fromSeat: 'ceo', threadKey: 't', promptSummary: 'Q', replySummary: 'duty consult timed out', status: 'tier1-answered', updatedAt: 't' }] }
const view = deriveFourBuckets({ mode: 'multi-node', self: 'cfo', pendingAttention: [], inbox })
console.log(view.dutyAnswered.map(r => ({ status: r.status, summaryShown: r.promptSummary || r.replySummary, replySummary: r.replySummary })))
EOF
```
实跑输出：
```text
[ { status: 'tier1-answered', summaryShown: 'Q', replySummary: 'duty consult timed out' } ]
```
（真正的写入口：`duty-host.ts:213` `status: reply.needsOwner === true ? 'needs-owner' : 'tier1-answered'`，未判 `reply.ok`；失败 reply 带 `sessionId`（duty-shell `:316` base），所以也满足 `reply.sessionId !== undefined` 的写入条件。）

## 根因与证据
- `packages/company-pack/src/host/company-node/duty-host.ts:213`：`status: reply.needsOwner === true ? 'needs-owner' : 'tier1-answered'` —— 未看 `reply.ok` / `reply.failure`。
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:997`：`dutyAnswered = input.inbox.dutyAnswered.filter(row => row.status !== 'needs-owner')` —— 失败行照进「已答」桶。
- `company-hq.tsx:1875-1880`：固定按 status 选 `hq.fourBuckets.bucket2Status.tier1` 标签；summary 取 `promptSummary || replySummary` 盖住 diagnostic。
- `duty-shell.ts:316` 的 `base = { generation, sessionId }` 让失败 reply 也带 sessionId → 写入分支成立。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#13`（Agent 行为 / 状态合规）与 `#9`（client 双投影）。
- 同类排查：`DutyConsultReply.ok===false` 的所有 failure 都受影响（timeout/blocked/error/empty/archived-rotated/invalid）；`replySummary` 里的 diagnostic 被 promptSummary 盖住。`BUG-779`（dutyAnswered 行合并）、`BUG-823`（needs-owner 归属）都未覆盖。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`duty-host` 的 status 需区分失败（新增 status / 不写 dutyAnswered 或写 failed 并让 UI 显示 failure+diagnostic）；UI 的 summary 在失败时展示 diagnostic；补「timeout 不显示分身代答」spec。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（用户看到「已答复」但实际超时/被拦，错误状态误导）。

## 已修判定
- `reply.ok === false` 的 duty consult 不再以 `tier1-answered` 进四桶；UI 能区分失败并显示 diagnostic；
- 成功 reply 的 tier1 / needs-owner 分流不回归。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`、`packages/company-pack/src/host/company-node/duty-host.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/locales.ts`、`tests/lib/company/collaboration-inbox.spec.ts`、`tests/host/company-node/duty-host.spec.ts`
- 红：修复前 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 通过（绿）。
- 提交：commit eae089d9aefe289bfc23b5128c752d202b0e3f84
