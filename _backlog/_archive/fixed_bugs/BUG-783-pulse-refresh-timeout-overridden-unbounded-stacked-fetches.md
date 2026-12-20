---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-783：脉搏刷新给 `pullCompanyPulseSnapshot` 传长期 signal 覆盖了 5s 超时，Hub 卡住时每 5s 堆积永不结束的请求

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`pullCompanyPulseSnapshot` 的兜底超时写成 `signal: options.signal ?? AbortSignal.timeout(5000)`。但 2B-4 的周期刷新 `refreshCompanyPulseIfEnabled` 在 `duty-host.ts` 里被每 5s 一次 `tick()` 调用，并传入一个**只在 dispose 才 abort 的长寿命 controller.signal**——因此 `options.signal` 永远非空，5s 兜底超时从不生效。Hub 一旦处于“不响应但仍保持连接”的状态，`refreshCompanyPulseIfEnabled` 永不 settle，`setInterval` 继续每 5s 开一条新请求，累积无界待定 fetch（最终把连接/内存/告警拖垮）。实测：永不 resolve 的 fetch 下 `refreshCompanyPulseIfEnabled` 600ms 仍悬挂，连续 4 次 tick 得到 4 条并发待定请求。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-pulse-sync.ts:103-143`、`duty-host.ts:221-245`）。
`packages/company-pack/src/host/company-node/hub-pulse-sync.ts:114` 的 `signal: options.signal ?? AbortSignal.timeout(5000)` 被长寿命 signal 覆盖。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { refreshCompanyPulseIfEnabled } from './packages/company-pack/src/host/company-node/hub-pulse-sync.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-pulse-refresh-')); mkdirSync(join(ws, '.dsh-company'), { recursive: true })
writeFileSync(join(ws, '.dsh-company', 'collaboration.json'), JSON.stringify({ enabled: true, self: 'ceo', seats: {}, hub: { url: 'http://hub.local', companyId: 'co' }, pulseOptIn: true }))
let calls = 0
const fetchImpl = () => { calls += 1; return new Promise(() => {}) }
const p = refreshCompanyPulseIfEnabled({ workspace: ws, hubUrl: 'http://hub.local', hubToken: 't', fetchImpl })
const outcome = await Promise.race([p.then(() => 'settled'), new Promise(r => setTimeout(() => r('still-pending-after-600ms'), 600))])
for (let i = 0; i < 3; i += 1) void refreshCompanyPulseIfEnabled({ workspace: ws, hubUrl: 'http://hub.local', hubToken: 't', fetchImpl })
await new Promise(r => setTimeout(r, 20))
console.log({ outcome, calls })
"
```
实跑输出：
```text
{ outcome: 'still-pending-after-600ms', calls: 4 }
```

## 根因与证据
- `hub-pulse-sync.ts:114`（`pullCompanyPulseSnapshot`）：`signal: options.signal ?? AbortSignal.timeout(5000)`；`refreshCompanyPulseIfEnabled` 的 `pullCompanyPulseSnapshot(options)` 把 `options.signal` 原样传入而 `duty-host.ts:224-229` 每次 tick 传的是 `controller.signal`（只在 scope dispose `abort()`）。
- `duty-host.ts:236` `setInterval(tick, 5000)` 不等待前一个 tick；无并发限流/seq，故悬停请求逐 tick 叠加。
- 对比：`setCompanyPulseOptIn` 调用 `pullCompanyPulseSnapshot` 未传 signal，所以 5s 超时生效（`hub-pulse-sync.ts:95`），这条路径正说明超时被参数覆盖。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#11`（性能资源）＋ `#8`（并发）。
- 同类排查：`hub-docs` 的 `syncOnce` 也复用同一个长寿命 signal 且 `runBridge` 是串行等待，不会并发堆叠（但同样无单请求超时）；`startHubDutyWorker` 的 listMessages 长轮询有 `wait=25s` 服务端上限。修复应给每次 fetch 单独的 `AbortSignal.timeout` 并让 tick 防重入。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：`refreshCompanyPulseIfEnabled` 传 `AbortSignal.any([options.signal, AbortSignal.timeout(5000)])` 或 `pull` 总是加 timeout；`tick` 加 in-flight 守卫（上一次未完成不启动下一次）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（内部异步健壮性）。

## 已修判定
- Hub fetch 永不响应时单次刷新在 5s 内结束（超时），且 5s 定时器不会累积多个同时 pending 的 refresh；回归用例可用 fake fetch 未决 promise + fake timers 验证。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-pulse-sync.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/hub-pulse-sync.spec.ts` 中 BUG-783 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/hub-pulse-sync.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
