---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-894：Hub 实例中途切换只重置 cursor、不再跑 `recover`——新 Hub 里 `claimed` 的 consult 租约到期后被重跑（重复执行）

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 6197494187de60cbe9f3f94838198f838929ef3a

## 症状
`runWorker` 只在启动时 `recover` 一次（`recovered` 布尔）。运行中 `listed.hubInstanceId` 变了 → 只 `cursor = 0; continue`，不重新 recover。如果替换后的 Hub DB 里存在本席 `claimed` 的 consult（例如备份恢复 / 换库），它不会被标 failed，而是 10 分钟租约到期后经 BUG-855 的 pending 回捞变成 `pending`，被当前 worker 重新 claim 并重跑——违反文件头「启动时 leftover claimed 标 failed，不重跑」的契约（重复执行长轮次咨询）。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-duty.ts:266-274` 的 epoch 变化分支；`:241-253` 的 `recover` 只在启动跑一次）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { startHubDutyWorker } from './packages/company-pack/src/host/company-node/hub-duty.ts'
let recoverCalls = 0; let consultCalls = 0; let listed = 0
const json = (v) => new Response(JSON.stringify(v), { status: 200 })
const msg = (state) => ({ id: 'c-1', seq: 7, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't', kind: 'consult', state, body: 'Q', createdAt: 1, updatedAt: 1 })
const worker = startHubDutyWorker({
  seat: 'ceo', hubUrl: 'http://hub.test', token: 'tok', initialCursor: 0, initialHubInstanceId: 'hub-old', pollWaitMs: 10, retryBaseMs: 10, retryMaxMs: 20,
  consult: async () => { consultCalls += 1; return { ok: true, text: 'ANSWER' } },
  fetchImpl: async (url) => {
    if (url.endsWith('/messages/recover')) { recoverCalls += 1; return json({ ok: true, recovered: 0 }) }
    if (url.includes('/claim')) return json({ ok: true, message: msg('claimed') })
    if (url.includes('/result')) return json({ ok: true, message: msg('done') })
    if (url.includes('/messages?')) {
      const since = Number(new URL(url).searchParams.get('since')); listed += 1
      if (since === 0) return json({ ok: true, hubInstanceId: 'hub-new', messages: [msg('claimed')] })
      await new Promise(r => setTimeout(r, 20))
      return json({ ok: true, hubInstanceId: 'hub-new', messages: consultCalls === 0 && listed > 1 ? [msg('pending')] : [] })
    }
    return json({ ok: true })
  },
})
await new Promise(r => setTimeout(r, 400)); await worker.stop()
console.log({ recoverCalls, consultCalls })
EOF
```
实跑输出：
```text
{ recoverCalls: 1, consultCalls: 1 }
```
（`recoverCalls=1` 只有启动那次；`consultCalls=1` = epoch 切换后 `claimed→pending` 的咨询被重跑。）

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-duty.ts:266-274`：epoch 变化分支只 `cursor = 0; currentHubInstanceId = ...; await sleepWithSignal(10); continue`，不重新 `recover`。
- `:241-253`：`recover` 被 `recovered` 布尔守卫，只在启动跑一次。
- 相关状态：`inFlightConsults` / `inFlightControllers` 也未清（同 id 的新 consult 会被短暂跳过，延迟而非丢失）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（状态机 / 租约）与 `#8`（并发）。
- 同类排查：`BUG-821` 修的是 epoch 切换重置 cursor；`BUG-842` 修的是启动 `recover` 的顺序与 claimToken 围栏。本卡是「活体 epoch 切换未重跑 recover」这条新路径；与 `BUG-871`（恢复后 instanceId 不变）相邻但根因不同。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：epoch 变化时重置 `recovered=false` 并在下一轮 `recover`（或立刻 recover），并清 inFlight 状态；补 epoch 切换 + claimed 的 spec。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（Hub 切换后重复执行 consult）。

## 已修判定
- 上述复现 `recoverCalls >= 2` 且 `consultCalls === 0`（claimed 被标 failed 不重跑）；正常首启 recover 不回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-duty.ts`、`tests/host/company-node/hub-duty.spec.ts`
- 红：修复前 `pnpm test tests/host/company-node/hub-duty.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/company-node/hub-duty.spec.ts` 通过（绿）。
- 提交：commit 6197494187de60cbe9f3f94838198f838929ef3a
