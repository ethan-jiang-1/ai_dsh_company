---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1146：子代理历史扫描的失效键只编 `target.id`，漏 `parentSessionId` / `mode` → catalog 迟到后用过期地址扫历史

> 严重级别：P1（静默漏审）｜发现：2026-12-24｜状态：已修（8706bafb8a87d48f547003809d85379d2c656031）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 8706bafb）— PASS（blocker 0）
>
> **留痕**：commit 8706bafb8a87d48f547003809d85379d2c656031
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
冷启动时父会话的 `subagentCatalog` 只在 `byId.projectionValues` 里（`mode` 归 `unknown`），live 投影稍后补上 `continuable` 与 label——扫描目标地址变了，但三处消费端的失效键都只由 `${id}@${revision}` 构成，effect 不重跑，继续用 `mode: 'unknown'` 的过期地址发 RPC：pending approval 不进待办，或 `failed` 计数虚高。

## 运行面
client/tabs（AttentionTab）＋ client/ux（company-hq）＋ client/contract（attention-source）

## 复现
```sh
node --import tsx/esm -e "
import { subagentHistoryTargets } from './packages/company-pack/src/client/contract/attention-history.ts'
const mk = (mode: string, label?: string) => ({
  root: { id: 'root', origin: 'main', projectionValues: { subagentCatalog: [label === undefined ? { id: 'kid', mode } : { id: 'kid', mode, label }] } },
  kid: { id: 'kid', origin: 'subagent', parentSessionId: 'root' },
})
const cold = subagentHistoryTargets(mk('unknown'), {}, ['root'], new Set())
const live = subagentHistoryTargets(mk('continuable', 'CFO'), {}, ['root'], new Set())
console.log('cold:', JSON.stringify(cold))
console.log('live:', JSON.stringify(live))
const key = (t: readonly unknown[]) => t.map(x => (typeof x === 'string' ? x : (x as { id: string }).id) + '@0').join('\n')
console.log('invalidation key equal:', key(cold) === key(live), '| address differs:', JSON.stringify(cold) !== JSON.stringify(live))"
# 实测输出：
# cold: [{"id":"kid","address":{"kind":"subagent","parentSessionId":"root","childSessionId":"kid","mode":"unknown"}}]
# live: [{"id":"kid","address":{"kind":"subagent","parentSessionId":"root","childSessionId":"kid","mode":"continuable"},"label":"CFO"}]
# invalidation key equal: true | address differs: true
```

## 根因与证据
`packages/company-pack/src/client/tabs/AttentionTab.tsx:218-233` 与 `packages/company-pack/src/client/contract/attention-source.ts:177-183` 的键都是 `${id}@${revision}`；`packages/company-pack/src/client/ux/company-hq.tsx:870` 的 `idsKey` 只 `targetIds.join('\n')`。地址字段由 `packages/company-pack/src/client/contract/attention-history.ts:430-439` 的 `subagentHistoryTargets` 产出（`parentSessionId` / `childSessionId` / `mode` / `label`）。同文件 `:50-54` 的 `serializeSessionAddress` 已经把地址编进页缓存键——说明「地址必须进键」在本仓是已知判据，只是这两处消费端漏了。

## 失败类与同类排查
有损投影 / 失效键丢字段（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-450 / BUG-473 / BUG-624（子代理地址与失效键）；`attention-parity.property.spec.ts` 从不生成 `{id,address}` 目标，因此覆盖不到。

## 修复方案与范围

实际落地（commit 8706bafb8a87d48f547003809d85379d2c656031）：新增 historyTargetKey/historyTargetsKey（JSON 编入 id + 子代理地址 parent/child/mode 或 session id + label），AttentionTab historyKey、attention-source plan.key、company-hq idsKey 三处统一改用（pulse/excl/cwd 签名保留）。


## 已修判定
catalog 从 `mode: unknown` 变为 `continuable`（或 label 变化）时，历史扫描 effect 必须重跑并使用新地址。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/attention-history.ts`、`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`packages/company-pack/src/client/contract/attention-source.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/contract/attention-history.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1146 的回归测试）运行 `pnpm exec vitest run tests/client/contract/attention-history.spec.ts` 实测非零退出（catalog 迟到补上 mode/label 后三处失效键仍只编 id@revision → 不重跑、用过期地址扫历史）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/client/contract/attention-history.spec.ts` 实测通过（attention-history.spec.ts 全绿（cold/live/relabel 三键互异））
- 提交：commit 8706bafb8a87d48f547003809d85379d2c656031
